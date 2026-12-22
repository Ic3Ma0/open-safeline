# open-safeline 快速开始

## 1. 声明授权范围

```sh
mkdir -p .open-safeline
cp examples/scope.txt .open-safeline/scope.txt
```

编辑 `.open-safeline/scope.txt`，每行只保留一个已授权域名。没有 scope 时工具默认拒绝请求。

## 2. 发起请求

先用普通 HTTP 客户端访问；只在遇到 HTTP 468、`SafeLineChallenge(...)` 或 SafeLine 加密 HTML 时调用本工具。Agent 推荐加 `--no-body`，避免把响应正文打到 stdout：

```sh
./bin/open-safeline --url https://target.example/ --no-body --pretty
```

需要正文时用 `--out .open-safeline/body.html`（文件权限 0600）。

## 3. 读取结果

以 JSON 的 `result` 为准，不要只看退出码：

- `result=passed`: 已取得业务响应。
- `result=safeline_challenged`: 雷池挑战未完成，停止并记录。
- `result=blocked`: 应用或规则层返回 401/403，不再连续重试。
- `result=throttled`: 返回 429，已限流，按响应头退避。
- `result=origin_error`: 源站返回 5xx，记录并停止。
- `result=error`: 检查 `error`，需要时加 `--verbose`。

（`throttled` 和 `origin_error` 的退出码也是 0，必须看 `result`。）

## 4. 清理敏感文件

`.open-safeline/` 下可能有 Cookie/JWT 和正文。不要提交、打包或外发。
