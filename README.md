# 成绩洞察 手机版（PWA + IPA）v2.0.0

手机版。基于电脑版（Windows 桌面版）v2.1.0 源码重做，数据口径与电脑版一致。
电脑版源码在私人仓库 score-insight-source；本仓库是手机版。

同一套网页代码，两种形态。数据存本机 localStorage，与程序分离：更新程序不清数据；
旧手机版 v1 数据打开即自动迁移。导入导出 JSON 与电脑版数据表结构对应
（exams / exam_results / scores / student_goals / score_losses / action_items），可互通。

## 功能（对齐电脑版核心）
- 考试增删改：名称/日期/年级/学期/类型/备注、年级与班级排名及人数
- 九科原始分 + 赋分 + 单科年排；选科组合（3+1+2 / 3+3）决定赋分口径：
  3+1+2 仅再选两科按赋分计入总分，与电脑版 analysis.py 一致
- 总览：最近总分（赋分优先）、得分率、排名及变化、总分趋势、排名趋势、
  学科画像雷达（最近 vs 历史平均）、各科变化贡献
- 分析：单科趋势、平均/最高/最低/波动 σ、各科一览、赋分收益
- 计划：目标总分/年排与差距、按各科剩余空间分解补分；
  失分登记（科目/知识点/原因）与最该补的 3 个点；行动计划待做/进行中/已完成
- 我的：姓名/班级/选科组合/模式、导出导入备份、检查更新
- 深色模式跟随系统；预置示例：高二上期中总分 516，年排 5/242（可删）

未做（电脑版重功能）：试卷库与试卷文件、AI 报告生成、手写识别、
Excel 成绩单导入、全年级队列排名补全、PDF 导出、Ctrl+K 全局搜索。

## PWA（仓库根目录）
GitHub Pages：https://haotische.github.io/score-insight-mobile/ 手机浏览器打开 → 添加到主屏幕。
更新机制：service worker 版本化缓存；发新版改 sw.js 的 CACHE 版本号 + version.json，
用户打开/回到前台时自动检测，底部弹出「有新版本可用」→ 点立即更新。

## IPA（capacitor/）
Capacitor 工程（含 ios/ 原生工程）。推 main 自动云编译未签名 IPA
（GitHub Actions macos-15-intel），发布到 Releases，AltStore 自签安装。
IPA 启动时比对 Pages 的 version.json，有新版弹窗提示下载新 IPA 覆盖安装，数据不丢。
发新版：改根目录与 capacitor/www 两处代码 → 同步 version.json / APP_VERSION / sw.js CACHE
→ workflow 里 TAG 改新版本号 → 推送触发云编译。

## 版本
- 手机版 v2.0.0（2026-12-26）：基于电脑版 v2.1.0 源码重做，功能对齐核心
- 手机版 v1.0.0：首版重写（六科录入、总分趋势、雷达、单科趋势、导入导出）
