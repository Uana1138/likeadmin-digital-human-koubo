# Third-party components / 第三方组件

| Component | Where | License | Notes |
|---|---|---|---|
| [Remotion](https://www.remotion.dev/) | npm dependency of every template | [Remotion License](https://www.remotion.dev/license) | Free for individuals and companies of up to 3 people; larger companies need a company license. 个人和 3 人以内公司免费，更大公司需购买授权。 |
| [Google Noto Emoji Animation](https://googlefonts.github.io/noto-emoji-animation/) | `templates/*/public/emoji/*.json` | CC BY 4.0 | Credit "Animated emoji: Google Noto" in videos that use them. 使用时署名。 |
| [lottie-web](https://github.com/airbnb/lottie-web) | npm | MIT | Plays the Noto emoji frame by frame. |
| [world-atlas](https://github.com/topojson/world-atlas) | npm | ISC | Data from [Natural Earth](https://www.naturalearthdata.com/) (public domain). Check border depictions against local rules for formal publications. |
| [d3-geo](https://github.com/d3/d3-geo), [topojson-client](https://github.com/topojson/topojson-client) | npm | ISC | Map projection. |
| [Node.js](https://nodejs.org/) and [uv](https://docs.astral.sh/uv/) | Installer downloads from pinned upstream releases when needed | MIT and accompanying runtime notices | Managed tooling in the user's configuration directory. |
| [FFmpeg and ffprobe](https://github.com/eugeneware/ffmpeg-static/releases/tag/b6.1.1) | Installer downloads the platform binaries when needed | GPL-3.0-or-later, with build-specific notices at the release | Used as external command-line tools. |
| [PyWhisperCPP](https://github.com/absadiki/pywhispercpp) | macOS installer fallback | MIT | Uses whisper.cpp through Python when a compatible CLI is unavailable. |
| [Noto Sans CJK](https://github.com/notofonts/noto-cjk/releases/tag/Sans2.004) | Linux installer fallback | SIL Open Font License 1.1 | Installs a user-level font when Chinese fonts are missing. |
| [whisper.cpp](https://github.com/ggerganov/whisper.cpp) | installed by you | MIT | Speech recognition for QA and alignment. |
| [Playwright](https://playwright.dev/python/) | installed by you (`pip install playwright`) | Apache-2.0 | Headless Chromium screenshot for cover layout (`scripts/make_cover.py`). |
| Apple Vision | macOS system framework | Apple SDK | Person segmentation for the text-behind effect (`scripts/personmask.swift`, compiled locally on first use; macOS only). |
| Sound effects and music | User-provided project assets | By source | Provide files you have permission to use. |
| 风格预览 | `skills/digital-human-koubo/assets/styles/` | 本项目演示素材 | 使用原创虚构主持人、示例文案和模板渲染。 |
| 包装图鉴 | `skills/digital-human-koubo/assets/packaging/` | 本项目演示素材与上游 MIT 组件 | 采用原创虚构主持人和演示界面重渲的静态样图。包含部分 Google Noto 表情演示。 |

Service credentials / 服务凭据：本项目的生成、语音和素材上传通过 [LikeAdmin 算力超市](https://api.likeadmin.cn/)，使用各自账号的 API Key。克隆音色前须取得音色本人的授权。

Research reports in `skills/digital-human-koubo/references/research/` describe editing techniques observed in publicly available videos, with timestamps for reference. They contain no copied footage, and quotes are kept under 15 words.
