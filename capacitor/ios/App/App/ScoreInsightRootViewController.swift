import UIKit
import WebKit
import Capacitor

/// IPA 原生外壳：网页层仍是电脑版前端原样复用，底部导航改用系统 UITabBar。
/// iOS 26 上 UITabBar 自动呈现系统 Liquid Glass；旧系统为系统毛玻璃标签栏。
/// PWA 没有原生层，继续使用 mobile.css 的 CSS 液态玻璃模拟。
final class ScoreInsightRootViewController: UIViewController, UITabBarDelegate {
    private struct Tab {
        let page: String
        let title: String
        let symbol: String
    }

    private let tabs: [Tab] = [
        Tab(page: "overview", title: "总览", symbol: "house"),
        Tab(page: "charts", title: "图表", symbol: "chart.bar"),
        Tab(page: "analysis", title: "分析", symbol: "waveform.path.ecg"),
        Tab(page: "papers", title: "试卷", symbol: "doc.text"),
        Tab(page: "plan", title: "计划", symbol: "checkmark.circle"),
        Tab(page: "import", title: "导入", symbol: "square.and.arrow.down"),
        Tab(page: "reports", title: "报告", symbol: "doc.richtext"),
        Tab(page: "settings", title: "设置", symbol: "gearshape")
    ]

    private let bridgeViewController = CAPBridgeViewController()
    private let tabBar = UITabBar()
    private var messageProxy: WeakScriptMessageHandler?
    private var handlerRegistered = false
    private var pendingPage: String?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground

        addChild(bridgeViewController)
        bridgeViewController.view.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(bridgeViewController.view)
        NSLayoutConstraint.activate([
            bridgeViewController.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            bridgeViewController.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            bridgeViewController.view.topAnchor.constraint(equalTo: view.topAnchor),
            bridgeViewController.view.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        bridgeViewController.didMove(toParent: self)

        // 不设置不透明背景，保留系统材质；iOS 26 自动 Liquid Glass。
        tabBar.delegate = self
        tabBar.tintColor = .systemBlue
        tabBar.unselectedItemTintColor = .secondaryLabel
        tabBar.items = tabs.enumerated().map { index, tab in
            let item = UITabBarItem(
                title: tab.title,
                image: UIImage(systemName: tab.symbol),
                selectedImage: UIImage(systemName: tab.symbol + ".fill")
            )
            item.tag = index
            item.accessibilityLabel = tab.title
            return item
        }
        tabBar.selectedItem = tabBar.items?.first
        tabBar.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(tabBar)
        NSLayoutConstraint.activate([
            tabBar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            tabBar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            tabBar.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])

        registerMessageHandlerIfNeeded()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        registerMessageHandlerIfNeeded()
        if let page = pendingPage {
            navigateWeb(to: page)
        }
    }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        guard tabs.indices.contains(item.tag) else { return }
        navigateWeb(to: tabs[item.tag].page)
    }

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
                // 网页尚在加载时稍后重试；JS 侧也会暂存待跳转页面。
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
            guard let body = message.body as? [String: Any],
                  let page = body["page"] as? String,
                  let index = self?.tabs.firstIndex(where: { $0.page == page }),
                  let items = self?.tabBar.items,
                  items.indices.contains(index) else { return }
            self?.tabBar.selectedItem = items[index]
            if self?.pendingPage == page {
                self?.pendingPage = nil
            }
        }
        messageProxy = proxy
        webView.configuration.userContentController.add(proxy, name: "scoreInsightTab")
        handlerRegistered = true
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
