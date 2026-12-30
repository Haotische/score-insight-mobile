import UIKit
import WebKit
import Capacitor
import Security

/// IPA 原生外壳：UI 套壳原生组件。
/// - 底部导航：系统 UITabBarController 的 UITabBar，iOS 26+ 自动呈现
///   系统 Liquid Glass，不自绘。
/// - 顶部：系统 UINavigationBar（大标题 + 原生按钮），网页自绘工具栏在
///   IPA 中隐藏（mobile.css 的 native-tabbar 规则）。
/// - 「导入」不占底部标签：右上角「+ 导入」胶囊触发，原生 push
///   到导入页，返回回到原页面。
/// 网页层仍是电脑版前端原样复用，只承载页面内容；PWA 没有原生层，
/// 继续使用 mobile.css 的 CSS 液态玻璃模拟。
///
/// 与电脑版原 UI 逻辑的映射（desktop/web_app）：
/// - 电脑版是 macOS 结构：悬浮玻璃侧边栏 source list（分组 学习/数据/系统）
///   + 悬浮玻璃工具栏（全局 AI 状态 + 导入主操作）+ 内容页 page-head。
/// - 手机版按 HIG 换成 iOS 结构：侧边栏 -> 底部标签栏（总览/分析/
///   计划/试卷/设置，图表/报告为分析页内列表入口）；工具栏 -> 导航栏
///   trailing（AI 状态次要、导入主操作）；page-head 标题 -> 导航栏大标题，
///   页内操作留在内容区。玻璃只在导航层，内容层保持实底。
final class ScoreInsightRootViewController: UITabBarController, UITabBarControllerDelegate {
    fileprivate struct Tab {
        let page: String
        let title: String
        let symbol: String
    }

    // 底部 5 个标签：总览/分析/计划/试卷/设置。「图表」「报告」
    // 是「分析」页内列表入口；导入靠右上角胶囊原生 push。
    private let mainTabs: [Tab] = [
        Tab(page: "overview", title: "总览", symbol: "house"),
        Tab(page: "analysis", title: "分析", symbol: "waveform.path.ecg"),
        Tab(page: "plan", title: "计划", symbol: "checkmark.circle"),
        Tab(page: "papers", title: "试卷", symbol: "doc.text"),
        Tab(page: "settings", title: "设置", symbol: "gearshape")
    ]
    // 「分析」子页：分析/图表/报告，经分析页列表入口进入。
    private let analysisPages = ["analysis", "charts", "reports"]
    private var currentAnalysisPage = "analysis"

    private let bridgeViewController = CAPBridgeViewController()
    private var containers: [String: UIViewController] = [:]
    private var importViewController: PageContainerViewController?
    private var pageBeforeImport: String = "overview"
    private var lastSyncedPage: String = "overview"
    private var suppressImportPop = false
    private var currentHost: UIViewController?
    private var messageProxy: WeakScriptMessageHandler?
    private var keychainHandler: KeychainScriptHandler?
    private var handlerRegistered = false
    private var pendingPage: String?
    private var aiButtons: [UIButton] = []
    // 设置分类：原生分组列表（照原「更多」页），点行 push 详情。
    fileprivate struct SettingsCat {
        let id: String; let title: String; let symbol: String
    }
    fileprivate let settingsCats: [SettingsCat] = [
        SettingsCat(id: "ai", title: "AI", symbol: "sparkles"),
        SettingsCat(id: "study", title: "学生与学业", symbol: "book"),
        SettingsCat(id: "appearance", title: "外观",
                    symbol: "paintpalette"),
        SettingsCat(id: "system", title: "数据系统",
                    symbol: "internaldrive"),
        // 软件更新在设置页底部；关于不再单独入口，
        // 内容直接展示在设置列表最下面（见 SettingsListViewController）
        SettingsCat(id: "update", title: "软件更新",
                    symbol: "arrow.triangle.2.circlepath")
    ]
    private var settingsDetailViewController: PageContainerViewController?
    private var settingsDetailCat: String?

    override func viewDidLoad() {
        super.viewDidLoad()
        delegate = self
        tabBar.tintColor = .systemBlue

        var controllers: [UIViewController] = []
        for tab in mainTabs {
            // 设置页用原生分组列表，不用网页页签/仿列表。
            let container = tab.page == "settings"
                ? makeSettingsList()
                : makeContainer(title: tab.title)
            containers[tab.page] = container
            controllers.append(makeNavigationController(
                root: container, tab: tab))
        }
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
        addBarButtons(to: vc, brand: true)
        return vc
    }

    /// 设置页原生分组列表：insetGrouped 表格、蓝色图标、
    /// chevron，点行 push 到对应设置详情（网页内容承载表单）。
    private func makeSettingsList() -> UIViewController {
        let vc = SettingsListViewController(cats: settingsCats)
        vc.title = "设置"
        vc.navigationItem.largeTitleDisplayMode = .always
        addBarButtons(to: vc, brand: true)
        vc.onSelect = { [weak self] cat in
            self?.openSettingsDetail(cat: cat)
        }
        return vc
    }

    private func openSettingsDetail(cat: SettingsCat) {
        guard let nav = selectedViewController as? UINavigationController
        else { return }
        let detail: PageContainerViewController
        if let existing = settingsDetailViewController {
            detail = existing
        } else {
            detail = PageContainerViewController()
            detail.view.backgroundColor = .systemBackground
            detail.navigationItem.largeTitleDisplayMode = .never
            addBarButtons(to: detail)
            settingsDetailViewController = detail
        }
        detail.title = cat.title
        settingsDetailCat = cat.id
        hostBridge(in: detail)
        if nav.topViewController !== detail {
            nav.pushViewController(detail, animated: true)
        }
        navigateWeb(to: "settings")
        selectSettingsCat(cat.id, attempts: 8)
    }

    /// 网页设置页切到指定分类（分类列表本身已原生化，
    /// 网页里只留对应设置内容）。
    private func selectSettingsCat(_ id: String, attempts: Int) {
        let script = """
        (function () {
          var b = document.querySelector('[data-settings-cat="\(id)"]');
          if (!b) return false;
          b.click();
          var pane = document.querySelector(
            '[data-settings-pane="\(id)"]');
          return !!(pane && !pane.hidden);
        })();
        """
        bridgeViewController.webView?.evaluateJavaScript(script) {
            [weak self] result, _ in
            if (result as? Bool) != true, attempts > 0 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                    self?.selectSettingsCat(id, attempts: attempts - 1)
                }
            }
        }
    }

    private func makeNavigationController(root: UIViewController, tab: Tab) -> UINavigationController {
        let nav = UINavigationController(rootViewController: root)
        nav.navigationBar.prefersLargeTitles = true
        nav.tabBarItem = UITabBarItem(
            title: tab.title,
            image: UIImage(systemName: tab.symbol),
            selectedImage: UIImage(systemName: tab.symbol + ".fill"))
        nav.tabBarItem.accessibilityLabel = tab.title
        return nav
    }

    /// 原生导航栏按钮，按电脑版工具栏原样式（app.css .capsule）：
    /// 高 30、字号 12 semibold；AI 胶囊透明无填充无边框、只有文字
    /// 变色（未配置棕橙、已就绪绿），导入是蓝色填充胶囊白字。
    /// 两者并排在系统导航栏的玻璃容器里（单层玻璃，不再给 AI
    /// 胶囊套自己的玻璃填充，避免玻璃叠玻璃）。
    private func addBarButtons(to vc: UIViewController, brand: Bool = false) {
        if brand {
            // 左上角原图标 +「成绩洞察」文字标识（仅主页面；
            // 子页面保留系统返回按钮，不冲突）
            let icon = UIImageView(image: UIImage(named: "BrandIcon"))
            icon.contentMode = .scaleAspectFit
            icon.layer.cornerRadius = 6
            icon.clipsToBounds = true
            icon.translatesAutoresizingMaskIntoConstraints = false
            let label = UILabel()
            label.text = "成绩洞察"
            label.font = .systemFont(ofSize: 15, weight: .semibold)
            let brandStack = UIStackView(arrangedSubviews: [icon, label])
            brandStack.axis = .horizontal
            brandStack.alignment = .center
            brandStack.spacing = 7
            NSLayoutConstraint.activate([
                icon.widthAnchor.constraint(equalToConstant: 26),
                icon.heightAnchor.constraint(equalToConstant: 26)
            ])
            vc.navigationItem.leftBarButtonItem =
                UIBarButtonItem(customView: brandStack)
        }
        let aiButton = makeCapsuleButton(
            title: "AI 未配置", prominent: false,
            action: #selector(aiTapped))
        aiButton.accessibilityLabel = "AI 未配置"
        aiButtons.append(aiButton)
        let importButton = makeCapsuleButton(
            title: "+ 导入", prominent: true,
            action: #selector(importTapped))
        importButton.accessibilityLabel = "导入"
        // 两个胶囊装进同一个紧凑容器再作为单个 bar item：
        // 此前两个 customView 被系统玻璃容器各自撑高撑宽，
        // 容器变成又宽又高的胖胶囊、导入按钮被压扁。
        // 容器高 38（胶囊 30 + 上下各 4），宽度贴合内容，
        // 系统玻璃只包这一层，单层玻璃。
        let stack = UIStackView(arrangedSubviews: [aiButton, importButton])
        stack.axis = .horizontal
        stack.alignment = .center
        stack.spacing = 2
        stack.translatesAutoresizingMaskIntoConstraints = false
        let container = UIView()
        container.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            stack.topAnchor.constraint(
                equalTo: container.topAnchor, constant: 4),
            stack.bottomAnchor.constraint(
                equalTo: container.bottomAnchor, constant: -4),
            container.heightAnchor.constraint(equalToConstant: 38)
        ])
        vc.navigationItem.rightBarButtonItem =
            UIBarButtonItem(customView: container)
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
        // 上下内边距给足，让胶囊固有高度就是 30，
        // 不靠外部约束硬撑（此前 top/bottom 为 0，
        // 导入按钮在系统容器里被压扁）。
        config.contentInsets = NSDirectionalEdgeInsets(
            top: 7, leading: prominent ? 16 : 13,
            bottom: 7, trailing: prominent ? 16 : 13)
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
        button.setContentHuggingPriority(.required, for: .horizontal)
        button.setContentCompressionResistancePriority(
            .required, for: .horizontal)
        button.setContentCompressionResistancePriority(
            .required, for: .vertical)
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
        // 网页底色与原生标题区统一为系统背景色，消除接缝，
        // 标题、胶囊、内容看起来在同一图层。
        bridgeViewController.view.backgroundColor = .systemBackground
        if let webView = bridgeViewController.webView {
            webView.backgroundColor = .systemBackground
            webView.scrollView.backgroundColor = .systemBackground
            webView.isOpaque = true
        }
        host.addChild(bridgeViewController)
        bridgeViewController.view.translatesAutoresizingMaskIntoConstraints = false
        host.view.addSubview(bridgeViewController.view)
        // 网页顶边钉在安全区顶边（导航栏含大标题的下方），静止时
        // 内容不与大标题/右上角胶囊重叠，也不用 CSS 猜导航栏高度。
        // 底部仍延伸到屏幕底边，内容从液态玻璃标签栏下方穿过。
        let topAnchor = host.view.safeAreaLayoutGuide.topAnchor
        let topConstant: CGFloat = 0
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

    /// 导入页原生 push 到当前标签的导航栈；返回时回到进入前的页面。
    private func openImportPage() {
        guard let nav = selectedViewController as? UINavigationController
        else { return }
        let importVC: PageContainerViewController
        if let existing = importViewController {
            importVC = existing
        } else {
            importVC = PageContainerViewController()
            importVC.title = "导入"
            importVC.view.backgroundColor = .systemBackground
            importVC.navigationItem.largeTitleDisplayMode = .always
            addBarButtons(to: importVC)
            importVC.onWillPop = { [weak self] in
                guard let self, !self.suppressImportPop else { return }
                let back = self.pageBeforeImport
                if self.analysisPages.contains(back),
                   let index = self.mainTabs.firstIndex(
                       where: { $0.page == "analysis" }) {
                    self.selectedIndex = index
                    if let container = self.containers["analysis"] {
                        self.hostBridge(in: container)
                    }
                } else if back == "settings",
                          let detail = self.settingsDetailViewController {
                    self.hostBridge(in: detail)
                } else if back != "settings",
                          let container = self.containers[back] {
                    self.hostBridge(in: container)
                }
                self.navigateWeb(to: back)
            }
            importViewController = importVC
        }
        hostBridge(in: importVC)
        if nav.topViewController !== importVC {
            nav.pushViewController(importVC, animated: true)
        }
    }

    private func popImportIfNeeded() {
        guard let importVC = importViewController,
              let nav = importVC.navigationController,
              nav.topViewController === importVC else { return }
        suppressImportPop = true
        nav.popViewController(animated: false)
        suppressImportPop = false
    }

    // MARK: - Tab selection

    func tabBarController(_ tabBarController: UITabBarController,
                          didSelect viewController: UIViewController) {
        let index = selectedIndex
        guard index < mainTabs.count else { return }
        popImportIfNeeded()
        let tab = mainTabs[index]
        if tab.page == "settings" {
            // 原生列表页：不承载网页、不改网页当前页。
            return
        }
        if let container = containers[tab.page] {
            hostBridge(in: container)
        }
        // 切回分析标签时回到离开前的分析子页（图表/报告列表入口进入），
        // 重新承载网页并导航，避免子页面切回空白。
        navigateWeb(to: tab.page == "analysis" ? currentAnalysisPage : tab.page)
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
                  let body = message.body as? [String: Any] else { return }
            if body["chrome"] as? String == "state" {
                // 弹层/首启期间隐藏原生底栏，遮罩层级统一；
                // 首启另隐藏导航栏胶囊，避免重复入口。
                let hideTab = body["hideTabBar"] as? Bool ?? false
                let hideButtons = body["hideBarButtons"] as? Bool ?? false
                self.tabBar.isHidden = hideTab
                for nav in self.viewControllers ?? [] {
                    let root = (nav as? UINavigationController)?
                        .viewControllers.first
                    root?.navigationItem.rightBarButtonItem?.customView?.isHidden = hideButtons
                }
                return
            }
            guard let page = body["page"] as? String else { return }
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
        let keychain = KeychainScriptHandler()
        keychainHandler = keychain
        webView.configuration.userContentController.addScriptMessageHandler(
            keychain, contentWorld: .page, name: "scoreInsightKeychain")
        handlerRegistered = true
    }

    /// 网页内部跳转时同步原生选中态与宿主容器。
    private func syncSelection(toPage page: String) {
        if page != "import" { popImportIfNeeded() }
        if analysisPages.contains(page) {
            currentAnalysisPage = page
            // 图表/报告为分析页内列表入口：选中分析标签。
            if let index = mainTabs.firstIndex(where: { $0.page == "analysis" }),
               selectedIndex != index {
                selectedIndex = index
            }
            if let container = containers["analysis"] {
                hostBridge(in: container)
            }
        } else if page == "settings" {
            // 网页内跳转到设置（如点 AI 胶囊）：切到设置标签并
            // push 原生详情；已在详情页时不重复 push。
            if let index = mainTabs.firstIndex(
                where: { $0.page == "settings" }), selectedIndex != index {
                selectedIndex = index
            }
            let nav = selectedViewController as? UINavigationController
            if nav?.topViewController !== settingsDetailViewController,
               nav?.topViewController !== importViewController {
                let cat = settingsCats.first(
                    where: { $0.id == (settingsDetailCat ?? "ai") })
                    ?? settingsCats[0]
                openSettingsDetail(cat: cat)
            } else if let detail = settingsDetailViewController,
                      nav?.topViewController === detail {
                hostBridge(in: detail)
            }
        } else if let index = mainTabs.firstIndex(where: { $0.page == page }) {
            if selectedIndex != index { selectedIndex = index }
            if let container = containers[page] {
                hostBridge(in: container)
            }
        } else if page == "import" {
            if lastSyncedPage != "import" {
                pageBeforeImport = lastSyncedPage
            }
            openImportPage()
        }
        lastSyncedPage = page
    }
}

/// 导入页容器：被原生返回弹出时通知外壳恢复原页面。
private final class PageContainerViewController: UIViewController {
    var onWillPop: (() -> Void)?
    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        if isMovingFromParent { onWillPop?() }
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

/// 设置分类原生分组列表（insetGrouped）：圆角卡片行、左侧蓝色
/// 图标、文字、右侧 chevron，与原「更多」页同一套原生样式。
private final class SettingsListViewController: UITableViewController {
    private let cats: [ScoreInsightRootViewController.SettingsCat]
    var onSelect: ((ScoreInsightRootViewController.SettingsCat) -> Void)?

    init(cats: [ScoreInsightRootViewController.SettingsCat]) {
        self.cats = cats
        super.init(style: .insetGrouped)
    }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }

    override func viewDidLoad() {
        super.viewDidLoad()
        tableView.rowHeight = 54
        tableView.register(UITableViewCell.self,
                           forCellReuseIdentifier: "settingsCat")
    }
    override func numberOfSections(in tableView: UITableView) -> Int { 3 }
    override func tableView(_ tableView: UITableView,
                            numberOfRowsInSection section: Int) -> Int {
        section == 0 ? min(4, cats.count) : (section == 1 ? max(0, cats.count - 4) : 2)
    }
    private func cat(at indexPath: IndexPath) -> ScoreInsightRootViewController.SettingsCat {
        cats[indexPath.section == 0 ? indexPath.row : 4 + indexPath.row]
    }
    override func tableView(_ tableView: UITableView,
                            cellForRowAt indexPath: IndexPath)
        -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(
            withIdentifier: "settingsCat", for: indexPath)
        if indexPath.section == 2 {
            // 关于内容直接展示在设置页最下面，不再单独入口
            var config = cell.defaultContentConfiguration()
            config.text = indexPath.row == 0 ? "开发者" : "当前版本"
            config.secondaryText = indexPath.row == 0 ? "Haotische" : "3.2.5"
            config.textProperties.font = .systemFont(ofSize: 15)
            config.secondaryTextProperties.font = .systemFont(ofSize: 15)
            config.prefersSideBySideTextAndSecondaryText = true
            cell.contentConfiguration = config
            cell.accessoryType = .none
            cell.selectionStyle = .none
            return cell
        }
        let cat = cat(at: indexPath)
        var config = cell.defaultContentConfiguration()
        config.text = cat.title
        config.textProperties.font = .systemFont(ofSize: 16)
        config.image = UIImage(systemName: cat.symbol)
        config.imageProperties.tintColor = .systemBlue
        config.imageToTextPadding = 12
        cell.contentConfiguration = config
        cell.accessoryType = .disclosureIndicator
        return cell
    }
    override func tableView(_ tableView: UITableView,
                            didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        guard indexPath.section < 2 else { return }
        onSelect?(cat(at: indexPath))
    }
    override func tableView(_ tableView: UITableView,
                            titleForHeaderInSection section: Int) -> String? {
        section == 2 ? "关于" : nil
    }
    override func tableView(_ tableView: UITableView,
                            titleForFooterInSection section: Int) -> String? {
        section == 2 ? "分析结果供学习规划参考，不构成升学承诺。" : nil
    }
}

/// API Key 钥匙串桥：网页层经 scoreInsightKeychain 消息存取，
/// Key 只进系统钥匙串，不落 localStorage 明文。
private final class KeychainScriptHandler: NSObject,
    WKScriptMessageHandlerWithReply {
    private let service = "com.haotische.scoreinsight"
    private let account = "ai-api-key"

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        guard let body = message.body as? [String: Any],
              let action = body["action"] as? String else {
            replyHandler(nil, "bad request")
            return
        }
        switch action {
        case "get":
            replyHandler(readKey() ?? "", nil)
        case "set":
            let value = body["value"] as? String ?? ""
            if value.isEmpty {
                deleteKey()
                replyHandler("", nil)
            } else if writeKey(value) {
                replyHandler("", nil)
            } else {
                replyHandler(nil, "keychain write failed")
            }
        case "delete":
            deleteKey()
            replyHandler("", nil)
        default:
            replyHandler(nil, "unknown action")
        }
    }

    private func baseQuery() -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: service,
         kSecAttrAccount as String: account]
    }

    private func readKey() -> String? {
        var query = baseQuery()
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private func writeKey(_ value: String) -> Bool {
        deleteKey()
        var attrs = baseQuery()
        attrs[kSecValueData as String] = Data(value.utf8)
        attrs[kSecAttrAccessible as String] =
            kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(attrs as CFDictionary, nil) == errSecSuccess
    }

    private func deleteKey() {
        SecItemDelete(baseQuery() as CFDictionary)
    }
}
