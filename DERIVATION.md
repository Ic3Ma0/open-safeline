# safeline-fetch

本项目由 `cffetch 0.6.1` 于 2026-12-12 独立拆分而来。

原始工具继续保留在原目录。本项目只保留 SafeLine（雷池）无浏览器通道以及它需要的 HTTP 请求解析工具，并移除：

- Cloudflare 浏览器与 CDP 逻辑
- WAF Payload 知识库
- 载荷变异器
- WAF 差分验证命令
- 运行期凭证、证据、浏览器 profile 和历史备份

CLI 新增失败关闭的 scope 检查。发布到 GitHub 前必须确认仓库可见性和项目安全边界；不要公开包含可直接复用挑战绕过能力的仓库。
