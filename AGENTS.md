# open-safeline agent 使用约定

本文件是自动化 agent 的最短契约。只访问用户明确授权的目标。

> 全部 CLI 参数运行 `./bin/open-safeline --help`（或 `open-safeline --help`）查看，完整说明见 `SKILL-GUIDE.md`；入口 skill 在 `skills/open-safeline/SKILL.md`，安装到 agent 技能目录：`sh scripts/install-agent-skill.sh`；仓库 `CLAUDE.md` 指向同一契约。

## 触发时机（按需）

先用普通 HTTP 客户端或浏览器访问；只有**实际遇到 SafeLine 挑战**（HTTP `468`、`SafeLineChallenge(...)`、动态加密 HTML 的 `raw_key`/`encrypted`/`iv` 标记，或需要 `sl-challenge-jwt`）才使用本工具。普通网站/API、非 SafeLine 防护（如 Cloudflare、DataDome、CloudFront）不要调用，也不要在任务开始时对所有 URL 预先调用。

## 边界

- 版本：0.3.0
- Node.js >= 22，无浏览器依赖，无 npm 第三方依赖
- 唯一功能域：SafeLine（雷池）468 挑战与 HTML 动态解密
- 不包含 Cloudflare、WAF Payload、知识库、载荷变异或差分验证
- 入口：`./bin/open-safeline --url <url>` 或 `--request <file>`（直接传参数，无子命令）；元操作使用 `--help` / `--version`
- Cookie / User-Agent 统一通过 `--header "Cookie: ..."` / `--header "User-Agent: ..."` 传入

## 最短闭环

```sh
mkdir -p .open-safeline
cp examples/scope.txt .open-safeline/scope.txt
# 只写已授权域名
./bin/open-safeline --url https://target.example/ --pretty
```

## 硬规则

- scope 文件缺失或为空时不得使用 `--no-scope` 绕过。
- 一次只处理一个目标。
- 不打印、不提交 Cookie、JWT、原始请求或响应正文。
- 遇到 `safeline_challenged`、`blocked`、`throttled` 或 `origin_error` 不连续重试。
- 结果以 JSON 的 `result` 为准；退出码 `0` 只代表 `ok: true`（`throttled` / `origin_error` 退出码也是 0）。
- 支持的是 SafeLine 计算挑战；不尝试图像、短信或语音验证码。
- 不要把这个仓库发布为公共 GitHub 仓库。

## 验证

```sh
npm test
./bin/open-safeline --version
./bin/open-safeline --help
```
