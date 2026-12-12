# safeline-fetch

`safeline-fetch` 是 SafeLine（雷池）专用通道，从 `cffetch 0.6.1` 独立拆分而来。它不启动浏览器，不需要 Chrome，也不包含 Cloudflare 浏览器逻辑、WAF Payload 知识库、载荷变异或自动差分验证。

当前功能：

- 识别 HTTP `468` 和 `SafeLineChallenge(...)`
- 从页面读取挑战配置
- 请求 issue、执行 `calc.wasm`、完成 verify
- 携带 Cookie/JWT 重发业务请求
- 解密 SafeLine 的 HTML 动态加密响应

## 环境

- Node.js >= 22
- 无 npm 第三方依赖

项目已经设置 `private: true`，不会被 `npm publish` 发布。

## 快速开始

```sh
mkdir -p .safeline
cp examples/scope.txt .safeline/scope.txt
# 编辑 .safeline/scope.txt，只保留已获授权的域名

./bin/safeline-fetch --url https://target.example/ --pretty
```

scope 文件缺失或为空时，CLI 默认拒绝请求。`--no-scope` 只适用于明确隔离且已获授权的本地实验。

## 常用调用

```sh
# GET
./bin/safeline-fetch --url https://target.example/ --pretty

# POST
./bin/safeline-fetch \
  --url https://target.example/api \
  --method POST \
  --header 'Content-Type: application/json' \
  --body '{"ok":true}' \
  --pretty

# 重放原始 HTTP 请求
./bin/safeline-fetch --request request.txt --scheme https --pretty

# 另外保存解密后的正文、原始正文和 Cookie/JWT
./bin/safeline-fetch \
  --url https://target.example/ \
  --out .safeline/body.html \
  --raw-out .safeline/raw.html \
  --jar-out .safeline/cookies.json
```

## 命令

```text
safeline-fetch --url <url> [选项]
safeline-fetch run --url <url> [选项]
safeline-fetch run --request <raw文件> [选项]
safeline-fetch help
safeline-fetch version
```

一次只接受一个目标。完整参数运行 `./bin/safeline-fetch help`。

## 输出

stdout 输出单个 JSON。主要字段：

- `result`: `passed` / `safeline_challenged` / `blocked` / `throttled` / `origin_error` / `error`
- `status`、`final_url`、`body_len`、`raw_body_len`
- `safeline`: 检测标记、客户端 ID、页面等级、请求等级、策略、Cookie 元信息
- `decrypted`: 是否应用 HTML 解密、算法和长度
- `notes`、`duration_ms`
- 可选的 `body` 或写文件路径

JWT 和 Cookie 值不会写进 JSON 元信息。`--jar-out` 会产生真实凭据文件，权限为 `0600`。

## 目录

```text
bin/safeline-fetch       命令入口
safeline.mjs             参数解析、scope、输出
lib/safeline.mjs         检测、Cookie jar、挑战求解、HTML 解密与高层流程
lib/request.mjs          URL 与原始 HTTP 请求解析
test/                    Node.js 内置测试
examples/                scope 与 agent 调用示例
```

## 安全边界

- 只在用户拥有或已获得明确授权的目标上使用。
- `.safeline/` 默认被 Git 忽略。
- 不提交 Cookie、JWT、原始请求、响应正文或浏览器数据。
- 不要把该仓库发布为公共 GitHub 仓库。
