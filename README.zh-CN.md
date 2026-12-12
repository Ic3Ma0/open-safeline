<div align="center">

<img src="./assets/banner.svg" width="100%" alt="Open SafeLine 项目横幅">

<h1>Open SafeLine</h1>

**无需浏览器，处理 SafeLine 挑战。**

[English](README.md) · **简体中文**

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22-339933?logo=node.js&logoColor=white)
![依赖](https://img.shields.io/badge/dependencies-0-brightgreen)
![测试](https://img.shields.io/badge/tests-7%20passing-brightgreen)
![浏览器](https://img.shields.io/badge/browser-not%20required-2dd4bf)
![范围](https://img.shields.io/badge/scope-fail--closed-blue)

</div>

> **只访问已授权目标。** Open SafeLine 会发送真实网络请求并处理挑战。发布、分发或对外提供服务前，应确认使用范围和合规边界。

## 功能

Open SafeLine 是一个专注于 SafeLine（雷池）的轻量 CLI，不启动浏览器。

- 识别 HTTP `468` 和 `SafeLineChallenge(...)`
- 从内联或同源脚本读取挑战配置
- 请求 issue、执行 `calc.wasm` 并完成 verify
- 保存 JWT Cookie 后重新发送业务请求
- 识别并解密 SafeLine AES-GCM 动态加密 HTML
- 输出单个结构化 JSON，适合 Agent 和自动化程序

## 工作流程

```mermaid
flowchart LR
  A[目标请求] --> B[Scope 检查]
  B --> C[识别 468 或加密 HTML]
  C --> D[解析挑战配置]
  D --> E[Issue + calc.wasm + Verify]
  E --> F[写入 JWT Cookie]
  F --> G[重发业务请求]
  G --> H[可选 AES-GCM 解密]
  H --> I[输出 JSON]
```

## 快速开始

```bash
git clone https://github.com/Ic3Ma0/open-safeline.git
cd open-safeline

mkdir -p .open-safeline
cp examples/scope.txt .open-safeline/scope.txt
# 只填写已获授权的域名

./bin/open-safeline --url https://target.example/ --pretty
```

## 常用调用

```bash
# GET
./bin/open-safeline --url https://target.example/ --pretty

# JSON POST
./bin/open-safeline \
  --url https://target.example/api \
  --method POST \
  --header 'content-type: application/json' \
  --body '{"ok":true}' \
  --pretty

# 重放原始 HTTP 请求
./bin/open-safeline --request request.txt --scheme https --pretty

# 分别保存解密正文、原始正文和凭据
./bin/open-safeline \
  --url https://target.example/ \
  --out .open-safeline/body.html \
  --raw-out .open-safeline/raw.html \
  --jar-out .open-safeline/cookies.json
```

## 输出

```json
{
  "tool": "open-safeline",
  "result": "passed",
  "ok": true,
  "status": 200,
  "safeline": {
    "detected": true,
    "solved": true,
    "page_level": 2,
    "request_level": 1
  },
  "decrypted": {
    "applied": true,
    "algo": "aes-256-gcm"
  }
}
```

JWT 和 Cookie 值不会出现在元信息中。`--jar-out` 会生成权限为 `0600` 的真实凭据文件。

## 项目结构

```text
open-safeline/
├── bin/open-safeline    可执行入口
├── open-safeline.mjs    CLI、scope 策略与输出
├── lib/
│   ├── safeline.mjs     检测、WASM 验证、Cookie jar 与解密
│   └── request.mjs      URL 与原始 HTTP 请求解析
├── examples/
├── test/
└── SECURITY.md
```

## 为什么不需要浏览器

SafeLine 支持的计算挑战可以通过 HTTP 请求和本地 WebAssembly 完成。去掉 Chrome 和 Selenium 后，项目更适合运行在 CI、服务器和 Agent 沙箱中。

## 安全边界

- `.open-safeline/` 已被 Git 忽略。
- 默认 scope 文件为 `.open-safeline/scope.txt`，缺失时拒绝请求。
- 一次调用只处理一个目标。
- 默认启用 TLS 证书校验。
- 凭据输出文件权限为 `0600`。

真实目标使用前请先阅读 [SECURITY.md](./SECURITY.md)。

## 开发与验证

```bash
npm test
node --check open-safeline.mjs
./bin/open-safeline version
```

<div align="center">

**面向 SafeLine 自动化的轻量专用通道。**

</div>
