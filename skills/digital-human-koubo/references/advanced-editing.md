# 逐段剪辑参数

用 `likeadmin_edit_plan` 保存本期剪辑。每个条目用定稿的段落 ID。进阶字段中的 `cue` 可填 `{ "word": "实际台词", "occurrence": 2 }`，按本机字幕时间点依次出现。缺卡点时按段内顺序安排。字幕换字导致找不到口播词时用相邻卡点和等分时序兜底。

| 风格 | 可以交给 Agent 的剪辑内容 | 字段 |
|---|---|---|
| A | 公式逐项显示操作符和含义，算例依次代数、显示结果和注释 | `math.mode` 为 `formula` 时填 `terms[{text,label,op,cue}]`。为 `calculation` 时填 `parts[{text,cue}]`、`result{text,cue}` 和可选的 `note{text,cue}`。 |
| B | 钩子、弹幕式观众疑问、卖点、价格、前后对比和行动提示 | `saleBeats[{kind,text,cue,original?}]`。`kind` 可用 `hook`、`question`、`benefit`、`offer`、`compare`、`action`。原价填 `original`。对比需要同段的 `asset` 和 `compareAsset`。有同段抠像素材时可加 `cutout` 和精确的 `cutoutOffset`，用于景深价签。 |
| C / D | 按词切换代码、功能流程、截图和录屏 | `demoSteps[{mode,label,cue,...}]`。 `code` 填原文 `text`，`diagram` 填按顺序展示的 `nodes`。 `asset` 填真实素材路径、可选的录像起点 `videoFrom` 或聚焦框 `focus{x,y,w,h}`。坐标相对于图片或录像宽高，范围 0–1。 |
| E | 保持角色一致、切换场景和语言，在全画幅看清动物动作 | 给 `likeadmin_role` 保存 `human`、`animal` 或 `character`。在定稿分段里保留角色、`lang_code` 和 `translation`。`presentation` 可用 `relay`、`full`、`scene`，`place` 用来显示场景名。 |

E 风格混剪完成后，可在 `likeadmin_edit_plan` 填 `order` 列出成片里全部段落的出场顺序。比如先播已授权的英语片段，再接各语言和场景，最后加动物角色。排序只改变本机剪辑顺序。复用已授权的本机 MP4 时，通过 `likeadmin_take_import` 传实际文件路径和 `confirmReuse: true`。

显示内容根据本期的原文、截图、录屏或已核实的数据填写。观众疑问写成疑问句，用户提供的评价才写成评价。没有实际资料时沿用基础口播或说明板。

旧项目的原生 `plan.json` 和自定义 `edit.json` 仍可用于已有精剪工程。逐段参数随作品保存。用户改稿后重新绑定对应段落。
