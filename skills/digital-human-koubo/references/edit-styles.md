# 剪辑模板

几个模板都是 Remotion 工程，`node_modules` 用 `cp -cR` 从任一现有工程克隆（npm 源常 SSL 失败）。时间轴全部来自逐字对齐（tl.json / timeline.json），改文案后重跑对齐即可。

| 风格 | 工程 | 入口 | 适合 |
|---|---|---|---|
| B 花字口播（数据驱动） | skill 内 templates/huazi-916 | src/Huazi.tsx + src/edit.json | 抖音 / 小红书口播、带货、种草 |
| C 发布解读 | templates/reference/launch-169 | src/ProjectScene.tsx · Launch | 新品发布、功能演示、参数解读 |
| D 教程 | templates/reference/tutorial-169 | src/ProjectScene.tsx · Tutorial | 步骤进度、操作演示、命令展示 |
| E 多主播多语言 | templates/reference/multihost-169 | src/ProjectScene.tsx · HostRelay | 多角色、多场景和多语言接力 |
| A 财经科技解说 | templates/lin-169（scripts/new_edit.sh lin-169） | src/Lin.tsx + src/scenes.json（lin_scenes.py 从 plan.json 生成）+ src/cues.json | 财经 / 科技事件解说（纯图表长片仍可用 finance-explainer 引擎） |

## 花字口播
B 风格使用 templates/huazi-916，由 edit.json 驱动，字段见 references/huazi.md。

## 渲染
Agent 使用 `likeadmin_render` 或在终端运行 `node scripts/render.mjs <项目目录>`。渲染会选择对应风格、编排包装并输出首帧封面版本和独立封面。检查过渡中间帧和字幕。

## 声音统一（2026-10-24 教程第二期实测）
- **数字人视频轨一定要 `muted`**：画面用 OffthreadVideo、声音另铺一条时，视频轨不静音会双声叠加，差几毫秒就梳状滤波——听感就是「刺耳、混响忽远忽近」。
- Grok 分段生成的原声：段间齿音差可达 13 dB、混响尾巴 60–380 ms。用 `scripts/voicefx/unify.py`：1/3 倍频程频谱向中位数匹配（±4 dB）→ 去齿音 + 3–7 kHz 轻收 → 同一个小房间 IR（原本湿的段 wet 少、干的段多）→ 每段 -18 LUFS → 整片铺 -60 dBFS 房间底噪。实测齿音段间差 13.2→5.9 dB。
- 只改音频时不用重渲画面：`AUDIO_ONLY=1 npx remotion render … out/mix.wav --codec=wav`（remotion.config.ts 里 CRF/codec 要按 AUDIO_ONLY 跳过），再和旧画面 mux。
- 换声 + 保留 Grok 口型（MiMo 克隆重念 → 按逐字时间 WSOLA 对齐）实测口型差中位约 100 ms，全屏特写能看出来；要换声又要口型准，得用 Wan 3.0 参考音频重生成画面。
