# LikeAdmin 算力超市接入

在项目根目录运行 `node scripts/install-codex.mjs`，填自己的 LikeAdmin API Key。打开 Codex 新会话后输入 `$likeadmin-koubo`。这条命令安装用户级 Skill 并注册本机 STDIO MCP。密钥存放在本机私有配置目录。用 `likeadmin_workspace` 得到作品目录和固定形象配置路径。

1. 用 `likeadmin_plan` 保存标题、A–E 风格、比例、时长和花字强度。首次制作时可按 `new-avatar.md` 从授权照片建角色。 `likeadmin_assets` 免费查询余额、驱动模式和每秒价格。输入为用户授权的人物图片和音频。本机照片可使用 `likeadmin_photo_upload` 取得临时 HTTPS 地址，需先确认传给 LikeAdmin，详细用法见 `new-avatar.md`。固定形象和音色可用 `likeadmin_persona_save` 保存，临时签名素材链接在单条作品中传入。
2. `likeadmin_quote` 接收项目名、图片 `imageUrl` 和原稿分段。`quality` 可选 `fast`、`standard` 或 `max`，新项目省略时使用 `max`，重估已有报价时沿用原档位。报价返回的 `quality` 是本次实际使用的档位。每段至少有 `id`、`t`，可保留 `shot`、`lang_code`、`sub`。音频驱动用 `audioUrl` 传该段所说台词的完整音轨，下载后测秒数。文案驱动用 `mode: "text"`、参考音色 `audioUrl` 和 `estimatedSeconds`，按预计朗读秒数估价。参考音频的长度不能用来计算最终费用。
3. 用户确认 `totalPoints` 后调用 `likeadmin_submit`，传同一 `quoteId`、整条视频确认的 `maxPoints` 和本次要提交的段 ID。文案驱动需单独确认时长波动并传 `acceptTextEstimate: true`。先试拍第一段，核对回听和抽帧结果并记录 `likeadmin_quality_review`。用户确认后用 `likeadmin_sample_review`，再交余段。报价过期可重新估价，原任务记录保留。
4. 用 `likeadmin_status` 查进度，`likeadmin_download` 取回成功的片段。原 `assemble.py` 读取 `script.json`、`ids.json` 和 `gen/`。媒体来源换了域名时，确认来源后加入 `LIKEADMIN_MEDIA_ORIGINS`。
5. 提交后若断线或未拿到任务 ID，先在平台任务日志核对。核实为该段的任务后再用 `likeadmin_reconcile` 关联其 ID。
6. 逐段用 `likeadmin_quality` 回听、抽四帧并记录评审。用 `likeadmin_render` 按选定风格渲染字幕与封面，`likeadmin_render_status` 可取各比例的成片与封面。

## LikeAdmin 音色

- `likeadmin_voice_list` 免费列出已有音色。用用户选择的 `voiceId` 直接配音，或者让 `likeadmin_voice_quote` 使用已保存的固定音色。
- 克隆时调用 `likeadmin_voice_quote`，其中 `request.action` 为 `clone`，提供 `title` 和用户授权的 `audioFile`（本机绝对路径）或 `audioUrl`（HTTPS 链接）。确认报价后传 `quoteId` 和 `maxPoints` 给 `likeadmin_voice_execute`。新音色默认为私有。
- 配音时同样先报价，将 `request.action` 设为 `tts`，填口播 `text` 和 `voiceId`。完成后把 `audioUrl` 给 `likeadmin_quote` 的音频驱动分段。报价有效 15 分钟。断线时先核对原请求，避免重复付费。

## 素材操作

通过 `likeadmin_asset_quote` 使用实时计费，随后按用户同意的上限执行 `likeadmin_asset_execute`。异步任务用 `likeadmin_asset_status`；`download: true` 把生成素材写进本机项目的 `assets/`。素材的 `relativePath` 可以给分段的 `asset`、方案的 `music` 或封面证据卡。

- 角色四视图：`operation: "gpt_image"`、角色 ID 放进 `role`、照片链接放进 `parameters.image_urls`。场景、贴纸或新定妆图同样用图像工具，把画面要求放进 `prompt`。
- 有声口播：`operation: "grok"` 使用人物参考图和带台词的提示词；`operation: "avatar"` 传 `file_url` 图片和 `ref_file_url` 音频；`operation: "lipsync"` 传现有视频和驱动音频。传入 `segmentId` 标记口播试拍。下载后可以通过 `likeadmin_take_import` 接入同一项目的剪辑和质检。
- 其他操作和支持范围见 `likeadmin-capabilities.md`。生成之前请以所用账号的报价为准。
