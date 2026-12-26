<div align="center">

# OneForm

**填写一次，随用随复制。**

把推免报名要用的资料放在一起。填学校系统时，搜索、复制、粘贴；准备附件时，合并 PDF、生成目录、裁剪证件照。免费开源，无需注册。

![License](https://img.shields.io/badge/license-MIT-2366d1)
![Runtime](https://img.shields.io/badge/runtime-Vanilla%20JS-20211f)
![Build](https://img.shields.io/badge/build-esbuild-247653)
![Privacy](https://img.shields.io/badge/data-local--first-b46b19)

[在线使用](https://kirawii.github.io/OneForm/oneform.html) · [材料工具](https://kirawii.github.io/OneForm/materials.html) · [官网下载](https://kirawii.github.io/OneForm/#choose) · [新手指引](USER_GUIDE.md) · [反馈问题](https://github.com/Kirawii/OneForm/issues) · [参与贡献](#参与贡献)

</div>

![OneForm 界面预览](docs/product-preview.svg)

*界面示意图，不含个人资料。*

## 为什么做这个项目

推免报名系统的字段高度重复，但不同院校会使用不同的顺序、格式和命名。申请人往往需要在成绩单、证件、简历和历史表单之间反复查找，再将同一份信息录入多次。

OneForm 帮你保存这份常用资料。申请不同学校时，可以复制单项内容，也可以一次复制整张表格。它不会替你提交报名，最终内容仍由你核对。

## 功能特性

| 能力 | 说明 |
| --- | --- |
| 资料目录 | 按基本信息、家庭成员、学习信息、外语、实践、成果、奖励等分区查找 |
| 快速复制 | 输入框旁直接复制；支持整表、整个分区以及“更多”中的常用信息和全部资料复制 |
| 灵活条目 | 外语、科研、学科竞赛和奖励均可按需增删，并可保存额外的自定义字段 |
| 查找与分屏 | 搜栏目、别名或已填内容。分屏复制只显示有内容的字段，筛选后可复制显示项 |
| 院校档案 | 分校保存申请信息、材料及提交勾选，其余个人资料共用 |
| 本地保存 | 自动保存到当前浏览器，多标签页冲突或写入失败时提示下载 |
| 备份迁移 | 校验旧版与新版明文 JSON，覆盖前确认，可恢复最近一次本机快照 |
| 提交核对 | 内置材料清单、统一文件名建议和提交前检查 |
| PDF 整理 | 命名、目录、按需预览、排序、旋转、删页、合并、可选压缩和上传大小核对 |
| 证件照处理 | 常用或自定义像素、裁剪、旋转、等比例放大；JPG 可设置目标文件大小，结果可能超出目标 |
| 离线发行 | 构建为单个 HTML 文件，下载后即可离线打开 |
| 打印输出 | 提供适合打印或另存为 PDF 的页面样式 |

## 使用流程

![填写、复制与核对工作流](docs/workflow.svg)

## 快速开始

完全不懂代码也没关系，请直接阅读 [新手用户指引](USER_GUIDE.md)。

### 直接使用

1. 打开 [OneForm 官网](https://kirawii.github.io/OneForm/)。
2. 点击“在线使用”，或者下载离线版。
3. 填写资料；页面会自动保存到当前浏览器。
4. 遇到报名字段时，搜索对应信息并点击复制。
5. 在“更多”中选择“下载备份”；换设备时选择“导入备份”。

外语、科研、学科竞赛和奖励都可以添加、删除条目。没有对应栏目时，使用“自定义字段”；科研主要内容与自定义内容支持多行填写。

无需安装依赖，也不需要启动服务器。建议使用较新的 Chrome、Edge、Firefox 或 Safari 桌面浏览器。

> [!IMPORTANT]
> 公开发行版不会预填任何个人资料。浏览器存储与导出的 JSON 都是明文，请勿将真实资料提交到公开仓库、Issue 或聊天记录。

### 本地开发

建议使用 Node.js 22 的最新补丁版。

```bash
git clone https://github.com/Kirawii/OneForm.git
cd OneForm
npm ci
npm run check
```

该命令会：

1. 将 HTML、CSS 和 JavaScript 打包为单文件发行版；
2. 运行页面结构、材料处理和多行文本回归检查；
3. 检查公开文件中的常见个人标识格式。

也可以分别执行：

```bash
npm run build
npm test
npm run preview
```

预览地址为 `http://127.0.0.1:4173/docs/`。修改源码后运行构建，更新 `docs/` 和 `dist/` 中的发行文件。首次运行浏览器测试先执行 `npx playwright install chromium`，再运行 `npm run test:browser`。普通用户无需安装这些依赖。

## 项目结构

```text
.
├─ index.html                    # 页面结构与字段定义
├─ materials.html                # PDF 与证件照工具页面
├─ src/
│  ├─ styles.css                 # 视觉样式
│  ├─ app.js                     # 信息库入口，协调保存与恢复
│   ├─ profile/                  # 字段、表格、校验、存储、院校、复制、搜索和打印
│   ├─ materials/                # PDF、缩略图和证件照
│   ├─ shared/                   # 页面反馈与文件下载
│  ├─ material-tools.css         # 材料工具样式
│  ├─ material-tools.js          # 材料工具入口
│  ├─ pdf-merge-core.mjs         # PDF 批量合并核心
│  ├─ pdf-merge-worker.js        # PDF 后台合并线程
│  └─ material-core.mjs          # 可测试的尺寸与排序函数
├─ scripts/
│  └─ build.mjs                  # 单文件构建脚本
├─ tests/
│  └─ static.test.mjs            # 结构、构建与隐私回归检查
├─ docs/
│  ├─ index.html                 # GitHub Pages 下载官网
│  ├─ guide.html                 # 面向普通用户的网页指引
│  ├─ site.css                   # 官网样式
│  ├─ oneform.html               # 官网在线版与下载文件
│  ├─ materials.html             # 官网材料工具
│  ├─ product-preview.svg        # README 产品预览
│  └─ workflow.svg               # README 工作流
├─ dist/
│  ├─ oneform.html               # 可直接打开的信息库
│  └─ materials.html             # 可直接打开的材料工具
└─ _private/                     # 本机私人资料，已被 Git 忽略
```

项目使用原生 HTML、CSS 和 JavaScript。PDF 与图片处理依赖会在构建时内联，发行文件不访问第三方 CDN，也不需要安装软件。

## 数据与隐私

所有填写内容默认只保存在本机：

- 页面不会主动上传资料；
- PDF 与照片只在当前页面内存中处理，刷新后即清空；
- 不包含账号系统、分析埋点、广告、CDN 或远程字体；
- `localStorage` 与 JSON 备份均为明文；
- “更多 → 清空资料”会清除本页面的所有院校档案、本机快照与勾选，不会删除已经下载的文件；
- 院校要求和材料口径最终应以当年官方通知为准。

详细说明请阅读 [PRIVACY.md](PRIVACY.md) 和 [SECURITY.md](SECURITY.md)。
第三方依赖与许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 参与贡献

欢迎提交字段补充、兼容性修复、无障碍改进、文档完善和可复现的问题报告。

提交前请确认：

```bash
npm run check
```

贡献时请遵守以下原则：

- 不提交任何真实申请人的个人资料、截图或备份；
- 不将社区整理的字段描述为院校官方模板；
- 新功能应直接服务于“填写、查找、复制、备份或核对”；
- 保持原生技术栈和单文件离线发行能力；
- 修改字段后同步检查复制、搜索、导入导出和完成度统计。

完整规范见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 常见问题

<details>
<summary><strong>关闭页面后，资料还在吗？</strong></summary>

通常仍在。资料保存在当前浏览器中，不会自动跨设备同步。更换浏览器、移动离线文件、清理站点数据或使用隐私模式，可能导致无法读取原数据。请在“更多”中定期下载备份。

</details>

<details>
<summary><strong>可以把页面部署到网站吗？</strong></summary>

可以，但部署者必须保证发行文件未被篡改、未加入第三方脚本，并通过 HTTPS 提供页面。用户也应确认自己信任该托管方。

</details>

<details>
<summary><strong>字段与目标院校不完全一致怎么办？</strong></summary>

可在“自定义字段”中添加名称和内容，也可以按学校要求调整已有资料。栏目由社区整理，不是院校官方模板，具体要求以当年的招生通知为准。

</details>

## 许可证

本项目使用 [MIT License](LICENSE)。

---

如果这个项目帮助你减少了重复填表，欢迎通过 Issue、Pull Request 或文档改进参与维护。
