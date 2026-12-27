# 成绩洞察 手机版 v3.0.5（PWA + IPA）

手机版。基于电脑版（Windows 桌面版）v2.1.0 源码，**直接复用电脑版前端，只把 UI 改成手机版**；不是按功能另写一套。

电脑版源码在私人仓库 `score-insight-source`；本仓库是手机版。

## 复用与改动

原样复用电脑版 `desktop/web_app/assets/`：

- `app.js`：全部页面结构、功能入口与交互
- `app.css`、`apple-style.css`：原有界面样式与玻璃材质
- `charts.js`：图表
- `liquid-glass.js`：液态玻璃折射效果

手机版新增：

- `assets/mobile.css`：移动端排版、触控尺寸；PWA 中把原侧边栏改成底部悬浮液态玻璃胶囊，选中态玻璃凸起，深浅色适配
- `assets/bridge.js`：电脑版 Python `web_bridge.py` 的同名本地 JS 接口；数据存本机，表结构与电脑版一致，分析与洞察口径按电脑版源码移植
- `assets/source-data.js`：由电脑版源码常量生成
- IPA 原生外壳 `ScoreInsightRootViewController.swift`：UI 套壳原生组件——系统 `UITabBarController` 标签栏（iOS 26+ 自动系统 Liquid Glass）、`UINavigationBar` 大标题与原生按钮、导入页原生 push；网页自绘导航在 IPA 中隐藏。底部 5 标签：总览/分析/计划/试卷/设置；图表/报告移入「分析」页顶部原生分段控件（分析/图表/报告），导入靠右上角「+ 导入」胶囊原生 push。PWA 保留 CSS 液态玻璃模拟与网页分段切换

## 功能与限制

底部导航 5 个标签：总览、分析、计划、试卷、设置；图表、报告在「分析」页顶部分段切换，导入用右上角「+ 导入」或页内入口，功能全部保留。手动录入、本地表格导入、AI 识别/报告、试卷归档与预览、目标/行动/失分、备份恢复等均在本机完成；AI 功能需在设置中填写自己的接口与 Key。

手机上受限的电脑版能力会保留入口并明确提示：去手写识别、局域网更新服务器、推送/发布电脑版安装包、打开电脑本地文件夹。扫描版 PDF 若无文字层，需要先截图成图片再识别；旧版 `.xls/.doc/.ppt` 需先转成新版 Office、CSV 或图片。

数据保存在本机 `localStorage`，试卷原卷保存在 IndexedDB，与程序文件分离。PWA 更新或 IPA 覆盖安装不会清除数据；旧手机版 v2 数据打开后自动迁移。

## PWA

GitHub Pages：https://haotische.github.io/score-insight-mobile/

用 Safari 打开后选择“添加到主屏幕”。PWA 底部导航为 CSS 模拟液态玻璃；有新版时会提示立即更新。

## IPA

Capacitor iOS 工程位于 `capacitor/`。推送 `main` 后由 GitHub Actions 在 `macos-26` 上云编译未签名 IPA 并发布到 Releases，下载后用 AltStore 自签安装。

IPA 底部导航是原生 `UITabBar`，不是网页模拟：在 iOS 26 上由系统框架自动提供 Liquid Glass。网页内部跳转也会同步原生 tab 选中态。

## 版本

- 手机版 v3.0.5：底部导航改为总览/分析/计划/试卷/设置，图表/报告移入分析页分段切换，导入靠右上角胶囊
- 手机版 v3.0.4：修复大标题与内容重叠、图表页签遮挡，右上角胶囊按电脑版原样式收小
- 手机版 v3.0.3：右上角恢复文字胶囊（AI 状态 + 导入）、顶部空白收紧、底部系统液态玻璃悬浮胶囊
- 手机版 v3.0.2：图表手机高度与字号修复、底部导航精简为 5 入口、IPA 原生组件外壳（系统标签栏/导航栏/更多列表）、图标换回电脑版原图标
- 手机版 v3.0.1：修复考试冲突选择等细节；直接复用电脑版 v2.1.0 前端源码，仅 UI 移动化；IPA 原生液态玻璃标签栏，PWA CSS 液态玻璃
- 手机版 v2.0.0：按电脑版功能重做（已被 v3 取代）
- 手机版 v1.0.0：首版
