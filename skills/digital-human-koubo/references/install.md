# 安装与连接

先完整解压 LikeAdmin 口播发布包。macOS 双击 `安装.command`，Windows 双击 `安装.cmd`，Linux 在解压目录运行 `sh ./install.sh`。向导会让用户选 Agent 和输入自己的 LikeAdmin Key，然后补齐本机工具并注册 MCP。下面是终端用户可选的单独安装命令。

| Agent | 安装命令 | 新会话入口 |
| --- | --- | --- |
| Codex | `node scripts/install-codex.mjs` | `$likeadmin-koubo` |
| Claude Code | `node scripts/install-claude.mjs` | `/likeadmin-koubo` |

安装需要 Node.js 22+、npm 和对应的 Agent CLI。用户从算力超市「API 密钥」页获取自己的 LikeAdmin Key，在终端提示时粘贴。安装后开启新会话，用 `likeadmin_assets` 查询连接和积分。项目级安装可在安装命令后加 `--project <目录>`。 [LikeAdmin 控制台](https://api.likeadmin.cn/)

## 本机剪辑

先准备 FFmpeg、ffprobe、Python 3.10+ 和 Whisper.cpp 1.8.2+ 的 `whisper-cli`。各系统的步骤见 [项目 README](../../../README.md#手动配置普通口播依赖)。

```sh
node scripts/setup-media.mjs --auto
node scripts/setup-media.mjs --check
```

初始化会配置 Python 环境、Chromium 和多语种 Whisper 模型。快捷安装脚本准备 Remotion 依赖。需要读已有本机工具时，可以用 `.env.example` 中的选项指定路径。
