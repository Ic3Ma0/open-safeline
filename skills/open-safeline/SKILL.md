---
name: open-safeline
description: "仅当访问目标时已经遇到 SafeLine（雷池）挑战才使用：HTTP 468、页面含 SafeLineChallenge(...)、SafeLine AES-GCM 动态加密 HTML（raw_key/encrypted/tag/iv 标记），或需要 sl-challenge-jwt 才能继续时。先正常用 curl/fetch/浏览器访问，普通网页、普通 API、正常 200 响应不要调用本 skill，也不要在任务开始时对所有 URL 预先调用。只处理 SafeLine 计算挑战与加密 HTML 解密；不处理 Cloudflare、DataDome、CloudFront 等其它防护、规则层 WAF、图像/短信/语音验证码。open-safeline 是零依赖、无浏览器的 Node CLI，按授权 scope 发起请求并输出结构化 JSON。"
metadata:
  version: "0.3.0"
  date: "2026-12-18"
---

# open-safeline

Before any SafeLine (雷池) challenge / encrypted HTML task, run:

```bash
open-safeline --help
```

(or `./bin/open-safeline --help` inside the repo) and follow its output. It lists all
CLI flags and defaults. Run `open-safeline --version` to confirm the installed version.

## 触发条件（先判断，再调用——不要对每个网站都触发）

本 skill 是**按需触发**：只有当访问过程中**实际遇到 SafeLine** 时才调用，不要在任务开始时对所有目标预先调用，也不要因为它存在就拿它替代普通 HTTP 客户端或浏览器。

1. 先用普通 HTTP 客户端（curl / fetch / 代码）或浏览器访问目标。
2. 只有出现以下任一信号才触发本 skill：
   - HTTP `468`
   - 页面源码含 `SafeLineChallenge(...)`
   - 返回 SafeLine 动态加密 HTML（同时出现 `raw_key`、`encrypted` 的 `Uint8Array([...])` 和 `iv` 标记）
   - 响应设置 `sl-session` Cookie 且页面是挑战页或加密 HTML
   - 之前的 `sl-challenge-jwt` 失效，目标再次返回挑战
3. 以下情况**不要调用**：
   - 正常 `200` 页面/API、普通 `4xx`、非 SafeLine 的 `403` / `429`（Cloudflare、DataDome、CloudFront、自定义规则层拦截）——本工具不处理，会返回 `blocked` / `throttled`
   - 图像、短信、语音等交互式验证码——本工具只支持计算挑战，遇到交互式验证会返回 `safeline_challenged`
   - 普通网页抓取、表单填写、登录态浏览 → 用普通 HTTP 客户端或浏览器工具
   - 没有被 SafeLine 挡住的文件下载/接口调用
4. 同一任务里只对**真正被 SafeLine 挡住**的目标使用；一次只处理一个目标，不连续重试。

## Short version

- Authorized targets only. Scope is fail-closed: default `.open-safeline/scope.txt`; create it from `examples/scope.txt` and list only authorized domains (one per line, supports `example.com` and `*.example.com`). No scope file or an empty one refuses the request.
- `--no-scope` is only for explicitly authorized isolated experiments; never use it to bypass a missing/empty scope file without user approval.
- No browser, no npm dependencies, Node.js >= 22. One target per invocation; direct `--url` / `--request` only (no subcommands). Cookie and User-Agent go through `--header "Cookie: ..."` and `--header "User-Agent: ..."`.
- Typical agent call (metadata only, no response body in stdout):

  ```bash
  open-safeline --url https://target.example/ --no-body --pretty
  ```

  - Need the decrypted body: add `--out <file>` (file mode `0600`) instead of printing it.
  - Credentials: `--jar-out <file>` writes Cookie/JWT metadata with mode `0600`; never print, paste, commit, or send it.
  - Raw request replay: `--request <file> --no-body --pretty`.
- Result semantics (always read `result`, not only the exit code):
  - `passed`: got the business response (check `status`; not 401/403/429/5xx).
  - `safeline_challenged`: challenge not completed (missing config, interactive `input_type`, verify/JWT rejected). Record and stop.
  - `blocked`: HTTP 401/403 from the app or rule layer. Stop.
  - `throttled`: HTTP 429. Stop and honor `Retry-After`.
  - `origin_error`: HTTP 5xx from the origin. Record and stop.
  - `error`: network/request failure (exit 1) or usage/scope/parse error (exit 2); inspect `error` and `next_steps`.
  - Exit code is `0` when `result` is `passed`, `throttled`, or `origin_error`; `1` for `safeline_challenged` / `blocked` / request errors; `2` for usage or scope errors.
- Never print or commit cookies, `sl-challenge-jwt`, `sl-challenge-server`, JWT, raw requests, or response bodies (inline body is on by default unless `--no-body`; output files are credentials/evidence).
- Stop on `safeline_challenged`, `blocked`, `throttled`, or `origin_error`; do not retry in a loop.
- No interactive captcha support. No rule-layer WAF bypass, payload mutation, or `--insecure` except for explicitly authorized local experiments.

## References

- [Install / command not found](references/install.md) — CLI shim, Node.js requirement, scope setup, verification and tests.
- [Security and authorization](references/security.md) — scope policy, credential handling, output permissions, retry/stop rules.
- [SafeLine challenge and decryption](references/challenge.md) — detection, solve flow, all relevant options, result states and troubleshooting.
- Project docs in the repo: `AGENTS.md` (short contract), `SKILL-GUIDE.md` (full manual), `CLAUDE.md`, `README.md`, `README.zh-CN.md`, `SECURITY.md`.
