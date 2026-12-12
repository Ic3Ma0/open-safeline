# open-safeline 快速开始

## 1. 声明授权范围

```sh
mkdir -p .open-safeline
cp examples/scope.txt .open-safeline/scope.txt
```

编辑 `.open-safeline/scope.txt`，每行只保留一个已授权域名。没有 scope 时工具默认拒绝请求。

## 2. 发起请求

```sh
./bin/open-safeline --url https://target.example/ --pretty
```

## 3. 读取结果

- `result=passed`: 已取得业务响应。
- `result=safeline_challenged`: 雷池挑战未完成，停止并记录。
- `result=blocked`: 应用或规则层拒绝，不再连续重试。
- `result=throttled`: 已限流，按响应头退避。
- `result=error`: 检查 `error`，需要时加 `--verbose`。

## 4. 清理敏感文件

`.open-safeline/` 下可能有 Cookie/JWT 和正文。不要提交、打包或外发。
