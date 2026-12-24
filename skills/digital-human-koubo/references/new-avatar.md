# 从一张照片建数字人角色

1. 选一张本人或已授权的 JPG、PNG 或 WebP 正脸照片。可直接给出已有 HTTPS 地址。本机照片先确认将其传给 `api.likeadmin.cn`，再用 `likeadmin_photo_upload`，传 `imageFile` 的完整路径，或传 `chooseLocal: true` 打开桌面窗口，并带上 `confirmUpload: true`。Windows、macOS 和装有 Zenity 或 KDialog 的 Linux 桌面均提供选图入口。如果同时传 `project` 与 `role`，会将照片绑定到当前项目。上传地址最长 24 小时，可能提前回收。
2. 以 `gpt_image` 调用 `likeadmin_asset_quote`，填项目名、角色 ID 和 `parameters.image_urls`。默认使用 GPT Image 2.6 标准档。按现价请用户确认后执行，状态成功后下载四视图，检查正面、两侧、背面以及服装和发型一致性。
3. 选择口播方案时，用同一张照片和同一句 8 秒台词比对。Grok 原生说话用 `grok`；需要指定现有音色时，先拿 LikeAdmin 配音或用户录音，再用 `pic_lipsync` 或全驱动 `avatar`。展示不同方案的报价和效果后选定。空镜用 `wan`。
4. 用 `likeadmin_role` 保存原图、选中的四视图和音色、服装、声音描述与提示词。指定长期链接时可让用户确认 `reuse: true`，以后用 `likeadmin_roles` 选角色。本机临时上传的照片在下次制作前可选原图重新上传。图片口型驱动使用原始正脸或生成的单人场景图。四视图用于建角色和场景的一致性参考。
5. 按主流程单独生成第一段，回听、抽四帧、记录画面评审，用户确认后批量。
