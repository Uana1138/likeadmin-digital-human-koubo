<h1 align="center">LikeAdmin 数字人口播</h1>

<p align="center"><strong>选一张照片，给一段原稿或一个主题，在 Agent 里做成带字幕和封面的口播。</strong><br>用自己的 LikeAdmin API Key 生成配音和数字人，字幕、剪辑与封面在本机完成。</p>

<p align="center">
  <a href="https://uana1138.github.io/likeadmin-digital-human-koubo/"><strong>打开 Agent 安装页</strong></a> ·
  <a href="#agent-install">复制安装指令</a> ·
  <a href="#检查更新">检查更新</a> ·
  <a href="https://github.com/Uana1138/likeadmin-digital-human-koubo/releases/latest">下载 ZIP</a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT 许可证" src="https://img.shields.io/badge/License-MIT-444444"></a>
  <a href="skills/digital-human-koubo/SKILL.md"><img alt="口播 Agent Skill" src="https://img.shields.io/badge/Agent%20Skill-SKILL.md-d97624"></a>
  <a href="https://api.likeadmin.cn/"><img alt="LikeAdmin API" src="https://img.shields.io/badge/Avatar-LikeAdmin%20API-168061"></a>
  <a href="#创作流程"><img alt="本机 Remotion 剪辑" src="https://img.shields.io/badge/Local%20Edit-Remotion-2877be"></a>
</p>

[成片演示](#演示) · [快速安装](#快速安装) · [创作流程](#创作流程) · [远程 MCP](REMOTE.md)

**v0.10.3** 增加音色克隆、已有音色复用和试听选择。先试听同一句台词，再选声音做试拍。 [查看新版安装包与发布说明](https://github.com/Uana1138/likeadmin-digital-human-koubo/releases/tag/v0.10.3)

![LikeAdmin 数字人口播的两位模板主播，林青与 Alex 在工作室同框](skills/digital-human-koubo/assets/examples/template-hosts.png)

> 「双语接力」实测约 8.4 秒。女主播林青中文开场，男主播 Alex 英语接棒。每段分别配音和生成，由本机剪成双行字幕成片并加入开头封面。首次生成实扣 **26.70 LikeAdmin 积分**，这是该条样片的历史账单。

## 演示

| 双主播双语接力 | 快节奏花字口播 | 分步骤教程 |
| --- | --- | --- |
| [<img src="skills/digital-human-koubo/assets/examples/bilingual-preview.gif" width="280" alt="林青和 Alex 的双语成片动图">](skills/digital-human-koubo/assets/examples/bilingual-demo.jpg) | [<img src="skills/digital-human-koubo/assets/styles/B_huazi_koubo.jpg" width="140" alt="Alex 的竖屏花字样式预览">](skills/digital-human-koubo/assets/styles/B_huazi_koubo.jpg) | [<img src="skills/digital-human-koubo/assets/examples/tutorial-preview.jpg" width="280" alt="林青在分步骤教程测试里的主播小窗">](skills/digital-human-koubo/assets/examples/tutorial-preview.jpg) |
| E 风格 · 16:9 · 真实双语成片。点击动图看封面和接棒抽帧。 | B 风格 · 9:16 · 模板预览。展示竖屏构图和重点花字。 | D 风格 · 16:9 · 复用已有片段拼成 32 段，验证约 2 分 07 秒长片的步骤排版、字幕和同步。 |

## 能做什么

| 你想做 | 能做成什么 |
| --- | --- |
| **普通短视频口播** | 用一张照片讲解产品、观点或故事。B 风格适合竖屏和重点花字 |
| **产品发布解读** | 讲新品卖点、参数和使用场景。C 风格可放产品截图或演示 |
| **分步骤教程** | 把操作拆成几步，搭配步骤提示、截图或录屏和主播小窗。选 D |
| **财经科技解说** | 用主播讲数据、图表和行业要点，画面可配资料和空镜。选 A |
| **双主播或双语接力** | 给每位主播分配照片、音色和台词。E 风格支持主播切换和中外文双行字幕 |

需要更多素材时，还可以按次报价生成角色四视图、场景图，或加入自己的截图、录屏和包装卡片。

文案可以**贴原稿逐字读**、请 Agent **润色已有稿件**，也可以**只给主题让它策划**。画幅单独选 `9:16`、`16:9` 或 `3:4`，支持多选。时长可以留空，按定稿的自然朗读时长走。

## 快速安装

<a name="agent-install"></a>

### 让 Agent 协助安装

使用 Codex 或 Claude Desktop 时，点安装页上的客户端按钮，确认打开后发送预填的指令。使用 Claude Code 命令行、OpenClaw 或 WorkBuddy 时，可以直接复制下面的指令。 [打开 Agent 安装页](https://uana1138.github.io/likeadmin-digital-human-koubo/)

```text
请在这台电脑上为我当前使用的 Agent 配置 LikeAdmin 数字人口播。按 README 的「让 Agent 协助安装」步骤，先检查已有 Skill 和 MCP，缺少时从 GitHub Releases 下载正式版并安装。API Key 只在本机向导或终端输入。安装后重新加载 Skill 和 MCP，并查询 LikeAdmin 余额和口播模式来验证连接。验证成功后给我一条入门提示词，先别生成视频。
项目：https://github.com/Uana1138/likeadmin-digital-human-koubo
```

1. **先检查当前客户端。** 查看是否已有 `likeadmin-koubo` Skill 和 `likeadmin-koubo-local` MCP，并尝试查询余额。已连通就直接给出用法。已有配置但无法连接时，先报告具体问题。
2. **按需下载安装。** 从 GitHub Releases 下载正式发布的 `likeadmin-koubo-v*.zip` 附件并完整解压。有保存的 Key 时，命令行安装会读取本机配置。需要填 Key 或当前 Agent 无权执行本机命令时，引导用户运行本机安装向导。 [下载正式发布包](https://github.com/Uana1138/likeadmin-digital-human-koubo/releases/latest)
3. **验证后开始。** 重开客户端或新会话，确认能调用 Skill 和 `likeadmin_assets` 查询余额与口播模式。WorkBuddy 先按向导输出添加连接器和导入技能，见 [更多接入方式](#其他-agent可选)。查询成功后，给出该客户端的试用提示词。 [首次试用示例](#3-填自己的-likeadmin-key打开新会话)

在解压目录指定客户端时，Windows PowerShell 使用 `.\安装.cmd --agent <客户端> --no-launch`，macOS 或 Linux 使用 `sh ./install.sh --agent <客户端> --no-launch`。将 `<客户端>` 换成 `codex`、`claude`、`openclaw` 或 `workbuddy`。

### 手动安装

#### 1. 下载并解压项目

在 Releases 的 Assets 中下载 `likeadmin-koubo-v*.zip`，完整解压后打开 `likeadmin-koubo` 目录。个人使用可以直接在本机安装。 [下载最新发布包](https://github.com/Uana1138/likeadmin-digital-human-koubo/releases/latest) · [远程接入指南](REMOTE.md)

#### 2. 把 Skill 安装到你使用的 Agent

最简单的方法是运行安装向导，在菜单里选 **Codex** 或 **Claude Code**。它会检查依赖，把口播 Skill 安装到所选 Agent 的技能目录，并注册本机 MCP。

| 系统 | 安装向导 |
| --- | --- |
| macOS | 双击 `安装.command` |
| Windows x64 | 双击 `安装.cmd`，在图形向导中选择 Agent |
| Linux x64 或 ARM64 | 在解压目录打开终端，运行 `sh ./install.sh` |

**Windows 图形向导**

1. 双击解压目录中的 `安装.cmd`，选 **Codex** 或 **Claude Code**。
2. 第一次使用就点「打开算力超市注册或创建密钥」。登录后，在「个人中心 → API 密钥」创建并复制密钥。手头已有密钥时，直接点「已有密钥，直接去输入」。
3. 在新开的终端看到密钥提示后，粘贴或键入密钥并按回车。输入时屏幕上不会显示字符。向导会验证密钥并安装依赖。安装失败时终端会保留错误，按提示处理后可以在向导中重试。
4. 看到「安装成功」后，打开所选 Agent 的新会话，或点向导中的「打开 Codex 命令行」或「打开 Claude Code 命令行」。复制向导给出的试用提示词，粘贴到 Agent 的聊天框发送。

**Windows 真机待测。** v0.10.1 已检查向导脚本、状态切换和模拟密钥输入。双击启动、终端粘贴密钥和在 Agent 新会话中首次使用仍待 Windows 真机验收。

也可以在 **macOS 或 Linux** 的解压目录按客户端选择下方命令。

**Codex**

```sh
sh ./install.sh --agent codex --no-launch
```

**Claude Code**

```sh
sh ./install.sh --agent claude --no-launch
```

#### 3. 填自己的 LikeAdmin Key，打开新会话

到算力超市个人中心的「API 密钥」创建 Key。第一次安装时在向导终端粘贴，输入时会隐藏。向导会验证连接并补齐工具，首次下载依赖需要联网。Agent 首次启动若要求登录，使用自己的 Codex 或 Claude 账号。 [打开算力超市](https://api.likeadmin.cn/)

安装完成后打开所选 Agent 的新会话，复制对应的一行。

**Codex** 输入这一行。

```text
$likeadmin-koubo 帮我做一条介绍「怎么用一张照片做数字人口播」的 9:16 竖屏视频。先拟稿、推荐两种风格并发预览图。我会选本地照片和声音。如果有多个已有音色，先报试听价格，等我确认后发样音。选定音色后再报价试拍。
```

**Claude Code** 输入这一行。

```text
/likeadmin-koubo 帮我做一条介绍「怎么用一张照片做数字人口播」的 9:16 竖屏视频。先拟稿、推荐两种风格并发预览图。我会选本地照片和声音。如果有多个已有音色，先报试听价格，等我确认后发样音。选定音色后再报价试拍。
```

如果风格还没定，Agent 会发两张预览图并说明推荐理由。比如同一个「一张照片做口播」的主题，想做短视频可选 **B 快节奏花字**，想完整讲操作可选 **D 逐步教程**。你已经说清楚的画幅、风格或文案方式，Agent 会直接沿用。 [查看五种风格预览](skills/digital-human-koubo/assets/styles/)

## 检查更新

**v0.10.2 及以后**，在本机 Agent 里发送「检查更新」或「更新口播」。Agent 会显示当前版本、最新正式版本和发布说明。确认后，程序从 GitHub Releases 下载正式 ZIP，校验 SHA-256，再更新当前 Agent。已保存的 LikeAdmin API Key、作品和其他 Agent 配置会保留。完成后按提示重开客户端或新建会话。

**从 v0.10.1 首次升级**，可以复制下面的指令给 Agent，也可以下载最新版并在新版向导选择原来的 Agent，点「检查更新」。这一步会识别现有安装。 [下载最新版](https://github.com/Uana1138/likeadmin-digital-human-koubo/releases/latest)

```text
帮我升级本机的 LikeAdmin 口播。先从正式 Releases 确认当前版本、最新版本和更新内容，等我同意后下载该版本的 ZIP，用发布附件的 SHA-256 校验再解压。用新版安装向导的「检查更新」或 --update 入口，选择我原来使用的客户端和安装范围。请保留我的 API Key、作品和其他 Agent 配置。完成后提示我重新打开会话。项目：https://github.com/Uana1138/likeadmin-digital-human-koubo
```

Windows 图形向导里的「检查更新」会在可见的终端展示版本与说明，由用户确认。macOS 和 Linux 的终端向导可选择「0. 检查更新」。终端也可在解压目录使用 `--check-update` 只查询，或使用 `--update --agent <客户端>` 查看并确认升级。原先以项目方式安装时，继续传同一个 `--project <目录>`。

WorkBuddy 更新后会得到新的连接器配置和 Skill ZIP，按向导显示的路径在 WorkBuddy 里更新连接器并重新导入技能。

## 创作流程

1. **给素材。** 用有权使用的正脸照，支持 JPG、PNG 和 WebP。可以让 Agent 打开本机选图窗口，或者给它照片的完整路径。确认后照片才会传给 LikeAdmin。
2. **选声音。** Agent 会问你要用 LikeAdmin 默认音色、选账号里已有的音色，还是上传自己的录音克隆。克隆前先报价，确认后录音才会发给 LikeAdmin。克隆的音色保存在自己的账号里，下次可以选用，也可以继续克隆新的音色。多个候选会用同一句台词提供试听，听完选定后再做正式配音。试听合成也先报价。已有录好的口播也可以直接驱动口型。[音色选择与克隆](skills/digital-human-koubo/references/voice.md)
3. **看剪辑方案、报价和试拍。** Agent 按选定风格为稿子排开场、讲解画面、素材和字幕卡点，并给出档位、时长和积分。新项目默认 MAX 档，也可指定标准或快速档。确认报价后先看第一段口型原片，核对人像、发音和台词。发现问题可以只重做对应段落。
4. **收成片。** 试拍通过后，Agent 继续生成、质检，再按已选风格在本机剪辑。MP4 默认开头展示约半秒封面，JPG 单独保存。想换封面时，可以让 Agent 发候选帧，再选一帧重新导出。

查看风格图、查询余额和报价无需积分。新配音、新克隆音色和数字人生成按 LikeAdmin 实时报价，从使用者自己的账号扣费。有预算上限就提前告诉 Agent。已有录音驱动的普通口播适合按预算出片。

### 包装与本机后期

选好风格后，Agent 会按稿子安排画面。例如选 C 做发布解读，讲到参数时出现参数卡，讲到用法时可插入你提供的录屏。选 D 做教程，Agent 会把操作步骤和截图上的提示对齐。想调整时，可以直接说「当第二段说到『共享进度』时，加一个提示气泡」或「把包装图鉴发给我看」。卡点使用本机对齐结果，也可以指定秒数。

进阶创作可让 Agent 逐项展开公式和算例、按文案安排带货节拍、在演示中切换录屏和流程图，或把多人、多语言、不同场景与动物角色放进同一条片。普通口型片段下载后，可以追加其他生成入口的有声视频。 [进阶剪辑能做什么](skills/digital-human-koubo/references/advanced-editing.md)

长片可以按章节分稿、分批生成，复用片段做开场或回顾。多章作品或正片达到 90 秒时，本机会准备章节时间点、逐段抽帧和开头、中段、结尾的音画复核。 [长片流程](skills/digital-human-koubo/references/long-form.md)

也可在终端运行 `node scripts/upload-photo.mjs` 打开选图窗口，或给命令传入带引号的照片路径。支持 JPG、PNG、WebP。官方临时上传免模型调用费，链接最长有效 24 小时，可能提前回收。跨项目可从本机原照重新上传。新角色可以用 GPT Image 2.6 做四视图。新克隆音色需要原始录音。 [LikeAdmin 临时上传接口](https://github.com/likeadmin-hub/likeadmin-market-skills/blob/0577e4f922993619fc1b2cf546b821333fb3e841/references/contracts/online-developer-docs/documents/0157-open-api-upload.md)

可选的声音后期由 `likeadmin_audio_edits` 管理。用户授权的本机配乐会在人声出现时自动降低。音效可跟随包装或按字幕词触发。念错一处时可以用同音色的新配音修补单句，保留画面与其余声音。生成新配音前先确认报价。普通口播可直接使用原声。

可选的纯图表财经长片 Skill 用 `node scripts/install-codex.mjs --finance` 安装。Cursor 可从项目内运行 `node scripts/setup-agents.mjs` 生成配置。其他 Agent 需要支持 Agent Skills、本机 STDIO MCP 和本机命令。 [平台能力对照](skills/digital-human-koubo/references/likeadmin-capabilities.md)

## 项目积分上限

先让 Agent 用 `likeadmin_budget` 登记项目总积分，把同一项目名用于场景图、配音和口播。提交时把未结算请求计入预留，平台任务账单核实后回填实扣。发现同一项目有已确认的实扣超出可控报价时，暂停该项目的后续付费提交。

**全驱动、文案驱动等按最终用量浮动的请求无法保证硬上限。** 有项目上限时会直接拒绝这类提交。要按实扣继续，需要用户明确另行确认，且作品没有登记硬上限。录音驱动的图片数字人和按次固定档位可走预算流程。项目预算统计本机新版登记的任务。LikeAdmin 是结算源，本机无法修改历史账单或限制由别处发起的请求。 [LikeAdmin 定价](https://api.likeadmin.cn/pricing/)

## 更多接入方式

团队需要在服务器统一运行字幕、剪辑和封面时，参见 [远程 MCP 接入](REMOTE.md) 和 [宝塔部署步骤](BT-DEPLOY.md)。

### 终端用户

通过向导按项目安装时，可在启动命令后加 `--project <目录>`。Claude Code 首次打开该项目时按提示信任并启用项目 MCP。保留了独立安装命令 `node scripts/install-codex.mjs` 和 `node scripts/install-claude.mjs`，供已有本机工具的用户使用。 [Codex MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli) · [Claude Code MCP](https://code.claude.com/docs/en/mcp)

### 其他 Agent（可选）

- 已有 OpenClaw 时，在安装向导选 OpenClaw，或者在 Linux 运行 `sh install.sh --agent openclaw`。向导在本机安装 Skill 并注册 MCP。用 `openclaw mcp probe likeadmin-koubo-local` 检查工具，然后在新会话输入 `/likeadmin-koubo`。此入口仍需在可正常注册 MCP 的 OpenClaw 环境完成验收。 [OpenClaw MCP](https://docs.openclaw.ai/tools/mcp)
- WorkBuddy 用户在同一个向导选择 WorkBuddy。用向导显示的 `mcp.json` 添加自定义连接器，再导入生成的 `likeadmin-koubo-skill.zip`。MCP 和作品保存在本机，配置读取你在向导中验证过的 Key。桌面端导入和出片待实测。 [WorkBuddy 连接器](https://open.workbuddy.cn/docs/connector) · [WorkBuddy 技能](https://open.workbuddy.cn/docs/skill)

## 常见问题

- **照片选择窗口没有弹出。** 把照片的完整路径发给 Agent。使用 WSL、SSH 或容器时，路径要能从 Agent 实际运行的系统读到。
- **新会话里没有找到 Skill。** 重开安装时选的客户端，先请 Agent 用 LikeAdmin 查口播模式，确认 MCP 已连上。更多选项见 [快速安装](#快速安装)。
- **找不到作品。** 请 Agent 发给你成片、封面和项目文件夹路径。如果仍在剪辑，就请它查询渲染进度。

## 手动配置普通口播依赖

安装向导会处理这一节。需要手动配置时，先准备 FFmpeg、ffprobe、Python 3.10+ 和 Whisper.cpp 1.8.2 或更新版本的 `whisper-cli`。这些命令需要能从终端运行。

| 系统 | 系统依赖 |
| --- | --- |
| Windows 10/11 | 安装 [Python](https://www.python.org/downloads/windows/)，勾选加入 PATH。x64 在 PowerShell 运行 `winget install --id Gyan.FFmpeg -e`。ARM64 可下载 [FFmpeg 的 Win ARM64 GPL 构建](https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/tag/latest)，将其 `bin` 目录加入 PATH。从 [Whisper Releases](https://github.com/ggml-org/whisper.cpp/releases) 下载同架构的 Windows 压缩包，将包含 `whisper-cli.exe` 和 DLL 的目录加入 PATH，再重新打开 PowerShell。中文字体可使用微软雅黑。 |
| Debian / Ubuntu | 运行 `sudo apt install ffmpeg python3 python3-venv fonts-noto-cjk`。从 [Whisper Releases](https://github.com/ggml-org/whisper.cpp/releases) 下载对应架构的 Ubuntu 压缩包，或参照 [CMake 步骤](https://github.com/ggml-org/whisper.cpp#quick-start) 构建。把包含 `whisper-cli` 的目录加入 PATH。桌面选图可另外安装 `zenity` 或 `kdialog`。 |
| macOS | 使用 Homebrew 安装 `brew install ffmpeg python whisper.cpp`。 |

Windows 可在系统搜索「编辑账户的环境变量」，打开用户变量中的 `Path`，选择「编辑 → 新建」后粘贴工具所在目录。也可以在项目目录把 `.env.example` 复制为 `.env`，用 `KOUBO_WHISPER=C:/tools/whisper/whisper-cli.exe` 这样的完整路径指定工具。

在项目目录执行以下命令。初始化会下载 Chromium 和多语种字幕模型，并在 LikeAdmin 本机配置目录里准备 Python 环境。

```sh
node scripts/setup-media.mjs --auto
node scripts/setup-media.mjs --check
```

已有工具时，可按 [配置示例](.env.example) 指定可执行文件和模型路径。Linux 如果提示缺 Chromium 的系统库，按 [Playwright 的系统依赖说明](https://playwright.dev/python/docs/browsers#install-system-dependencies) 安装后重新检查。Linux 也可通过 `KOUBO_CHROME` 指向本机系统安装的 Chromium。

## 验证

v0.10.3 用已有克隆音色和平台默认音色合成了同一句试听，并复用选中的默认音色完成 MAX 试拍。Codex 会话验证了试听和选定后的提交，Claude Code 通过本机测试网关联调并用 MP3 链接试听。Windows 图形向导仍待真机验收。进阶剪辑已通过 A 至 E 五种模板的本机导出检查。


v0.10.0 已完成 Codex 和 Claude Code 的项目级升级回归，复用既有片段验证了普通竖屏、双语接力和约两分钟长片导出。Windows 桌面装机到出片仍待真机验收。Wan 3.0 和 OmniHuman 已核对模型参数及报价，实际付费生成待验收。

v0.8 已通过 Codex App Server 和 Claude Code 的两图联调，验证 Skill 入口与 MCP 按推荐顺序返回两张 JPEG。Claude Code 使用本机模型测试网关。风格预览读取随包素材，费用为 0。

v0.7 安装向导已从干净配置开始验证两条普通口播路径：macOS Apple Silicon 的 Codex，以及 Debian ARM64 容器中的 Claude Code。实测包含隐藏录入 LikeAdmin API Key、补齐本机依赖、从本机照片路径上传、下载、中文字幕和封面。验收复用已结算片段，新增费用为 0。Claude Code 联调使用本机模型测试网关。

`npm test` 覆盖报价、语音提交、重复请求防护、状态、下载、本机选图、STDIO 和 HTTP MCP 连接及项目隔离。仓库已配置 Windows、Linux 和 macOS 的 GitHub Actions 测试矩阵。

## 许可证与致谢

代码与文档采用 MIT 许可证。演示人物和媒体的使用范围见 [LICENSE](LICENSE)、[NOTICE](NOTICE.md) 和 [THIRD_PARTY.md](THIRD_PARTY.md)。

创作流程参考 digital-human-koubo 的风格预览、分段试拍和本机剪辑。 [参考项目](https://github.com/andyhuo520/digital-human-koubo) · [参考版本](https://github.com/andyhuo520/digital-human-koubo/tree/f661a6c047bb74ea306ef58aeb1d461a52c01871)
