import UIKit
import WebKit
import Capacitor

/// IPA 原生外壳：UI 套壳原生组件。
/// - 底部导航：系统 UITabBarController 的 UITabBar，iOS 26+ 自动呈现
///   系统 Liquid Glass，不自绘。
/// - 顶部：系统 UINavigationBar（大标题 + 原生按钮），网页自绘工具栏在
///   IPA 中隐藏（mobile.css 的 native-tabbar 规则）。
/// - 「更多」：原生 UITableView 列表，点选后原生 push 到对应页面。
/// 网页层仍是电脑版前端原样复用，只承载页面内容；PWA 没有原生层，
/// 继续使用 mobile.css 的 CSS 液态玻璃模拟。
///
/// 与电脑版原 UI 逻辑的映射（desktop/web_app）：
/// - 电脑版是 macOS 结构：悬浮玻璃侧边栏 source list（分组 学习/数据/系统）
///   + 悬浮玻璃工具栏（全局 AI 状态 + 导入主操作）+ 内容页 page-head。
/// - 手机版按 HIG 换成 iOS 结构：侧边栏分组 -> 底部标签栏（学习组核心
///   4 页）+「更多」原生列表（保留原分组 section）；工具栏 -> 导航栏
///   trailing（AI 状态次要、导入主操作）；page-head 标题 -> 导航栏大标题，
///   页内操作留在内容区。玻璃只在导航层，内容层保持实底。
final class ScoreInsightRootViewController: UITabBarController, UITabBarControllerDelegate {
    fileprivate struct Tab {
        let page: String
        let title: String
        let symbol: String
    }

    // 底部 5 个入口：总览/分析/计划/试卷/更多。「图表」「报告」
    // 移入「分析」页顶部分段切换；导入/设置在「更多」原生列表里。
    private let mainTabs: [Tab] = [
        Tab(page: "overview", title: "总览", symbol: "house"),
        Tab(page: "analysis", title: "分析", symbol: "waveform.path.ecg"),
        Tab(page: "plan", title: "计划", symbol: "checkmark.circle"),
        Tab(page: "papers", title: "试卷", symbol: "doc.text")
    ]
    private let moreTabs: [Tab] = [
        Tab(page: "import", title: "导入", symbol: "square.and.arrow.down"),
        Tab(page: "settings", title: "设置", symbol: "gearshape")
    ]
    // 「分析」页内分段：分析/图表/报告，切换显示对应原页面内容。
    private let analysisPages = ["analysis", "charts", "reports"]
    private var analysisSegment: UISegmentedControl?

    private let bridgeViewController = CAPBridgeViewController()
    private var containers: [String: UIViewController] = [:]
    private var moreListViewController: MoreListViewController?
    private var moreWebViewController: UIViewController?
    private var currentHost: UIViewController?
    private var messageProxy: WeakScriptMessageHandler?
    private var handlerRegistered = false
    private var pendingPage: String?
    private var aiButtons: [UIButton] = []

    override func viewDidLoad() {
        super.viewDidLoad()
        delegate = self
        tabBar.tintColor = .systemBlue

        var controllers: [UIViewController] = []
        for tab in mainTabs {
            let container = makeContainer(title: tab.title)
            containers[tab.page] = container
            controllers.append(makeNavigationController(
                root: container, tab: tab))
        }
        if let analysis = containers["analysis"] {
            addAnalysisSegment(to: analysis)
        }
        let moreList = MoreListViewController(sections: [
            ("数据", [moreTabs[0]]),
            ("系统", [moreTabs[1]])
        ]) { [weak self] tab in
            self?.openMorePage(tab)
        }
        moreList.title = "更多"
        moreListViewController = moreList
        let moreTab = Tab(page: "more", title: "更多", symbol: "ellipsis.circle")
        controllers.append(makeNavigationController(root: moreList, tab: moreTab))
        viewControllers = controllers
        selectedIndex = 0

        if let first = containers[mainTabs[0].page] {
            hostBridge(in: first)
        }
        registerMessageHandlerIfNeeded()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        registerMessageHandlerIfNeeded()
        if let page = pendingPage {
            navigateWeb(to: page)
        }
    }

    // MARK: - Native chrome construction

    private func makeContainer(title: String) -> UIViewController {
        let vc = UIViewController()
        vc.title = title
        vc.view.backgroundColor = .systemBackground
        vc.navigationItem.largeTitleDisplayMode = .always
        addBarButtons(to: vc)
        return vc
    }

    /// 「分析」页顶部原生分段控件：分析/图表/报告。
    /// 网页视图顶边钉在分段控件下方（见 hostBridge），不重叠。
    private func addAnalysisSegment(to vc: UIViewController) {
        let segment = UISegmentedControl(items: ["分析", "图表", "报告"])
        segment.selectedSegmentIndex = 0
        segment.translatesAutoresizingMaskIntoConstraints = false
        segment.addTarget(self, action: #selector(analysisSegmentChanged),
                          for: .valueChanged)
        vc.view.addSubview(segment)
        NSLayoutConstraint.activate([
            segment.leadingAnchor.constraint(
                equalTo: vc.view.leadingAnchor, constant: 16),
            segment.trailingAnchor.constraint(
                equalTo: vc.view.trailingAnchor, constant: -16),
            segment.topAnchor.constraint(
                equalTo: vc.view.safeAreaLayoutGuide.topAnchor, constant: 8),
            segment.heightAnchor.constraint(equalToConstant: 32)
        ])
        analysisSegment = segment
    }

    @objc private func analysisSegmentChanged() {
        guard let segment = analysisSegment,
              analysisPages.indices.contains(segment.selectedSegmentIndex)
        else { return }
        navigateWeb(to: analysisPages[segment.selectedSegmentIndex])
    }

    private func makeNavigationController(root: UIViewController, tab: Tab) -> UINavigationController {
        let nav = UINavigationController(rootViewController: root)
        nav.navigationBar.prefersLargeTitles = true
        nav.tabBarItem = UITabBarItem(
            title: tab.title,
            image: UIImage(systemName: tab.symbol),
            selectedImage: UIImage(systemName: tab.symbol + ".fill"))
        nav.tabBarItem.accessibilityLabel = tab.title
        if root is MoreListViewController {
            addBarButtons(to: root)
        }
        return nav
    }

    /// 原生导航栏按钮，按电脑版工具栏原样式（app.css .capsule）：
    /// 高 30、字号 12 semibold；AI 胶囊透明无填充无边框、只有文字
    /// 变色（未配置棕橙、已就绪绿），导入是蓝色填充胶囊白字。
    /// 两者并排在系统导航栏的玻璃容器里（单层玻璃，不再给 AI
    /// 胶囊套自己的玻璃填充，避免玻璃叠玻璃）。
    private func addBarButtons(to vc: UIViewController) {
        let aiButton = makeCapsuleButton(
            title: "AI 未配置", prominent: false,
            action: #selector(aiTapped))
        aiButton.accessibilityLabel = "AI 未配置"
        aiButtons.append(aiButton)
        let importButton = makeCapsuleButton(
            title: "+ 导入", prominent: true,
            action: #selector(importTapped))
        importButton.accessibilityLabel = "导入"
        vc.navigationItem.rightBarButtonItems = [
            UIBarButtonItem(customView: importButton),
            UIBarButtonItem(customView: aiButton)
        ]
    }

    /// AI 状态文字色：浅色用电脑版原色，深色提亮保证可读。
    private func aiStatusColor(ready: Bool) -> UIColor {
        UIColor { traits in
            if traits.userInterfaceStyle == .dark {
                return ready
                    ? UIColor(red: 0.24, green: 0.81, blue: 0.48, alpha: 1)
                    : UIColor(red: 0.91, green: 0.64, blue: 0.24, alpha: 1)
            }
            return ready
                ? UIColor(red: 0.09, green: 0.45, blue: 0.27, alpha: 1) // #177245
                : UIColor(red: 0.60, green: 0.36, blue: 0.00, alpha: 1) // #9a5b00
        }
    }

    private func makeCapsuleButton(title: String, prominent: Bool,
                                   action: Selector) -> UIButton {
        var config: UIButton.Configuration =
            prominent ? .filled() : .plain()
        config.title = title
        config.cornerStyle = .capsule
        // 原样式内边距：AI 胶囊 0 13，导入 0 16；高度固定 30。
        config.contentInsets = NSDirectionalEdgeInsets(
            top: 0, leading: prominent ? 16 : 13,
            bottom: 0, trailing: prominent ? 16 : 13)
        config.titleTextAttributesTransformer =
            UIConfigurationTextAttributesTransformer { attrs in
                var attrs = attrs
                attrs.font = .systemFont(ofSize: 12, weight: .semibold)
                return attrs
            }
        if prominent {
            config.baseBackgroundColor = .systemBlue
            config.baseForegroundColor = .white
        } else {
            config.baseBackgroundColor = .clear
            config.baseForegroundColor = aiStatusColor(ready: false)
        }
        let button = UIButton(configuration: config)
        button.heightAnchor.constraint(equalToConstant: 30).isActive = true
        button.addTarget(self, action: action, for: .touchUpInside)
        return button
    }

    @objc private func importTapped() {
        // 复用网页原有导入入口的跳转（go("import")），原生层只负责呈现。
        evaluateWeb("document.getElementById('toolbarImport')?.click();")
    }

    @objc private func aiTapped() {
        evaluateWeb("document.getElementById('toolbarAi')?.click();")
    }

    private func evaluateWeb(_ script: String) {
        bridgeViewController.webView?.evaluateJavaScript(script, completionHandler: nil)
    }

    // MARK: - Hosting the shared web content

    private func hostBridge(in host: UIViewController) {
        guard currentHost !== host else { return }
        currentHost = host
        bridgeViewController.willMove(toParent: nil)
        bridgeViewController.view.removeFromSuperview()
        bridgeViewController.removeFromParent()
        host.addChild(bridgeViewController)
        bridgeViewController.view.translatesAutoresizingMaskIntoConstraints = false
        host.view.addSubview(bridgeViewController.view)
        // 网页顶边钉在安全区顶边（导航栏含大标题的下方），静止时
        // 内容不与大标题/右上角胶囊重叠，也不用 CSS 猜导航栏高度。
        // 「分析」页还要让出顶部分段控件的高度。
        // 底部仍延伸到屏幕底边，内容从液态玻璃标签栏下方穿过。
        let topAnchor: NSLayoutYAxisAnchor
        let topConstant: CGFloat
        if host === containers["analysis"], let segment = analysisSegment {
            host.view.bringSubviewToFront(segment)
            topAnchor = segment.bottomAnchor
            topConstant = 8
        } else {
            topAnchor = host.view.safeAreaLayoutGuide.topAnchor
            topConstant = 0
        }
        NSLayoutConstraint.activate([
            bridgeViewController.view.leadingAnchor.constraint(equalTo: host.view.leadingAnchor),
            bridgeViewController.view.trailingAnchor.constraint(equalTo: host.view.trailingAnchor),
            bridgeViewController.view.topAnchor.constraint(
                equalTo: topAnchor, constant: topConstant),
            bridgeViewController.view.bottomAnchor.constraint(equalTo: host.view.bottomAnchor)
        ])
        bridgeViewController.didMove(toParent: host)
        registerMessageHandlerIfNeeded()
    }

    private func openMorePage(_ tab: Tab) {
        selectedIndex = mainTabs.count
        guard let nav = viewControllers?[mainTabs.count] as? UINavigationController else { return }
        let webVC: UIViewController
        if let existing = moreWebViewController {
            webVC = existing
        } else {
            webVC = makeContainer(title: tab.title)
            moreWebViewController = webVC
        }
        webVC.title = tab.title
        hostBridge(in: webVC)
        if nav.topViewController !== webVC {
            nav.pushViewController(webVC, animated: true)
        }
        navigateWeb(to: tab.page)
    }

    // MARK: - Tab selection

    func tabBarController(_ tabBarController: UITabBarController,
                          didSelect viewController: UIViewController) {
        let index = selectedIndex
        guard index < mainTabs.count else { return } // 「更多」显示原生列表
        let tab = mainTabs[index]
        if let container = containers[tab.page] {
            hostBridge(in: container)
        }
        if tab.page == "analysis", let segment = analysisSegment,
           analysisPages.indices.contains(segment.selectedSegmentIndex) {
            navigateWeb(to: analysisPages[segment.selectedSegmentIndex])
        } else {
            navigateWeb(to: tab.page)
        }
    }

    // MARK: - Web bridge

    private func navigateWeb(to page: String) {
        pendingPage = page
        guard let webView = bridgeViewController.webView else { return }
        let script = """
        (function () {
          document.documentElement.classList.add('native-tabbar');
          if (window.__SI_NATIVE_NAVIGATE__) {
            return window.__SI_NATIVE_NAVIGATE__('\(page)');
          }
          return false;
        })();
        """
        webView.evaluateJavaScript(script) { [weak self] result, _ in
            if (result as? Bool) == true {
                self?.pendingPage = nil
            } else {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                    if self?.pendingPage == page {
                        self?.navigateWeb(to: page)
                    }
                }
            }
        }
    }

    private func registerMessageHandlerIfNeeded() {
        guard !handlerRegistered,
              let webView = bridgeViewController.webView else { return }
        let proxy = WeakScriptMessageHandler { [weak self] message in
            guard let self,
                  let body = message.body as? [String: Any],
                  let page = body["page"] as? String else { return }
            if let aiReady = body["aiReady"] as? Bool {
                for button in self.aiButtons {
                    button.configuration?.title =
                        aiReady ? "AI 已就绪" : "AI 未配置"
                    button.configuration?.baseForegroundColor =
                        self.aiStatusColor(ready: aiReady)
                    button.accessibilityLabel =
                        aiReady ? "AI 已就绪" : "AI 未配置"
                }
            }
            self.syncSelection(toPage: page)
        }
        messageProxy = proxy
        webView.configuration.userContentController.add(proxy, name: "scoreInsightTab")
        handlerRegistered = true
    }

    /// 网页内部跳转时同步原生选中态与宿主容器。
    private func syncSelection(toPage page: String) {
        if let segmentIndex = analysisPages.firstIndex(of: page) {
            // 图表/报告已移入「分析」：选中分析标签并同步分段。
            if let index = mainTabs.firstIndex(where: { $0.page == "analysis" }),
               selectedIndex != index {
                selectedIndex = index
            }
            if let container = containers["analysis"] {
                hostBridge(in: container)
            }
            analysisSegment?.selectedSegmentIndex = segmentIndex
        } else if let index = mainTabs.firstIndex(where: { $0.page == page }) {
            if selectedIndex != index { selectedIndex = index }
            if let container = containers[page] {
                hostBridge(in: container)
            }
        } else if let tab = moreTabs.first(where: { $0.page == page }) {
            // 已在「更多」页面容器中时不重复 push
            if currentHost !== moreWebViewController || selectedIndex != mainTabs.count {
                openMorePage(tab)
            } else {
                moreWebViewController?.title = tab.title
            }
        }
    }
}

/// 「更多」原生列表：导入/设置，系统表格样式。
private final class MoreListViewController: UITableViewController {
    private let sections: [(String, [ScoreInsightRootViewController.Tab])]
    private let onSelect: (ScoreInsightRootViewController.Tab) -> Void

    init(sections: [(String, [ScoreInsightRootViewController.Tab])],
         onSelect: @escaping (ScoreInsightRootViewController.Tab) -> Void) {
        self.sections = sections
        self.onSelect = onSelect
        super.init(style: .insetGrouped)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    override func numberOfSections(in tableView: UITableView) -> Int {
        sections.count
    }

    override func tableView(_ tableView: UITableView,
                            titleForHeaderInSection section: Int) -> String? {
        sections[section].0
    }

    override func tableView(_ tableView: UITableView,
                            numberOfRowsInSection section: Int) -> Int {
        sections[section].1.count
    }

    override func tableView(_ tableView: UITableView,
                            cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: "more")
            ?? UITableViewCell(style: .default, reuseIdentifier: "more")
        let tab = sections[indexPath.section].1[indexPath.row]
        cell.textLabel?.text = tab.title
        cell.imageView?.image = UIImage(systemName: tab.symbol)
        cell.imageView?.tintColor = .systemBlue
        cell.accessoryType = .disclosureIndicator
        return cell
    }

    override func tableView(_ tableView: UITableView,
                            didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        onSelect(sections[indexPath.section].1[indexPath.row])
    }
}


private final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    private let handler: (WKScriptMessage) -> Void

    init(_ handler: @escaping (WKScriptMessage) -> Void) {
        self.handler = handler
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        handler(message)
    }
}
