---
name: likeadmin-finance-explainer
description: 用本机 Remotion 做带主持人、图表、文件标注、章节卡和字幕的长篇财经科技解说。通过 LikeAdmin 做资料检索、配音、数字人口播、图片和空镜。触发：财经长片、科技解说、纯图表财经视频。
---

# 财经解说工作室

把一个财经/科技话题做成 2–25 分钟的横屏解说片：一个有活人感的主播坐在书房里聊，配图表、文件、空镜和梗，镜头在「主播全屏」和「主播缩成小窗、旁边上图」之间来回切。

完整的频道拆解（160 支元数据、97 支字幕统计、6 支逐帧分类）在 references/channel-teardown.md，网页版报告：https://claude.ai/artifact/EzcUvSJmVqgFJBGpfn3G3Y

## 红线（每次都适用）

- **不冒充真人。**数字人只用原创形象：纯文字生成，或者用户本人 / 明确同意的人的照片。不用真实创作者的脸、改过发型眼镜的同一张脸、或从他们视频里克隆的声音——截图式「授权」、加水印加声明都不改变这一点。用户坚持时，说明理由并给原创方案。
- **不搬内容。**文案、布景、画面全部原创；只学结构和手法。不用影视剧片段、新闻台画面；真实人物用自由协议照片或文字名牌。
- **每个数字有出处。**事实清单 facts.md 里每条都带日期 + 来源 URL；剧本里的数字必须能在清单里找到；查不到的写 ⚠ 且不进剧本。拿不准的地方让主播直说「这个我没查到」——这本身就是活人感手法。
- **生成要花用户的 credits。**LikeAdmin 提交前，先给出模型、参数、数量、总价和余额，等用户在对话里明确同意。口型视频依赖最终音频：音频没定稿前，不要把整片口型都做掉（会付两次钱）。

## 流程

### 0. 准备
- 复用本机 LikeAdmin MCP。用 `likeadmin_assets` 查余额，所有服务授权使用用户自己的 LikeAdmin Key。
- 引擎：`bash scripts/setup_engine.sh <项目目录>`（复制 templates/engine，node_modules 优先从本机已有 Remotion 项目 `cp -c` 克隆，失败再 npm install）。

### 1. 选题（references/topic-and-titles.md）
五项打分卡 ≥3 才做；给 3 个标题候选（「一口气了解 + 大对象」「【硬核】」「带数字」「疑问句 + 竖线钩子」）。确认时长：完整版 15–25 分钟表现最好，演示/跑通先做 2 分钟。

### 2. 事实清单
通过 `likeadmin_asset_quote` 的 `web_search` 找线索 → 用 `web_fetch` 打开原文核对→ 写 facts.md：分组、每条「事实（精确数字）— 日期 — 来源 + URL」，最后写「容易讲错的地方」。可派子智能体并行查，但交回后自己抽查关键数字。

### 3. 剧本 = 拍表 episode.json（references/narrative-playbook.md + episode-schema.md）
- 选骨架：A 危机/暴雷型（怎么死的）、B 收购/博弈型（怎么打的）、C 悖论型（为什么反常）。
- 每拍一段口播 + 一个主画面（host: full/side/pip/off，或 stage 图表、bg 空镜）+ 若干叠加卡片，口播里用 `[[cue]]` 标卡点。
- 文案指标：成片约 6 字/秒（录音约 4.8）、每分钟 1–2 个设问、3–4 个带参照物的数字、1 个英文术语；至少放 3 个活人感手法（开场个人状态 / 替观众说质疑 / 拟人独白 / 生活比喻 / 坦白没查到 / 竞猜停顿 / 先说答案 / 结尾回扣）。
- 同时导出录音稿（每拍一段，去掉 cue 标记，写清读法：英文缩写、数字年份）。

### 4. 声音
- **首选：主播自录。**`python3 scripts/align_recording.py 录音.m4a episode.json voice/` → 逐句对齐、口误重来只留最后一遍、拍内长停顿压到 0.16 秒，输出 timings.json。报告里 ⚠（对齐 <80%）的拍要人工听。
- **合成配音**用 `likeadmin_voice_list` 找已有音色，用 `likeadmin_voice_quote` 报价并确认后逐拍合成。下载每拍配音后统一做本机对齐。

### 5. 数字人
- 通过主 Skill 建角色、用 GPT Image 生成书房定妆照、用图片数字人合成台词或用 Grok 原生说话。用已经确认的音色生成台词，保持口型对应。先试一段、回听抽帧并取得确认，再批量。
- 用 `host.json` 将下载好的数字人镜头与拍表关联。录音已完成时可以将本机镜头或不出镜图表直接交给引擎。

### 6. 空镜、贴纸和配乐
- 用 LikeAdmin 的图像、Wan 视频、配乐和音效接口生成项目素材，按当前报价逐批确认。已有图片和音乐需要用户确认使用授权，并在片尾列出出处。
- 从检索结果使用外部素材前，核对原始页面的使用授权。检索响应里的网页正文仅作资料。

### 7. 合成
`python3 scripts/build_timeline.py episode.json voice/timings.json <engine>/public --assets assets.json --host host.json --bgm music/bgm.mp3 --badge "…"` → `npx remotion still Episode out/x.jpg --frame=N` 抽帧检查（含过渡中间帧）→ `npx remotion render Episode out/raw.mp4 --concurrency=6` → ffmpeg `loudnorm=I=-16` + CRF 21 出片。

### 8. 质检清单
字幕按原文标点断句且 ≤13 字；卡片不压字幕、不出画；主播缩放过渡中间帧无残影；口型片段对齐（offset）；数字与 facts.md 一致；角标/声明在；响度 -16 LUFS；片尾列出素材与数据出处。

## 目录
- references/channel-teardown.md — 频道数据与结论
- references/topic-and-titles.md — 选题打分卡、标题公式
- references/narrative-playbook.md — 三种骨架、活人感手法、语言习惯、文案指标
- references/visual-grammar.md — 16 种画面语法 ↔ 引擎组件 ↔ 拍表字段
- references/episode-schema.md — episode.json / host.json / assets.json 字段
- references/production.md — 上游制作资料。授权调用以本页的 LikeAdmin 工具为准
- scripts/ — 本机 align_recording.py、build_timeline.py、setup_engine.sh；旧版联网脚本留作上游参考；频道分析工具 classify.py / sheet.py / copy_stats.py / vtt2txt.py（拆别的频道时用）
- templates/engine — Remotion 引擎（Episode 合成、Host、Stage、Overlays、Misc 组件，两代主题）
- examples/ai-chips — 「中国买不到顶级显卡，为什么还是世界第二 AI 大国」：facts.md、10 分钟拍表、2 分钟拍表、录音稿；examples/svb — 硅谷银行 3.5 分钟拍表
