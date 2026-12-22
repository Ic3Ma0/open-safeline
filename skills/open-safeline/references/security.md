# 安全与授权边界

## 授权

- 只访问用户明确授权的目标。工具默认按 scope 文件拒绝不在允许列表内的主机。
- scope 文件默认 `.open-safeline/scope.txt`；缺失或为空时拒绝请求（fail-closed）。
- `--no-scope` 只适用于隔离夹具或明确授权且可人工监督的实验；不得用它绕过缺失/空的 scope 或访问未授权目标。
- 这是受控测试/自动化工具，不是公共代理服务：不要对未授权站点运行，不要把 CLI 暴露给外部。

## 凭据与敏感数据

- Cookie、`sl-session`、`sl-challenge-jwt`、`sl-challenge-server`、JWT 都等同凭据，不要打印、提交或外发；Cookie 和自定义 User-Agent 统一通过 `--header` 传入，不要写进仓库文件。
- 不要打印、提交或外发：Cookie/JWT、`--jar-out` / `--out` / `--raw-out` 文件、原始请求、原始响应正文、日志中的响应片段。
- stdout 默认内联响应正文（最多 65536 字符，超出时 `body_truncated: true`）；Agent 调用建议加 `--no-body`，需要正文时用 `--out <file>` 写入文件。
- `--out`、`--raw-out`、`--jar-out` 创建的文件权限为 `0600`（`--jar-out` 含真实 Cookie/JWT）；`.open-safeline/` 已在 `.gitignore` 中。
- 不要把本仓库发布为公共 GitHub 仓库；分发或公开前先确认仓库可见性、授权清单和合规边界。
- 发现凭证泄露时应立即轮换并删除历史记录。

## 行为规则

- 一次调用只处理一个目标，不提供多目标批处理。
- 遇到 `safeline_challenged`、`blocked`、`throttled` 或 `origin_error` 不连续重试；`throttled` 按 `Retry-After` 退避。
- 单次运行只执行一轮挑战求解；不循环重试，也不做载荷变异或自动绕过搜索。
- 只支持 SafeLine 计算挑战与 AES-GCM 动态 HTML 解密；遇到交互式验证（`slide`/`captcha`/`image`/`sms`/`voice`/`click`）会拒绝并返回 `safeline_challenged`。
- 不处理 Cloudflare、DataDome、CloudFront 等其它防护，不做规则层 WAF 绕过。
- 默认启用 TLS 证书校验；`--insecure` 仅限明确授权的本地实验。
- 远端挑战域名不会收到目标站点 Cookie；只有挑战端点与目标同源时才携带目标 Cookie。

## 日志

- `--verbose` 只在 stderr 输出阶段信息（目标、挑战端点、issue/verify 进度、JWT 长度等）。
- 错误信息可能截取远端返回片段；不要把含凭据或响应内容的终端输出粘进 issue、聊天或仓库。
- 不要把 `--jar-out` 内容、`--out`/`--raw-out` 正文或完整 JSON 输出（未加 `--no-body` 时含正文）整段转发。
