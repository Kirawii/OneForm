# 第三方软件说明

OneForm 的材料工具在构建时内联以下开源软件。发行页面不会从第三方 CDN 加载这些依赖。

| 软件 | 版本 | 用途 | 许可证 |
| --- | --- | --- | --- |
| pdf-lib | 1.17.1 | 合并和旋转 PDF 页面 | MIT |
| PDF.js | 5.4.149 | 解析 PDF 并生成缩略图 | Apache-2.0 |
| Pica | 10.0.2 | 浏览器端高质量图片缩放 | MIT |
| esbuild | 0.25.12 | 构建单文件发行版 | MIT |

浏览器测试使用 Playwright Test 1.66.1（Apache-2.0），仅供开发和 CI 使用，不打包进发行文件。

完整许可证文本随各 npm 包提供，并可从对应项目仓库查看：

- https://github.com/Hopding/pdf-lib
- https://github.com/mozilla/pdf.js
- https://github.com/nodeca/pica
- https://github.com/evanw/esbuild
