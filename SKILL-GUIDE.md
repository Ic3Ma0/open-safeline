# open-safeline 使用指南

## 适用场景

先正常访问目标；只有实际遇到以下任一信号才使用本工具：

- HTTP `468`
- 页面源码含 `SafeLineChallenge(...)`
- SafeLine 动态加密 HTML（`raw_key`、`encrypted` 的 `Uint8Array([...])`、`iv` 标记）
- 响应设置 `sl-session` Cookie 且页面是挑战页或加密 HTML
- 之前的 `sl-challenge-jwt` 失效，目标再次返回挑战

## 不适用场景

- 普通 200 页面/API 或非 SafeLine 防护（Cloudflare Turnstile / Managed Challenge、DataDome、CloudFront）
- 图像、短信、语音等交互式验证码（本工具只支持计算挑战）
- WAF Payload 字典、变异或自动绕过搜索

## 调用

```sh
mkdir -p .open-safeline
cp examples/scope.txt .open-safeline/scope.txt
# 只写已授权域名

# 推荐 Agent 调用：不内联响应正文
./bin/open-safeline --url https://target.example/ --no-body --pretty
```

常用选项：

- 请求：`--url <url>`、`--request <raw文件>`、`--method <m>`、`--header "K: V"`、`--body`、`--body-file`；Cookie / User-Agent 也用 `--header` 传入
- SafeLine：`--challenge-base <url>`、`--level <n>`、`--local` / `--remote`、`--no-decrypt`、`--wait <毫秒>`
- 网络与输出：`--timeout <秒>`、`--max-redirects <n>`、`--max-body <字节>`、`--out`、`--raw-out`、`--jar-out`、`--no-body`、`--pretty`、`--verbose`
- scope：`--scope <file>`（默认 `.open-safeline/scope.txt`）、`--no-scope`（仅明确授权的隔离实验）

`--url` 无 scheme 默认 `https`；需要 http 请写完整 URL。原始请求无 scheme 时，Host 以 `:80` 结尾默认 http，其余默认 https（也可在请求行使用绝对 URL）。

完整参数与默认值运行 `./bin/open-safeline --help` 查看；场景化说明见 `skills/open-safeline/references/challenge.md`。

## 结果与退出码

读取 JSON 的 `result`，不要只看退出码。

- `passed`: 已拿到业务响应（检查 `status`，非 401/403/429/5xx）；`ok: true`，退出码 0。
- `safeline_challenged`: 挑战未完成（缺配置、交互式 `input_type`、verify/JWT 被拒等），停止并记录；`ok: false`，退出码 1。
- `blocked`: HTTP 401/403，应用或规则层拒绝；停止，不再重试；`ok: false`，退出码 1。
- `throttled`: HTTP 429，已限流；停止并按 `Retry-After` 退避；`ok: true`，退出码 0。
- `origin_error`: HTTP 5xx 源站错误；记录并停止；`ok: true`，退出码 0。
- `error`: 网络/请求失败（退出码 1）或参数、环境、scope 错误（退出码 2）；检查 `error` / `next_steps`。

只在已授权目标上使用。`.open-safeline/` 下可能有真实凭证，不得提交或外发。
