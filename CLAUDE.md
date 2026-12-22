# CLAUDE.md

本仓库给自动化 agent 的规则以 [AGENTS.md](AGENTS.md) 为准；CLI 全部参数运行 `./bin/open-safeline --help`（或 `open-safeline --help`）查看，完整说明见 [SKILL-GUIDE.md](SKILL-GUIDE.md)。

- 命令面：直接传 `--url <url>` 或 `--request <raw文件>` 处理单个目标；元操作为 `--help` / `--version`（`run` / `help` / `version` 子命令已移除）。Cookie / UA 用 `--header` 传入。无浏览器、零 npm 依赖，Node.js >= 22。
- 入口 skill：[skills/open-safeline/SKILL.md](skills/open-safeline/SKILL.md)（安装 CLI 软链与 agent 技能目录软链：`sh scripts/install-agent-skill.sh`）。
- 最短闭环：创建 `.open-safeline/scope.txt`（只写已授权域名）→ `./bin/open-safeline --url <url> --no-body --pretty`。
- **触发时机**：先用普通 HTTP/浏览器访问；**只有实际遇到 SafeLine 挑战**（HTTP 468 / `SafeLineChallenge(...)` / 动态加密 HTML `raw_key`+`encrypted`+`iv` / 需要 `sl-challenge-jwt`）才用 open-safeline。普通网站、普通 API、Cloudflare/DataDome/CloudFront 等非 SafeLine 防护不要调用，也不要在任务开始时对所有 URL 预先调用。
- 安全：只访问授权目标；scope 缺失或为空时拒绝请求，不得用 `--no-scope` 绕过；不打印/提交 Cookie、JWT、`sl-challenge-jwt`、原始请求或响应正文；`--out` / `--raw-out` / `--jar-out` 为 0600；遇到 `safeline_challenged` / `blocked` / `throttled` / `origin_error` 不连续重试；不处理交互式验证码；`--insecure` 仅限明确授权的本地实验。
- 结果判断：读 JSON 的 `result`，不要只看退出码（`throttled` / `origin_error` 的退出码也是 0）。
- 验证：`npm test`。
