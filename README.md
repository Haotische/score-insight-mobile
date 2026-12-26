# 成绩洞察 手机版 v3.0.1（PWA + IPA）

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
- IPA 原生层 `ScoreInsightRootViewController.swift`：使用系统 `UITabBar` 作为底部导航；iOS 26 上自动呈现苹果系统 Liquid Glass。每个原生 tab 与网页原有页面路由双向联动

## 功能与限制

原有总览、图表、分析、试卷、计划、导入、报告、设置入口全部保留。手动录入、本地表格导入、AI 识别/报告、试卷归档与预览、目标/行动/失分、备份恢复等均在本机完成；AI 功能需在设置中填写自己的接口与 Key。

手机上受限的电脑版能力会保留入口并明确提示：去手写识别、局域网更新服务器、推送/发布电脑版安装包、打开电脑本地文件夹。扫描版 PDF 若无文字层，需要先截图成图片再识别；旧版 `.xls/.doc/.ppt` 需先转成新版 Office、CSV 或图片。

数据保存在本机 `localStorage`，试卷原卷保存在 IndexedDB，与程序文件分离。PWA 更新或 IPA 覆盖安装不会清除数据；旧手机版 v2 数据打开后自动迁移。

## PWA

GitHub Pages：https://haotische.github.io/score-insight-mobile/

用 Safari 打开后选择“添加到主屏幕”。PWA 底部导航为 CSS 模拟液态玻璃；有新版时会提示立即更新。

## IPA

Capacitor iOS 工程位于 `capacitor/`。推送 `main` 后由 GitHub Actions 在 `macos-15-intel` 上云编译未签名 IPA 并发布到 Releases，下载后用 AltStore 自签安装。

IPA 底部导航是原生 `UITabBar`，不是网页模拟：在 iOS 26 上由系统框架自动提供 Liquid Glass。网页内部跳转也会同步原生 tab 选中态。

## 版本

- 手机版 v3.0.1：修复考试冲突选择等细节；直接复用电脑版 v2.1.0 前端源码，仅 UI 移动化；IPA 原生液态玻璃标签栏，PWA CSS 液态玻璃
- 手机版 v2.0.0：按电脑版功能重做（已被 v3 取代）
- 手机版 v1.0.0：首版
