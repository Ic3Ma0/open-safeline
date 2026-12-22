# SafeLine 挑战与解密说明

## 适用信号

- HTTP `468`
- 页面源码含 `SafeLineChallenge(...)`
- 动态加密 HTML：同时出现 `raw_key`、`encrypted` 的 `Uint8Array([...])`、`tag`、`iv` 标记（AES-128-GCM 或 AES-256-GCM）
- 响应设置 `sl-session` Cookie 且页面是挑战页或加密 HTML

非 SafeLine 防护、普通 200/4xx、交互式验证码不要调用。

## 自动流程

1. 对目标发起请求，按 scope 检查主机。
2. 若响应不是挑战，仅在 HTML 且命中加密标记时自动解密，然后返回业务响应。
3. 若是挑战：从内联脚本或同源外链脚本解析 `client_id`、`host`、`local`、`level`。
4. 按配置请求 issue、下载并执行 `calc.wasm`、提交 verify，拿到 JWT 写入 Cookie（默认名 `sl-challenge-jwt`；`local` 模式另写 `sl-challenge-server=local`）。
5. 等待 `--wait` 毫秒（默认 1000），携带 Cookie 按请求的方法/头/体重发目标请求。
6. 若最终 HTML 仍命中加密标记，自动解密并返回。

单次运行只执行一轮，不循环重试。

## 常用调用

```sh
# Agent 默认：只输出元信息，不内联响应正文
open-safeline --url https://target.example/ --no-body --pretty

# 需要解密后的正文：写入 0600 文件
open-safeline --url https://target.example/ --no-body --out .open-safeline/body.html --pretty

# POST
open-safeline --url https://target.example/api --method POST \
  --header 'content-type: application/json' --body '{"ok":true}' --no-body --pretty

# 原始 HTTP 请求重放（需含请求行与 Host；无 scheme 时 Host :80 默认 http）
open-safeline --request request.txt --no-body --pretty

# 保存解密正文、原始正文和凭据（均为 0600）
open-safeline --url https://target.example/ --no-body \
  --out .open-safeline/body.html --raw-out .open-safeline/raw.html \
  --jar-out .open-safeline/cookies.json --pretty
```

## 常用选项

- 请求：`--url`（或唯一位置参数）、`--request`、`--method`、`--header "K: V"`（可重复）、`--body`、`--body-file`；Cookie / User-Agent 通过 `--header "Cookie: ..."` / `--header "User-Agent: ..."` 传入
- SafeLine：`--challenge-base <url>`、`--level <n>`、`--local` / `--remote`、`--no-decrypt`、`--wait <毫秒>`（默认 1000）
- 网络：`--timeout <秒>`（默认 30）、`--max-redirects <n>`（默认 5）、`--max-body <字节>`（默认 4194304）、`--insecure`（仅授权本地实验）
- 输出：`--out`、`--raw-out`、`--jar-out`、`--no-body`、`--pretty`、`--verbose`
- scope：`--scope <file>`、`--no-scope`（仅明确授权的隔离实验）

`--url` 无 scheme 默认 `https`（需要 http 请写完整 URL）；原始请求也可在请求行使用绝对 URL。完整列表与默认值以 `open-safeline --help` 为准。`--local` / `--remote` 互斥；`--request` 不能与 `--url` / 位置参数同用；`--level` 和 `--wait` 需要整数。

## 结果与退出码

退出码 `0` 只表示 `ok: true`，不等于一定成功拿到业务响应；Agent 必须读取 JSON 的 `result`。

| `result` | `ok` | 退出码 | 含义与动作 |
| --- | --- | --- | --- |
| `passed` | true | 0 | 已拿到业务响应；检查 `status`（非 401/403/429/5xx） |
| `safeline_challenged` | false | 1 | 挑战未完成：缺配置、交互式 `input_type`、verify/JWT 被拒等；记录并停止 |
| `blocked` | false | 1 | 应用或规则层返回 401/403；停止，不重试 |
| `throttled` | true | 0 | 返回 429；停止并按 `Retry-After` 退避 |
| `origin_error` | true | 0 | 源站返回 5xx；记录并停止 |
| `error` | false | 1 或 2 | 网络/请求失败（1）或参数、环境、scope 错误（2）；看 `error` / `next_steps` |

`safeline_challenged` 也可能在最终重发后仍命中挑战页时出现，`notes` 会说明原因。响应可能包含 `body`（默认内联，最多 65536 字符）与 `body_truncated`；完整正文用 `--out`。`--jar-out` 含真实 Cookie/JWT，禁止打印或提交。

## 排查

- **scope 拒绝**：创建 `.open-safeline/scope.txt`，只写已授权域名；不要用 `--no-scope` 绕过。
- **`safeline_challenged`**：先看 `error` 与 `notes`。交互式验证不在支持范围；配置缺失或 JWT 被拒时停止，不连续重试。
- **最终响应仍是挑战页**：可能 JWT 过期、站点要求更高等级或触发限流；不要循环重试。
- **解密失败**：检查 `notes`；可用 `--no-decrypt` 保留原始响应，再分析加密标记是否完整。
- **跨域挑战端点**：只有同源挑战端点才会带目标 Cookie，这是有意限制，不要绕过。
- **命令行为排查**：加 `--verbose` 查看 stderr 阶段日志，但不要把含凭据或响应内容的日志外发。
