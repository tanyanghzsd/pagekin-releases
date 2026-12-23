<div align="center">

<img src="build/icon.png" width="96" height="96" alt="书童 Pagekin Logo" />

# 书童 Pagekin · 长卷版（1.5.3）

**作者主导的开源 AI 长篇写作软件 · 性能优化底座与长卷界面改版**

免费 · Windows x64 · 作品存在本机 · 接你自己的模型（DeepSeek、OpenAI、Gemini、Ollama 等）

<a href="https://github.com/tanyanghzsd/pagekin-releases/releases/latest"><img src="https://img.shields.io/badge/%E5%85%8D%E8%B4%B9%E4%B8%8B%E8%BD%BD-Windows%20x64-2b4c8c?style=for-the-badge" alt="免费下载 Windows x64 安装包与便携版" /></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-blue?style=for-the-badge" alt="GPL-3.0 License" /></a>
<a href="https://github.com/EthanYoQ/Pagekin"><img src="https://img.shields.io/badge/Upstream-EthanYoQ%2FPagekin%20v1.5.3-52867e?style=for-the-badge" alt="上游仓库 EthanYoQ/Pagekin" /></a>

<sub>基于开源项目 <a href="https://github.com/EthanYoQ/Pagekin">EthanYoQ/Pagekin</a> v1.5.3 二次开发 · 遵循 GNU GPL-3.0 协议</sub>

</div>

---

> [!IMPORTANT]
> **项目来源与上游致谢**：本项目是基于开源项目 **[EthanYoQ/Pagekin](https://github.com/EthanYoQ/Pagekin)**（书童 Pagekin，免费开源 AI 小说写作软件，适合长篇小说和网文写作，GNU GPL-3.0）`v1.5.3` 进行二次开发的长卷版分支。如果书童对你有帮助，请前往上游原仓库 **[EthanYoQ/Pagekin](https://github.com/EthanYoQ/Pagekin)** 点亮 ⭐ Star！

## 演示视频 / Demo

<p align="center">
  <a href="https://github.com/tanyanghzsd/pagekin-releases/releases/download/v1.5.3-longscroll-1222/shutong-demo.mp4">
    <img src="docs/assets/demo/shutong-demo.gif" alt="书童 Pagekin 长卷版 1.5.3 功能演示（点击观看完整有声 1080P 视频）" width="100%" />
  </a>
</p>

<sub>上方为 2.5 倍速览动图预览（点击画面观看完整有声 1080P 视频）。</sub>

- [直接观看 / 下载完整有声 1080P 视频 (`shutong-demo.mp4`, 9.86 MB)](https://github.com/tanyanghzsd/pagekin-releases/releases/download/v1.5.3-longscroll-1222/shutong-demo.mp4)
- 仓库内归档路径：[`docs/assets/demo/shutong-demo.mp4`](docs/assets/demo/shutong-demo.mp4)

## 本版核心增强（长卷版 · 基于 1.5.3）

本仓库完整包含**性能优化底座源码**（`src/`、`electron/`、`packages/`）与**长卷版增量改造源码**（`ui/`），并附带已打包好的 Windows x64 独立纯净发布包。

- **长卷界面与日夜书房重构**：重排书房、案头、蓝图、设定与写作空间，宽屏默认右侧常驻案头（可拖动分隔线调节），窄屏自动收起优先给正文留出空间；支持日夜山水主题与 8 种预设书房封面。
- **边写边查连读**：在正文编辑时按住 `Shift` 单击目录中任意已存稿章节，即可在右侧案头打开只读对照视图，不打断当前写作。
- **全书地图、故事板与人物线**：支持大章节数快速定位（按状态/章号/标题筛选）、相邻章节故事板检视冲突与悬念，以及按蓝图出场人物绘制的间隔时间线。
- **连续动态章纲与逻辑审修**：支持分卷走向、近期分场详纲、独立逻辑审核与有限修正；支持批量审稿与按段落/场景自动修稿，定稿阶段拆分模型分工并提速。
- **内置文风卡片与本机查错**：内置 8 种写作风格卡片及通用避坑规则，提供离线本机文字检查（重复表达、引号配对、隐藏字符等）。
- **大书性能与稳定性优化**：优化长篇上下文组装、目录虚拟滚动、全书检索与 SQLite 持久化路径。

## 三步开始

1. 前往 [Releases](https://github.com/tanyanghzsd/pagekin-releases/releases/latest) 下载 Windows 安装版或便携版。
2. 首次启动后，前往「设置 → 模型」添加你自己的模型（填入 API Base URL、API Key 与模型名，或填写本机 Ollama 地址）。
3. 新建或打开你的本地作品目录，按「设定 → 架构 → 蓝图 → 正文」开始写作。

<details>
<summary><b>安装包说明与系统提示</b></summary>

| 发行格式 | 文件名 | 说明 |
| --- | --- | --- |
| Windows 安装版（推荐） | `pagekin-longscroll-setup-1.5.3.exe` | 免管理员权限，默认安装到 `%LOCALAPPDATA%\Programs\书童`，含快捷方式与卸载项 |
| Windows 绿色便携版 | `pagekin-longscroll-win-x64-1.5.3-portable.zip` | 完整解压后双击 `书童.exe` 即可运行 |
| SHA256 校验清单 | `SHA256SUMS.txt` / `*.sha256` | 用于校验下载文件完整性 |

- **关于未签名提示**：本版本安装包未经商业代码签名，Windows SmartScreen 可能会弹出「未知发布者」提示，确认校验值无误后可点击「更多信息 → 仍要运行」。
- **关于隐私与数据**：发布包**不包含任何预置个人配置、API 密钥或作品数据**。用户配置默认保存在 `%APPDATA%\ai-novel-writer-data`，作品保存在你自选的本地文件夹中；卸载程序不会删除你的作品和配置。

</details>

## 源码目录结构

```text
.
├── src/                  # React 渲染层源码（编辑器、写作流程、设置等）
├── electron/             # Electron 主进程与服务（SQLite、LLM 协议、文件与备份）
├── packages/             # 共享核心模块与基准测试
├── scripts/              # 辅助脚本与构建脚本
├── test/                 # 单元与集成测试
├── docs/                 # 架构与开发文档
├── public/ & build/      # 静态资源、字体与打包图标
├── ui/                   # 长卷版增量改造源码、资源与打包验证脚本（package.mjs / check-*.mjs）
└── LICENSE               # GNU GPL-3.0 开源协议
```

## 本地开发与构建

环境要求：Node.js `>= 22.15.0`

```bash
npm install
npm run dev      # 启动开发环境
npm run build    # 构建生产产物
```

长卷版增量补丁校验说明：在具备基线 `app-1.5.3.asar`（放到 `backup/`）后，可在仓库根目录执行 `node ui/package.mjs verify` 或 `node ui/check-release.mjs` 运行离线核验脚本。

## 致谢与协议

- 上游项目：[EthanYoQ/Pagekin](https://github.com/EthanYoQ/Pagekin)（原名 AI Novel Writer）
- 开源协议：遵循 [GNU General Public License v3.0 (GPL-3.0)](LICENSE)
