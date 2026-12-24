---
name: likeadmin-koubo
description: 按原稿逐字读、润色已有稿件或根据主题策划数字人口播。推荐两种剪辑风格并发预览图。用授权照片，并从 LikeAdmin 默认音色、已有音色或录音克隆中选择后配音、试拍和生成，在本机输出 16:9、9:16 或 3:4 的字幕成片和封面。也用于检查更新或更新口播。
---

# 数字人口播

每段复用用户授权的人物图片和音色。分段、剪辑风格和包装手法沿用参考项目。风格说明见 `references/style-menu.md`。LikeAdmin 的配置和接入见 `references/likeadmin.md`。用户只问风格或预览时，直接做风格推荐和展示。

## 红线
- 生成消耗用户的 LikeAdmin 积分。提交前先报段数、预计时长、积分总额，取得确认。先用 `likeadmin_budget` 记录用户确认的整条作品积分上限（包括素材、配音和数字人），各步骤一直传同一个 `project`。先试拍第一段检查音色和口型，再生成剩余段落。原任务受理状态不明时，先核对调用记录。
- 成片标「内容由 AI 数字人演绎」；场景、动物片段、B-roll 角上标「AI 生成」。用户明确要去掉画面标注时照做，但要提醒：公开发布时在平台发布页勾选「AI 生成」声明。
- 用户本人的形象只用在用户自己的片子里。
- 财经科技解说使用通用的剪辑手法，讲述采用原创稿件、授权形象与音色。
- 点名评价第三方产品的说法，要有出处或标「网友分析 / 个人体验」。展示素材只用用户自己的作品；带歌词字幕的片子不用。

## 流程

### 检查更新

用户说「更新口播」或「检查更新」时，先用 `likeadmin_check_update` 查当前安装版本、最新正式版本和发布说明。按当前 Agent 传 `codex`、`claude`、`openclaw` 或 `workbuddy`。仅项目级安装填写该项目的本机绝对路径。只在客户端或安装范围不明确时集中问清。

有新版时，把版本、发布说明摘要和发布链接发给用户，等用户明确同意安装该版本后，才将版本和同一份 SHA-256 传给 `likeadmin_apply_update`。启动后用 `likeadmin_update_status` 查验完成结果，报告要重开会话的客户端。WorkBuddy 需按结果更新自定义连接器并导入新版 Skill。此流程无需重新提交素材或生成任务。

### 0. 确认文案方式、风格和画幅

先根据用户的话和已经提供的材料判断文案怎么处理，沿用对话里已经明确的选择。

- **原稿逐字读**。用户贴了完整稿件且未要求修改时，按原稿处理。保留用词、顺序和标点，只做分段、字幕对齐和画面安排。
- **改稿**。用户要求润色、缩短或调整语气时，按要求改已有稿件，保留已给的事实和关键信息。
- **按主题策划**。用户给了主题、提纲或要点时，先给一个简短的口播结构，再按选定风格拟稿。用户没给可用内容时，邀请用户贴原稿、贴待改稿件或说一个主题。

按 `references/style-menu.md` 诊断内容。风格未定时，推荐两个不同的风格，把各自的理由和 `likeadmin_style_previews` 返回的两张图放在同一轮。用支持的图片附件、Markdown 本机图片或本机文件链接展示。草稿、策划和预览都可先在对话中完成。

看图后集中问仍需决定的事项。**画幅单独选**，支持 `9:16`、`16:9`、`3:4` 和多选。平台已有建议画幅时把建议标出来，由用户选定。**目标时长可留空，按文案自然时长走**。未给目标时，把「时长默认随稿」写作说明，直接从待回答的问题里省略时长。用户给了目标才约束稿件和保存 `seconds`。花字强度仅在 B 风格需要时确认，主播已有就沿用。Claude Code 可用 AskUserQuestion，其他客户端可列编号。只问尚未明确且当前步骤所需的事项。

用户把某项交给 Agent 决定时，说明采用的选项。风格和画幅确定后，用 `likeadmin_plan` 保存制作方案。用户只看风格、策划或文案时，交付所问内容即可。

| 风格 | 比例 | 时长 | 剪辑实现 |
|---|---|---|---|
| A 财经科技解说 | 16:9 | 3–20 分钟 | `templates/lin-169`（plan.json → scenes.json 驱动：景深字 / 题板+主播小窗 / B-roll / 公式逐项长出 / 算例 / 图表，见 references/lin-style.md） |
| B 网红花字口播 | 9:16 | 30–120 秒 | `templates/huazi-916`（edit.json 驱动，三档花字） |
| C 发布解读 | 16:9 | 30–90 秒 | `launch-169` 的项目入口，主播侧栏、发布要点、参数与演示 |
| D 保姆级教程 | 16:9 | 3–8 分钟 | `tutorial-169` 的项目入口，步骤进度、操作演示和主播小窗 |
| E 多主播多语言 | 16:9 | 3–7 分钟 | `multihost-169` 的项目入口，主播交接、语言标签和双行字幕 |

### 1. 定稿和分段 → script.json

改稿或策划时，按选定风格和用户要求拟稿。原稿逐字读时，将用户正文原样分到各段 `t`，保持句子和读法。用户同时要求逐字读和指定时长时，先说明估计差距，交给用户决定按稿件自然时长还是授权改稿。

每段一句或两句，约 10 秒，只作为分段估计。音频驱动按实际音频测量，文案驱动报价时由 Agent 补预计朗读秒数。标 `shot` 为 `full`（全屏出镜）、`pip`（画中画讲解）、`vlog`（随意自拍口吻）或 `depth`（预留景深字）。改稿和策划时可把英文缩写、网址写成好念的样子，字幕要显示原写法时加 `"sub": {"SKILL 点 M D": "SKILL.md"}`。外语段直接写目标语言的台词。

### 准备素材和连接

1. 开始制作时，用本机 MCP `likeadmin_assets` 核对余额、能力和当前单价。连接缺失时按 `references/install.md` 引导安装，API Key 输入安装终端。
2. 用 `likeadmin_workspace` 找作品目录和 `personaFile`。优先复用用户已指定的角色。上传授权照片前说清照片将发送到 `api.likeadmin.cn` 临时存储，取得同意后用 `likeadmin_photo_upload` 传本机完整路径，或用 `chooseLocal: true` 打开选图窗口。Linux 窗口需要 Zenity 或 KDialog。窗口不可用时，请用户提供本机完整路径。音色按下一步选择。用户明确要求长期复用某个形象或音色时，用 `likeadmin_persona_save` 保存。
3. 普通录音驱动口播可用一张授权的正脸照片。需要可复用角色、服装或多个场景时，按 `references/new-avatar.md` 选择四视图和场景。上传时传 `project` 和 `role` 绑定作品角色。临时链接到期可从本机再次上传。只把长期可访问的链接设为跨项目默认。
4. 场景、空镜、贴纸、配乐、音效和搜索用 `likeadmin_asset_quote`、`likeadmin_asset_execute`、`likeadmin_asset_status`，工具对应见 `references/likeadmin-capabilities.md`。使用网页资料时，核对原文来源与素材授权。

### 2. 选音色、配音和报价

进入视频制作时，在提交语音或试拍前确认每位主播用哪个声音。用户已说清楚的直接沿用。未指定时，与当前还需确认的画幅或素材一起问，给用户这三个选项。

1. **用 LikeAdmin 默认音色**。无需上传录音。对每段定稿配音时，传 `request.action: "tts"` 和 `useDefaultVoice: true`，省略 `voiceId`。即使本机保存过常用音色，这次也按平台默认。
2. **选用已有音色**。用 `likeadmin_voice_list` 免费查看账号内保存的音色，按名称列出。若有多个候选且用户尚未指定，从下方试听流程发音频后再请用户选。列表确实为空时展示默认音色和新克隆选项。如果接口返回有音色但没有条目，说明列表暂时取不到详情，仍可用用户给出的音色 ID 或本机保存的常用音色提供试听。
3. **上传录音，克隆一个新音色**。邀请用户选择或拖入一段本人或已获授权的清晰录音。已克隆过也可以继续新建，给每个版本起个容易分辨的名字。在 `likeadmin_voice_quote` 传 `request.action: "clone"`、音色名和录音来源。用 `chooseLocal: true` 打开选录音窗口，也可以传 `audioFile` 本机绝对路径或已授权的 `audioUrl`。报价时录音留在本机。说明执行时录音将发给 LikeAdmin，报出本账号现价，得到用户确认后才调用 `likeadmin_voice_execute`。

新音色默认为该 LikeAdmin 账号的私有音色。把这次新建的音色也列入候选。用户明确指定使用某个音色时，将其 `voiceId` 用于本期配音。以后用同一账号创作时，可以从列表再次选它，也可以克隆其他音色。只有用户明确要求把某个音色设为跨项目常用音色，才调用 `likeadmin_persona_save`。两个主播可以分别选不同的音色。已有录音且用户明确要直接使用这段原声时，跳过克隆和配音，用该录音驱动对应口型。

**有多个候选时先试听。** 让候选音色读本期同一句短台词，使用相同的语言、语速和音量。每个音色用同一 `project` 分别调用 `likeadmin_voice_quote`，把候选名称和试听总价发给用户。用户确认后逐个执行原报价，再用 `likeadmin_voice_previews` 把带编号的音频发在同一轮。能播放时附可播放音频，保留对应的本机音频链接供其他客户端打开。让用户回复编号或名称。用户未选定前只制作试听，暂缓正式配音和口型试拍。若没播出来，用同一试听结果再发一次，避免重新合成。某个音色下载失败时仍展示已成功的试听，报告失败项。用户已指定音色时可以直接用它，用户要求对比时仍先发试听。

克隆费与文案配音费分别报价。所有语音报价传本作品的 `project`，使用同一项目预算。配音也先用 `likeadmin_voice_quote` 报价再执行，将返回的 `audioUrl` 交给对应段落。试拍时给用户回听这次选定的音色。格式、选择录音和复用细节见 [音色选择与克隆](references/voice.md)。

#### 口播报价

把原 `script.json` 格式的分段交给 `likeadmin_quote`，填项目名和图片链接。新项目的图片数字人默认 MAX 档。用户指定标准或快速档时，分别传 `quality: "standard"` 或 `quality: "fast"`。已有报价的项目重新估价时，省略 `quality` 会沿用原档位。先把报价返回的档位、时长和积分给用户确认。每段仍使用 `id`、`t`、`shot`，支持 `lang_code`、`sub`、角色 `host`、标题 `heading`、要点 `bullets`、项目内素材 `asset`。音频驱动传各段 `audioUrl`，MCP 实测时长并返回估价。直接文案驱动用 `mode: "text"`、参考音频链接和预计朗读时长，实际费用按平台计量。在一次总预算内依次花费用时，计算已花的语音费和剩余积分。

### 保存本期分镜

用户选定风格就开始编排。定稿已经写入项目后，使用 `likeadmin_edit_plan`，按段落 ID 保存实际的画面、内容、素材和卡点。在确认收费前，用几句话说明开场会看到什么、正文有什么证据或演示、结尾怎样收束。试拍确认后直接沿用方案剪辑。

按 `references/packaging-presets.json` 选取开场、正文和结尾的手法。前 30 秒按该风格的节奏安排景别、证据、插画、操作步骤或包装变化。用 `anchor` 标出原文里真正说到的关键词，用 `heading` 和 `bullets` 写屏幕内容。有指定包装、景深字或地图航线时，用 `likeadmin_packaging_plan` 把组件和对应词写进渲染方案。每段优先一个主要视觉信息。

| 风格 | 分镜怎么填 |
|---|---|
| A 财经科技 | 用 `chapter` 切章节，用 `evidence` 放截图和出处，用 `figures` / `trend` 画数据。讲公式填 `math.mode: "formula"`，讲例题填 `math.mode: "calculation"`，每项单独卡到解释它的词。复杂图表仍可以用原题板的自定义场景。 |
| B 竖屏花字 | 每个销售段给 `saleBeats`，按台词安排开场、观众疑问、卖点、价格、对比和行动提示。优先每 3–5 秒换一个有内容的画面。价格和原价用已核实的数字，前后图分别填 `asset`、`compareAsset`。 |
| C 发布解读 | 参数用 `bullets`，证据段用截图和出处。用 `demoSteps` 把真的代码、产品截图、录屏或功能流程按口播词接起来，必要时分出两三个功能镜头。 |
| D 逐步教程 | 用 `demoSteps` 排真实操作顺序，每项填操作词卡点和画面。录屏可从关键秒数开始，截图目标可填 `focus` 聚焦框。可标 `preview: true` 做成品预告，最后用 `recap` 复盘。 |
| E 多主播多语言 | 定稿保存每段的主播、语言和译文。用 `place` 标明场景，`presentation` 可让主播、全景或场景画面优先。猫、狗等角色单独保存为 `kind: "animal"`，先用照片定形，再对各角色单独试拍。选用 Grok 有声视频时让它保持动物嘴型与台词一致。用 `recap` 让已出镜的主播同框。 |

用项目内的真实素材。缺重要的截图、录屏、数据来源或场景时，用 `assetNeed` 标明段落和用途，集中问用户可用哪个素材。需要生成素材时先报价。资料不足时用已有画面或说明板完成该段。重复关键词可用 `anchorOccurrence` 指定第几次。进阶镜头字段和示例见 [逐段剪辑参数](references/advanced-editing.md)。原文或风格修改后，更新对应段落的方案。

长片先排开场、正文和回顾，给每章一个要回答的问题、展示素材和转场。定稿时为各段分配稳定 ID。报价写入文稿后，用 `likeadmin_edit_plan` 的 `chapters` 保存章名和起始段，再按返回的 `batches` 推进。需要观众听到原声的外语快闪，把经用户授权的短句作为实际口播段排在开头。需要配合解说回放画面时，用 `montage` 引用已有片段，原口播声音照常走。各风格的长片安排见 [长片流程](references/long-form.md)。

### 3. 试拍和生成

用户确认积分后，用 `likeadmin_submit` 提交已确认的 `quoteId`、`maxPoints` 和选定段落 ID，先试拍第一段。用 `likeadmin_status` 查看结果。试拍下载后调用 `likeadmin_quality`，看四帧和视频、记录 `likeadmin_quality_review`。给用户看试拍，获得确认后用 `likeadmin_sample_review`，再提交剩余段落。报价更新时重新核对费用。浮动计费不能在有硬上限的项目中提交。用户明确同意按实扣、且该项目无上限时，文案驱动用 `acceptTextEstimate: true` 且省略 `maxPoints`。受理不明时先核对平台任务日志，再用 `likeadmin_reconcile` 关联已确认的原任务。

发试拍时标明「第 1 段原片 · 检查人物、发音和口型」，附本期已选风格的名称，说明通过后会继续分段生成并按该风格加字幕、包装和封面。

长片沿用同一个项目和已确认的预算。试拍通过后，按章每批最多十段提交已报价的待生成 ID。用 `likeadmin_status` 确认状态，下载成功的段落并逐段复核。记录已通过的段落，出现问题时只处理对应段。后续批次开始前核对剩余报价、已完成分段和受理不明的任务。

普通口播默认用图片数字人。用户明确想使用更复杂的动作、镜头或素材时，才询问 Grok、Wan 3.0（`wan3`）、OmniHuman（`omnihuman15`、`omnihuman2`）或全驱动。先确认当前账号档位并实时查价。报价中 `variable: true` 说明最终用量浮动，不能在设有硬上限的项目中提交。另行得到按实扣授权并且项目无上限时，才使用 `acceptVariableBilling: true` 并省略 `maxPoints`。为口播填 `segmentId`，生成并下载后把本机 `relativePath` 作为 `source`，通过 `likeadmin_take_import` 接入相同的试拍、质检与剪辑。场景和 B-roll 通常挂在 `asset` 字段。

混剪普通口型和有声视频素材时，第一段用主流程试拍。用户确认后生成其余段，下载全部普通口型片段，再导入 Grok 或其他已生成的有声片段。质检字幕语言、实际听到的台词和动物嘴型，每段分别检查。

### 4. 下载

用 `likeadmin_download` 下载成功片段。工具保留原脚本认得的 `gen/renoise-<本地素材ID>.mp4` 文件名和 `ids.json` 格式，并用 ffprobe 核验画面和音轨。对每段回听、抽帧，记录评审，再进入后期。

### 5. 回听 + 抽帧 + 拼接
`python3 scripts/assemble.py script.json ids.json --out 成片_完整版.mp4`（ids.json = {段 id: 本地素材ID}）：whisper 逐段转写比对文稿、只保留到说完后 0.25 秒、拼接、loudnorm -16。剪辑用 `cut/joined.mov`：拼接前已把每段音频补齐到和画面等长，避免几十段拼下来声音累积落后口型；拼完会打印画面和声音的时长，两者必须一致。改过某段后用 `--rejoin` 只重新拼。
- whisper `--prompt 原文` 会让个别段漏掉前半句，用中性提示「以下是普通话的句子。」。外语段按语言转写；日韩阿拉伯语不要加 `-ml 1`（会把多字节字符截断成乱码）。
- **每段抽 4 帧看一眼**：检查供应商成片是否自带字幕、口型是否正确、人物构图是否合适。需要重拍时调用 `likeadmin_retake` 保留当前记录，再重新报价。
- 选择逐字读时，漏字、念错或改词先指出差异，按原稿修复或征得用户同意后再调整字幕。其他文案方式下，未影响意思的漏念语气词可按实际口播调整字幕。
- **念错字（不是漏语气词）要当场修，不能交给用户去听**：
  - **查**：`python3 scripts/misread_check.py script.json`，按停顿切句、不带原文逐句转写，列出可疑字。**不能拿带原文提示的转写判断读音**：它会把念错的字纠正回去（「通胀」念成 tōng zhèng，带原文照样判全对）。同音字会误报，可疑处听一下确认。
  - **修**：原声有错字时优先使用已有的正确录音。需要补配音时先按相同音色和新句报价，得到同意后调用 `likeadmin_voice_execute`，再用 `likeadmin_voice_download` 保存到本项目。用 `likeadmin_audio_edits` 的 `repairs` 填该段开始、结束时间及替换音频区间。回听修复处并检查口型。
  - 修补口型差异太大时，只给问题段报重拍。
- 开头第一个字最容易被吞或念歪（例：「一个知识点」→「几个知识地点」），写稿时第一段开头别放关键名词，或者先垫一个短词。

### 6. 对齐 + 剪辑

五种风格都用 `likeadmin_render` 串起本机拼接、对齐、风格、比例和封面，可传 `coverTitle`。用 `likeadmin_render_status` 查渲染并取成片与封面。本机也可以直接运行 `node scripts/render.mjs <LikeAdmin 项目目录>`，通过 `edit.json` 和 `cover.json` 定制包装；只改包装时加 `--reuse`。

素材补齐后更新该段的剪辑方案。交付时核对成片风格、实际使用的组件、画幅、字幕和封面，在关键镜头抽帧检查卡点、字幕遮挡和素材是否正确。正式成片和独立封面一起发给用户。

本机渲染遇到多章或正片达到 90 秒时，`likeadmin_render_status` 会返回复核报告。按章检查段落开头和中点抽帧、章节切换、口型和双语字幕；按报告分别检查成片开头、中段和结尾的同步。报告标为 `needs_review` 或取样接近静音时，回看片段再决定是否调整。交付可一并给出带封面的成片章节时间点。

`python3 scripts/align.py script.json --out <工程>/src/tl.json` 出逐字时间轴，然后按 brief.json 的风格剪：
- **B 花字口播**：`bash scripts/new_edit.sh huazi-916 <工程>` → 写 `src/edit.json`（关键词、表情、卡片、作品展示、号召，字段见 references/huazi.md）→ `python3 scripts/check_edit.py <工程>/src` → 抽帧 → 渲染。
- **A 财经科技解说**：`bash scripts/new_edit.sh lin-169 <工程>`，按 `references/lin-style.md` 做：
  1. `lin_subs.py` 出字幕（数字用 disp.txt 显示成阿拉伯数字）。
  2. 写 `plan.json`，示例见 `templates/lin-169/plan.example.json`，时间写「@s07:两千」。
  3. 跑 `lin_scenes.py --face` 生成 scenes.json，并自动量主播脸的位置给小窗用。
  4. B-roll 走 LikeAdmin 的 Wan 接口，使用实时价格，景深字段跑 `cutout_video.py` 抠像。
  5. 渲染。每个场景抽开头和中点两帧检查，重点看小窗有没有挡住内容、有没有空板。
  - 只做纯图表、不出镜的财经长片，仍可用 finance-explainer 的引擎。
- **C 发布解读**。给段落填 `heading` 和实际参数 `bullets`，有截屏或空镜时填项目内 `asset`。用 `demo` 提供可展示的代码或操作文本。开场、功能解读和结论走 `Launch`。
- **D 逐步教程**。按操作顺序给每段填短 `heading` 和必要的 `bullets`。优先附真实截图或录屏 `asset`，也可用 `demo` 展示命令。步骤进度、演示区和主播小窗走 `Tutorial`。
- **E 多主播双语**。先保存各角色的授权形象和音色，再为每段填对应的 `host`、`lang_code` 和 `translation`。逐段用该角色的配音或录音驱动该角色，译文放 `translation`，原文放 `t`。分别回听和检查各角色的口型。主播接力、语言标签和双行字幕走 `HostRelay`。
- **包装**。本机渲染默认读取 `references/packaging-presets.json`。用户问有哪些效果时，用 `likeadmin_packaging_gallery` 发总览、分类或具体组件图。用户指定组件时，用 `likeadmin_packaging_plan` 保存合并、替换或移除的项。`at` 和 `until` 可用秒数、`s2:关键词`、`s2:` 或 `s2:end`，本机使用字幕对齐时间。找不到词时，核对实际字幕。组件参数见 `references/packaging.md`。景深字使用已准备的透明通道人像，macOS 可用 `scripts/cutout_video.py` 准备。
- 声音：默认统一各主播音量并保留原声。用户指定已授权的本机配乐或音效时，使用 `likeadmin_audio_edits`。配乐随人声自动压低，音效可以引用字幕词或秒数。没有授权素材时，继续用人声出片。长片交付前检查开头、中段和结尾的音画衔接。
- 抽帧检查一定看过渡的中间帧和零间隔衔接处（上一条的尾巴会盖住下一条）。

### 7. 封面 + 首帧（默认做，不用问）
平台默认拿视频第一帧当封面，所以每条片子都做封面，并把它接在成片最前面。交付的主文件就是带封面首帧的版本。
1. 写 `cover.json`（字段见 references/cover.md）：
   - 小字栏目名
   - 钩子标题 ≤8 字
   - 红色强调句 ≤6 字
   - 一句副标题
   - ≤3 个标签
   - 链接或号召
   - 主播帧
   - ≤2 张证据卡（官方截图、作品）
2. 本机渲染自动抽取并挑选清晰度和曝光合适的主播帧。用户希望选封面时，展示 `likeadmin_render_status` 返回的候选图，用 `likeadmin_cover_edit` 记录选中的秒数。
3. `python3 scripts/make_cover.py cover.json` 生成 `cover/cover_16x9.jpg`（横屏），按 ratios 还会出 `cover_9x16.jpg`（竖屏）和 `cover_3x4.jpg`（小红书）。看一眼 `thumb_*.jpg`，540px 宽时标题要读得清，文字不能压到卡片。
4. `python3 scripts/cover_first.py 成片.mp4 cover/cover_<比例>.jpg 交付.mp4`：封面停 0.5 秒后硬切进正片，声音整体后推 0.5 秒。抽 0 秒、0.45 秒、0.55 秒三帧确认。不带封面的版本另存为 `_无封面.mp4`。

## 参考
- references/likeadmin.md：本项目的 MCP 安装、配置和口播命令
- references/style-menu.md：五种风格、内容诊断、怎么问用户、brief.json
- references/packaging.md：47 个包装组件的用法和参数（pack 写法、9:16 自动适配）
- references/packaging-playbook.md：头部博主实测结论（节奏、开场公式、字幕、声音、号召、红线），完整报告在 references/research/
- references/packaging-presets.json：五种风格各自的默认包装
- references/huazi.md：花字模板 edit.json 字段、九种卡片、三档强度、写法习惯
- references/lin-style.md：A 财经科技解说的画面语法、13 种场景、流水线、B-roll 提示词、音效档位、踩过的坑
- scripts：
  - lin_scenes.py：plan.json 转 scenes.json，自动量脸
  - lin_subs.py：字幕
  - lin_sfx.py：earshot 音效
  - lin_mix.py：混音、变速导出
  - misread_check.py：查念错
  - patch_words.py：只换念错的句子，保住口型
- references/likeadmin-capabilities.md：参考项目需要账号的能力与 LikeAdmin 对应项
- references/edit-styles.md：各剪辑工程的入口文件和声音统一做法
- references/cover.md：封面 cover.json 字段、三种比例的版式、首帧接法
- `assets/styles/` 随包提供五张风格预览，包装图鉴来自 `assets/packaging/`。
