# ![open-safeline](./assets/overview.svg)

[English](README.md) · **简体中文**　 · 　Node.js ≥ 22　 · 　[MIT](LICENSE)　 · 　[安全政策](SECURITY.md) · [参与贡献](CONTRIBUTING.md)

**open-safeline** — 零依赖 Node.js 命令行工具：**不需要浏览器**就能通过 **SafeLine（雷池）WAF 挑战**——识别 HTTP `468` 和 `SafeLineChallenge(...)` 响应，执行 `calc.wasm`，拿到验证 JWT Cookie，重发业务请求，并解密 SafeLine AES-GCM 动态加密 HTML，全程纯 HTTP、一条命令搞定。

## 核心优势

- 🪶 **完全不需要浏览器，内存远低于 500 MB** — 纯 Node.js HTTP + 本地 WebAssembly 模块，无需 Chrome、Selenium，连 headless-shell 都不用启动；内存只有几十 MB 级别，而常见浏览器类抓取 / WAF 工具通常要 1–1.5 GB。
- ⚡ **两层 SafeLine 挑战全覆盖** — 页面级挑战（`468`、`SafeLineChallenge(...)`）与请求级校验，并支持识别和解密 AES-GCM 动态加密 HTML 页面。
- 📦 **零 npm 依赖** — 只需要 Node.js ≥ 22。
- 🧠 **Agent 原生** — 每次调用输出单个 JSON，带稳定的 `result`、退出码和 `next_steps`；自带按需触发的 agent skill。
- 🌐 **真实 HTTP** — 任意方法、Header 和 Body，重放 Burp / curl 原始请求，Cookie jar，凭据文件 `0600`。
- 🛡️ **失败即拒绝的 scope 策略** — `.open-safeline/scope.txt` 之外的目标默认直接拒绝；默认开启 TLS 校验。

## 它能做什么

SafeLine 对受保护请求返回 HTTP `468` 挑战页或 AES-GCM 加密 HTML。open-safeline 用纯 HTTP 完成全部流程：

- 识别 HTTP `468` 和 `SafeLineChallenge(...)`
- 从内联或同源脚本读取挑战配置
- 请求 issue、执行 `calc.wasm` 并完成 verify
- 保存 JWT Cookie 后重新发送业务请求
- 识别并解密 SafeLine AES-GCM 动态加密 HTML
- 输出单个结构化 JSON，适合 Agent 和自动化程序

## 工作流程

```mermaid
flowchart LR
  A[目标请求] --> B[Scope 检查]
  B --> C[识别 468 或加密 HTML]
  C --> D[解析挑战配置]
  D --> E[Issue + calc.wasm + Verify]
  E --> F[写入 JWT Cookie]
  F --> G[重发业务请求]
  G --> H[可选 AES-GCM 解密]
  H --> I[输出 JSON]
```

## 快速开始

```bash
git clone https://github.com/Ic3Ma0/open-safeline.git
cd open-safeline

mkdir -p .open-safeline
cp examples/scope.txt .open-safeline/scope.txt
# 只填写已获授权的域名

./bin/open-safeline --url https://target.example/ --pretty
```

## 常用调用

```bash
# GET
./bin/open-safeline --url https://target.example/ --pretty

# JSON POST
./bin/open-safeline \
  --url https://target.example/api \
  --method POST \
  --header 'content-type: application/json' \
  --body '{"ok":true}' \
  --pretty

# 重放原始 HTTP 请求
./bin/open-safeline --request request.txt --pretty

# 分别保存解密正文、原始正文和凭据
./bin/open-safeline \
  --url https://target.example/ \
  --out .open-safeline/body.html \
  --raw-out .open-safeline/raw.html \
  --jar-out .open-safeline/cookies.json
```

## Agent skill

给 agent 用：一次性安装 CLI 软链与 skill：

```bash
sh scripts/install-agent-skill.sh
```

- **入口 skill**：`skills/open-safeline/SKILL.md`，软链到 `~/.agents/skills/open-safeline`（同时挂到 `~/.claude/skills`、`~/.codex/skills`）；它让 agent 先运行 `open-safeline --help`，按需触发规则调用，并用 `--no-body` 做只输出元信息的 Agent 调用。
- **完整说明书**：`SKILL-GUIDE.md` 说明触发条件、结果状态、退出码与安全边界；`open-safeline --help` 列出全部参数与默认值。
- **参考文档**：`skills/open-safeline/references/install.md`、`security.md`、`challenge.md`。
- **项目记忆**：`CLAUDE.md`（Claude Code）与 `AGENTS.md`（最短契约）指向同一套规则。
- **按需触发**：只有访问中**实际遇到 SafeLine 挑战或加密 HTML**（HTTP `468`、`SafeLineChallenge(...)`、`raw_key`/`encrypted`/`iv` 标记）才调用，不会对每个网站都触发；普通网站/API 和非 SafeLine 防护（如 Cloudflare）不要调用；触发条件见 `skills/open-safeline/SKILL.md`。

## 输出

```json
{
  "tool": "open-safeline",
  "result": "passed",
  "ok": true,
  "status": 200,
  "safeline": {
    "detected": true,
    "solved": true,
    "page_level": 2,
    "request_level": 1
  },
  "decrypted": {
    "applied": true,
    "algo": "aes-256-gcm"
  }
}
```

JWT 和 Cookie 值不会出现在元信息中。`--jar-out` 会生成权限为 `0600` 的真实凭据文件。

## 项目结构

```text
open-safeline/
├── bin/open-safeline    可执行入口
├── open-safeline.mjs    CLI、scope 策略与输出
├── lib/
│   ├── safeline.mjs     检测、WASM 验证、Cookie jar 与解密
│   └── request.mjs      URL 与原始 HTTP 请求解析
├── skills/open-safeline/  agent 入口 skill + references（install/security/challenge）
├── scripts/                 install-agent-skill.sh（CLI 软链 + skill 软链）
├── examples/
├── test/
├── CLAUDE.md / AGENTS.md
├── SKILL-GUIDE.md
└── SECURITY.md
```

## 为什么不需要浏览器

SafeLine 支持的计算挑战可以完全通过 HTTP 请求和本地 WebAssembly 模块完成。去掉 Chrome 和 Selenium 意味着无需下载浏览器、无需启动进程、无需显示服务器、也没有 1 GB 级的浏览器内存开销——只需要 Node.js。这让 open-safeline 非常适合 CI、服务器、容器和 Agent 沙箱。

## 安全边界

- `.open-safeline/` 已被 Git 忽略。
- 默认 scope 文件为 `.open-safeline/scope.txt`，缺失时拒绝请求。
- 一次调用只处理一个目标。
- 默认启用 TLS 证书校验。
- 凭据输出文件权限为 `0600`。

真实目标使用前请先阅读 [SECURITY.md](./SECURITY.md)。

## 开发与验证

```bash
npm test
node --check open-safeline.mjs
./bin/open-safeline --version
```

<div align="center">

**面向 SafeLine 自动化的轻量专用通道。**

</div>

## 免责声明

本工具仅用于对您拥有或已获得明确授权的系统进行安全测试与研究。使用方式由使用者自行负责；作者不对滥用行为或由此造成的任何损失承担责任。请在授权范围内使用，不要公开原始请求、会话令牌或非公开页面内容。

## 许可证

[MIT](LICENSE) © 2026 Miles Li (Ic3Ma0)。本项目与 SafeLine 及其厂商无关联，也未获其认可；名称仅指工具所交互的挑战格式。

欢迎按 [CONTRIBUTING.md](CONTRIBUTING.md) 与 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) 参与贡献。
