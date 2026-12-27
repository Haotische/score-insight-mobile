import UIKit
import WebKit
import UniformTypeIdentifiers
import PDFKit
import PhotosUI
import QuickLook
import Compression

// 成绩洞察手机版 v3.2.1（基于电脑版 v2.1.0）：全部 iOS 原生组件。
// 界面层不再使用 WKWebView；仅首次启动时用隐藏 WebView 读取旧版
// localStorage（score_insight_mobile_db_v3）做一次性数据迁移，
// 之后数据存原生 Documents JSON，备份格式 score-insight-backup-v2 兼容。

typealias Row = [String: Any]
let SI_VERSION = "3.2.1"
let SI_DESKTOP = "2.1.0"
let SUBJECTS = ["语文","数学","英语","物理","化学","生物","政治","历史","地理"]
let SUBJECT_FULL: [String: Double] = ["语文":150,"数学":150,"英语":150,"物理":100,"化学":100,"生物":100,"政治":100,"历史":100,"地理":100]
let TABLES = ["students","exams","exam_results","scores","reports","imports","papers","paper_items","paper_files","action_items","student_goals","score_losses"]
let COMBOS_312 = ["物化生","物化政","物化地","物生地","物生政","物地政","史化生","史化政","史化地","史生地","史生政","史地政"]
let COMBOS_33 = ["物化生","物化政","物化地","物生政","物生地","物地政","物史化","物史生","物史政","物史地","史化生","史化政","史化地","史生政","史生地","史地政","化生政","化生地","化政地","生政地"]
let PROVIDERS: [(String,String,String,String)] = [
 ("DeepSeek","https://api.deepseek.com/v1","deepseek-chat",""),
 ("通义千问（阿里云百炼）","https://dashscope.aliyuncs.com/compatible-mode/v1","qwen-plus",""),
 ("Kimi（月之暗面）","https://api.moonshot.cn/v1","moonshot-v1-8k",""),
 ("智谱 GLM","https://open.bigmodel.cn/api/paas/v4","glm-4-flash",""),
 ("OpenAI","https://api.openai.com/v1","gpt-4o-mini","gpt-4o-mini"),
 ("豆包（火山方舟）","https://ark.cn-beijing.volces.com/api/v3","",""),
 ("腾讯混元","https://api.hunyuan.cloud.tencent.com/v1","hunyuan-turbos-latest",""),
 ("百度文心（千帆）","https://qianfan.baidubce.com/v2","ernie-4.0-8k",""),
 ("Gemini（OpenAI 兼容）","https://generativelanguage.googleapis.com/v1beta/openai","gemini-2.0-flash","gemini-2.0-flash"),
 ("本地 Ollama","http://localhost:11434/v1","qwen2.5:7b",""),
 ("自定义（OpenAI 兼容）","","","")]
let ACCENTS: [(String,String)] = [("#0088ff","蓝"),("#34c759","绿"),("#ff8d28","橙"),("#ff2d55","粉"),("#cb30e0","紫"),("#6159f5","靛"),("#00c3d0","青"),("#00c8b3","薄荷"),("#ff383c","红"),("#8e8e93","灰")]
let LOSS_REASONS = ["知识不会","概念混淆","计算失误","审题失误","步骤不全","时间不够","粗心","其他"]

func num(_ v: Any?) -> Double? {
    if let n = v as? NSNumber { return n.doubleValue }
    if let s = v as? String { return Double(s.trimmingCharacters(in: .whitespaces)) }
    return nil
}
func intv(_ v: Any?) -> Int? { num(v).map { Int($0.rounded()) } }
func str(_ v: Any?) -> String {
    if let s = v as? String { return s }
    if let n = v as? NSNumber { return fmtNum(n.doubleValue) }
    return ""
}
func fmtNum(_ v: Double?) -> String {
    guard let v else { return "—" }
    if abs(v - v.rounded()) < 1e-9 { return String(Int(v.rounded())) }
    return String(format: "%.1f", v)
}
func fmtSigned(_ v: Double?) -> String {
    guard let v else { return "—" }
    if abs(v) < 1e-9 { return "0" }
    return (v > 0 ? "+" : "") + fmtNum(v)
}
func nowStr() -> String {
    let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd HH:mm:ss"
    return f.string(from: Date())
}
func todayStr() -> String {
    let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"
    return f.string(from: Date())
}
func colorFromHex(_ hex: String) -> UIColor {
    var s = hex.trimmingCharacters(in: .whitespaces)
    if s.hasPrefix("#") { s.removeFirst() }
    guard s.count == 6, let v = UInt32(s, radix: 16) else { return .systemBlue }
    return UIColor(red: CGFloat((v >> 16) & 255)/255, green: CGFloat((v >> 8) & 255)/255,
                   blue: CGFloat(v & 255)/255, alpha: 1)
}
func hexFromColor(_ c: UIColor) -> String {
    var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
    c.getRed(&r, green: &g, blue: &b, alpha: &a)
    return String(format: "#%02x%02x%02x", Int(r*255), Int(g*255), Int(b*255))
}
func comboSubjects(_ combo: String) -> [String] {
    let map: [String:String] = ["物":"物理","史":"历史","化":"化学","生":"生物","政":"政治","地":"地理"]
    return combo.compactMap { map[String($0)] }
}

// MARK: - 数据层（原生存储，表结构与电脑版/旧手机版一致）
final class Store {
    static let shared = Store()
    var db: Row = [:]
    var migratedFromWeb = false
    private var fileURL: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("score_insight_native_db.json")
    }
    var needsMigration: Bool { !FileManager.default.fileExists(atPath: fileURL.path) }
    func rows(_ t: String) -> [Row] { db[t] as? [Row] ?? [] }
    func setRows(_ t: String, _ r: [Row]) { db[t] = r }
    var config: Row { get { db["config"] as? Row ?? [:] } set { db["config"] = newValue } }
    func cfg(_ section: String) -> Row { config[section] as? Row ?? [:] }
    func setCfg(_ section: String, _ key: String, _ value: Any?) {
        var c = config; var s = c[section] as? Row ?? [:]
        if let value { s[key] = value } else { s.removeValue(forKey: key) }
        c[section] = s; config = c
    }
    static func defaultConfig() -> Row {
        ["ai": ["provider":"DeepSeek","base_url":"https://api.deepseek.com/v1","model":"deepseek-chat",
                "vision_model":"","api_key":"","temperature":0.7,"max_tokens":8000,"timeout":180],
         "app": ["language":"zh","auto_reports":true,"default_basis":"official","accent":"#0088ff",
                 "theme":"system","font_size":"standard","ui_zoom":100],
         "counts": ["subjects": Row()],
         "updates": ["server_url":"","auto_check":true,"publish_token":"","host_server":false,"port":8765]]
    }
    func normalize() {
        for t in TABLES where !(db[t] is [Row]) { db[t] = [Row]() }
        var seq = db["seq"] as? Row ?? [:]
        for t in TABLES {
            let maxId = rows(t).compactMap { intv($0["id"]) }.max() ?? 0
            seq[t] = max(intv(seq[t]) ?? 1, maxId + 1)
        }
        db["seq"] = seq
        if db["config"] == nil { db["config"] = Store.defaultConfig() }
        var c = config
        for (k, v) in Store.defaultConfig() where c[k] == nil { c[k] = v }
        config = c
    }
    func loadNative() {
        if let data = try? Data(contentsOf: fileURL),
           let obj = try? JSONSerialization.jsonObject(with: data) as? Row {
            db = obj; normalize(); return
        }
        db = [:]; normalize(); seedExample(); save()
    }
    func adoptMigrated(_ obj: Row) {
        db = obj; normalize(); migratedFromWeb = true; save()
    }
    func save() {
        normalizeSeqOnly()
        db = sanitize(db) as? Row ?? db
        if let data = try? JSONSerialization.data(withJSONObject: db) {
            try? data.write(to: fileURL, options: .atomic)
        }
        NotificationCenter.default.post(name: .siDataChanged, object: nil)
    }
    private func normalizeSeqOnly() {
        var seq = db["seq"] as? Row ?? [:]
        for t in TABLES {
            let maxId = rows(t).compactMap { intv($0["id"]) }.max() ?? 0
            seq[t] = max(intv(seq[t]) ?? 1, maxId + 1)
        }
        db["seq"] = seq
    }
    @discardableResult func insert(_ t: String, _ rowIn: Row) -> Row {
        var seq = db["seq"] as? Row ?? [:]
        let id = intv(seq[t]) ?? 1; seq[t] = id + 1; db["seq"] = seq
        var row = rowIn; row["id"] = id
        var r = rows(t); r.append(row); setRows(t, r)
        return row
    }
    func update(_ t: String, id: Int, _ patch: Row) {
        var r = rows(t)
        if let i = r.firstIndex(where: { intv($0["id"]) == id }) {
            for (k, v) in patch { r[i][k] = v }
            setRows(t, r)
        }
    }
    func delete(_ t: String, where pred: (Row) -> Bool) {
        setRows(t, rows(t).filter { !pred($0) })
    }
    func byId(_ t: String, _ id: Int?) -> Row? {
        guard let id else { return nil }
        return rows(t).first { intv($0["id"]) == id }
    }
    func seedExample() {
        let st = insert("students", ["identity_key":"name:我","name":"我","class_name":"","grade":"高二",
            "combo":"物化生","first_choice":"物理","scaled_subjects":"[\"化学\",\"生物\"]","exam_mode":"3+1+2",
            "created_at":nowStr(),"updated_at":nowStr()])
        let ex = insert("exams", ["name":"高二上期中（示例）","exam_date":"2025-11-15","grade":"高二",
            "term":"上学期","exam_type":"期中","source_file":"示例数据，可删除","notes":"示例数据，可删除","created_at":nowStr()])
        insert("exam_results", ["exam_id":intv(ex["id"])!,"student_id":intv(st["id"])!,"imported_total":516,
            "imported_raw_total":516,"imported_total_full":600,"grade_rank":5,"grade_count":242,"combo":"物化生"])
        for (s, v) in [("语文",78.0),("数学",84.0),("英语",63.0),("物理",100.0),("化学",91.0),("生物",100.0)] {
            insert("scores", ["exam_id":intv(ex["id"])!,"student_id":intv(st["id"])!,"subject":s,"raw":v,
                              "full_score":SUBJECT_FULL[s] ?? 100])
        }
        setCfg("app", "last_student_id", intv(st["id"]))
    }
    var currentStudentId: Int? {
        let ids = rows("students").compactMap { intv($0["id"]) }
        if let c = intv(cfg("app")["last_student_id"]), ids.contains(c) { return c }
        return ids.first
    }
    var student: Row? { byId("students", currentStudentId) }
    var aiReady: Bool {
        let ai = cfg("ai")
        return !str(ai["base_url"]).isEmpty && !str(ai["model"]).isEmpty &&
            (!str(ai["api_key"]).isEmpty || str(ai["base_url"]).contains("localhost"))
    }
    func examsSorted() -> [Row] {
        rows("exams").sorted {
            let a = str($0["exam_date"]), b = str($1["exam_date"])
            if a != b { return (a.isEmpty ? "9999" : a) < (b.isEmpty ? "9999" : b) }
            return (intv($0["id"]) ?? 0) < (intv($1["id"]) ?? 0)
        }
    }
    func result(examId: Int, studentId: Int?) -> Row? {
        rows("exam_results").first { intv($0["exam_id"]) == examId && intv($0["student_id"]) == studentId }
    }
    func scores(examId: Int, studentId: Int?) -> [Row] {
        rows("scores").filter { intv($0["exam_id"]) == examId && intv($0["student_id"]) == studentId }
            .sorted { (SUBJECTS.firstIndex(of: str($0["subject"])) ?? 99) < (SUBJECTS.firstIndex(of: str($1["subject"])) ?? 99) }
    }
    /// 学生历次考试汇总：总分/满分/得分率/排名（口径同旧版 imported_total 优先）
    func examSummaries(studentId: Int?) -> [ExamSummary] {
        examsSorted().compactMap { ex in
            guard let eid = intv(ex["id"]), let r = result(examId: eid, studentId: studentId) else { return nil }
            let sc = scores(examId: eid, studentId: studentId)
            var total = num(r["imported_total"])
            var full = num(r["imported_total_full"])
            if total == nil {
                let vals = sc.compactMap { num($0["scaled"]) ?? num($0["raw"]) }
                if !vals.isEmpty { total = vals.reduce(0, +) }
            }
            if full == nil {
                let vals = sc.compactMap { num($0["full_score"]) }
                if !vals.isEmpty { full = vals.reduce(0, +) }
            }
            return ExamSummary(exam: ex, result: r, scores: sc, total: total, full: full)
        }
    }
}
struct ExamSummary {
    let exam: Row; let result: Row; let scores: [Row]
    let total: Double?; let full: Double?
    var rate: Double? { guard let t = total, let f = full, f > 0 else { return nil }; return t / f * 100 }
    var name: String { str(exam["name"]) }
    var gradeRank: Int? { intv(result["grade_rank"]) }
    var classRank: Int? { intv(result["class_rank"]) }
}
func sanitize(_ v: Any) -> Any {
    let mirror = Mirror(reflecting: v)
    if mirror.displayStyle == .optional {
        if let child = mirror.children.first { return sanitize(child.value) }
        return NSNull()
    }
    if let d = v as? Row { return d.mapValues(sanitize) }
    if let a = v as? [Any] { return a.map(sanitize) }
    if v is String || v is NSNumber || v is NSNull { return v }
    return String(describing: v)
}
extension Notification.Name { static let siDataChanged = Notification.Name("siDataChanged") }
let store = Store.shared

// MARK: - 通用原生列表页（insetGrouped）
struct Item {
    var title: String
    var subtitle: String? = nil
    var value: String? = nil
    var symbol: String? = nil
    var symbolColor: UIColor = .systemBlue
    var accessory: UITableViewCell.AccessoryType = .none
    var destructive = false
    var switchOn: Bool? = nil
    var onSwitch: ((Bool) -> Void)? = nil
    var textValue: String? = nil          // 非 nil 时为原生文本框行
    var placeholder: String? = nil
    var keyboard: UIKeyboardType = .default
    var secure = false
    var onText: ((String) -> Void)? = nil
    var segmentItems: [String]? = nil
    var segmentIndex: Int = 0
    var onSegment: ((Int) -> Void)? = nil
    var chart: ChartSpec? = nil
    var height: CGFloat? = nil
    var action: (() -> Void)? = nil
    var swipeDelete: (() -> Void)? = nil
}
struct Section { var title: String? = nil; var footer: String? = nil; var items: [Item] }

class ListVC: UITableViewController {
    var sections: [Section] = []
    var onAppear: (() -> Void)?
    init(title: String) {
        super.init(style: .insetGrouped)
        self.title = title
    }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        tableView.backgroundColor = .systemBackground
        tableView.register(UITableViewCell.self, forCellReuseIdentifier: "cell")
        tableView.keyboardDismissMode = .onDrag
        NotificationCenter.default.addObserver(self, selector: #selector(dataChanged),
                                               name: .siDataChanged, object: nil)
    }
    @objc func dataChanged() { if isViewLoaded && view.window != nil { rebuild() } }
    func rebuild() { tableView.reloadData() }
    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        rebuild()
        onAppear?()
    }
    override func numberOfSections(in tableView: UITableView) -> Int { sections.count }
    override func tableView(_ t: UITableView, numberOfRowsInSection s: Int) -> Int { sections[s].items.count }
    override func tableView(_ t: UITableView, titleForHeaderInSection s: Int) -> String? { sections[s].title }
    override func tableView(_ t: UITableView, titleForFooterInSection s: Int) -> String? { sections[s].footer }
    override func tableView(_ t: UITableView, heightForRowAt ip: IndexPath) -> CGFloat {
        let it = sections[ip.section].items[ip.row]
        if let h = it.height { return h }
        if it.chart != nil { return 230 }
        if it.segmentItems != nil { return 56 }
        return UITableView.automaticDimension
    }
    override func tableView(_ t: UITableView, cellForRowAt ip: IndexPath) -> UITableViewCell {
        let it = sections[ip.section].items[ip.row]
        let cell = t.dequeueReusableCell(withIdentifier: "cell", for: ip)
        cell.contentView.subviews.filter { $0.tag == 999 }.forEach { $0.removeFromSuperview() }
        cell.accessoryView = nil
        cell.accessoryType = it.accessory
        cell.selectionStyle = it.action == nil ? .none : .default
        var cfg = cell.defaultContentConfiguration()
        cfg.text = it.title
        cfg.textProperties.font = .systemFont(ofSize: 16)
        cfg.textProperties.numberOfLines = 0
        cfg.secondaryTextProperties.numberOfLines = 0
        cfg.textProperties.color = it.destructive ? .systemRed : .label
        cfg.secondaryText = it.subtitle
        cfg.secondaryTextProperties.font = .systemFont(ofSize: 13)
        cfg.secondaryTextProperties.color = .secondaryLabel
        cfg.prefersSideBySideTextAndSecondaryText = false
        if let sym = it.symbol {
            cfg.image = UIImage(systemName: sym)
            cfg.imageProperties.tintColor = it.symbolColor
            cfg.imageToTextPadding = 12
        }
        cell.contentConfiguration = cfg
        if let chart = it.chart {
            let cv = ChartView(spec: chart); cv.tag = 999
            cv.translatesAutoresizingMaskIntoConstraints = false
            cell.contentView.addSubview(cv)
            NSLayoutConstraint.activate([
                cv.leadingAnchor.constraint(equalTo: cell.contentView.leadingAnchor, constant: 12),
                cv.trailingAnchor.constraint(equalTo: cell.contentView.trailingAnchor, constant: -12),
                cv.topAnchor.constraint(equalTo: cell.contentView.topAnchor, constant: 34),
                cv.bottomAnchor.constraint(equalTo: cell.contentView.bottomAnchor, constant: -10)])
            cell.selectionStyle = .none
        }
        if let on = it.switchOn {
            let sw = UISwitch(); sw.isOn = on
            sw.addAction(UIAction { _ in it.onSwitch?(sw.isOn) }, for: .valueChanged)
            cell.accessoryView = sw; cell.selectionStyle = .none
        } else if let items = it.segmentItems {
            let seg = UISegmentedControl(items: items); seg.tag = 999
            seg.selectedSegmentIndex = it.segmentIndex
            seg.translatesAutoresizingMaskIntoConstraints = false
            seg.addAction(UIAction { _ in it.onSegment?(seg.selectedSegmentIndex) }, for: .valueChanged)
            cell.contentView.addSubview(seg)
            NSLayoutConstraint.activate([
                seg.leadingAnchor.constraint(equalTo: cell.contentView.leadingAnchor, constant: 16),
                seg.trailingAnchor.constraint(equalTo: cell.contentView.trailingAnchor, constant: -16),
                seg.bottomAnchor.constraint(equalTo: cell.contentView.bottomAnchor, constant: -10),
                seg.heightAnchor.constraint(equalToConstant: 32)])
            cell.selectionStyle = .none
        } else if let tv = it.textValue {
            let field = UITextField(); field.tag = 999
            field.text = tv; field.placeholder = it.placeholder
            field.keyboardType = it.keyboard; field.isSecureTextEntry = it.secure
            field.textAlignment = .right; field.font = .systemFont(ofSize: 16)
            field.autocapitalizationType = .none; field.autocorrectionType = .no
            field.translatesAutoresizingMaskIntoConstraints = false
            field.addAction(UIAction { _ in it.onText?(field.text ?? "") }, for: .editingChanged)
            cell.contentView.addSubview(field)
            NSLayoutConstraint.activate([
                field.trailingAnchor.constraint(equalTo: cell.contentView.trailingAnchor, constant: -16),
                field.centerYAnchor.constraint(equalTo: cell.contentView.centerYAnchor),
                field.widthAnchor.constraint(equalTo: cell.contentView.widthAnchor, multiplier: 0.55)])
            cell.selectionStyle = .none
        } else if let v = it.value {
            // accessoryView 必须有明确尺寸，否则标签零宽不显示（v3.2.1 分析页数值空白根因）
            let lab = UILabel(); lab.text = v
            lab.font = .systemFont(ofSize: 15); lab.textColor = .secondaryLabel
            lab.numberOfLines = 2; lab.textAlignment = .right
            let maxW: CGFloat = 180
            let fit = lab.sizeThatFits(CGSize(width: maxW, height: .greatestFiniteMagnitude))
            lab.frame = CGRect(x: 0, y: 0, width: min(max(fit.width, 24), maxW),
                               height: max(fit.height, 20))
            cell.accessoryView = lab
        }
        return cell
    }
    override func tableView(_ t: UITableView, didSelectRowAt ip: IndexPath) {
        t.deselectRow(at: ip, animated: true)
        sections[ip.section].items[ip.row].action?()
    }
    override func tableView(_ t: UITableView, trailingSwipeActionsConfigurationForRowAt ip: IndexPath)
        -> UISwipeActionsConfiguration? {
        guard let del = sections[ip.section].items[ip.row].swipeDelete else { return nil }
        let a = UIContextualAction(style: .destructive, title: "删除") { _, _, done in del(); done(true) }
        return UISwipeActionsConfiguration(actions: [a])
    }
    func alert(_ title: String, _ msg: String) {
        let a = UIAlertController(title: title, message: msg, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "好", style: .default))
        present(a, animated: true)
    }
    func confirm(_ title: String, _ msg: String, destructive: Bool = false, _ ok: @escaping () -> Void) {
        let a = UIAlertController(title: title, message: msg, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "取消", style: .cancel))
        a.addAction(UIAlertAction(title: "确定", style: destructive ? .destructive : .default) { _ in ok() })
        present(a, animated: true)
    }
    func pick(_ title: String, options: [String], current: String?, _ done: @escaping (String) -> Void) {
        let a = UIAlertController(title: title, message: nil, preferredStyle: .actionSheet)
        for o in options {
            a.addAction(UIAlertAction(title: (o == current ? "✓ " : "") + o, style: .default) { _ in done(o) })
        }
        a.addAction(UIAlertAction(title: "取消", style: .cancel))
        if let pop = a.popoverPresentationController {
            pop.sourceView = view; pop.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        }
        present(a, animated: true)
    }
    /// 弹窗类统一原生 sheet：右上角叉关闭、比例适配（medium/large 档位）、
    /// 点弹窗外关闭（系统 sheet 默认）、切换页面时由根控制器自动关闭。
    func presentSheet(_ vc: UIViewController, large: Bool = false) {
        let nav = UINavigationController(rootViewController: vc)
        vc.navigationItem.rightBarButtonItem = UIBarButtonItem(
            image: UIImage(systemName: "xmark.circle.fill"), style: .plain,
            target: self, action: #selector(closeSheet))
        vc.navigationItem.rightBarButtonItem?.tintColor = .secondaryLabel
        nav.modalPresentationStyle = .pageSheet
        if let sheet = nav.sheetPresentationController {
            sheet.detents = large ? [.medium(), .large()] : [.medium(), .large()]
            sheet.selectedDetentIdentifier = large ? .large : .medium
            sheet.prefersGrabberVisible = true
            sheet.prefersScrollingExpandsWhenScrolledToEdge = true
        }
        present(nav, animated: true)
    }
    @objc func closeSheet() { presentedViewController?.dismiss(animated: true) }
}

// MARK: - 原生图表（Core Graphics 自绘）
struct ChartSpec {
    enum Kind { case line, bar, radar }
    var kind: Kind = .line
    var series: [(String, [Double?], UIColor)] = []
    var labels: [String] = []
    var invertY = false
    var ySuffix = ""
}
final class ChartView: UIView {
    let spec: ChartSpec
    init(spec: ChartSpec) {
        self.spec = spec
        super.init(frame: .zero)
        backgroundColor = .clear
        isOpaque = false
    }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func draw(_ rect: CGRect) {
        guard let ctx = UIGraphicsGetCurrentContext() else { return }
        let all = spec.series.flatMap { $0.1.compactMap { $0 } }
        guard !all.isEmpty else {
            let s = "暂无数据" as NSString
            s.draw(at: CGPoint(x: rect.midX - 30, y: rect.midY - 8),
                   withAttributes: [.font: UIFont.systemFont(ofSize: 14),
                                    .foregroundColor: UIColor.secondaryLabel])
            return
        }
        if spec.kind == .radar { drawRadar(ctx, rect); return }
        var lo = all.min()!, hi = all.max()!
        if hi - lo < 1e-9 { hi += 1; lo -= 1 }
        let pad = (hi - lo) * 0.15; hi += pad; lo -= pad
        let plot = CGRect(x: 44, y: 8, width: rect.width - 56, height: rect.height - 34)
        // 网格 + Y 轴刻度
        for i in 0...4 {
            let y = plot.minY + plot.height * CGFloat(i) / 4
            ctx.setStrokeColor(UIColor.separator.cgColor); ctx.setLineWidth(0.5)
            ctx.move(to: CGPoint(x: plot.minX, y: y)); ctx.addLine(to: CGPoint(x: plot.maxX, y: y)); ctx.strokePath()
            let v = spec.invertY ? lo + (hi - lo) * Double(i) / 4 : hi - (hi - lo) * Double(i) / 4
            let s = (fmtNum(v) + spec.ySuffix) as NSString
            s.draw(at: CGPoint(x: 2, y: y - 7),
                   withAttributes: [.font: UIFont.systemFont(ofSize: 10),
                                    .foregroundColor: UIColor.secondaryLabel])
        }
        let n = max(spec.labels.count, spec.series.map { $0.1.count }.max() ?? 0)
        func point(_ idx: Int, _ v: Double) -> CGPoint {
            let x = n <= 1 ? plot.midX : plot.minX + plot.width * CGFloat(idx) / CGFloat(n - 1)
            let frac = spec.invertY ? (v - lo) / (hi - lo) : (hi - v) / (hi - lo)
            return CGPoint(x: x, y: plot.minY + plot.height * CGFloat(frac))
        }
        // X 标签（抽稀）
        let step = max(1, n / 6)
        for i in stride(from: 0, to: min(n, spec.labels.count), by: step) {
            let x = n <= 1 ? plot.midX : plot.minX + plot.width * CGFloat(i) / CGFloat(n - 1)
            let s = spec.labels[i] as NSString
            let w = s.size(withAttributes: [.font: UIFont.systemFont(ofSize: 9)]).width
            s.draw(at: CGPoint(x: min(max(x - w/2, 0), rect.width - w), y: plot.maxY + 4),
                   withAttributes: [.font: UIFont.systemFont(ofSize: 9),
                                    .foregroundColor: UIColor.secondaryLabel])
        }
        for (_, values, color) in spec.series {
            if spec.kind == .bar {
                let bw = plot.width / CGFloat(max(n, 1)) * 0.55
                for (i, v) in values.enumerated() {
                    guard let v else { continue }
                    let p = point(i, v)
                    ctx.setFillColor(color.cgColor)
                    ctx.fill(CGRect(x: p.x - bw/2, y: p.y, width: bw, height: plot.maxY - p.y))
                }
            } else {
                ctx.setStrokeColor(color.cgColor); ctx.setLineWidth(2)
                ctx.setLineJoin(.round); ctx.setLineCap(.round)
                var started = false
                for (i, v) in values.enumerated() {
                    guard let v else { started = false; continue }
                    let p = point(i, v)
                    if started { ctx.addLine(to: p) } else { ctx.move(to: p); started = true }
                }
                ctx.strokePath()
                for (i, v) in values.enumerated() {
                    guard let v else { continue }
                    let p = point(i, v)
                    ctx.setFillColor(color.cgColor)
                    ctx.fillEllipse(in: CGRect(x: p.x - 3, y: p.y - 3, width: 6, height: 6))
                }
            }
        }
    }
    private func drawRadar(_ ctx: CGContext, _ rect: CGRect) {
        let labels = spec.labels
        guard labels.count >= 3 else { return }
        let center = CGPoint(x: rect.midX, y: rect.midY)
        let radius = min(rect.width, rect.height) / 2 - 26
        func pt(_ i: Int, _ frac: Double) -> CGPoint {
            let ang = -Double.pi / 2 + Double(i) * 2 * Double.pi / Double(labels.count)
            return CGPoint(x: center.x + CGFloat(cos(ang) * Double(radius) * frac),
                           y: center.y + CGFloat(sin(ang) * Double(radius) * frac))
        }
        for ring in 1...4 {
            ctx.setStrokeColor(UIColor.separator.cgColor); ctx.setLineWidth(0.5)
            for i in 0..<labels.count {
                let p = pt(i, Double(ring) / 4)
                if i == 0 { ctx.move(to: p) } else { ctx.addLine(to: p) }
            }
            ctx.closePath(); ctx.strokePath()
        }
        for i in 0..<labels.count {
            let p = pt(i, 1.18)
            let s = labels[i] as NSString
            s.draw(at: CGPoint(x: p.x - 10, y: p.y - 7),
                   withAttributes: [.font: UIFont.systemFont(ofSize: 11),
                                    .foregroundColor: UIColor.label])
        }
        for (_, values, color) in spec.series {
            ctx.setStrokeColor(color.cgColor); ctx.setLineWidth(2)
            ctx.setFillColor(color.withAlphaComponent(0.18).cgColor)
            for i in 0..<min(labels.count, values.count) {
                let p = pt(i, min(max((values[i] ?? 0) / 100, 0), 1))
                if i == 0 { ctx.move(to: p) } else { ctx.addLine(to: p) }
            }
            ctx.closePath(); ctx.fillPath(); ctx.strokePath()
        }
    }
}
let CHART_COLORS: [UIColor] = [.systemBlue,.systemGreen,.systemOrange,.systemPink,.systemPurple,.systemTeal,.systemRed,.systemIndigo,.systemBrown]

// MARK: - 根控制器：原生标签栏 + 右上角原样式胶囊 + 迁移桥
final class ScoreInsightRootViewController: UITabBarController, UITabBarControllerDelegate {
    private var aiButtons: [UIButton] = []
    private var migrationWebView: WKWebView?
    private var migrationDone = false

    override func viewDidLoad() {
        super.viewDidLoad()
        delegate = self
        if store.needsMigration {
            startMigration()
        } else {
            store.loadNative()
            buildTabs()
        }
    }
    func buildTabs() {
        applyAppearance()
        let pages: [(UIViewController, String, String)] = [
            (OverviewVC(), "总览", "house"),
            (AnalysisVC(), "分析", "waveform.path.ecg"),
            (PlanVC(), "计划", "checkmark.circle"),
            (PapersVC(), "试卷", "doc.text"),
            (SettingsVC(), "设置", "gearshape")]
        viewControllers = pages.map { vc, title, sym in
            addCapsules(to: vc)
            let nav = UINavigationController(rootViewController: vc)
            nav.navigationBar.prefersLargeTitles = true
            nav.tabBarItem = UITabBarItem(title: title, image: UIImage(systemName: sym),
                                          selectedImage: UIImage(systemName: sym + ".fill"))
            return nav
        }
        tabBar.tintColor = colorFromHex(str(store.cfg("app")["accent"]).isEmpty ? "#0088ff" : str(store.cfg("app")["accent"]))
        selectedIndex = 0
    }
    func applyAppearance() {
        let theme = str(store.cfg("app")["theme"])
        overrideUserInterfaceStyle = theme == "dark" ? .dark : (theme == "light" ? .light : .unspecified)
        tabBar.tintColor = colorFromHex(str(store.cfg("app")["accent"]).isEmpty ? "#0088ff" : str(store.cfg("app")["accent"]))
    }
    func refreshAIButtons() {
        for b in aiButtons {
            b.configuration?.title = store.aiReady ? "AI 已就绪" : "AI 未配置"
            b.configuration?.baseForegroundColor = aiColor(ready: store.aiReady)
        }
    }
    private func aiColor(ready: Bool) -> UIColor {
        UIColor { t in
            t.userInterfaceStyle == .dark
                ? (ready ? UIColor(red:0.24,green:0.81,blue:0.48,alpha:1) : UIColor(red:0.91,green:0.64,blue:0.24,alpha:1))
                : (ready ? UIColor(red:0.09,green:0.45,blue:0.27,alpha:1) : UIColor(red:0.60,green:0.36,blue:0,alpha:1))
        }
    }
    /// 右上角原样式文字胶囊：AI 透明彩字 + 蓝色导入，单层玻璃贴合。
    func addCapsules(to vc: UIViewController) {
        let ai = capsule(title: store.aiReady ? "AI 已就绪" : "AI 未配置", prominent: false)
        ai.configuration?.baseForegroundColor = aiColor(ready: store.aiReady)
        ai.addAction(UIAction { [weak self] _ in self?.openAISettings() }, for: .touchUpInside)
        aiButtons.append(ai)
        let imp = capsule(title: "+ 导入", prominent: true)
        imp.addAction(UIAction { [weak self] _ in self?.openImport() }, for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews: [ai, imp])
        stack.axis = .horizontal; stack.alignment = .center; stack.spacing = 2
        stack.translatesAutoresizingMaskIntoConstraints = false
        let container = UIView(); container.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            stack.topAnchor.constraint(equalTo: container.topAnchor, constant: 4),
            stack.bottomAnchor.constraint(equalTo: container.bottomAnchor, constant: -4),
            container.heightAnchor.constraint(equalToConstant: 38)])
        vc.navigationItem.rightBarButtonItem = UIBarButtonItem(customView: container)
    }
    private func capsule(title: String, prominent: Bool) -> UIButton {
        var c: UIButton.Configuration = prominent ? .filled() : .plain()
        c.title = title; c.cornerStyle = .capsule
        c.contentInsets = NSDirectionalEdgeInsets(top: 7, leading: prominent ? 16 : 13,
                                                  bottom: 7, trailing: prominent ? 16 : 13)
        c.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { a in
            var a = a; a.font = .systemFont(ofSize: 12, weight: .semibold); return a
        }
        if prominent { c.baseBackgroundColor = .systemBlue; c.baseForegroundColor = .white }
        else { c.baseBackgroundColor = .clear }
        let b = UIButton(configuration: c)
        b.heightAnchor.constraint(equalToConstant: 30).isActive = true
        b.setContentHuggingPriority(.required, for: .horizontal)
        b.setContentCompressionResistancePriority(.required, for: .horizontal)
        b.setContentCompressionResistancePriority(.required, for: .vertical)
        return b
    }
    func openImport() {
        guard let nav = selectedViewController as? UINavigationController else { return }
        let vc = ImportVC(); addCapsules(to: vc)
        nav.pushViewController(vc, animated: true)
    }
    func openAISettings() {
        selectedIndex = 4
        guard let nav = selectedViewController as? UINavigationController else { return }
        nav.popToRootViewController(animated: false)
        let vc = AISettingsVC(); addCapsules(to: vc)
        nav.pushViewController(vc, animated: true)
    }
    func tabBarController(_ t: UITabBarController, didSelect vc: UIViewController) {
        // 切换其他页面时自动关闭弹窗
        presentedViewController?.dismiss(animated: true)
        (vc as? UINavigationController)?.presentedViewController?.dismiss(animated: true)
        refreshAIButtons()
    }
    // MARK: 旧版 localStorage 一次性迁移（隐藏 WebView，仅迁移桥）
    private func startMigration() {
        view.backgroundColor = .systemBackground
        let label = UILabel()
        label.text = "正在迁移旧版数据…"
        label.font = .systemFont(ofSize: 16); label.textColor = .secondaryLabel
        label.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(label)
        NSLayoutConstraint.activate([
            label.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            label.centerYAnchor.constraint(equalTo: view.centerYAnchor)])
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()
        cfg.setURLSchemeHandler(MigrationSchemeHandler(), forURLScheme: "capacitor")
        let wv = WKWebView(frame: CGRect(x: 0, y: 0, width: 1, height: 1), configuration: cfg)
        wv.isHidden = true
        view.addSubview(wv)
        migrationWebView = wv
        wv.load(URLRequest(url: URL(string: "capacitor://localhost/migrate.html")!))
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { [weak self] in self?.readLegacy(attempt: 0) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in self?.finishMigration(nil) }
    }
    private func readLegacy(attempt: Int) {
        guard !migrationDone, let wv = migrationWebView else { return }
        let js = "JSON.stringify({db:localStorage.getItem('score_insight_mobile_db_v3'),old:localStorage.getItem('scoreInsight.v2')})"
        wv.evaluateJavaScript(js) { [weak self] result, _ in
            guard let self, !self.migrationDone else { return }
            if let s = result as? String,
               let obj = try? JSONSerialization.jsonObject(with: Data(s.utf8)) as? Row {
                if let dbStr = obj["db"] as? String, !dbStr.isEmpty,
                   let dbObj = try? JSONSerialization.jsonObject(with: Data(dbStr.utf8)) as? Row,
                   dbObj["students"] is [Row] {
                    self.finishMigration(dbObj); return
                }
                if let oldStr = obj["old"] as? String, !oldStr.isEmpty,
                   let oldObj = try? JSONSerialization.jsonObject(with: Data(oldStr.utf8)) as? Row {
                    self.finishMigration(Store.migrateV2(oldObj)); return
                }
                // 页面已加载但无旧数据：全新安装
                if attempt >= 3 { self.finishMigration(nil); return }
            }
            if attempt < 6 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { self.readLegacy(attempt: attempt + 1) }
            } else { self.finishMigration(nil) }
        }
    }
    private func finishMigration(_ obj: Row?) {
        guard !migrationDone else { return }
        migrationDone = true
        migrationWebView?.removeFromSuperview(); migrationWebView = nil
        if let obj { store.adoptMigrated(obj) } else { store.loadNative() }
        view.subviews.forEach { $0.removeFromSuperview() }
        buildTabs()
    }
}
final class MigrationSchemeHandler: NSObject, WKURLSchemeHandler {
    func webView(_ w: WKWebView, start task: WKURLSchemeTask) {
        let html = "<html><head><meta charset=utf-8></head><body>migrate</body></html>"
        let resp = URLResponse(url: task.request.url!, mimeType: "text/html",
                               expectedContentLength: html.utf8.count, textEncodingName: "utf-8")
        task.didReceive(resp); task.didReceive(Data(html.utf8)); task.didFinish()
    }
    func webView(_ w: WKWebView, stop task: WKURLSchemeTask) {}
}
extension Store {
    static func migrateV2(_ old: Row) -> Row? {
        guard let exams = old["exams"] as? [Row], !exams.isEmpty else { return nil }
        let s = Store(); s.db = [:]; s.normalize()
        let stu = old["student"] as? Row ?? [:]
        let st = s.insert("students", ["identity_key":"name:\(str(stu["name"]).isEmpty ? "我" : str(stu["name"]))",
            "name": str(stu["name"]).isEmpty ? "我" : str(stu["name"]),
            "class_name": str(stu["class_name"]), "grade": str(stu["grade"]).isEmpty ? "高二" : str(stu["grade"]),
            "combo": str(stu["combo"]).isEmpty ? "物化生" : str(stu["combo"]),
            "exam_mode": str(stu["exam_mode"]).isEmpty ? "3+1+2" : str(stu["exam_mode"]),
            "created_at": nowStr(), "updated_at": nowStr()])
        for e in exams {
            let ex = s.insert("exams", ["name": str(e["name"]).isEmpty ? "考试" : str(e["name"]),
                "exam_date": str(e["exam_date"]).isEmpty ? str(e["date"]) : str(e["exam_date"]),
                "grade": str(e["grade"]), "term": str(e["term"]), "exam_type": str(e["exam_type"]),
                "source_file": "旧手机版迁移", "created_at": nowStr()])
            var total = 0.0, full = 0.0, counted = 0
            for (subject, scAny) in (e["scores"] as? Row ?? [:]) where SUBJECTS.contains(subject) {
                let sc = scAny as? Row ?? [:]
                s.insert("scores", ["exam_id": intv(ex["id"])!, "student_id": intv(st["id"])!,
                    "subject": subject, "raw": num(sc["raw"]) as Any, "scaled": num(sc["scaled"]) as Any,
                    "full_score": num(sc["full"]) ?? SUBJECT_FULL[subject] ?? 100])
                if let v = num(sc["scaled"]) ?? num(sc["raw"]) {
                    total += v; full += num(sc["full"]) ?? SUBJECT_FULL[subject] ?? 100; counted += 1
                }
            }
            s.insert("exam_results", ["exam_id": intv(ex["id"])!, "student_id": intv(st["id"])!,
                "imported_total": counted > 0 ? total : NSNull(), "imported_total_full": counted > 0 ? full : NSNull(),
                "grade_rank": num(e["grade_rank"]) as Any, "class_rank": num(e["class_rank"]) as Any,
                "grade_count": num(e["grade_count"]) as Any, "class_count": num(e["class_count"]) as Any,
                "combo": str(st["combo"])])
        }
        s.setCfg("app", "last_student_id", intv(st["id"]))
        return s.db
    }
}

// MARK: - 总览
final class OverviewVC: ListVC {
    init() { super.init(title: "总览") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func rebuild() {
        let sums = store.examSummaries(studentId: store.currentStudentId)
        guard let latest = sums.last else {
            sections = [Section(items: [Item(title: "还没有成绩记录", subtitle: "点右上角「+ 导入」导入第一次成绩",
                                             symbol: "tray", action: { [weak self] in
                (self?.tabBarController as? ScoreInsightRootViewController)?.openImport() })])]
            tableView.reloadData(); return
        }
        let prev = sums.dropLast().last
        let bestRank = sums.compactMap { $0.gradeRank }.min()
        var items: [Item] = [
            Item(title: "最近考试", value: latest.name, symbol: "calendar"),
            Item(title: "最新总分", value: "\(fmtNum(latest.total)) / \(fmtNum(latest.full))", symbol: "sum"),
            Item(title: "得分率", value: latest.rate.map { String(format: "%.1f%%", $0) } ?? "—", symbol: "percent"),
            Item(title: "最新排名", value: latest.gradeRank.map { "年排 \($0)" + (intv(latest.result["grade_count"]).map { " / \($0)" } ?? "") } ?? "—", symbol: "list.number"),
            Item(title: "考试次数", value: "\(sums.count) 场", symbol: "doc.on.doc"),
            Item(title: "最佳年排", value: bestRank.map { "\($0)" } ?? "—", symbol: "trophy"),
        ]
        if let prev, let lr = latest.rate, let pr = prev.rate {
            let d = lr - pr
            items.append(Item(title: "得分率较上次", value: String(format: "%+.1f 个百分点", d), symbol: "arrow.up.arrow.down"))
        }
        var secs = [Section(title: "学习总览", items: items)]
        secs.append(Section(title: "最近考试单科", items: latest.scores.map { sc in
            Item(title: str(sc["subject"]),
                 value: "\(fmtNum(num(sc["scaled"]) ?? num(sc["raw"]))) / \(fmtNum(num(sc["full_score"])))")
        }))
        secs.append(Section(title: "历次考试", items: sums.reversed().map { s in
            Item(title: s.name,
                 subtitle: [str(s.exam["exam_date"]), s.gradeRank.map { "年排 \($0)" } ?? ""].filter { !$0.isEmpty }.joined(separator: " · "),
                 value: "\(fmtNum(s.total))/\(fmtNum(s.full))", accessory: .disclosureIndicator,
                 action: { [weak self] in self?.pushExam(s) })
        }))
        secs.append(Section(items: [
            Item(title: "查看分析", symbol: "waveform.path.ecg", accessory: .disclosureIndicator,
                 action: { [weak self] in self?.tabBarController?.selectedIndex = 1 }),
            Item(title: "导入成绩", symbol: "square.and.arrow.down", accessory: .disclosureIndicator,
                 action: { [weak self] in (self?.tabBarController as? ScoreInsightRootViewController)?.openImport() }),
        ]))
        sections = secs
        tableView.reloadData()
    }
    func pushExam(_ s: ExamSummary) {
        let vc = ExamDetailVC(summary: s)
        (tabBarController as? ScoreInsightRootViewController)?.addCapsules(to: vc)
        navigationController?.pushViewController(vc, animated: true)
    }
}
final class ExamDetailVC: ListVC {
    let summary: ExamSummary
    init(summary: ExamSummary) { self.summary = summary; super.init(title: summary.name) }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func rebuild() {
        let s = store.examSummaries(studentId: store.currentStudentId)
            .first { intv($0.exam["id"]) == intv(summary.exam["id"]) } ?? summary
        var secs = [Section(title: "汇总", items: [
            Item(title: "总分", value: "\(fmtNum(s.total)) / \(fmtNum(s.full))"),
            Item(title: "得分率", value: s.rate.map { String(format: "%.1f%%", $0) } ?? "—"),
            Item(title: "年级排名", value: s.gradeRank.map { "\($0)" + (intv(s.result["grade_count"]).map { " / \($0)" } ?? "") } ?? "—"),
            Item(title: "班级排名", value: s.classRank.map { "\($0)" + (intv(s.result["class_count"]).map { " / \($0)" } ?? "") } ?? "—"),
            Item(title: "日期", value: str(s.exam["exam_date"]).isEmpty ? "—" : str(s.exam["exam_date"])),
        ])]
        secs.append(Section(title: "单科成绩", items: s.scores.map { sc in
            let raw = num(sc["raw"]), scaled = num(sc["scaled"])
            var sub = "原始 \(fmtNum(raw))"
            if let scaled, scaled != raw { sub += " · 赋分 \(fmtNum(scaled))" }
            if let r = intv(sc["grade_rank"]) { sub += " · 年排 \(r)" }
            return Item(title: str(sc["subject"]), subtitle: sub,
                        value: "\(fmtNum(scaled ?? raw))/\(fmtNum(num(sc["full_score"])))")
        }))
        secs.append(Section(items: [
            Item(title: "编辑成绩", symbol: "pencil", accessory: .disclosureIndicator,
                 action: { [weak self] in self?.editScores(s) }),
            Item(title: "删除该考试", symbol: "trash", symbolColor: .systemRed, destructive: true,
                 action: { [weak self] in
                self?.confirm("删除考试", "删除「\(s.name)」及其全部成绩？此操作不可撤销。", destructive: true) {
                    let eid = intv(s.exam["id"])!
                    store.delete("scores") { intv($0["exam_id"]) == eid }
                    store.delete("exam_results") { intv($0["exam_id"]) == eid }
                    store.delete("exams") { intv($0["id"]) == eid }
                    store.save()
                    self?.navigationController?.popViewController(animated: true)
                } }),
        ]))
        sections = secs
        tableView.reloadData()
    }
    func editScores(_ s: ExamSummary) {
        let vc = ManualEntryVC(existing: s)
        presentSheet(vc, large: true)
    }
}

// MARK: - 分析 / 图表 / 报告
final class AnalysisVC: ListVC {
    var segment = 0
    init() { super.init(title: "分析") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func viewDidLoad() {
        super.viewDidLoad()
        let seg = UISegmentedControl(items: ["分析", "图表", "报告"])
        seg.selectedSegmentIndex = 0
        seg.addAction(UIAction { [weak self] _ in
            self?.segment = seg.selectedSegmentIndex; self?.rebuild()
        }, for: .valueChanged)
        // 分段放表头而非导航栏 titleView，避免与大标题/转场残留重叠
        let header = UIView(frame: CGRect(x: 0, y: 0, width: view.bounds.width, height: 48))
        seg.translatesAutoresizingMaskIntoConstraints = false
        header.addSubview(seg)
        NSLayoutConstraint.activate([
            seg.leadingAnchor.constraint(equalTo: header.leadingAnchor, constant: 16),
            seg.trailingAnchor.constraint(equalTo: header.trailingAnchor, constant: -16),
            seg.topAnchor.constraint(equalTo: header.topAnchor, constant: 8),
            seg.heightAnchor.constraint(equalToConstant: 32)])
        tableView.tableHeaderView = header
    }
    override func rebuild() {
        switch segment {
        case 1: buildCharts()
        case 2: buildReports()
        default: buildAnalysis()
        }
        tableView.reloadData()
    }
    func subjectStats() -> [(String, Double, Double, Double)] {
        // 科目, 平均得分率, 最近得分率, 趋势斜率
        let sums = store.examSummaries(studentId: store.currentStudentId)
        return SUBJECTS.compactMap { subject in
            let rates: [Double] = sums.compactMap { s in
                guard let sc = s.scores.first(where: { str($0["subject"]) == subject }),
                      let v = num(sc["scaled"]) ?? num(sc["raw"]),
                      let f = num(sc["full_score"]), f > 0 else { return nil }
                return v / f * 100
            }
            guard !rates.isEmpty else { return nil }
            let avg = rates.reduce(0, +) / Double(rates.count)
            var slope = 0.0
            if rates.count >= 2 {
                let mx = Double(rates.count - 1) / 2, my = avg
                var den = 0.0, cov = 0.0
                for (x, y) in rates.enumerated() { den += pow(Double(x) - mx, 2); cov += (Double(x) - mx) * (y - my) }
                if den > 0 { slope = cov / den }
            }
            return (subject, avg, rates.last!, slope)
        }
    }
    func buildAnalysis() {
        let sums = store.examSummaries(studentId: store.currentStudentId)
        guard let latest = sums.last else {
            sections = [Section(items: [Item(title: "还没有考试数据", subtitle: "导入成绩后显示分析", symbol: "tray")])]
            return
        }
        var secs: [Section] = []
        secs.append(Section(title: "最近考试 · \(latest.name)", items: [
            Item(title: "得分率", value: latest.rate.map { String(format: "%.1f%%", $0) } ?? "—", symbol: "percent"),
            Item(title: "年级排名", value: latest.gradeRank.map { "\($0)" + (intv(latest.result["grade_count"]).map { " / \($0)" } ?? "") } ?? "—", symbol: "list.number"),
            Item(title: "班级排名", value: latest.classRank.map { "\($0)" + (intv(latest.result["class_count"]).map { " / \($0)" } ?? "") } ?? "—", symbol: "person.2"),
        ]))
        let stats = subjectStats()
        if !stats.isEmpty {
            secs.append(Section(title: "科目相对强弱（平均得分率）",
                items: stats.sorted { $0.1 > $1.1 }.map { s in
                    Item(title: s.0,
                         subtitle: "最近 \(String(format: "%.1f%%", s.2)) · 趋势 \(String(format: "%+.2f", s.3))/场",
                         value: String(format: "%.1f%%", s.1))
                }))
            let weakest = stats.min { $0.1 < $1.1 }!
            let strongest = stats.max { $0.1 < $1.1 }!
            let spread = strongest.1 - weakest.1
            let meanRate = stats.map { $0.1 }.reduce(0, +) / Double(stats.count)
            let sd = sqrt(stats.map { pow($0.1 - meanRate, 2) }.reduce(0, +) / Double(stats.count))
            secs.append(Section(title: "关键洞察", items: [
                Item(title: "优势科目", subtitle: strongest.0, value: String(format: "%.1f%%", strongest.1), symbol: "star"),
                Item(title: "短板科目", subtitle: weakest.0, value: String(format: "%.1f%%", weakest.1), symbol: "exclamationmark.triangle", symbolColor: .systemOrange),
                Item(title: "偏科度", subtitle: "最高与最低平均得分率差", value: String(format: "%.1f 个百分点", spread), symbol: "arrow.left.and.right"),
                Item(title: "稳定性", subtitle: "各科平均得分率标准差，越小越均衡", value: String(format: "%.1f", sd), symbol: "waveform"),
                Item(title: "提分优先级", subtitle: "先补 \(weakest.0)，其平均得分率最低", symbol: "arrow.up.circle", symbolColor: .systemGreen),
            ]))
        }
        // 试卷难度
        let eid = intv(latest.exam["id"])!
        let papers = store.rows("papers").filter { intv($0["exam_id"]) == eid }
        if papers.isEmpty {
            secs.append(Section(title: "试卷难度", items: [
                Item(title: "本场还没有原卷", subtitle: "试卷库共 \(store.rows("papers").count) 份",
                     symbol: "doc.text", accessory: .disclosureIndicator,
                     action: { [weak self] in self?.tabBarController?.selectedIndex = 3 })]))
        } else {
            secs.append(Section(title: "试卷难度", items: papers.map { p in
                Item(title: "\(str(p["subject"])) · \(str(p["title"]))",
                     value: num(p["difficulty"]).map { String(format: "%.2f", $0) } ?? "—")
            }))
        }
        sections = secs
    }
    func buildCharts() {
        let sums = store.examSummaries(studentId: store.currentStudentId)
        guard !sums.isEmpty else {
            sections = [Section(items: [Item(title: "导入至少一次成绩后显示图表", symbol: "chart.line.uptrend.xyaxis")])]
            return
        }
        let labels = sums.map { $0.name }
        var secs: [Section] = []
        secs.append(Section(items: [Item(title: "总分变化", chart: ChartSpec(kind: .line,
            series: [("总分", sums.map { $0.total }, .systemBlue)], labels: labels))]))
        secs.append(Section(items: [Item(title: "得分率变化", chart: ChartSpec(kind: .line,
            series: [("得分率", sums.map { $0.rate }, .systemGreen)], labels: labels, ySuffix: "%"))]))
        secs.append(Section(items: [Item(title: "排名变化（越靠上越好）", chart: ChartSpec(kind: .line,
            series: [("年排", sums.map { $0.gradeRank.map(Double.init) }, .systemOrange)],
            labels: labels, invertY: true))]))
        let subjects = SUBJECTS.filter { s in sums.contains { $0.scores.contains { str($0["subject"]) == s } } }
        secs.append(Section(items: [Item(title: "单科得分率变化", chart: ChartSpec(kind: .line,
            series: subjects.enumerated().map { i, s in
                (s, sums.map { sum -> Double? in
                    guard let sc = sum.scores.first(where: { str($0["subject"]) == s }),
                          let v = num(sc["scaled"]) ?? num(sc["raw"]),
                          let f = num(sc["full_score"]), f > 0 else { return nil }
                    return v / f * 100
                }, CHART_COLORS[i % CHART_COLORS.count])
            }, labels: labels, ySuffix: "%"))]))
        let stats = subjectStats()
        if stats.count >= 3 {
            secs.append(Section(items: [Item(title: "学科诊断（最近 vs 平均得分率）", chart: ChartSpec(kind: .radar,
                series: [("最近", stats.map { Optional($0.2) }, .systemBlue),
                         ("平均", stats.map { Optional($0.1) }, .systemOrange)],
                labels: stats.map { $0.0 }))]))
        }
        let bonus: [Double?] = sums.map { s in
            let diffs = s.scores.compactMap { sc -> Double? in
                guard let r = num(sc["raw"]), let sc2 = num(sc["scaled"]) else { return nil }
                return sc2 - r
            }
            return diffs.isEmpty ? nil : diffs.reduce(0, +)
        }
        if bonus.contains(where: { $0 != nil }) {
            secs.append(Section(items: [Item(title: "赋分收益", chart: ChartSpec(kind: .bar,
                series: [("赋分增益", bonus, .systemPurple)], labels: labels))]))
        }
        secs.append(Section(items: [Item(title: "导出图表数据（CSV）", symbol: "square.and.arrow.up",
            action: { [weak self] in self?.exportChartsCSV(sums) })]))
        sections = secs
    }
    func exportChartsCSV(_ sums: [ExamSummary]) {
        var lines = ["考试,总分,满分,得分率%,年排,班排"]
        for s in sums {
            lines.append([s.name, fmtNum(s.total), fmtNum(s.full),
                          s.rate.map { String(format: "%.1f", $0) } ?? "",
                          s.gradeRank.map(String.init) ?? "", s.classRank.map(String.init) ?? ""].joined(separator: ","))
        }
        shareText(lines.joined(separator: "\n"), filename: "成绩洞察图表数据.csv")
    }
    func shareText(_ text: String, filename: String) {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(filename)
        try? Data(("\u{FEFF}" + text).utf8).write(to: url)
        present(UIActivityViewController(activityItems: [url], applicationActivities: nil), animated: true)
    }
    func buildReports() {
        let reports = store.rows("reports")
            .filter { intv($0["student_id"]) == store.currentStudentId || $0["student_id"] == nil }
            .sorted { (intv($0["id"]) ?? 0) > (intv($1["id"]) ?? 0) }
        var secs: [Section] = [Section(items: [
            Item(title: "生成报告", subtitle: store.aiReady ? "用已配置的 AI 生成" : "AI 未配置，先在设置里配置",
                 symbol: "sparkles", accessory: .disclosureIndicator,
                 action: { [weak self] in self?.generateReport() })])]
        if reports.isEmpty {
            secs.append(Section(items: [Item(title: "暂无报告", symbol: "doc.text")]))
        } else {
            let kindName = ["exam":"单次测评","change":"成绩变化","history":"历史总报告"]
            secs.append(Section(title: "测评报告", items: reports.map { r in
                Item(title: str(r["title"]).isEmpty ? "报告" : str(r["title"]),
                     subtitle: [kindName[str(r["kind"])] ?? str(r["kind"]), str(r["created_at"])]
                        .filter { !$0.isEmpty }.joined(separator: " · "),
                     accessory: .disclosureIndicator,
                     action: { [weak self] in self?.openReport(r) },
                     swipeDelete: {
                        store.delete("reports") { intv($0["id"]) == intv(r["id"]) }
                        store.save()
                     })
            }))
        }
        sections = secs
    }
    func openReport(_ r: Row) {
        let vc = ReportDetailVC(report: r)
        (tabBarController as? ScoreInsightRootViewController)?.addCapsules(to: vc)
        navigationController?.pushViewController(vc, animated: true)
    }
    func generateReport() {
        guard store.aiReady else {
            alert("AI 未配置", "先在 设置 → AI 里填服务商、API Key 和模型。"); return
        }
        pick("报告类型", options: ["单次测评", "成绩变化分析", "历史总报告"], current: nil) { [weak self] choice in
            guard let self else { return }
            let kind = choice == "单次测评" ? "exam" : (choice == "成绩变化分析" ? "change" : "history")
            let sums = store.examSummaries(studentId: store.currentStudentId)
            guard let latest = sums.last else { self.alert("还没有成绩数据", "先导入成绩。"); return }
            let dataText = sums.map { s in
                "\(s.name)：总分 \(fmtNum(s.total))/\(fmtNum(s.full))，年排 \(s.gradeRank.map(String.init) ?? "—")，单科 " +
                s.scores.map { "\(str($0["subject"])) \(fmtNum(num($0["scaled"]) ?? num($0["raw"])))/\(fmtNum(num($0["full_score"])))" }.joined(separator: "、")
            }.joined(separator: "\n")
            let prompt = "你是成绩分析助手。根据以下成绩数据生成一份\(choice)报告（Markdown，含本次定位、学科表现、问题诊断、行动建议四节，数据口径不同时不可直接比较总分）：\n\(dataText)"
            AIClient.chat(prompt: prompt) { [weak self] result in
                DispatchQueue.main.async {
                    guard let self else { return }
                    switch result {
                    case .success(let text):
                        let title = kind == "exam" ? "\(latest.name) · 单次测评" :
                            (kind == "change" ? "成绩变化分析" : "历史总报告")
                        let r = store.insert("reports", ["student_id": store.currentStudentId as Any,
                            "exam_id": intv(latest.exam["id"]) as Any, "kind": kind, "title": title,
                            "content": text, "created_at": nowStr(), "updated_at": nowStr()])
                        store.save(); self.rebuild(); self.openReport(r)
                    case .failure(let e): self.alert("生成失败", e.localizedDescription)
                    }
                }
            }
            self.alert("正在生成", "AI 正在生成报告，完成后自动打开。")
        }
    }
}
final class ReportDetailVC: ListVC {
    let report: Row
    init(report: Row) { self.report = report; super.init(title: "报告") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func rebuild() {
        let r = store.byId("reports", intv(report["id"])) ?? report
        sections = [
            Section(title: str(r["title"]), items: [
                Item(title: str(r["content"]), height: nil)]),
            Section(items: [
                Item(title: "导出报告（Markdown）", symbol: "square.and.arrow.up",
                     action: { [weak self] in
                    let url = FileManager.default.temporaryDirectory
                        .appendingPathComponent("\(str(r["title"]).isEmpty ? "报告" : str(r["title"])).md")
                    try? Data(str(r["content"]).utf8).write(to: url)
                    self?.present(UIActivityViewController(activityItems: [url], applicationActivities: nil), animated: true)
                }),
                Item(title: "从报告提取行动项", symbol: "checkmark.circle",
                     action: { [weak self] in self?.extractActions(r) }),
                Item(title: "删除报告", symbol: "trash", symbolColor: .systemRed, destructive: true,
                     action: { [weak self] in
                    self?.confirm("删除报告", "确定删除这份报告？", destructive: true) {
                        store.delete("reports") { intv($0["id"]) == intv(r["id"]) }
                        store.save()
                        self?.navigationController?.popViewController(animated: true)
                    } }),
            ])]
        tableView.reloadData()
    }
    func extractActions(_ r: Row) {
        let lines = str(r["content"]).components(separatedBy: "\n")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { $0.hasPrefix("- ") || $0.hasPrefix("* ") || $0.range(of: #"^\d+[.、]"#, options: .regularExpression) != nil }
            .map { $0.replacingOccurrences(of: #"^[-*]\s+|^\d+[.、]\s*"#, with: "", options: .regularExpression) }
            .filter { $0.count >= 4 && $0.count <= 80 }
        guard !lines.isEmpty else { alert("未提取到行动项", "报告里没有可识别的行动条目。"); return }
        confirm("提取行动项", "把 \(min(lines.count, 10)) 条加入计划？") { [weak self] in
            for line in lines.prefix(10) {
                store.insert("action_items", ["student_id": store.currentStudentId as Any,
                    "report_id": intv(r["id"]) as Any, "title": line, "status": "todo",
                    "source": "report", "created_at": nowStr(), "updated_at": nowStr()])
            }
            store.save()
            self?.alert("已加入计划", "在「计划」页查看。")
        }
    }
}

// MARK: - 计划（目标/行动项/失分）
final class PlanVC: ListVC {
    init() { super.init(title: "计划") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func rebuild() {
        let sid = store.currentStudentId
        let goal = store.rows("student_goals").first { intv($0["student_id"]) == sid }
        var secs: [Section] = []
        secs.append(Section(title: "目标", items: [
            Item(title: "目标总分", value: goal.flatMap { num($0["target_total"]) }.map(fmtNum) ?? "未设置",
                 symbol: "target", accessory: .disclosureIndicator,
                 action: { [weak self] in self?.editGoal(goal) }),
            Item(title: "目标年排", value: goal.flatMap { intv($0["target_rank"]) }.map(String.init) ?? "未设置",
                 symbol: "list.number", accessory: .disclosureIndicator,
                 action: { [weak self] in self?.editGoal(goal) }),
        ]))
        let actions = store.rows("action_items").filter { intv($0["student_id"]) == sid }
            .sorted { (str($0["status"]) == "done" ? 1 : 0) < (str($1["status"]) == "done" ? 1 : 0) }
        var actionItems: [Item] = actions.map { a in
            let done = str(a["status"]) == "done"
            return Item(title: str(a["title"]),
                subtitle: [str(a["subject"]), str(a["due_date"]).isEmpty ? "" : "截止 \(str(a["due_date"]))"]
                    .filter { !$0.isEmpty }.joined(separator: " · "),
                symbol: done ? "checkmark.circle.fill" : "circle",
                symbolColor: done ? .systemGreen : .secondaryLabel,
                action: { [weak self] in self?.toggleAction(a) },
                swipeDelete: {
                    store.delete("action_items") { intv($0["id"]) == intv(a["id"]) }; store.save()
                })
        }
        actionItems.append(Item(title: "新增行动项", symbol: "plus.circle", symbolColor: .systemGreen,
                                action: { [weak self] in self?.addAction() }))
        actionItems.append(Item(title: "从报告提取", symbol: "doc.text", accessory: .disclosureIndicator,
                                action: { [weak self] in self?.tabBarController?.selectedIndex = 1 }))
        secs.append(Section(title: "行动项（点按切换完成）", items: actionItems))
        let losses = store.rows("score_losses").filter { intv($0["student_id"]) == sid }
        var lossItems: [Item] = losses.map { l in
            let examName = str(store.byId("exams", intv(l["exam_id"]))?["name"])
            return Item(title: "\(str(l["subject"])) 失分 \(fmtNum(num(l["points"])))",
                subtitle: [examName, str(l["knowledge"]), str(l["reason"])].filter { !$0.isEmpty }.joined(separator: " · "),
                swipeDelete: {
                    store.delete("score_losses") { intv($0["id"]) == intv(l["id"]) }; store.save()
                })
        }
        if !losses.isEmpty {
            let bySubject = Dictionary(grouping: losses, by: { str($0["subject"]) })
                .map { ($0.key, $0.value.compactMap { num($0["points"]) }.reduce(0, +)) }
                .sorted { $0.1 > $1.1 }
            lossItems.insert(Item(title: "失分汇总",
                subtitle: bySubject.map { "\($0.0) \(fmtNum($0.1))" }.joined(separator: " · "),
                symbol: "chart.bar"), at: 0)
        }
        lossItems.append(Item(title: "记录失分", symbol: "plus.circle", symbolColor: .systemOrange,
                              action: { [weak self] in self?.addLoss() }))
        secs.append(Section(title: "失分记录", items: lossItems))
        sections = secs
        tableView.reloadData()
    }
    func editGoal(_ goal: Row?) {
        let a = UIAlertController(title: "目标", message: nil, preferredStyle: .alert)
        a.addTextField { tf in tf.placeholder = "目标总分"; tf.keyboardType = .decimalPad
            tf.text = goal.flatMap { num($0["target_total"]) }.map(fmtNum) }
        a.addTextField { tf in tf.placeholder = "目标年排"; tf.keyboardType = .numberPad
            tf.text = goal.flatMap { intv($0["target_rank"]) }.map(String.init) }
        a.addAction(UIAlertAction(title: "取消", style: .cancel))
        a.addAction(UIAlertAction(title: "保存", style: .default) { _ in
            let patch: Row = ["student_id": store.currentStudentId as Any,
                "target_total": num(a.textFields?[0].text) as Any,
                "target_rank": num(a.textFields?[1].text) as Any, "updated_at": nowStr()]
            if let goal, let id = intv(goal["id"]) { store.update("student_goals", id: id, patch) }
            else { store.insert("student_goals", patch) }
            store.save()
        })
        present(a, animated: true)
    }
    func toggleAction(_ a: Row) {
        let done = str(a["status"]) == "done"
        store.update("action_items", id: intv(a["id"])!,
                     ["status": done ? "todo" : "done", "updated_at": nowStr(),
                      "completed_at": done ? NSNull() : nowStr()])
        store.save()
    }
    func addAction() {
        let vc = ActionEditVC()
        presentSheet(vc)
    }
    func addLoss() {
        let vc = LossEditVC()
        presentSheet(vc, large: true)
    }
}
final class ActionEditVC: ListVC {
    var titleText = ""; var subject = ""; var due: Date? = nil
    init() { super.init(title: "新增行动项") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func viewDidLoad() {
        super.viewDidLoad()
        navigationItem.leftBarButtonItem = UIBarButtonItem(title: "取消", style: .plain,
            target: self, action: #selector(cancel))
        navigationItem.rightBarButtonItem = UIBarButtonItem(title: "保存", style: .done,
            target: self, action: #selector(save))
        rebuild()
    }
    @objc func cancel() { dismiss(animated: true) }
    @objc func save() {
        guard !titleText.trimmingCharacters(in: .whitespaces).isEmpty else {
            alert("请填写标题", "行动项标题不能为空。"); return
        }
        store.insert("action_items", ["student_id": store.currentStudentId as Any, "title": titleText,
            "subject": subject.isEmpty ? NSNull() : subject,
            "due_date": due.map { let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; return f.string(from: $0) } as Any,
            "status": "todo", "source": "manual", "created_at": nowStr(), "updated_at": nowStr()])
        store.save(); dismiss(animated: true)
    }
    override func rebuild() {
        sections = [Section(items: [
            Item(title: "标题", textValue: titleText, placeholder: "要做什么",
                 onText: { [weak self] in self?.titleText = $0 }),
            Item(title: "科目", value: subject.isEmpty ? "不限" : subject, accessory: .disclosureIndicator,
                 action: { [weak self] in
                    self?.pick("科目", options: ["不限"] + SUBJECTS, current: self?.subject) {
                        self?.subject = $0 == "不限" ? "" : $0; self?.rebuild()
                    } }),
            Item(title: "截止日期", value: due.map { let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; return f.string(from: $0) } ?? "不设置",
                 accessory: .disclosureIndicator, action: { [weak self] in self?.pickDate() }),
        ])]
        tableView.reloadData()
    }
    func pickDate() {
        let vc = UIViewController(); vc.title = "截止日期"
        vc.view.backgroundColor = .systemBackground
        let picker = UIDatePicker(); picker.datePickerMode = .date
        picker.preferredDatePickerStyle = .inline
        picker.translatesAutoresizingMaskIntoConstraints = false
        vc.view.addSubview(picker)
        NSLayoutConstraint.activate([
            picker.leadingAnchor.constraint(equalTo: vc.view.leadingAnchor, constant: 16),
            picker.trailingAnchor.constraint(equalTo: vc.view.trailingAnchor, constant: -16),
            picker.topAnchor.constraint(equalTo: vc.view.safeAreaLayoutGuide.topAnchor, constant: 16)])
        picker.addAction(UIAction { [weak self] _ in self?.due = picker.date; self?.rebuild() }, for: .valueChanged)
        navigationController?.pushViewController(vc, animated: true)
    }
}
final class LossEditVC: ListVC {
    var subject = "数学"; var points = ""; var knowledge = ""; var reason = LOSS_REASONS[0]
    var examId: Int? = nil
    init() { super.init(title: "记录失分") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func viewDidLoad() {
        super.viewDidLoad()
        examId = store.examSummaries(studentId: store.currentStudentId).last.flatMap { intv($0.exam["id"]) }
        navigationItem.leftBarButtonItem = UIBarButtonItem(title: "取消", style: .plain,
            target: self, action: #selector(cancel))
        navigationItem.rightBarButtonItem = UIBarButtonItem(title: "保存", style: .done,
            target: self, action: #selector(save))
        rebuild()
    }
    @objc func cancel() { dismiss(animated: true) }
    @objc func save() {
        guard let p = num(points), p > 0 else { alert("请填写失分", "失分需大于 0。"); return }
        store.insert("score_losses", ["student_id": store.currentStudentId as Any,
            "exam_id": examId as Any, "subject": subject, "points": p,
            "knowledge": knowledge.isEmpty ? NSNull() : knowledge, "reason": reason,
            "created_at": nowStr()])
        store.save(); dismiss(animated: true)
    }
    override func rebuild() {
        let exams = store.examsSorted()
        sections = [Section(items: [
            Item(title: "考试", value: str(store.byId("exams", examId)?["name"]),
                 accessory: .disclosureIndicator, action: { [weak self] in
                    self?.pick("考试", options: exams.map { str($0["name"]) }, current: nil) { name in
                        self?.examId = exams.first { str($0["name"]) == name }.flatMap { intv($0["id"]) }
                        self?.rebuild()
                    } }),
            Item(title: "科目", value: subject, accessory: .disclosureIndicator,
                 action: { [weak self] in
                    self?.pick("科目", options: SUBJECTS, current: self?.subject) {
                        self?.subject = $0; self?.rebuild()
                    } }),
            Item(title: "失分", textValue: points, placeholder: "分数", keyboard: .decimalPad,
                 onText: { [weak self] in self?.points = $0 }),
            Item(title: "知识点/题型", textValue: knowledge, placeholder: "可选",
                 onText: { [weak self] in self?.knowledge = $0 }),
            Item(title: "原因", value: reason, accessory: .disclosureIndicator,
                 action: { [weak self] in
                    self?.pick("原因", options: LOSS_REASONS, current: self?.reason) {
                        self?.reason = $0; self?.rebuild()
                    } }),
        ])]
        tableView.reloadData()
    }
}

// MARK: - 试卷库
final class PapersVC: ListVC, UISearchResultsUpdating {
    var query = ""; var subjectFilter = "全部科目"
    init() { super.init(title: "试卷") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func viewDidLoad() {
        super.viewDidLoad()
        let sc = UISearchController(searchResultsController: nil)
        sc.searchResultsUpdater = self
        sc.searchBar.placeholder = "搜索试卷（标题/科目/考试）"
        navigationItem.searchController = sc
        navigationItem.hidesSearchBarWhenScrolling = false
    }
    func updateSearchResults(for sc: UISearchController) {
        query = sc.searchBar.text ?? ""; rebuild()
    }
    override func rebuild() {
        var papers = store.rows("papers")
        if subjectFilter != "全部科目" { papers = papers.filter { str($0["subject"]) == subjectFilter } }
        if !query.isEmpty {
            papers = papers.filter {
                str($0["title"]).contains(query) || str($0["subject"]).contains(query) ||
                str(store.byId("exams", intv($0["exam_id"]))?["name"]).contains(query)
            }
        }
        papers.sort { (intv($0["id"]) ?? 0) > (intv($1["id"]) ?? 0) }
        var secs: [Section] = [Section(items: [
            Item(title: "科目筛选", value: subjectFilter, symbol: "line.3.horizontal.decrease.circle",
                 accessory: .disclosureIndicator, action: { [weak self] in
                    self?.pick("科目", options: ["全部科目"] + SUBJECTS, current: self?.subjectFilter) {
                        self?.subjectFilter = $0; self?.rebuild()
                    } }),
            Item(title: "导入试卷", subtitle: "PDF / 图片",
                 symbol: "square.and.arrow.down", accessory: .disclosureIndicator,
                 action: { [weak self] in self?.importPaper() }),
            Item(title: "手动登记试卷", symbol: "pencil", accessory: .disclosureIndicator,
                 action: { [weak self] in self?.presentSheet(PaperEditVC(paper: nil), large: true) }),
        ])]
        if papers.isEmpty {
            secs.append(Section(items: [Item(title: "试卷库还是空的", symbol: "doc.text")]))
        } else {
            secs.append(Section(title: "试卷库（\(papers.count) 份）", items: papers.map { p in
                let examName = str(store.byId("exams", intv(p["exam_id"]))?["name"])
                return Item(title: str(p["title"]).isEmpty ? str(p["file_name"]) : str(p["title"]),
                    subtitle: [str(p["subject"]), examName,
                               intv(p["question_count"]).map { "\($0) 题" } ?? "",
                               num(p["difficulty"]).map { "难度 \(String(format: "%.2f", $0))" } ?? ""]
                        .filter { !$0.isEmpty }.joined(separator: " · "),
                    accessory: .disclosureIndicator,
                    action: { [weak self] in self?.openPaper(p) },
                    swipeDelete: {
                        store.delete("paper_items") { intv($0["paper_id"]) == intv(p["id"]) }
                        store.delete("paper_files") { intv($0["paper_id"]) == intv(p["id"]) }
                        store.delete("papers") { intv($0["id"]) == intv(p["id"]) }
                        store.save()
                    })
            }))
        }
        sections = secs
        tableView.reloadData()
    }
    func openPaper(_ p: Row) {
        let vc = PaperDetailVC(paper: p)
        (tabBarController as? ScoreInsightRootViewController)?.addCapsules(to: vc)
        navigationController?.pushViewController(vc, animated: true)
    }
    func importPaper() {
        FilePicker.pick(from: self, types: [.pdf, .image, .plainText]) { [weak self] urls in
            guard let self, let url = urls.first else { return }
            PaperImporter.importFile(url, from: self)
        }
    }
}
final class PaperDetailVC: ListVC, QLPreviewControllerDataSource {
    let paper: Row
    var previewURL: URL?
    init(paper: Row) { self.paper = paper; super.init(title: "试卷详情") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func rebuild() {
        let p = store.byId("papers", intv(paper["id"])) ?? paper
        let items = store.rows("paper_items").filter { intv($0["paper_id"]) == intv(p["id"]) }
            .sorted { (intv($0["sort_order"]) ?? 0) < (intv($1["sort_order"]) ?? 0) }
        var secs: [Section] = [Section(title: str(p["title"]), items: [
            Item(title: "科目", value: str(p["subject"])),
            Item(title: "关联考试", value: str(store.byId("exams", intv(p["exam_id"]))?["name"]).isEmpty ? "不关联" : str(store.byId("exams", intv(p["exam_id"]))?["name"])),
            Item(title: "满分", value: fmtNum(num(p["full_score"]))),
            Item(title: "题数", value: intv(p["question_count"]).map(String.init) ?? "—"),
            Item(title: "时长", value: intv(p["duration_minutes"]).map { "\($0) 分钟" } ?? "—"),
            Item(title: "难度", value: num(p["difficulty"]).map { String(format: "%.2f", $0) } ?? "—"),
            Item(title: "区分度", value: num(p["discrimination"]).map { String(format: "%.2f", $0) } ?? "—"),
        ])]
        if !str(p["note"]).isEmpty {
            secs.append(Section(title: "备注", items: [Item(title: str(p["note"]))]))
        }
        if !items.isEmpty {
            secs.append(Section(title: "题目明细", items: items.map { it in
                Item(title: str(it["name"]).isEmpty ? str(it["kind"]) : str(it["name"]),
                     subtitle: [intv(it["question_count"]).map { "\($0) 题" } ?? "",
                                num(it["score"]).map { "\(fmtNum($0)) 分" } ?? "",
                                num(it["difficulty"]).map { "难度 \(String(format: "%.2f", $0))" } ?? ""]
                        .filter { !$0.isEmpty }.joined(separator: " · "))
            }))
        }
        let hasFile = PaperFiles.exists(paperId: intv(p["id"]) ?? -1)
        secs.append(Section(items: [
            Item(title: "预览原件", subtitle: hasFile ? nil : "原件不在手机版（备份未含原件时打不开）",
                 symbol: "eye", action: { [weak self] in self?.preview(p) }),
            Item(title: "编辑试卷", symbol: "pencil", accessory: .disclosureIndicator,
                 action: { [weak self] in self?.presentSheet(PaperEditVC(paper: p), large: true) }),
            Item(title: "去手写识别", subtitle: "电脑版功能，手机版保留入口", symbol: "hand.draw",
                 action: { [weak self] in self?.alert("电脑版功能", "去手写识别是电脑版功能，手机版不能执行；请在电脑版操作。") }),
            Item(title: "删除试卷", symbol: "trash", symbolColor: .systemRed, destructive: true,
                 action: { [weak self] in
                    self?.confirm("删除试卷", "删除这张试卷及其题目明细？", destructive: true) {
                        store.delete("paper_items") { intv($0["paper_id"]) == intv(p["id"]) }
                        store.delete("paper_files") { intv($0["paper_id"]) == intv(p["id"]) }
                        store.delete("papers") { intv($0["id"]) == intv(p["id"]) }
                        store.save()
                        self?.navigationController?.popViewController(animated: true)
                    } }),
        ]))
        sections = secs
        tableView.reloadData()
    }
    func preview(_ p: Row) {
        guard let url = PaperFiles.url(paperId: intv(p["id"]) ?? -1) else {
            alert("原卷文件不存在", "原件不在手机版存储中；可在电脑版查看，或重新导入原件。"); return
        }
        previewURL = url
        let ql = QLPreviewController(); ql.dataSource = self
        present(ql, animated: true)
    }
    func numberOfPreviewItems(in c: QLPreviewController) -> Int { previewURL == nil ? 0 : 1 }
    func previewController(_ c: QLPreviewController, previewItemAt i: Int) -> QLPreviewItem {
        previewURL! as NSURL
    }
}
enum PaperFiles {
    static var dir: URL {
        let d = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("papers")
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }
    static func url(paperId: Int) -> URL? {
        let rows = store.rows("paper_files").filter { intv($0["paper_id"]) == paperId }
        for r in rows {
            let u = dir.appendingPathComponent(str(r["stored_path"]))
            if FileManager.default.fileExists(atPath: u.path) { return u }
        }
        return nil
    }
    static func exists(paperId: Int) -> Bool { url(paperId: paperId) != nil }
    static func saveFile(data: Data, fileName: String, paperId: Int) {
        let name = "\(paperId)-\(fileName)"
        try? data.write(to: dir.appendingPathComponent(name))
        store.insert("paper_files", ["paper_id": paperId, "file_name": fileName,
                                     "stored_path": name, "size": data.count])
    }
}
final class PaperEditVC: ListVC {
    var paper: Row?
    var titleText = ""; var subject = "数学"; var full = "100"; var qCount = ""
    var duration = ""; var difficulty = ""; var discrimination = ""; var note = ""
    var examId: Int? = nil
    init(paper: Row?) {
        self.paper = paper
        super.init(title: paper == nil ? "手动登记试卷" : "编辑试卷")
        if let p = paper {
            titleText = str(p["title"]); subject = str(p["subject"]).isEmpty ? "数学" : str(p["subject"])
            full = fmtNum(num(p["full_score"])); qCount = intv(p["question_count"]).map(String.init) ?? ""
            duration = intv(p["duration_minutes"]).map(String.init) ?? ""
            difficulty = num(p["difficulty"]).map { String(format: "%.2f", $0) } ?? ""
            discrimination = num(p["discrimination"]).map { String(format: "%.2f", $0) } ?? ""
            note = str(p["note"]); examId = intv(p["exam_id"])
        }
    }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func viewDidLoad() {
        super.viewDidLoad()
        navigationItem.leftBarButtonItem = UIBarButtonItem(title: "取消", style: .plain,
            target: self, action: #selector(cancel))
        navigationItem.rightBarButtonItem = UIBarButtonItem(title: "保存", style: .done,
            target: self, action: #selector(save))
        rebuild()
    }
    @objc func cancel() { dismiss(animated: true) }
    @objc func save() {
        let patch: Row = ["title": titleText, "subject": subject, "exam_id": examId as Any,
            "full_score": num(full) as Any, "question_count": num(qCount) as Any,
            "duration_minutes": num(duration) as Any, "difficulty": num(difficulty) as Any,
            "discrimination": num(discrimination) as Any, "note": note, "updated_at": nowStr()]
        if let p = paper, let id = intv(p["id"]) { store.update("papers", id: id, patch) }
        else {
            var row = patch; row["source"] = "manual"; row["created_at"] = nowStr()
            store.insert("papers", row)
        }
        store.save(); dismiss(animated: true)
    }
    override func rebuild() {
        let exams = store.examsSorted()
        sections = [Section(items: [
            Item(title: "试卷标题", textValue: titleText, placeholder: "标题",
                 onText: { [weak self] in self?.titleText = $0 }),
            Item(title: "科目", value: subject, accessory: .disclosureIndicator,
                 action: { [weak self] in self?.pick("科目", options: SUBJECTS, current: self?.subject) {
                    self?.subject = $0; self?.rebuild() } }),
            Item(title: "关联考试", value: examId == nil ? "不关联" : str(store.byId("exams", examId)?["name"]),
                 accessory: .disclosureIndicator, action: { [weak self] in
                    self?.pick("关联考试", options: ["不关联"] + exams.map { str($0["name"]) }, current: nil) { name in
                        self?.examId = exams.first { str($0["name"]) == name }.flatMap { intv($0["id"]) }
                        self?.rebuild()
                    } }),
            Item(title: "满分", textValue: full, keyboard: .decimalPad, onText: { [weak self] in self?.full = $0 }),
            Item(title: "题数", textValue: qCount, keyboard: .numberPad, onText: { [weak self] in self?.qCount = $0 }),
            Item(title: "时长（分钟）", textValue: duration, keyboard: .numberPad, onText: { [weak self] in self?.duration = $0 }),
            Item(title: "难度（0-1）", textValue: difficulty, keyboard: .decimalPad, onText: { [weak self] in self?.difficulty = $0 }),
            Item(title: "区分度（0-1）", textValue: discrimination, keyboard: .decimalPad, onText: { [weak self] in self?.discrimination = $0 }),
            Item(title: "备注", textValue: note, placeholder: "可选", onText: { [weak self] in self?.note = $0 }),
        ])]
        tableView.reloadData()
    }
}

// MARK: - AI 客户端（用户自己的 OpenAI 兼容接口）
enum AIClient {
    static func chat(prompt: String, imageData: Data? = nil,
                     completion: @escaping (Result<String, Error>) -> Void) {
        let ai = store.cfg("ai")
        var base = str(ai["base_url"])
        while base.hasSuffix("/") { base.removeLast() }
        let model = imageData != nil && !str(ai["vision_model"]).isEmpty
            ? str(ai["vision_model"]) : str(ai["model"])
        guard let url = URL(string: base + "/chat/completions") else {
            completion(.failure(err("Base URL 无效"))); return
        }
        var content: Any = prompt
        if let imageData {
            content = [["type": "text", "text": prompt],
                       ["type": "image_url", "image_url": ["url": "data:image/jpeg;base64," + imageData.base64EncodedString()]]]
        }
        let body: Row = ["model": model,
                         "messages": [["role": "user", "content": content]],
                         "temperature": num(ai["temperature"]) ?? 0.7,
                         "max_tokens": intv(ai["max_tokens"]) ?? 8000]
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let key = str(ai["api_key"])
        if !key.isEmpty { req.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization") }
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        req.timeoutInterval = num(ai["timeout"]) ?? 180
        URLSession.shared.dataTask(with: req) { data, resp, error in
            if let error { completion(.failure(error)); return }
            guard let data,
                  let obj = try? JSONSerialization.jsonObject(with: data) as? Row else {
                completion(.failure(err("AI 返回无法解析"))); return
            }
            if let e = obj["error"] as? Row {
                completion(.failure(err(str(e["message"]).isEmpty ? "AI 请求失败" : str(e["message"])))); return
            }
            let choices = obj["choices"] as? [Row] ?? []
            let msg = choices.first?["message"] as? Row ?? [:]
            let text = str(msg["content"])
            if text.isEmpty { completion(.failure(err("AI 返回为空"))) }
            else { completion(.success(text)) }
        }.resume()
    }
    static func err(_ s: String) -> Error {
        NSError(domain: "ScoreInsight", code: 1, userInfo: [NSLocalizedDescriptionKey: s])
    }
    static func extractJSON(_ text: String) -> Row? {
        var s = text
        if let r = s.range(of: "```") { s = String(s[r.upperBound...]) }
        if let start = s.firstIndex(of: "{"), let end = s.lastIndex(of: "}") {
            let sub = String(s[start...end])
            return try? JSONSerialization.jsonObject(with: Data(sub.utf8)) as? Row
        }
        return nil
    }
}

// MARK: - 文件选择
enum FilePicker {
    static var handler: (([URL]) -> Void)?
    static func pick(from vc: UIViewController, types: [UTType], multiple: Bool = false,
                     _ done: @escaping ([URL]) -> Void) {
        handler = done
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: types, asCopy: true)
        picker.allowsMultipleSelection = multiple
        picker.delegate = PickerDelegate.shared
        vc.present(picker, animated: true)
    }
}
final class PickerDelegate: NSObject, UIDocumentPickerDelegate {
    static let shared = PickerDelegate()
    func documentPicker(_ c: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        FilePicker.handler?(urls); FilePicker.handler = nil
    }
    func documentPickerWasCancelled(_ c: UIDocumentPickerViewController) {
        FilePicker.handler?([]); FilePicker.handler = nil
    }
}

// MARK: - 导入页
final class ImportVC: ListVC, PHPickerViewControllerDelegate {
    init() { super.init(title: "导入") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func rebuild() {
        let lastImport = store.rows("imports").last
        var secs: [Section] = [
            Section(title: "不用 AI 直接导入", items: [
                Item(title: "本地表格导入", subtitle: "xlsx / csv",
                     symbol: "tablecells", accessory: .disclosureIndicator,
                     action: { [weak self] in self?.pickTable() }),
                Item(title: "手动录入", subtitle: "逐科填分保存",
                     symbol: "pencil", accessory: .disclosureIndicator,
                     action: { [weak self] in self?.presentSheet(ManualEntryVC(existing: nil), large: true) }),
                Item(title: "恢复备份", subtitle: "JSON 备份文件",
                     symbol: "arrow.counterclockwise", accessory: .disclosureIndicator,
                     action: { [weak self] in self?.pickBackup() }),
            ]),
            Section(title: "AI 识别导入", items: [
                Item(title: "粘贴文字识别", symbol: "doc.text", accessory: .disclosureIndicator,
                     action: { [weak self] in self?.presentSheet(AITextImportVC(), large: true) }),
                Item(title: "选择图片识别", symbol: "photo", accessory: .disclosureIndicator,
                     action: { [weak self] in self?.pickImage() }),
                Item(title: "选择文件识别", subtitle: "PDF / Word / 文本",
                     symbol: "folder", accessory: .disclosureIndicator,
                     action: { [weak self] in self?.pickAIFile() }),
            ]),
        ]
        if let lastImport {
            secs.append(Section(title: "导入记录", items: [
                Item(title: "上次导入", subtitle: str(lastImport["created_at"]),
                     value: str(lastImport["source"])),
                Item(title: "撤销上次导入", symbol: "arrow.uturn.backward", symbolColor: .systemOrange,
                     action: { [weak self] in self?.undoImport() }),
            ]))
        }
        let exams = store.examsSorted()
        if !exams.isEmpty {
            secs.append(Section(title: "已导入考试", items: exams.reversed().map { ex in
                Item(title: str(ex["name"]), subtitle: str(ex["exam_date"]),
                     accessory: .disclosureIndicator,
                     action: { [weak self] in
                        if let s = store.examSummaries(studentId: store.currentStudentId)
                            .first(where: { intv($0.exam["id"]) == intv(ex["id"]) }) {
                            let vc = ExamDetailVC(summary: s)
                            (self?.tabBarController as? ScoreInsightRootViewController)?.addCapsules(to: vc)
                            self?.navigationController?.pushViewController(vc, animated: true)
                        }
                     })
            }))
        }
        sections = secs
        tableView.reloadData()
    }
    func pickTable() {
        let xlsx = UTType(filenameExtension: "xlsx") ?? .data
        FilePicker.pick(from: self, types: [xlsx, .commaSeparatedText, .tabSeparatedText, .plainText]) { [weak self] urls in
            guard let self, let url = urls.first else { return }
            do {
                let rows = try TableParser.parse(url: url)
                let bundle = TableParser.bundle(from: rows, source: url.lastPathComponent)
                guard !bundle.isEmpty else { self.alert("未识别出成绩", "表格里没有可识别的考试/科目列。"); return }
                self.confirmImport(bundle: bundle, source: "本地表格")
            } catch { self.alert("导入失败", error.localizedDescription) }
        }
    }
    func pickBackup() {
        FilePicker.pick(from: self, types: [.json]) { [weak self] urls in
            guard let self, let url = urls.first else { return }
            self.confirm("恢复备份", "恢复会覆盖手机版现有全部数据，确定继续？") {
                do {
                    try Backup.restore(url: url)
                    self.alert("备份已恢复", "全部数据已导入。")
                    self.rebuild()
                } catch { self.alert("恢复失败", error.localizedDescription) }
            }
        }
    }
    func confirmImport(bundle: [Row], source: String) {
        let examCount = bundle.count
        let scoreCount = bundle.reduce(0) { $0 + (($1["scores"] as? [Row])?.count ?? 0) }
        let names = bundle.map { str($0["name"]) }.joined(separator: "、")
        confirm("确认导入", "\(names)\n共 \(examCount) 场考试、\(scoreCount) 条单科成绩。同名考试将覆盖更新。") { [weak self] in
            Importer.save(bundle: bundle, source: source)
            self?.alert("导入成功", "已保存 \(examCount) 场考试、\(scoreCount) 条单科成绩。")
            self?.rebuild()
        }
    }
    func undoImport() {
        guard let last = store.rows("imports").last,
              let snapStr = last["undo_snapshot"] as? String,
              let snap = try? JSONSerialization.jsonObject(with: Data(snapStr.utf8)) as? Row else {
            alert("无法撤销", "没有可撤销的导入记录。"); return
        }
        confirm("撤销导入", "撤销上次导入，恢复到导入前的数据？") { [weak self] in
            store.db = snap; store.normalize(); store.save()
            self?.alert("已撤销", "已恢复到导入前。")
            self?.rebuild()
        }
    }
    func pickImage() {
        guard store.aiReady else { alert("AI 未配置", "先在 设置 → AI 里配置。"); return }
        var cfg = PHPickerConfiguration(); cfg.filter = .images; cfg.selectionLimit = 1
        let picker = PHPickerViewController(configuration: cfg)
        picker.delegate = self
        present(picker, animated: true)
    }
    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let provider = results.first?.itemProvider,
              provider.canLoadObject(ofClass: UIImage.self) else { return }
        provider.loadObject(ofClass: UIImage.self) { [weak self] obj, _ in
            guard let img = obj as? UIImage, let data = img.jpegData(compressionQuality: 0.85) else { return }
            DispatchQueue.main.async { self?.aiExtract(text: nil, image: data) }
        }
    }
    func pickAIFile() {
        guard store.aiReady else { alert("AI 未配置", "先在 设置 → AI 里配置。"); return }
        FilePicker.pick(from: self, types: [.pdf, .plainText, .data]) { [weak self] urls in
            guard let self, let url = urls.first else { return }
            var text = ""
            if url.pathExtension.lowercased() == "pdf", let doc = PDFDocument(url: url) {
                for i in 0..<doc.pageCount { text += doc.page(at: i)?.string ?? "" }
            } else {
                text = (try? String(contentsOf: url, encoding: .utf8)) ?? ""
            }
            if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                self.alert("无法提取文字", "扫描 PDF 没有文字层，请用「选择图片识别」。"); return
            }
            self.aiExtract(text: text, image: nil)
        }
    }
    func aiExtract(text: String?, image: Data?) {
        let prompt = """
        从以下成绩材料中提取考试成绩，只输出 JSON，不要解释。格式：
        {"exams":[{"name":"考试名称","exam_date":"yyyy-MM-dd或空","grade":"高二","term":"上学期","exam_type":"期中","total":516,"total_full":600,"grade_rank":5,"class_rank":2,"grade_count":242,"class_count":40,"scores":[{"subject":"语文","raw":78,"scaled":null,"full":150,"grade_rank":null,"class_rank":null}]}]}
        科目只能是语文/数学/英语/物理/化学/生物/政治/历史/地理。没有的字段填 null。
        \(text ?? "")
        """
        alert("识别中", "AI 正在识别成绩，请稍候。")
        AIClient.chat(prompt: prompt, imageData: image) { [weak self] result in
            DispatchQueue.main.async {
                guard let self else { return }
                self.dismiss(animated: true) {
                    switch result {
                    case .success(let out):
                        guard let obj = AIClient.extractJSON(out),
                              let exams = obj["exams"] as? [Row], !exams.isEmpty else {
                            self.alert("识别失败", "AI 返回无法解析。"); return
                        }
                        self.confirmImport(bundle: exams, source: "AI 识别")
                    case .failure(let e): self.alert("识别失败", e.localizedDescription)
                    }
                }
            }
        }
    }
}
final class AITextImportVC: ListVC {
    var text = ""
    init() { super.init(title: "粘贴文字识别") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func viewDidLoad() {
        super.viewDidLoad()
        navigationItem.leftBarButtonItem = UIBarButtonItem(title: "取消", style: .plain,
            target: self, action: #selector(cancel))
        navigationItem.rightBarButtonItem = UIBarButtonItem(title: "开始识别", style: .done,
            target: self, action: #selector(start))
        rebuild()
    }
    @objc func cancel() { dismiss(animated: true) }
    @objc func start() {
        guard store.aiReady else { alert("AI 未配置", "先在 设置 → AI 里配置。"); return }
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            alert("请先粘贴文字", "把成绩文字粘贴到输入框。"); return
        }
        let parent = presentingViewController
        dismiss(animated: true) {
            if let nav = parent as? UINavigationController,
               let imp = nav.topViewController as? ImportVC {
                imp.aiExtract(text: self.text, image: nil)
            }
        }
    }
    override func rebuild() {
        sections = [Section(title: "成绩文字", footer: "例如：高二上期中，语文 78，数学 84，总分 516/600，年排 5。", items: [
            Item(title: "粘贴到这里", textValue: text, placeholder: "成绩文字",
                 onText: { [weak self] in self?.text = $0 }, height: 60),
            Item(title: "从剪贴板粘贴", symbol: "doc.on.clipboard", action: { [weak self] in
                self?.text = UIPasteboard.general.string ?? ""; self?.rebuild()
            }),
        ])]
        tableView.reloadData()
    }
}

// MARK: - 手动录入（原生 sheet 弹窗）
final class ManualEntryVC: ListVC {
    var existing: ExamSummary?
    var name = ""; var date: Date? = nil; var grade = "高二"; var term = "上学期"; var type = "期中"
    var total = ""; var totalFull = ""; var gradeRank = ""; var classRank = ""
    var gradeCount = ""; var classCount = ""
    var raw: [String: String] = [:]; var scaled: [String: String] = [:]
    init(existing: ExamSummary?) {
        self.existing = existing
        super.init(title: existing == nil ? "手动录入" : "编辑成绩")
        if let s = existing {
            name = s.name; grade = str(s.exam["grade"]).isEmpty ? "高二" : str(s.exam["grade"])
            term = str(s.exam["term"]).isEmpty ? "上学期" : str(s.exam["term"])
            type = str(s.exam["exam_type"]).isEmpty ? "期中" : str(s.exam["exam_type"])
            total = fmtNum(s.total); totalFull = fmtNum(s.full)
            gradeRank = s.gradeRank.map(String.init) ?? ""; classRank = s.classRank.map(String.init) ?? ""
            gradeCount = intv(s.result["grade_count"]).map(String.init) ?? ""
            classCount = intv(s.result["class_count"]).map(String.init) ?? ""
            let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"
            date = f.date(from: str(s.exam["exam_date"]))
            for sc in s.scores {
                raw[str(sc["subject"])] = num(sc["raw"]).map(fmtNum) ?? ""
                scaled[str(sc["subject"])] = num(sc["scaled"]).map(fmtNum) ?? ""
            }
        }
    }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func viewDidLoad() {
        super.viewDidLoad()
        navigationItem.leftBarButtonItem = UIBarButtonItem(title: "取消", style: .plain,
            target: self, action: #selector(cancel))
        // 右上角叉由 presentSheet 添加；保存放左下工具栏，避免与叉冲突
        let save = UIBarButtonItem(title: "保存", style: .done, target: self, action: #selector(save))
        toolbarItems = [UIBarButtonItem(barButtonSystemItem: .flexibleSpace, target: nil, action: nil), save]
        navigationController?.setToolbarHidden(false, animated: false)
        rebuild()
    }
    @objc func cancel() { dismiss(animated: true) }
    @objc func save() {
        guard !name.trimmingCharacters(in: .whitespaces).isEmpty else {
            alert("请填写考试名称", "考试名称不能为空。"); return
        }
        var scores: [Row] = []
        for s in SUBJECTS {
            let r = num(raw[s]), sc = num(scaled[s])
            if r == nil && sc == nil { continue }
            scores.append(["subject": s, "raw": r as Any, "scaled": sc as Any,
                           "full": SUBJECT_FULL[s] ?? 100])
        }
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"
        let bundle: Row = ["name": name, "exam_date": date.map { f.string(from: $0) } as Any,
            "grade": grade, "term": term, "exam_type": type,
            "total": num(total) as Any, "total_full": num(totalFull) as Any,
            "grade_rank": num(gradeRank) as Any, "class_rank": num(classRank) as Any,
            "grade_count": num(gradeCount) as Any, "class_count": num(classCount) as Any,
            "scores": scores]
        if let existing {
            Importer.save(bundle: [bundle], source: "手动录入", replaceExamId: intv(existing.exam["id"]))
        } else {
            Importer.save(bundle: [bundle], source: "手动录入")
        }
        dismiss(animated: true)
    }
    override func rebuild() {
        var secs: [Section] = [Section(title: "考试信息", items: [
            Item(title: "考试名称", textValue: name, placeholder: "如 高二上期中",
                 onText: { [weak self] in self?.name = $0 }),
            Item(title: "日期", value: date.map { let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; return f.string(from: $0) } ?? "不设置",
                 accessory: .disclosureIndicator, action: { [weak self] in self?.pickDate() }),
            Item(title: "年级", value: grade, accessory: .disclosureIndicator,
                 action: { [weak self] in self?.pick("年级", options: ["高一","高二","高三"], current: self?.grade) {
                    self?.grade = $0; self?.rebuild() } }),
            Item(title: "学期", value: term, accessory: .disclosureIndicator,
                 action: { [weak self] in self?.pick("学期", options: ["上学期","下学期"], current: self?.term) {
                    self?.term = $0; self?.rebuild() } }),
            Item(title: "类型", value: type, accessory: .disclosureIndicator,
                 action: { [weak self] in self?.pick("类型", options: ["月考","期中","期末","模拟","联考","周测","其他"], current: self?.type) {
                    self?.type = $0; self?.rebuild() } }),
        ])]
        secs.append(Section(title: "单科成绩（原始分 / 赋分，留空不填）", items: SUBJECTS.map { s in
            Item(title: s, subtitle: "满分 \(fmtNum(SUBJECT_FULL[s]))",
                 textValue: raw[s] ?? "", placeholder: "原始分", keyboard: .decimalPad,
                 onText: { [weak self] in self?.raw[s] = $0 })
        }))
        secs.append(Section(title: "赋分（选科科目）", items: SUBJECTS.map { s in
            Item(title: "\(s)赋分", textValue: scaled[s] ?? "", placeholder: "赋分",
                 keyboard: .decimalPad, onText: { [weak self] in self?.scaled[s] = $0 })
        }))
        secs.append(Section(title: "总分与排名", items: [
            Item(title: "总分", textValue: total, keyboard: .decimalPad, onText: { [weak self] in self?.total = $0 }),
            Item(title: "总满分", textValue: totalFull, keyboard: .decimalPad, onText: { [weak self] in self?.totalFull = $0 }),
            Item(title: "年级排名", textValue: gradeRank, keyboard: .numberPad, onText: { [weak self] in self?.gradeRank = $0 }),
            Item(title: "年级人数", textValue: gradeCount, keyboard: .numberPad, onText: { [weak self] in self?.gradeCount = $0 }),
            Item(title: "班级排名", textValue: classRank, keyboard: .numberPad, onText: { [weak self] in self?.classRank = $0 }),
            Item(title: "班级人数", textValue: classCount, keyboard: .numberPad, onText: { [weak self] in self?.classCount = $0 }),
        ]))
        sections = secs
        tableView.reloadData()
    }
    func pickDate() {
        let vc = UIViewController(); vc.title = "考试日期"
        vc.view.backgroundColor = .systemBackground
        let picker = UIDatePicker(); picker.datePickerMode = .date
        picker.preferredDatePickerStyle = .inline
        if let date { picker.date = date }
        picker.translatesAutoresizingMaskIntoConstraints = false
        vc.view.addSubview(picker)
        NSLayoutConstraint.activate([
            picker.leadingAnchor.constraint(equalTo: vc.view.leadingAnchor, constant: 16),
            picker.trailingAnchor.constraint(equalTo: vc.view.trailingAnchor, constant: -16),
            picker.topAnchor.constraint(equalTo: vc.view.safeAreaLayoutGuide.topAnchor, constant: 16)])
        picker.addAction(UIAction { [weak self] _ in self?.date = picker.date; self?.rebuild() }, for: .valueChanged)
        navigationController?.pushViewController(vc, animated: true)
    }
}

// MARK: - 导入落库（同名覆盖、撤销快照）
enum Importer {
    static func save(bundle: [Row], source: String, replaceExamId: Int? = nil) {
        let snapshot = (try? JSONSerialization.data(withJSONObject: sanitize(store.db)))
            .flatMap { String(data: $0, encoding: .utf8) }
        guard let sid = ensureStudent() else { return }
        var examCount = 0, scoreCount = 0
        for b in bundle {
            let name = str(b["name"]).isEmpty ? "考试" : str(b["name"])
            var exam = replaceExamId.flatMap { store.byId("exams", $0) }
                ?? store.rows("exams").first { str($0["name"]) == name }
            let examPatch: Row = ["name": name, "exam_date": b["exam_date"] as Any,
                "grade": b["grade"] as Any, "term": b["term"] as Any,
                "exam_type": b["exam_type"] as Any, "source_file": source]
            if let e = exam, let eid = intv(e["id"]) {
                store.update("exams", id: eid, examPatch)
                store.delete("scores") { intv($0["exam_id"]) == eid && intv($0["student_id"]) == sid }
                store.delete("exam_results") { intv($0["exam_id"]) == eid && intv($0["student_id"]) == sid }
                exam = store.byId("exams", eid)
            } else {
                var row = examPatch; row["created_at"] = nowStr()
                exam = store.insert("exams", row)
            }
            guard let eid = intv(exam?["id"]) else { continue }
            examCount += 1
            let scores = b["scores"] as? [Row] ?? []
            var sum = 0.0, fullSum = 0.0, counted = 0
            for sc in scores where SUBJECTS.contains(str(sc["subject"])) {
                store.insert("scores", ["exam_id": eid, "student_id": sid,
                    "subject": str(sc["subject"]), "raw": num(sc["raw"]) as Any,
                    "scaled": num(sc["scaled"]) as Any,
                    "full_score": num(sc["full"]) ?? num(sc["full_score"]) ?? SUBJECT_FULL[str(sc["subject"])] ?? 100,
                    "grade_rank": num(sc["grade_rank"]) as Any, "class_rank": num(sc["class_rank"]) as Any,
                    "grade_count": num(sc["grade_count"]) as Any, "class_count": num(sc["class_count"]) as Any])
                scoreCount += 1
                if let v = num(sc["scaled"]) ?? num(sc["raw"]) {
                    sum += v; fullSum += num(sc["full"]) ?? SUBJECT_FULL[str(sc["subject"])] ?? 100; counted += 1
                }
            }
            store.insert("exam_results", ["exam_id": eid, "student_id": sid,
                "imported_total": num(b["total"]) ?? (counted > 0 ? sum : nil) as Any,
                "imported_raw_total": num(b["total_raw"]) as Any,
                "imported_total_full": num(b["total_full"]) ?? (counted > 0 ? fullSum : nil) as Any,
                "grade_rank": num(b["grade_rank"]) as Any, "class_rank": num(b["class_rank"]) as Any,
                "grade_count": num(b["grade_count"]) as Any, "class_count": num(b["class_count"]) as Any,
                "combo": str(store.student?["combo"])])
        }
        store.insert("imports", ["source": source, "created_at": nowStr(),
            "stats": "{\"exams\":\(examCount),\"scores\":\(scoreCount)}",
            "undo_snapshot": snapshot as Any])
        store.save()
    }
    static func ensureStudent() -> Int? {
        if let id = store.currentStudentId { return id }
        let st = store.insert("students", ["identity_key": "name:我", "name": "我", "grade": "高二",
            "combo": "物化生", "exam_mode": "3+1+2", "created_at": nowStr(), "updated_at": nowStr()])
        store.setCfg("app", "last_student_id", intv(st["id"]))
        return intv(st["id"])
    }
}

// MARK: - 备份恢复 / 导出（score-insight-backup-v2）
enum Backup {
    static func restore(url: URL) throws {
        let data = try Data(contentsOf: url)
        guard let obj = try JSONSerialization.jsonObject(with: data) as? Row else {
            throw AIClient.err("不是有效的成绩洞察备份")
        }
        let restored = (obj["db"] as? Row) ?? obj
        guard restored["students"] is [Row] else {
            throw AIClient.err("不是有效的成绩洞察备份")
        }
        store.db = restored
        store.normalize()
        // 试卷原件 data_url 落盘
        for paper in obj["papers"] as? [Row] ?? [] {
            guard let dataUrl = paper["data_url"] as? String,
                  let comma = dataUrl.firstIndex(of: ","),
                  let blob = Data(base64Encoded: String(dataUrl[dataUrl.index(after: comma)...])),
                  let pid = intv(paper["paper_id"]) else { continue }
            PaperFiles.saveFile(data: blob, fileName: str(paper["file_name"]), paperId: pid)
        }
        store.save()
    }
    static func exportData() -> Data {
        var papers: [Row] = []
        for row in store.rows("paper_files") {
            let u = PaperFiles.dir.appendingPathComponent(str(row["stored_path"]))
            if let data = try? Data(contentsOf: u) {
                var r = row
                r["data_url"] = "data:application/octet-stream;base64," + data.base64EncodedString()
                papers.append(r)
            }
        }
        let backup: Row = ["manifest": "score-insight-backup-v2", "platform": "手机版",
                           "version": SI_VERSION, "desktop_version": SI_DESKTOP,
                           "created_at": nowStr(), "db": sanitize(store.db), "papers": sanitize(papers)]
        return (try? JSONSerialization.data(withJSONObject: backup)) ?? Data()
    }
}

// MARK: - 表格解析（csv/tsv/xlsx 直导）
enum TableParser {
    static func parse(url: URL) throws -> [[String]] {
        let ext = url.pathExtension.lowercased()
        if ext == "xlsx" { return try parseXlsx(url: url) }
        let text = try String(contentsOf: url, encoding: .utf8)
        return parseDelimited(text)
    }
    static func parseDelimited(_ text: String) -> [[String]] {
        let sample = String(text.prefix(5000))
        let delim = ["\t", ",", ";", "|"].max {
            sample.components(separatedBy: $0).count < sample.components(separatedBy: $1).count
        } ?? ","
        var rows: [[String]] = []; var row: [String] = []; var cell = ""; var quoted = false
        var chars = Array(text); chars.append("\n")
        var i = 0
        while i < chars.count {
            let ch = chars[i]
            if quoted {
                if ch == "\"" {
                    if i + 1 < chars.count && chars[i + 1] == "\"" { cell.append("\""); i += 1 }
                    else { quoted = false }
                } else { cell.append(ch) }
            } else if ch == "\"" { quoted = true }
            else if String(ch) == delim { row.append(cell); cell = "" }
            else if ch == "\n" { row.append(cell); rows.append(row); row = []; cell = "" }
            else if ch != "\r" { cell.append(ch) }
            i += 1
        }
        return rows.filter { $0.contains { !$0.trimmingCharacters(in: .whitespaces).isEmpty } }
    }
    static func bundle(from rows: [[String]], source: String) -> [Row] {
        guard rows.count >= 2 else { return [] }
        // 找表头行（含科目名或考试/总分）
        var headerIdx = 0
        for (i, r) in rows.enumerated() {
            let joined = r.joined()
            if SUBJECTS.contains(where: { joined.contains($0) }) || joined.contains("总分") || joined.contains("考试") {
                headerIdx = i; break
            }
        }
        let header = rows[headerIdx].map { $0.trimmingCharacters(in: .whitespaces) }
        func col(_ keys: [String]) -> Int? {
            header.firstIndex { h in keys.contains { h.contains($0) } }
        }
        let examCol = col(["考试名称", "考试"])
        let dateCol = col(["日期"])
        let totalCol = header.firstIndex { $0 == "总分" || $0.contains("总分") && !$0.contains("满分") && !$0.contains("原始") }
        let totalFullCol = col(["总满分", "总分满分"])
        let gradeRankCol = header.firstIndex { $0.contains("年级排名") || $0 == "年排" }
        let classRankCol = header.firstIndex { $0.contains("班级排名") || $0 == "班排" }
        let gradeCountCol = col(["年级人数"])
        let classCountCol = col(["班级人数"])
        let subjectCol = header.firstIndex { $0 == "科目" }
        // 长表：科目列 + 得分列
        var exams: [String: Row] = [:]
        var order: [String] = []
        func examRow(_ name: String) -> Row {
            if exams[name] == nil {
                exams[name] = ["name": name, "scores": [Row]()]
                order.append(name)
            }
            return exams[name]!
        }
        for r in rows.dropFirst(headerIdx + 1) {
            func val(_ c: Int?) -> String {
                guard let c, c < r.count else { return "" }
                return r[c].trimmingCharacters(in: .whitespaces)
            }
            let examName = examCol != nil && !val(examCol).isEmpty ? val(examCol)
                : source.replacingOccurrences(of: ".csv", with: "").replacingOccurrences(of: ".xlsx", with: "")
            var ex = examRow(examName)
            if ex["exam_date"] == nil && !val(dateCol).isEmpty { ex["exam_date"] = val(dateCol) }
            if let v = Double(val(totalCol)) { ex["total"] = v }
            if let v = Double(val(totalFullCol)) { ex["total_full"] = v }
            if let v = Double(val(gradeRankCol)) { ex["grade_rank"] = v }
            if let v = Double(val(classRankCol)) { ex["class_rank"] = v }
            if let v = Double(val(gradeCountCol)) { ex["grade_count"] = v }
            if let v = Double(val(classCountCol)) { ex["class_count"] = v }
            var scores = ex["scores"] as? [Row] ?? []
            if let sc = subjectCol {
                // 长表一行一科
                let subject = val(sc)
                if SUBJECTS.contains(subject) {
                    let rawCol = col(["原始分", "得分", "分数", "赋分"])
                    let fullCol = col(["满分"])
                    if let v = Double(val(rawCol)) {
                        scores.append(["subject": subject, "raw": v,
                                       "full": Double(val(fullCol)) ?? SUBJECT_FULL[subject] ?? 100])
                    }
                }
            } else {
                // 宽表：一行一场，科目为列
                for subject in SUBJECTS {
                    if let c = header.firstIndex(where: { $0 == subject || $0.hasPrefix(subject) }),
                       c < r.count, let v = Double(r[c].trimmingCharacters(in: .whitespaces)) {
                        scores.append(["subject": subject, "raw": v, "full": SUBJECT_FULL[subject] ?? 100])
                    }
                }
            }
            ex["scores"] = scores
            exams[examName] = ex
        }
        return order.compactMap { exams[$0] }.filter {
            !(($0["scores"] as? [Row])?.isEmpty ?? true) || $0["total"] != nil
        }
    }
    // xlsx：解 zip + 解析 sharedStrings / sheet XML
    static func parseXlsx(url: URL) throws -> [[String]] {
        let data = try Data(contentsOf: url)
        let entries = unzip(data)
        var shared: [String] = []
        if let ss = entries["xl/sharedStrings.xml"] {
            let xml = String(data: ss, encoding: .utf8) ?? ""
            for si in xml.components(separatedBy: "<si>").dropFirst() {
                let texts = si.components(separatedBy: "<t").dropFirst().compactMap { part -> String? in
                    guard let gt = part.firstIndex(of: ">"),
                          let lt = part.range(of: "</t>")?.lowerBound else { return nil }
                    return unescapeXML(String(part[part.index(after: gt)..<lt]))
                }
                shared.append(texts.joined())
            }
        }
        guard let sheetKey = entries.keys.filter({ $0.hasPrefix("xl/worksheets/sheet") }).sorted().first,
              let sheetData = entries[sheetKey] else { throw AIClient.err("xlsx 里没有工作表") }
        let xml = String(data: sheetData, encoding: .utf8) ?? ""
        var rows: [[String]] = []
        for rowPart in xml.components(separatedBy: "<row").dropFirst() {
            var cells: [Int: String] = [:]
            for cellPart in rowPart.components(separatedBy: "<c ").dropFirst() {
                guard let refRange = cellPart.range(of: "r=\""),
                      let refEnd = cellPart[refRange.upperBound...].firstIndex(of: "\"") else { continue }
                let ref = String(cellPart[refRange.upperBound..<refEnd])
                let colLetters = ref.filter { $0.isLetter }
                var colIdx = 0
                for ch in colLetters { colIdx = colIdx * 26 + Int(ch.asciiValue! - 64) }
                colIdx -= 1
                let isShared = cellPart.contains("t=\"s\"")
                let isInline = cellPart.contains("t=\"inlineStr\"")
                var value = ""
                if isInline {
                    if let tRange = cellPart.range(of: "<t"),
                       let gt = cellPart[tRange.upperBound...].firstIndex(of: ">"),
                       let lt = cellPart.range(of: "</t>")?.lowerBound {
                        value = unescapeXML(String(cellPart[cellPart.index(after: gt)..<lt]))
                    }
                } else if let vRange = cellPart.range(of: "<v>"),
                          let vEnd = cellPart.range(of: "</v>")?.lowerBound {
                    let raw = String(cellPart[vRange.upperBound..<vEnd])
                    if isShared, let idx = Int(raw), idx < shared.count { value = shared[idx] }
                    else { value = raw }
                }
                cells[colIdx] = value
            }
            if let maxCol = cells.keys.max() {
                rows.append((0...maxCol).map { cells[$0] ?? "" })
            }
        }
        return rows
    }
    static func unescapeXML(_ s: String) -> String {
        s.replacingOccurrences(of: "&lt;", with: "<").replacingOccurrences(of: "&gt;", with: ">")
         .replacingOccurrences(of: "&quot;", with: "\"").replacingOccurrences(of: "&apos;", with: "'")
         .replacingOccurrences(of: "&amp;", with: "&")
    }
    static func unzip(_ data: Data) -> [String: Data] {
        var out: [String: Data] = [:]
        let bytes = [UInt8](data)
        var i = 0
        func u16(_ o: Int) -> Int { Int(bytes[o]) | Int(bytes[o+1]) << 8 }
        func u32(_ o: Int) -> Int { Int(bytes[o]) | Int(bytes[o+1]) << 8 | Int(bytes[o+2]) << 16 | Int(bytes[o+3]) << 24 }
        while i + 30 <= bytes.count {
            guard u32(i) == 0x04034b50 else { break }
            let method = u16(i + 8)
            let compSize = u32(i + 18)
            let nameLen = u16(i + 26), extraLen = u16(i + 28)
            let nameStart = i + 30
            guard nameStart + nameLen + extraLen + compSize <= bytes.count else { break }
            let name = String(bytes: Array(bytes[nameStart..<nameStart+nameLen]), encoding: .utf8) ?? ""
            let dataStart = nameStart + nameLen + extraLen
            let comp = Data(bytes[dataStart..<dataStart+compSize])
            if method == 0 { out[name] = comp }
            else if method == 8, let inflated = inflate(comp) { out[name] = inflated }
            i = dataStart + compSize
        }
        return out
    }
    static func inflate(_ data: Data) -> Data? {
        var capacity = max(data.count * 10, 65536)
        for _ in 0..<6 {
            var dst = [UInt8](repeating: 0, count: capacity)
            let written = data.withUnsafeBytes { src -> Int in
                compression_decode_buffer(&dst, capacity,
                    src.bindMemory(to: UInt8.self).baseAddress!, data.count, nil, COMPRESSION_ZLIB)
            }
            if written > 0 && written < capacity { return Data(dst.prefix(written)) }
            capacity *= 4
        }
        return nil
    }
}

// MARK: - 试卷导入
enum PaperImporter {
    static func importFile(_ url: URL, from vc: UIViewController) {
        let data = (try? Data(contentsOf: url)) ?? Data()
        var text = ""
        if url.pathExtension.lowercased() == "pdf", let doc = PDFDocument(url: url) {
            for i in 0..<min(doc.pageCount, 10) { text += doc.page(at: i)?.string ?? "" }
        }
        let subject = SUBJECTS.first { url.lastPathComponent.contains($0) } ?? "数学"
        func savePaper(meta: Row) {
            var row = meta
            row["file_name"] = url.lastPathComponent
            row["source"] = store.aiReady ? "ai" : "archive"
            row["created_at"] = nowStr(); row["updated_at"] = nowStr()
            let items = row.removeValue(forKey: "items") as? [Row] ?? []
            let paper = store.insert("papers", row)
            let pid = intv(paper["id"])!
            for (i, it) in items.enumerated() {
                store.insert("paper_items", ["paper_id": pid, "kind": str(it["kind"]).isEmpty ? "section" : str(it["kind"]),
                    "name": str(it["name"]), "question_count": num(it["question_count"]) as Any,
                    "score": num(it["score"]) as Any, "difficulty": num(it["difficulty"]) as Any,
                    "sort_order": i])
            }
            if !data.isEmpty { PaperFiles.saveFile(data: data, fileName: url.lastPathComponent, paperId: pid) }
            store.save()
            let a = UIAlertController(title: "试卷已导入", message: str(row["title"]), preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "好", style: .default))
            vc.present(a, animated: true)
        }
        guard store.aiReady, !text.isEmpty else {
            savePaper(meta: ["subject": subject, "title": url.deletingPathExtension().lastPathComponent,
                             "full_score": 100])
            return
        }
        let prompt = """
        分析这份试卷，只输出 JSON：{"subject":"科目","title":"试卷标题","full_score":100,"question_count":20,"duration_minutes":100,"difficulty":0.65,"discrimination":0.4,"note":"简评","items":[{"kind":"section","name":"选择题","question_count":9,"score":27,"difficulty":0.75}]}
        试卷文字（截断）：\(String(text.prefix(12000)))
        """
        AIClient.chat(prompt: prompt) { result in
            DispatchQueue.main.async {
                switch result {
                case .success(let out):
                    if let obj = AIClient.extractJSON(out) { savePaper(meta: obj) }
                    else { savePaper(meta: ["subject": subject, "title": url.deletingPathExtension().lastPathComponent, "full_score": 100]) }
                case .failure:
                    savePaper(meta: ["subject": subject, "title": url.deletingPathExtension().lastPathComponent, "full_score": 100])
                }
            }
        }
    }
}

// MARK: - 设置（原生分组列表，软件更新/关于在最底部）
final class SettingsVC: ListVC {
    init() { super.init(title: "设置") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func rebuild() {
        func row(_ title: String, _ sym: String, _ make: @escaping () -> UIViewController) -> Item {
            Item(title: title, symbol: sym, accessory: .disclosureIndicator,
                 action: { [weak self] in
                    let vc = make()
                    (self?.tabBarController as? ScoreInsightRootViewController)?.addCapsules(to: vc)
                    self?.navigationController?.pushViewController(vc, animated: true)
                 })
        }
        sections = [
            Section(items: [
                row("AI", "sparkles") { AISettingsVC() },
                row("学生与学业", "book") { StudySettingsVC() },
                row("外观", "paintpalette") { AppearanceVC() },
                row("数据系统", "internaldrive") { DataSystemVC() },
            ]),
            Section(items: [
                row("软件更新", "arrow.triangle.2.circlepath") { UpdateVC() },
                row("关于", "info.circle") { AboutVC() },
            ]),
        ]
        tableView.reloadData()
    }
}
final class AISettingsVC: ListVC {
    var provider = ""; var baseUrl = ""; var model = ""; var vision = ""; var apiKey = ""
    var temperature = ""; var maxTokens = ""; var timeout = ""; var autoReports = true
    init() { super.init(title: "AI") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func viewDidLoad() {
        super.viewDidLoad()
        let ai = store.cfg("ai")
        provider = str(ai["provider"]); baseUrl = str(ai["base_url"]); model = str(ai["model"])
        vision = str(ai["vision_model"]); apiKey = str(ai["api_key"])
        temperature = fmtNum(num(ai["temperature"]) ?? 0.7)
        maxTokens = String(intv(ai["max_tokens"]) ?? 8000)
        timeout = String(intv(ai["timeout"]) ?? 180)
        autoReports = store.cfg("app")["auto_reports"] as? Bool ?? true
        rebuild()
    }
    func save() {
        store.setCfg("ai", "provider", provider)
        store.setCfg("ai", "base_url", baseUrl)
        store.setCfg("ai", "model", model)
        store.setCfg("ai", "vision_model", vision)
        store.setCfg("ai", "api_key", apiKey)
        store.setCfg("ai", "temperature", num(temperature) ?? 0.7)
        store.setCfg("ai", "max_tokens", intv(maxTokens) ?? 8000)
        store.setCfg("ai", "timeout", intv(timeout) ?? 180)
        store.setCfg("app", "auto_reports", autoReports)
        store.save()
        (tabBarController as? ScoreInsightRootViewController)?.refreshAIButtons()
    }
    override func rebuild() {
        sections = [
            Section(title: "AI 接口", footer: "API Key 只保存在本机。Base URL 填到 /v1 或兼容根地址。", items: [
                Item(title: "服务商", value: provider, accessory: .disclosureIndicator,
                     action: { [weak self] in
                        self?.pick("服务商", options: PROVIDERS.map { $0.0 }, current: self?.provider) { name in
                            self?.provider = name
                            if let p = PROVIDERS.first(where: { $0.0 == name }) {
                                if !p.1.isEmpty { self?.baseUrl = p.1 }
                                if !p.2.isEmpty { self?.model = p.2 }
                                self?.vision = p.3
                            }
                            self?.save(); self?.rebuild()
                        } }),
                Item(title: "Base URL", textValue: baseUrl, placeholder: "https://…/v1",
                     keyboard: .URL, onText: { [weak self] in self?.baseUrl = $0; self?.save() }),
                Item(title: "API Key", textValue: apiKey, placeholder: "sk-…", secure: true,
                     onText: { [weak self] in self?.apiKey = $0; self?.save() }),
                Item(title: "文本模型", textValue: model, placeholder: "model",
                     onText: { [weak self] in self?.model = $0; self?.save() }),
                Item(title: "图片识别模型", subtitle: "可选，扫描 PDF/图片用", textValue: vision,
                     placeholder: "vision model", onText: { [weak self] in self?.vision = $0; self?.save() }),
            ]),
            Section(title: "参数", items: [
                Item(title: "温度", textValue: temperature, keyboard: .decimalPad,
                     onText: { [weak self] in self?.temperature = $0; self?.save() }),
                Item(title: "最大输出 tokens", textValue: maxTokens, keyboard: .numberPad,
                     onText: { [weak self] in self?.maxTokens = $0; self?.save() }),
                Item(title: "超时（秒）", textValue: timeout, keyboard: .numberPad,
                     onText: { [weak self] in self?.timeout = $0; self?.save() }),
                Item(title: "导入后自动生成报告", switchOn: autoReports,
                     onSwitch: { [weak self] in self?.autoReports = $0; self?.save() }),
            ]),
            Section(items: [
                Item(title: "测试连接", symbol: "antenna.radiowaves.left.and.right",
                     action: { [weak self] in self?.test() }),
                Item(title: "AI 状态", value: store.aiReady ? "已就绪" : "未配置"),
            ]),
        ]
        tableView.reloadData()
    }
    func test() {
        save()
        alert("正在测试", "正在连接 AI 接口…")
        AIClient.chat(prompt: "回复 OK") { [weak self] result in
            DispatchQueue.main.async {
                self?.dismiss(animated: true) {
                    switch result {
                    case .success: self?.alert("连接成功", "AI 接口可用。")
                    case .failure(let e): self?.alert("连接失败", e.localizedDescription)
                    }
                }
            }
        }
    }
}
final class StudySettingsVC: ListVC {
    init() { super.init(title: "学生与学业") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func rebuild() {
        let students = store.rows("students")
        var secs: [Section] = []
        if let st = store.student {
            secs.append(Section(title: "学生信息", items: [
                Item(title: "姓名", textValue: str(st["name"]), placeholder: "姓名",
                     onText: { [weak self] in self?.patchStudent("name", $0) }),
                Item(title: "班级", textValue: str(st["class_name"]), placeholder: "班级",
                     onText: { [weak self] in self?.patchStudent("class_name", $0) }),
                Item(title: "学号", textValue: str(st["student_no"]), placeholder: "学号",
                     onText: { [weak self] in self?.patchStudent("student_no", $0) }),
                Item(title: "年级", value: str(st["grade"]), accessory: .disclosureIndicator,
                     action: { [weak self] in self?.pick("年级", options: ["高一","高二","高三"], current: str(st["grade"])) {
                        self?.patchStudent("grade", $0); self?.rebuild() } }),
                Item(title: "高考模式", value: str(st["exam_mode"]).isEmpty ? "3+1+2" : str(st["exam_mode"]),
                     accessory: .disclosureIndicator,
                     action: { [weak self] in self?.pick("高考模式", options: ["3+1+2","3+3"], current: str(st["exam_mode"])) {
                        self?.patchStudent("exam_mode", $0); self?.rebuild() } }),
                Item(title: "选科组合", value: str(st["combo"]), accessory: .disclosureIndicator,
                     action: { [weak self] in
                        let combos = str(st["exam_mode"]) == "3+3" ? COMBOS_33 : COMBOS_312
                        self?.pick("选科组合", options: combos, current: str(st["combo"])) {
                            self?.patchStudent("combo", $0); self?.rebuild()
                        } }),
            ]))
        }
        secs.append(Section(title: "学生管理", items:
            students.map { st in
                Item(title: str(st["name"]),
                     subtitle: [str(st["grade"]), str(st["combo"]), str(st["class_name"])]
                        .filter { !$0.isEmpty }.joined(separator: " · "),
                     value: intv(st["id"]) == store.currentStudentId ? "当前" : nil,
                     accessory: .disclosureIndicator,
                     action: { [weak self] in
                        store.setCfg("app", "last_student_id", intv(st["id"]))
                        store.save(); self?.rebuild()
                     },
                     swipeDelete: { [weak self] in
                        self?.confirm("删除学生", "该生的全部成绩和报告会一并删除，试卷库不受影响。", destructive: true) {
                            let id = intv(st["id"])!
                            store.delete("scores") { intv($0["student_id"]) == id }
                            store.delete("exam_results") { intv($0["student_id"]) == id }
                            store.delete("reports") { intv($0["student_id"]) == id }
                            store.delete("action_items") { intv($0["student_id"]) == id }
                            store.delete("score_losses") { intv($0["student_id"]) == id }
                            store.delete("students") { intv($0["id"]) == id }
                            store.save()
                        }
                     })
            } + [Item(title: "新增学生", symbol: "plus.circle", symbolColor: .systemGreen,
                      action: { [weak self] in self?.addStudent() })]))
        let counts = store.cfg("counts")
        let subjectCounts = counts["subjects"] as? Row ?? [:]
        secs.append(Section(title: "人数设置", footer: "留空表示不设默认值。", items: [
            Item(title: "年级总人数", textValue: intv(counts["grade_total"]).map(String.init) ?? "",
                 keyboard: .numberPad, onText: { v in
                    store.setCfg("counts", "grade_total", num(v) as Any); store.save() }),
            Item(title: "班级总人数", textValue: intv(counts["class_total"]).map(String.init) ?? "",
                 keyboard: .numberPad, onText: { v in
                    store.setCfg("counts", "class_total", num(v) as Any); store.save() }),
        ] + SUBJECTS.map { s in
            Item(title: "\(s)考试人数", textValue: intv(subjectCounts[s]).map(String.init) ?? "",
                 keyboard: .numberPad, onText: { v in
                    var subs = store.cfg("counts")["subjects"] as? Row ?? [:]
                    subs[s] = num(v) as Any
                    store.setCfg("counts", "subjects", subs); store.save()
                 })
        }))
        sections = secs
        tableView.reloadData()
    }
    func patchStudent(_ key: String, _ value: String) {
        guard let id = store.currentStudentId else { return }
        store.update("students", id: id, [key: value, "updated_at": nowStr()])
        store.save()
    }
    func addStudent() {
        let a = UIAlertController(title: "新增学生", message: nil, preferredStyle: .alert)
        a.addTextField { $0.placeholder = "姓名" }
        a.addAction(UIAlertAction(title: "取消", style: .cancel))
        a.addAction(UIAlertAction(title: "添加", style: .default) { [weak self] _ in
            let name = a.textFields?.first?.text ?? ""
            guard !name.isEmpty else { return }
            let st = store.insert("students", ["identity_key": "name:\(name)", "name": name,
                "grade": "高二", "combo": "物化生", "exam_mode": "3+1+2",
                "created_at": nowStr(), "updated_at": nowStr()])
            store.setCfg("app", "last_student_id", intv(st["id"]))
            store.save(); self?.rebuild()
        })
        present(a, animated: true)
    }
}
final class AppearanceVC: ListVC, UIColorPickerViewControllerDelegate {
    init() { super.init(title: "外观") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func rebuild() {
        let app = store.cfg("app")
        let accent = str(app["accent"]).isEmpty ? "#0088ff" : str(app["accent"])
        let theme = str(app["theme"]).isEmpty ? "system" : str(app["theme"])
        let fontSize = str(app["font_size"]).isEmpty ? "standard" : str(app["font_size"])
        sections = [
            Section(title: "主色调", items: ACCENTS.map { hex, name in
                Item(title: name, value: hex.lowercased() == accent.lowercased() ? "✓" : nil,
                     symbol: "circle.fill", symbolColor: colorFromHex(hex),
                     action: { [weak self] in
                        store.setCfg("app", "accent", hex); store.save()
                        (self?.tabBarController as? ScoreInsightRootViewController)?.applyAppearance()
                        self?.rebuild()
                     })
            } + [Item(title: "自定义颜色…", symbol: "paintpalette", accessory: .disclosureIndicator,
                      action: { [weak self] in
                        let picker = UIColorPickerViewController()
                        picker.selectedColor = colorFromHex(accent)
                        picker.delegate = self
                        self?.present(picker, animated: true)
                      })]),
            Section(title: "界面", items: [
                Item(title: "主题", segmentItems: ["跟随系统", "浅色", "深色"],
                     segmentIndex: theme == "light" ? 1 : (theme == "dark" ? 2 : 0),
                     onSegment: { [weak self] i in
                        store.setCfg("app", "theme", ["system","light","dark"][i]); store.save()
                        (self?.tabBarController as? ScoreInsightRootViewController)?.applyAppearance()
                     }, height: 86),
                Item(title: "字体大小", value: fontSize == "large" ? "大" : "标准",
                     accessory: .disclosureIndicator,
                     action: { [weak self] in
                        self?.pick("字体大小", options: ["标准", "大"], current: fontSize == "large" ? "大" : "标准") {
                            store.setCfg("app", "font_size", $0 == "大" ? "large" : "standard")
                            store.save(); self?.rebuild()
                        } }),
                Item(title: "语言", value: str(app["language"]) == "en" ? "English" : "中文",
                     accessory: .disclosureIndicator,
                     action: { [weak self] in
                        self?.pick("语言", options: ["中文", "English"], current: nil) {
                            store.setCfg("app", "language", $0 == "English" ? "en" : "zh")
                            store.save(); self?.rebuild()
                        } }),
            ]),
        ]
        tableView.reloadData()
    }
    func colorPickerViewControllerDidSelectColor(_ vc: UIColorPickerViewController) {
        store.setCfg("app", "accent", hexFromColor(vc.selectedColor))
        store.save()
        (tabBarController as? ScoreInsightRootViewController)?.applyAppearance()
        rebuild()
    }
}
final class DataSystemVC: ListVC {
    init() { super.init(title: "数据系统") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func rebuild() {
        sections = [
            Section(title: "数据统计", items: [
                Item(title: "考试", value: "\(store.rows("exams").count) 场"),
                Item(title: "单科成绩", value: "\(store.rows("scores").count) 条"),
                Item(title: "报告", value: "\(store.rows("reports").count) 份"),
                Item(title: "试卷", value: "\(store.rows("papers").count) 份"),
                Item(title: "导入记录", value: "\(store.rows("imports").count) 次"),
                Item(title: "存储位置", value: "手机本地应用存储"),
            ]),
            Section(title: "数据管理", items: [
                Item(title: "备份（含试卷原件）", symbol: "externaldrive", accessory: .disclosureIndicator,
                     action: { [weak self] in self?.backup() }),
                Item(title: "恢复备份", symbol: "arrow.counterclockwise", accessory: .disclosureIndicator,
                     action: { [weak self] in self?.restore() }),
                Item(title: "导出全部数据（CSV）", symbol: "tablecells", accessory: .disclosureIndicator,
                     action: { [weak self] in self?.exportCSV() }),
                Item(title: "清空全部数据", symbol: "trash", symbolColor: .systemRed, destructive: true,
                     action: { [weak self] in self?.clearAll() }),
            ]),
            Section(title: "电脑版功能（手机版保留入口）", items: [
                Item(title: "去手写识别", symbol: "hand.draw",
                     action: { [weak self] in self?.desktopOnly("去手写识别") }),
                Item(title: "局域网更新服务器", symbol: "wifi",
                     action: { [weak self] in self?.desktopOnly("局域网更新服务器") }),
                Item(title: "推送电脑版安装包", symbol: "arrow.up.circle",
                     action: { [weak self] in self?.desktopOnly("推送电脑版安装包") }),
                Item(title: "打开电脑本地文件夹", symbol: "folder",
                     action: { [weak self] in self?.desktopOnly("打开电脑本地文件夹") }),
            ]),
        ]
        tableView.reloadData()
    }
    func desktopOnly(_ name: String) {
        alert("电脑版功能", "\(name)是电脑版功能，手机版不能执行；入口保留，请在电脑版操作。")
    }
    func backup() {
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("成绩洞察手机版备份-\(todayStr()).json")
        try? Backup.exportData().write(to: url)
        present(UIActivityViewController(activityItems: [url], applicationActivities: nil), animated: true)
    }
    func restore() {
        FilePicker.pick(from: self, types: [.json]) { [weak self] urls in
            guard let self, let url = urls.first else { return }
            self.confirm("恢复备份", "恢复会覆盖手机版现有全部数据，确定继续？") {
                do { try Backup.restore(url: url); self.alert("备份已恢复", "全部数据已导入。"); self.rebuild() }
                catch { self.alert("恢复失败", error.localizedDescription) }
            }
        }
    }
    func exportCSV() {
        var lines: [String] = []
        lines.append("# 考试")
        lines.append("名称,日期,年级,学期,类型")
        for e in store.examsSorted() {
            lines.append([str(e["name"]), str(e["exam_date"]), str(e["grade"]),
                          str(e["term"]), str(e["exam_type"])].joined(separator: ","))
        }
        lines.append("\n# 成绩明细")
        lines.append("考试,科目,原始分,赋分,满分,年排,班排")
        for s in store.rows("scores") {
            lines.append([str(store.byId("exams", intv(s["exam_id"]))?["name"]), str(s["subject"]),
                          fmtNum(num(s["raw"])), fmtNum(num(s["scaled"])), fmtNum(num(s["full_score"])),
                          intv(s["grade_rank"]).map(String.init) ?? "",
                          intv(s["class_rank"]).map(String.init) ?? ""].joined(separator: ","))
        }
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("成绩洞察手机版全部数据-\(todayStr()).csv")
        try? Data(("\u{FEFF}" + lines.joined(separator: "\n")).utf8).write(to: url)
        present(UIActivityViewController(activityItems: [url], applicationActivities: nil), animated: true)
    }
    func clearAll() {
        let a = UIAlertController(title: "清空全部数据",
            message: "输入 DELETE 确认清空全部成绩、报告与试卷库（配置保留）。此操作不可恢复。",
            preferredStyle: .alert)
        a.addTextField { $0.placeholder = "DELETE" }
        a.addAction(UIAlertAction(title: "取消", style: .cancel))
        a.addAction(UIAlertAction(title: "清空", style: .destructive) { [weak self] _ in
            guard a.textFields?.first?.text == "DELETE" else {
                self?.alert("未清空", "请输入 DELETE 确认。"); return
            }
            let cfg = store.config
            store.db = [:]; store.normalize(); store.config = cfg
            store.seedExample(); store.save()
            self?.alert("已清空", "全部数据已清空。")
            self?.rebuild()
        })
        present(a, animated: true)
    }
}
final class UpdateVC: ListVC {
    var serverUrl = ""; var autoCheck = true
    init() { super.init(title: "软件更新") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func viewDidLoad() {
        super.viewDidLoad()
        serverUrl = str(store.cfg("updates")["server_url"])
        autoCheck = store.cfg("updates")["auto_check"] as? Bool ?? true
        rebuild()
    }
    override func rebuild() {
        sections = [
            Section(items: [
                Item(title: "当前版本", value: "手机版 v\(SI_VERSION)"),
                Item(title: "基于", value: "电脑版 v\(SI_DESKTOP)"),
                Item(title: "检查更新", symbol: "arrow.triangle.2.circlepath",
                     action: { [weak self] in self?.check() }),
                Item(title: "打开下载页", symbol: "safari", accessory: .disclosureIndicator,
                     action: {
                        if let u = URL(string: "https://github.com/Haotische/score-insight-mobile/releases") {
                            UIApplication.shared.open(u)
                        } }),
            ]),
            Section(title: "更新设置", items: [
                Item(title: "启动时自动检查更新", switchOn: autoCheck,
                     onSwitch: { [weak self] in
                        self?.autoCheck = $0
                        store.setCfg("updates", "auto_check", $0); store.save()
                     }),
                Item(title: "更新服务器地址", subtitle: "留空用官方", textValue: serverUrl,
                     placeholder: "https://…", keyboard: .URL,
                     onText: { [weak self] in
                        self?.serverUrl = $0
                        store.setCfg("updates", "server_url", $0); store.save()
                     }),
            ]),
            Section(title: "电脑版功能（手机版保留入口）", items: [
                Item(title: "本机作为更新服务器", symbol: "wifi",
                     action: { [weak self] in self?.alert("电脑版功能", "局域网更新服务器是电脑版功能，请在电脑版操作。") }),
                Item(title: "推送更新", symbol: "arrow.up.circle",
                     action: { [weak self] in self?.alert("电脑版功能", "推送电脑版安装包是电脑版功能，请在电脑版操作。") }),
            ]),
        ]
        tableView.reloadData()
    }
    func check() {
        let configured = serverUrl.trimmingCharacters(in: .whitespaces)
        let urlStr = configured.isEmpty
            ? "https://haotische.github.io/score-insight-mobile/version.json"
            : (configured.hasSuffix(".json") ? configured : configured + "/version.json")
        guard let url = URL(string: urlStr + "?t=\(Int(Date().timeIntervalSince1970))") else {
            alert("地址无效", "更新服务器地址无法解析。"); return
        }
        URLSession.shared.dataTask(with: url) { [weak self] data, _, error in
            DispatchQueue.main.async {
                guard let self else { return }
                if let error { self.alert("检查失败", error.localizedDescription); return }
                guard let data,
                      let obj = try? JSONSerialization.jsonObject(with: data) as? Row else {
                    self.alert("检查失败", "更新清单无法解析。"); return
                }
                let remote = str(obj["version"])
                if UpdateVC.isNewer(remote, than: SI_VERSION) {
                    self.confirm("发现新版本", "手机版 v\(remote)\n\(str(obj["notes"]))\n\n打开下载页？") {
                        if let u = URL(string: "https://github.com/Haotische/score-insight-mobile/releases") {
                            UIApplication.shared.open(u)
                        }
                    }
                } else {
                    self.alert("已是最新版本", "当前手机版 v\(SI_VERSION)。")
                }
            }
        }.resume()
    }
    static func isNewer(_ remote: String, than local: String) -> Bool {
        let a = remote.split(separator: ".").map { Int($0) ?? 0 }
        let b = local.split(separator: ".").map { Int($0) ?? 0 }
        for i in 0..<max(a.count, b.count) {
            let x = i < a.count ? a[i] : 0, y = i < b.count ? b[i] : 0
            if x != y { return x > y }
        }
        return false
    }
}
final class AboutVC: ListVC {
    init() { super.init(title: "关于") }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override func rebuild() {
        sections = [
            Section(items: [
                Item(title: "成绩洞察", subtitle: "手机版 v\(SI_VERSION)（基于电脑版 v\(SI_DESKTOP)）",
                     symbol: "magnifyingglass"),
            ]),
            Section(footer: "分析结果供学习规划参考，不构成升学承诺。", items: [
                Item(title: "PWA 版", subtitle: "haotische.github.io/score-insight-mobile",
                     symbol: "safari", accessory: .disclosureIndicator,
                     action: {
                        if let u = URL(string: "https://haotische.github.io/score-insight-mobile/") {
                            UIApplication.shared.open(u)
                        } }),
            ]),
        ]
        tableView.reloadData()
    }
}
