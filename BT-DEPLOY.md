# 用宝塔部署 LikeAdmin 数字人口播 MCP

这份步骤适用于 **Ubuntu 24.04 LTS、x86_64、宝塔 Linux 面板和 Nginx**。示例域名是 `mcp.example.com`，请替换成你自己的域名。用户通过 HTTPS 连接 MCP，使用各自的算力超市 API Key。数字人由算力超市生成，服务器负责字幕、剪辑、封面和文件下载。

## 1. 准备服务器和域名

| 项目 | 首批用户试用的建议 |
| --- | --- |
| 云服务器 | 4 vCPU、8 GB 内存、x86_64、Ubuntu 24.04 LTS |
| 磁盘 | 80–100 GB SSD，作品临时素材及缓存也占磁盘 |
| 网络 | 公网 IPv4，10 Mbps 左右公网出网起步，用户多时按下载流量增加 |
| 域名 | 自己域名下的独立子域名，例如 `mcp.example.com`，由宝塔申请 HTTPS 证书 |

这是少量用户制作短片的起步规格。当前版最多同时处理两个剪辑渲染，实际吞吐取决于视频时长和 CPU。经常同时出片可考虑 8 vCPU、16 GB 内存。这套流程可以使用纯 CPU 云服务器，数据库也无需单独购买。

已有域名可以直接添加一条 DNS **A 记录**，主机记录填 `mcp`，记录值填服务器公网 IPv4。用中国大陆云节点对外提供服务时，按云厂商流程确认 ICP 备案和接入条件。中国香港云节点可作为测试选项，选区前确认能连通 `api.likeadmin.cn` 和你的素材存储。 [域名和备案说明](https://www.alibabacloud.com/help/en/dns/icp-and-dns)

在云控制台安全组和服务器防火墙放行站点的 **TCP 80、443**。SSH 和宝塔管理端口限制到你的管理来源。业务进程用的 **8787 只监听服务器本机**，由 Nginx 转发。

## 2. 装宝塔并上传项目

1. 新服务器按宝塔官方步骤安装面板，已有宝塔可直接进入下一步。 [宝塔安装步骤](https://docs.bt.cn/getting-started/quick-installation-of-bt-panel)
2. 在宝塔的软件商店安装 **Nginx**。进入 **网站 → Node 项目 → Node 版本管理器**，装 **Node.js 22 LTS**，并设为命令行版本。新开一个终端后运行 `node -v` 和 `npm -v` 验证。 [宝塔 Node 版本与项目部署](https://docs.bt.cn/user-guide/site/nodejs/)
3. 在宝塔 **文件** 中把项目 ZIP 上传到 `/www/wwwroot` 并解压，确认 `/www/wwwroot/likeadmin-koubo/package.json` 存在。

## 3. 在宝塔终端安装剪辑依赖

下面的命令在服务器管理员终端执行。前两段安装系统软件和 Whisper。Node 依赖、Python 虚拟环境和浏览器文件归宝塔项目的运行用户 `www`。

```bash
sudo apt-get update
sudo apt-get install -y ffmpeg python3-venv git cmake build-essential curl fonts-noto-cjk

sudo git clone --depth 1 https://github.com/ggml-org/whisper.cpp.git /opt/koubo-whisper
sudo cmake -S /opt/koubo-whisper -B /opt/koubo-whisper/build -DCMAKE_BUILD_TYPE=Release
sudo cmake --build /opt/koubo-whisper/build --config Release -j 2
sudo bash /opt/koubo-whisper/models/download-ggml-model.sh base /opt/koubo-whisper/models
test -s /opt/koubo-whisper/models/ggml-base.bin
```

`base` 是支持中文的多语种模型。若已有可用的 `whisper-cli` 和模型，可以直接在第 4 步填它们的路径。 [whisper.cpp 安装和模型](https://github.com/ggml-org/whisper.cpp)

```bash
cd /www/wwwroot/likeadmin-koubo
sudo install -d -m 750 -o www -g www /www/koubo-data
sudo chown -R www:www /www/wwwroot/likeadmin-koubo

sudo -u www env "PATH=$PATH" HOME=/www/koubo-data npm ci
sudo -u www env "PATH=$PATH" HOME=/www/koubo-data npm ci --prefix skills/digital-human-koubo/templates/huazi-916
sudo -u www python3 -m venv .venv
sudo -u www env HOME=/www/koubo-data .venv/bin/python -m pip install numpy pillow playwright

sudo .venv/bin/python -m playwright install-deps chromium
sudo -u www env HOME=/www/koubo-data PLAYWRIGHT_BROWSERS_PATH=/www/wwwroot/likeadmin-koubo/.browsers \
  .venv/bin/python -m playwright install chromium
```

用下面的命令得到 Chromium 的绝对路径，把输出留给第 4 步使用。该浏览器同时用于 Remotion 渲染和封面生成。 [Playwright 浏览器安装](https://playwright.dev/python/docs/browsers) · [Remotion 浏览器路径配置](https://www.remotion.dev/docs/options/browser-executable)

```bash
sudo -u www env PLAYWRIGHT_BROWSERS_PATH=/www/wwwroot/likeadmin-koubo/.browsers \
  .venv/bin/python -c 'from playwright.sync_api import sync_playwright; p = sync_playwright().start(); print(p.chromium.executable_path); p.stop()'
```

如果终端提示找不到 `npm`，先在宝塔设好 Node 的命令行版本，再打开新的终端。系统依赖、模型和浏览器下载完成后再启动 Node 项目。

## 4. 配置服务器的 .env

在项目根目录新建 `.env`。替换示例域名、Chromium 路径和随机值。需要在服务器上生成一段随机值时运行：

```bash
node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))'
```

```dotenv
KOUBO_PUBLIC_URL=https://mcp.example.com
KOUBO_HOST=127.0.0.1
KOUBO_PORT=8787
KOUBO_HTTP_WORK_DIR=/www/koubo-data
KOUBO_ACCOUNT_NAMESPACE_KEY=粘贴刚生成的随机值
KOUBO_PYTHON=/www/wwwroot/likeadmin-koubo/.venv/bin/python
KOUBO_BIN_DIRS=/opt/koubo-whisper/build/bin
WHISPER_MODEL=/opt/koubo-whisper/models/ggml-base.bin
PLAYWRIGHT_BROWSERS_PATH=/www/wwwroot/likeadmin-koubo/.browsers
KOUBO_CHROME=粘贴上一步输出的浏览器路径
LIKEADMIN_MEDIA_ORIGINS=https://oss.gpu.likeadmin.cn
```

运行 `sudo chown www:www .env && sudo chmod 600 .env`。服务器使用固定的 `KOUBO_ACCOUNT_NAMESPACE_KEY` 来区分作品目录，后续升级保留该值和 `/www/koubo-data`。**每位用户的 LikeAdmin API Key 填在其 Agent 端**，服务端这份 `.env` 无需任何人的算力超市密钥。

用户的人物图片和音频需要服务可读的 HTTPS 链接。若使用你自己的对象存储，在 `LIKEADMIN_MEDIA_ORIGINS` 后追加其域名，多个域名用英文逗号分隔。例如 `https://oss.gpu.likeadmin.cn,https://media.example.com`。媒体域名带上 `https://`，无需添加路径。用签名链接时，确保任务处理期间链接有效。

## 5. 在宝塔启动并接入 HTTPS

打开 **网站 → Node 项目 → 添加项目 → 默认项目**，填写：

| 面板项 | 填写 |
| --- | --- |
| 项目名 | `likeadmin-koubo` |
| 项目目录 | `/www/wwwroot/likeadmin-koubo` |
| 启动项 | `mcp:http`，或选择自定义命令 `node src/http.mjs` |
| 项目端口 | `8787` |
| 运行用户 | `www` |
| Node 版本 | 已安装的 22 LTS |
| 绑定域名 | 你的 `mcp.example.com` |

保持单个 Node 进程，启用项目开机自启。保存后，在服务器终端确认下方命令返回 `ok`。 [宝塔 Node 项目设置](https://docs.bt.cn/user-guide/site/nodejs/)

```bash
curl -fsS http://127.0.0.1:8787/healthz
```

在项目设置中开启 **外网映射**，让 Nginx 把该域名的请求转给 `http://127.0.0.1:8787`。随后在其 **SSL** 设置申请 Let's Encrypt 证书，证书生效后开启强制 HTTPS。若你的面板用单独的「反向代理」项目管理域名，用这个方式建立同一个域名的代理即可。 [宝塔反向代理](https://docs.bt.cn/user-guide/site/reverse-proxy) · [宝塔 SSL 证书](https://docs.bt.cn/getting-started/deploy-ssl/)

检查反代保留 `Authorization` 请求头并关闭代理缓存。MCP 接口和成片下载共用该域名。下载地址含临时访问凭据，关闭该站点的访问日志，或配置日志只记录不含凭据的信息。公网端口只需 80 和 443，8787 继续保持回环监听。

## 6. 验收公网地址

在**自己电脑**上运行下面两条命令，替换为实际域名。

```bash
curl -fsS https://mcp.example.com/healthz
curl -sS -o /dev/null -w '%{http_code}\n' \
  -H 'Content-Type: application/json' \
  --data '{}' https://mcp.example.com/mcp
```

第一条应输出 `ok`。第二条故意不带密钥，应输出 `401`。浏览器通过 GET 打开 `/mcp` 可能显示 `405`，这是当前接口的正常响应。如果本机健康检查成功而公网得到 `502`，在宝塔检查外网映射的目标是否为 `127.0.0.1:8787`。如果 HTTPS 握手失败，先查 DNS、证书和 443 端口。

用户要填的 MCP 地址是 **`https://mcp.example.com/mcp`**。

## 7. 用户用自己的 LikeAdmin 账号连接 Agent

每位用户登录 [LikeAdmin 算力超市](https://api.likeadmin.cn/)，在左侧 **API 密钥** 创建或取得本人能调用图片数字人的 Key。Key 配置在自己的电脑上。服务端用来验证账号并调用图片数字人，费用从该账号扣除。

下面演示在 macOS、Linux 的 **同一个终端**中输入密钥并启动 Agent。执行第一行后粘贴 Key，按回车，输入不会显示。桌面客户端也需要在它能读取的环境中提供同一变量。Windows 用户可以在系统的用户环境变量中新增 `LIKEADMIN_API_KEY` 后重开终端或 Agent。

```bash
read -r -s LIKEADMIN_API_KEY
export LIKEADMIN_API_KEY
```

### Codex CLI

在有上述变量的终端注册 MCP 并启动 Codex。地址换成你实际部署的域名。

```bash
codex mcp add likeadmin-koubo --url https://mcp.example.com/mcp --bearer-token-env-var LIKEADMIN_API_KEY
codex
```

也可在 `~/.codex/config.toml` 写以下配置。 [Codex CLI 命令](https://learn.chatgpt.com/docs/developer-commands?surface=cli) · [Codex MCP 文档](https://learn.chatgpt.com/docs/extend/mcp)

```toml
[mcp_servers.likeadmin-koubo]
url = "https://mcp.example.com/mcp"
bearer_token_env_var = "LIKEADMIN_API_KEY"
```

### Claude Code

在要使用 Claude Code 的文件夹中创建 `.mcp.json`。已有文件就把服务器项合并到 `mcpServers`。保持配置里的环境变量原样。

```json
{
  "mcpServers": {
    "likeadmin-koubo": {
      "type": "http",
      "url": "https://mcp.example.com/mcp",
      "headers": {
        "Authorization": "Bearer ${LIKEADMIN_API_KEY}"
      }
    }
  }
}
```

在有上述变量的终端进入这个文件夹，运行 `claude`。按提示允许项目连接器后，用 `/mcp` 查看连接状态。 [Claude Code MCP 配置](https://code.claude.com/docs/en/mcp#environment-variable-expansion-in-mcpjson)

### 首次让 Agent 出片

先对 Agent 说「用 LikeAdmin MCP 免费查一下图片数字人的模式和每秒积分」。能列出模式和价格后，再给它人物图片及音频 HTTPS 链接。要用已有录音，指定音频驱动。要让数字人念新文案，给参考音色音频并指定文案驱动。可以这样发：

> 用我提供的照片和录音做一条竖屏口播，先报价，等我确认后生成。成片要有字幕和封面，最后给我下载链接。

用户无需在自己电脑安装剪辑依赖。成片和封面下载链接默认有效 30 分钟，过期可让 Agent 再查询一次渲染状态。

**Claude Code 是这里支持的 Claude 客户端。** Claude 网页端和 ChatGPT 网页端的个人账号授权需要另接 OAuth。 [Claude 远程连接器](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) · [ChatGPT 认证文档](https://developers.openai.com/plugins/build/auth)
