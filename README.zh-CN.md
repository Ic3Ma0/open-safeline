<div align="center">

<img src="./assets/banner.svg" width="100%" alt="open-safeline 项目横幅">

<h1>open-safeline</h1>

**无需浏览器，处理 SafeLine 挑战。**

[English](README.md) · **简体中文**

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22-339933?logo=node.js&logoColor=white)
![依赖](https://img.shields.io/badge/dependencies-0-brightgreen)
![测试](https://img.shields.io/badge/tests-9%20passing-brightgreen)
![浏览器](https://img.shields.io/badge/browser-not%20required-2dd4bf)
![范围](https://img.shields.io/badge/scope-fail--closed-blue)

</div>

> **只访问已授权目标。** open-safeline 会发送真实网络请求并处理挑战。发布、分发或对外提供服务前，应确认使用范围和合规边界。

> **免责声明**：本工具仅用于对您拥有或已获得明确授权的系统进行安全测试与研究。使用方式由使用者自行负责；作者不对滥用行为或由此造成的任何损失承担责任。

## 功能

open-safeline 是一个专注于 SafeLine（雷池）的轻量 CLI，不启动浏览器。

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

SafeLine 支持的计算挑战可以通过 HTTP 请求和本地 WebAssembly 完成。去掉 Chrome 和 Selenium 后，项目更适合运行在 CI、服务器和 Agent 沙箱中。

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

## 许可证

[MIT](LICENSE) © 2026 Miles Li (Ic3Ma0)。本项目与 SafeLine 及其厂商无关联，也未获其认可；名称仅指工具所交互的挑战格式。

欢迎按 [CONTRIBUTING.md](CONTRIBUTING.md) 与 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) 参与贡献。
