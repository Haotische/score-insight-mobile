# 成绩洞察 手机版（PWA + IPA）v1.0.0

同一套网页代码，两种形态。数据存本机 localStorage，与程序分离：更新程序不清数据；另有 JSON 导入导出兜底，换机不丢。

## 功能
- 录入考试（名称/日期/六科分数/年排可选），总分自动算（赋分 /600）
- 总览：最近总分、总分趋势折线、各科雷达（最近一次 vs 个人历史平均，无中心填充，分数与平均并排标注）、单科趋势
- 数据：导出/导入 JSON 备份、清空
- 预置示例：高二上期中 语78 数84 英63 物100 化91 生100，总分516，年排5/242（可删）
- Apple 风格黑白极简，放大镜图标

## PWA（仓库根目录）
GitHub Pages：https://haotische.github.io/score-insight-mobile/ 手机浏览器打开 → 添加到主屏幕。
备用直达：https://cdn.statically.io/gh/Haotische/score-insight-mobile/main/index.html
更新机制：service worker 版本化缓存；发新版改 sw.js 里的 CACHE 版本号 + version.json，
用户打开时自动检测，底部弹出「有新版本可用」→ 点立即更新。数据页也有「检查更新」。

## IPA（capacitor/）
Capacitor 工程已生成（含 ios/ 原生工程、App 图标已替换）。本机是 Linux 无 Xcode，无法本地编译，
走 GitHub Actions 云端 macOS 编译未签名 IPA：
推到 main 即自动云编译；也可 Actions 页手动 Run workflow「Build unsigned IPA」，或打 v* tag。
编译产物发布到 Releases（ScoreInsight-unsigned.ipa），下载后用 AltStore 自签安装；Actions artifact 里也有同一份。
更新机制：把 PWA 部署地址的 version.json 填到 www/index.html 的 UPDATE_URL，
IPA 启动时比对版本，有新版弹窗提示下载新 IPA 覆盖安装，数据不丢。
发新版：改 www 代码 → 同步改 version.json 与 APP_VERSION → 打 tag 触发云编译。

## 目录
- 根目录 网页版全部文件（index.html / manifest.json / sw.js / version.json / icons/），GitHub Pages 直接托管
- capacitor/ iOS 工程（www/ 是同一套网页，ios/ 原生工程）
- .github/workflows/build-ipa.yml 云编译未签名 IPA 并发布到 Releases
