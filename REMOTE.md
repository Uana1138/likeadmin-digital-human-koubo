# 远程 MCP 接入

团队可以把 LikeAdmin 口播部署为一个 HTTPS MCP 服务。每位使用者带自己的 LikeAdmin API Key，积分从各自账号扣，作品按 Key 隔离。字幕、剪辑、封面和文件交付在部署机器上完成。

远程入口适合制作**基础竖屏口播**。准备部署机器能访问的照片和录音 HTTPS 链接。需要在电脑上直接选图、克隆音色或使用完整的五种剪辑风格时，参见 [本机安装与创作流程](README.md#快速安装)。

## 连接 Agent

请向管理员拿到实际的 HTTPS MCP 地址。下面的 `https://mcp.example.com/mcp` 是示例，需要换成你的地址。先在启动 Agent 的环境中设置 `LIKEADMIN_API_KEY`。macOS 或 Linux 可以在同一个终端执行下面两行，第一行执行后粘贴 Key 并回车，粘贴内容不会显示。

```bash
read -r -s LIKEADMIN_API_KEY
export LIKEADMIN_API_KEY
```

Windows 可在「编辑账户的环境变量」中设置 `LIKEADMIN_API_KEY`，再重开终端。

### Codex CLI

在同一个终端输入以下命令。 [Codex MCP 配置](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)

```bash
codex mcp add likeadmin-koubo-remote --url https://mcp.example.com/mcp --bearer-token-env-var LIKEADMIN_API_KEY
codex
```

### Claude Code

在要打开的项目目录创建 `.mcp.json`。已有文件时，把下面的服务项合并到 `mcpServers`。保留 Key 的变量写法，然后从同一终端运行 `claude`，按提示允许项目连接。在会话输入 `/mcp` 可以查看连接。 [Claude Code MCP 配置](https://code.claude.com/docs/en/mcp#environment-variable-expansion-in-mcpjson)

```json
{
  "mcpServers": {
    "likeadmin-koubo-remote": {
      "type": "http",
      "url": "https://mcp.example.com/mcp",
      "headers": {
        "Authorization": "Bearer ${LIKEADMIN_API_KEY}"
      }
    }
  }
}
```

## 做第一条远程口播

1. 先让 Agent 查一次口播模式和单价，确认连接能用。
2. 给它人像和录音的 HTTPS 链接。可以说「请用 LikeAdmin 远程 MCP 做一条带字幕和封面的竖屏口播。先报积分，我确认后试拍一段。试拍通过后发成片和封面下载链接。」
3. 播放试拍、核对后再确认继续。成片和封面下载链接有效 30 分钟。过期或服务重启后，请 Agent 再查一次渲染状态。

## 自托管

1. 在主机安装 Node.js 和剪辑依赖。 [宝塔与 Nginx 部署步骤](BT-DEPLOY.md)
2. 设置 `KOUBO_PUBLIC_URL` 为 HTTPS 域名，`KOUBO_HTTP_WORK_DIR` 为持久化作品目录。设置固定、独立的 `KOUBO_ACCOUNT_NAMESPACE_KEY` 以隔离不同 Key 的项目，升级时保留这个值。
3. 在 `LIKEADMIN_MEDIA_ORIGINS` 中列出可读取的照片、录音和 LikeAdmin 结果来源。用 `npm run mcp:http` 启动进程，默认监听 `127.0.0.1:8787`。
4. HTTPS 反向代理转发 `/mcp`、`/files/` 和 `/healthz`，给 `/mcp` 保留 `Authorization` 请求头。请让代理日志避开请求头和完整下载链接。
5. 访问 `https://mcp.example.com/healthz`。收到 `ok` 后，再用自己的 Key 在 Agent 里做一次免费查价。

用户仅向可信的 MCP 服务提供个人 Key。服务端使用用户传来的 Key 调用 LikeAdmin。Codex CLI 和 Claude Code 使用文档中的 HTTP Bearer 配置，网页端账号授权需额外接入。 [Codex MCP 文档](https://learn.chatgpt.com/docs/extend/mcp?surface=cli) · [Claude 远程连接器说明](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
