# open-safeline agent 使用约定

本文件是自动化 agent 的最短契约。只访问用户明确授权的目标。

## 边界

- 版本：0.2.0
- Node.js >= 22，无浏览器依赖，无 npm 第三方依赖
- 唯一功能域：SafeLine（雷池）468 挑战与 HTML 动态解密
- 不包含 Cloudflare、WAF Payload、知识库、载荷变异或差分验证
- 入口：`./bin/open-safeline`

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
- 遇到 `safeline_challenged`、`blocked` 或 `throttled` 不连续重试。
- 不尝试图像、短信或语音验证码。
- 不要把这个仓库发布为公共 GitHub 仓库。

## 验证

```sh
npm test
./bin/open-safeline version
./bin/open-safeline help
```
