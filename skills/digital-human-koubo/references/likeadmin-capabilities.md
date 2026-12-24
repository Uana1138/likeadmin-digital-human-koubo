# 参考项目与 LikeAdmin 对照

全部平台调用由本机 MCP 使用用户自己的 LikeAdmin API Key 处理。本机照片用 `likeadmin_photo_upload` 上传到官方临时存储。先查实时报价再提交付费请求。记得区分平台模型目录和当前键能调用的应用。

| 能力 | LikeAdmin 与本机入口 |
| --- | --- |
| 照片建角色、四视图、定妆图、场景、贴纸 | 素材操作 `gpt_image`（GPT Image 2.6）、`gpt_image_sunburst` 或 `image`。用 `likeadmin_role` 保存人物、衣着、声音描述和图像引用 |
| 音色列表、私密克隆、指定音色配音 | `likeadmin_voice_list`、`likeadmin_voice_quote`、`likeadmin_voice_execute`。克隆接受录音文件或录音 HTTPS 地址 |
| 图片数字人、全驱动、原生说话、已有视频对口型 | 口播主入口 `pic_lipsync`，素材入口 `avatar`、`grok`、`lipsync`。已下载的有声素材通过 `likeadmin_take_import` 接入后期 |
| 视频空镜 | `wan` 保留 Wan 2.7。新增 `wan3` 对接 Wan 3.0，支持首尾帧和多媒体参考。 |
| 高阶数字人 | `omnihuman15` 和 `omnihuman2` 按平台参数接收肖像与配音。按平台计量报价并另行确认。 |
| 搜索、读网页 | 素材操作 `web_search` 和 `web_fetch`。财经扩展 Skill 可以通过安装命令的 `--finance` 安装 |
| 本机混音、音效与局部配音修复 | `likeadmin_audio_edits` 接用户授权的本机音频。原声音色可指定语速和音量，需要重录时重新报价。 |
| 本机回听、抽帧、声音统一、剪辑、字幕、封面 | `likeadmin_quality`、`likeadmin_quality_review`、`likeadmin_render`。全程本机使用 Whisper、FFmpeg 和 Remotion |

生产站 `POST /api/v1/upload` 已验证可上传照片并返回可读取的临时 HTTPS 地址。当前租户未列出纯文字新建音色的调用。可以克隆授权录音、复用已有音色并调节语速和音量。Wan 3.0 与两版 OmniHuman 已核对生产站模型参数和计费，付费生成待验收。 [算力超市 API 文档](https://api.likeadmin.cn/user_center/docs/)
