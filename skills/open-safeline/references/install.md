# 安装 / 命令不可用

`open-safeline` 是仓库里的 Node CLI（零 npm 依赖、无需浏览器），skill 本身只做入口。

## 安装 CLI 与 skill（幂等）

在仓库根目录执行：

```sh
sh scripts/install-agent-skill.sh
```

它会：

- 把 `bin/open-safeline` 软链到 `~/.local/bin/open-safeline`（该目录已在 PATH 中）；
- 把 `skills/open-safeline` 软链到 `~/.agents/skills/open-safeline`、`~/.claude/skills/open-safeline`、`~/.codex/skills/open-safeline`。

之后新开终端即可用 `open-safeline`；无需安装也可以直接 `./bin/open-safeline ...`。通过软链调用时入口会解析真实路径。

## 前置条件

- Node.js >= 22：`node --version`
- 不需要浏览器、Playwright 或 `npm install`
- 首次向真实目标发请求前，必须创建授权 scope：

```sh
mkdir -p .open-safeline
cp examples/scope.txt .open-safeline/scope.txt
# 编辑 .open-safeline/scope.txt，每行只写一个已授权域名
```

安装脚本不会创建 scope 文件；缺失或为空时 CLI 会以退出码 2 拒绝请求。

## 确认

```sh
open-safeline --version
open-safeline --help
```

`--version` 输出 JSON 版本（当前 `0.3.0`）；`--help` 列出全部参数与退出码。`run` / `help` / `version` 子命令已移除，分别改用直接传 `--url` / `--request`、`--help`、`--version`。

## 验证与开发

```sh
npm test
node --check open-safeline.mjs
./bin/open-safeline --version
```

## Linux（Kali / Debian / Ubuntu）

```sh
node --version    # 需要 >= 22
```

发行版自带的 `nodejs` 版本可能低于 22，请按 Node.js 官方或发行版文档安装 Node.js >= 22 后再运行 CLI。

## 其它

- `.open-safeline/` 已在 `.gitignore` 中，里面可能有 Cookie/JWT、解密正文或原始响应；不要提交、打包或外发。
- 默认 scope 文件路径为 `.open-safeline/scope.txt`，可用 `--scope <file>` 指定其它路径。
