# open-safeline 使用指南

## 适用场景

目标页面返回 HTTP 468，或页面含 `SafeLineChallenge(...)`，并需要完成 SafeLine 计算挑战或解密 HTML 动态加密响应。

## 不适用场景

- Cloudflare Turnstile 或 Managed Challenge
- WAF Payload 字典、变异或自动绕过搜索
- 图像、短信或语音验证码

## 调用

```sh
mkdir -p .open-safeline
cp examples/scope.txt .open-safeline/scope.txt
./bin/open-safeline --url https://target.example/ --pretty
```

## 结果

- `passed`: 已拿到业务响应。
- `safeline_challenged`: 挑战未完成，记录并停止。
- `blocked`: 应用或规则层拒绝。
- `throttled`: 限流，停止并按响应头退避。
- `error`: 检查参数、scope、网络和目标可达性。

只在已授权目标上使用。`.open-safeline/` 下可能有真实凭证，不得提交或外发。
