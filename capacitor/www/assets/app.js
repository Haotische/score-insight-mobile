/* ScoreInsight full web UI (route 1).
   All data comes from the Python bridge (desktop/web_bridge.py) over
   QWebChannel; nothing is hard-coded.  In a plain browser (local
   screenshots) a mock bridge can be injected as window.__MOCK_BRIDGE__
   before this script runs — that path is never used inside the app. */
(function () {
  "use strict";
  const { esc, fmt, num } = window.ScoreCharts;
  const PAGES = ["overview", "charts", "analysis", "papers", "plan", "import", "reports", "settings"];
  /* Self-drawn SF Symbols-style monochrome line icons (SF Symbols itself
     cannot be bundled: Apple licence restricts it to Apple platforms).
     Uniform 1.7 stroke, round caps/joins, 24 grid optical sizing. */
  const ICONS = {
    overview: '<path d="M4 11.2 12 4l8 7.2M6.2 9.4V20h11.6V9.4" stroke-width="1.7"/>',
    import: '<path d="M12 3.5v10.2M7.6 9.8 12 14.2l4.4-4.4M4.5 16.5v2.2A1.8 1.8 0 0 0 6.3 20.5h11.4a1.8 1.8 0 0 0 1.8-1.8v-2.2" stroke-width="1.7"/>',
    charts: '<path d="M4 20.5h16.5M7.2 20.5v-6.2M12 20.5V6.8M16.8 20.5v-9.4" stroke-width="1.9"/>',
    analysis: '<path d="M3.8 19.2 8.6 12.4l3.6 2.7 6.2-8.2" stroke-width="1.7"/><path d="M14.6 6.9h3.9v3.9" stroke-width="1.7"/>',
    papers: '<path d="M8.5 6.5h9v14h-9zM5.5 3.5h9v3M11 11h4M11 14.5h4" stroke-width="1.6"/>',
    paperImport: '<path d="M7 3.5h7l4 4v13H7zM14 3.5v4h4M12.5 11v5M10.2 13.8l2.3 2.3 2.3-2.3" stroke-width="1.6"/>',
    plan: '<circle cx="12" cy="12" r="8.5" stroke-width="1.6"/><circle cx="12" cy="12" r="4.5" stroke-width="1.6"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>',
    reports: '<path d="M7 3.5h6.6L18 7.9v12.6H7zM13.4 3.5v4.6H18M9.8 12.4h4.6M9.8 16h4.6" stroke-width="1.6"/>',
    settings: '<circle cx="12" cy="12" r="3.1" stroke-width="1.7"/><path d="M12 3.2v2.6M12 18.2v2.6M3.2 12h2.6M18.2 12h2.6M5.8 5.8l1.8 1.8M16.4 16.4l1.8 1.8M18.2 5.8l-1.8 1.8M7.6 16.4l-1.8 1.8" stroke-width="1.7"/>',
    catAi: '<path d="M12 3.5l1.7 4.6 4.6 1.7-4.6 1.7L12 16.1l-1.7-4.6-4.6-1.7 4.6-1.7z" stroke-width="1.6"/><path d="M18.6 15.8l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8z" stroke-width="1.4"/>',
    catStudy: '<path d="M12 6.2C10.2 4.8 7.6 4.2 4.5 4.6v14c3.1-.4 5.7.2 7.5 1.6 1.8-1.4 4.4-2 7.5-1.6v-14c-3.1-.4-5.7.2-7.5 1.6zM12 6.2v14" stroke-width="1.6"/>',
    catAppearance: '<circle cx="12" cy="12" r="8.3" stroke-width="1.6"/><circle cx="8.6" cy="9.6" r="1.15" fill="currentColor" stroke="none"/><circle cx="12.4" cy="7.8" r="1.15" fill="currentColor" stroke="none"/><circle cx="15.7" cy="10.6" r="1.15" fill="currentColor" stroke="none"/><path d="M12 20.3c-.6-1.7.4-2.6 1.9-2.9 1.8-.3 3.2-1.3 3.4-3" stroke-width="1.6"/>',
    catUpdate: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 3v4h-4" stroke-width="1.8"/>',
    catAbout: '<circle cx="12" cy="12" r="9" stroke-width="1.6"/><path d="M12 11v5M12 8h.01" stroke-width="2"/>',
    catSystem: '<rect x="4" y="5" width="16" height="6.4" rx="1.8" stroke-width="1.6"/><rect x="4" y="13.6" width="16" height="6.4" rx="1.8" stroke-width="1.6"/><path d="M7.4 8.2h.01M7.4 16.8h.01" stroke-width="2.2"/>',
  };
  function icon(page) {
    return '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[page] + "</svg>";
  }

  const App = {
    bridge: null,
    state: null,
    page: "overview",
    onboarding: false,
    chartTab: "total",
    settingsCat: "ai",
    importCat: "scores",   // import category: scores | papers
    editingStudentId: null,   // settings category: ai | study | appearance | system
    analysisExamId: null,
    analysisData: null,
    report: null,          // {id,title,content,kind,exam_id}
    importFiles: [],
    aiPreview: null,
    localPreview: null,
    paperPreview: null,
    paperBatchSummary: null,
    busy: {},
    forms: {},             // preserved unsaved input across re-renders
    toastTimer: null,
  };
  window.__scoreApp = App; // smoke test hook

  function t(key) {
    const table = (App.state && App.state.i18n) || {};
    return key in table ? table[key] : key;
  }
  function lang() { return (App.state && App.state.lang) || "zh"; }
  function L(zh, en) { return lang() === "en" ? en : zh; }
  function growth() { return (App.state && App.state.growth) || {}; }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }

  /* ---------- bridge ---------- */
  function call(method, payload) {
    return new Promise((resolve, reject) => {
      if (!App.bridge || typeof App.bridge[method] !== "function") {
        reject(new Error("Bridge method unavailable: " + method));
        return;
      }
      const done = (raw) => {
        try {
          const data = typeof raw === "string" ? JSON.parse(raw) : raw;
          if (data && data.ok === false) reject(new Error(data.error || method));
          else resolve(data || {});
        } catch (err) { reject(err); }
      };
      try {
        if (payload === undefined) App.bridge[method](done);
        else App.bridge[method](typeof payload === "string" ? payload : JSON.stringify(payload), done);
      } catch (err) { reject(err); }
    });
  }
  function toast(message) {
    const el = $("#toast");
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(App.toastTimer);
    App.toastTimer = setTimeout(() => el.classList.remove("show"), 4200);
  }
  function fail(err) { toast(String((err && err.message) || err)); }

  function onEvent(name, raw) {
    let data = {};
    try { data = JSON.parse(raw || "{}"); } catch (e) { /* keep empty */ }
    if (name === "toast") { toast(data.message || ""); return; }
    if (name === "auto_reports_done") {
      if (data.state) { App.state = data.state; render(); }
      toast(t("report_generated") + " " + (data.ok_count || 0));
      if (data.errors && data.errors.length) toast(data.errors.join("\n"));
      return;
    }
    if (name === "auto_reports_error") {
      toast(t("ai_failed") + ": " + (data.error || ""));
      return;
    }
    if (name === "state_changed") {
      if (data.state) { App.state = data.state; render(); }
      else refreshState();
      return;
    }
    if (name === "ai_extract_progress") {
      const el = $("#aiProgress");
      if (el) el.textContent = data.message || "";
      return;
    }
    if (name === "ai_extract_done") {
      App.busy.ai = false;
      App.aiPreview = data.preview;
      render();
      return;
    }
    if (name === "ai_extract_error") {
      App.busy.ai = false;
      toast(t("ai_failed") + ": " + (data.error || ""));
      render();
      return;
    }
    if (name === "paper_extract_progress") {
      const el = $("#paperProgress");
      if (el) el.textContent = data.message || "";
      return;
    }
    if (name === "paper_extract_done") {
      App.busy.paper = false;
      App.paperPreview = data.preview;
      render();
      if (data.handwriting_cleaned) {
        toast(t("handwriting_cleaned").replace("{count}", data.handwriting_cleaned));
      }
      if (data.handwriting_message) toast(data.handwriting_message);
      return;
    }
    if (name === "paper_extract_error") {
      App.busy.paper = false;
      toast(t("ai_failed") + ": " + (data.error || ""));
      render();
      return;
    }
    if (name === "paper_batch_progress") {
      const el = $("#paperProgress");
      if (el) el.textContent = data.message || "";
      return;
    }
    if (name === "paper_batch_done") {
      App.busy.paperBatch = false;
      App.paperBatchSummary = data.summary || null;
      refreshState().then(() => render());
      return;
    }
    if (name === "paper_batch_error") {
      App.busy.paperBatch = false;
      toast(t("ai_failed") + ": " + (data.error || ""));
      render();
      return;
    }
    if (name === "report_progress") {
      const el = $("#reportProgress");
      if (el) el.textContent = data.message || "";
      return;
    }
    if (name === "report_done") {
      App.busy.report = false;
      if (data.report) App.report = data.report;
      refreshState().then(() => {
        toast(t("report_generated"));
        if (data.errors && data.errors.length) toast(data.errors.join("\n"));
      });
      return;
    }
    if (name === "report_error") {
      App.busy.report = false;
      toast(t("ai_failed") + ": " + (data.error || ""));
      render();
      return;
    }
    if (name === "ai_test_done") {
      App.busy.testAi = false;
      const el = $("#testAiStatus");
      if (el) {
        el.textContent = data.message || t("test_ok");
        el.style.color = "var(--good)";
      }
      const btn = $("#testAiBtn");
      if (btn) { btn.disabled = false; btn.textContent = t("test_connection"); }
      return;
    }
    if (name === "ai_test_error") {
      App.busy.testAi = false;
      const el = $("#testAiStatus");
      if (el) { el.textContent = t("test_failed") + ": " + (data.error || ""); el.style.color = "var(--danger)"; }
      const btn = $("#testAiBtn");
      if (btn) { btn.disabled = false; btn.textContent = t("test_connection"); }
      return;
    }
    if (name === "update_progress") {
      const el = $("#updateStatus");
      if (el) el.textContent = t("downloading") + " " + (data.percent || 0) + "%";
      return;
    }
    if (name === "update_check_done") {
      App.busy.update = false;
      if (data.is_newer) {
        const notes = data.manifest && data.manifest.notes ? "\n" + data.manifest.notes : "";
        confirmModal(
          t("update_available") + " " + ((data.manifest || {}).version || ""),
          t("update_confirm") + notes,
          t("download_install")
        ).then((yes) => {
          if (yes) {
            App.busy.update = true; render();
            call("download_update").catch(fail);
          } else render();
        });
      } else {
        toast(t("up_to_date"));
        render();
      }
      return;
    }
    if (name === "update_check_error") {
      App.busy.update = false;
      toast(t("update_failed") + ": " + (data.error || ""));
      render();
      return;
    }
    if (name === "update_download_done") {
      App.busy.update = false;
      confirmModal(t("download_done"), data.path || "", t("install_now")).then((yes) => {
        if (yes) call("install_update").catch(fail);
        else render();
      });
      return;
    }
    if (name === "update_download_error" || name === "update_push_error") {
      App.busy.update = false;
      toast(t("update_failed") + ": " + (data.error || ""));
      render();
      return;
    }
    if (name === "github_publish_progress") {
      const el = $("#githubPublishStatus");
      const pct = Math.max(0, Math.min(100, Math.round(data.percent || 0)));
      if (el) el.textContent = (data.message || "") +
        (data.percent != null ? " " + pct + "%" : "");
      const _cb = $("#githubPublishCancel");
      if (_cb) _cb.style.display = "";
      const bar = $("#githubPublishBar");
      if (bar) { bar.style.display = "block";
        bar.firstElementChild.style.width = pct + "%"; }
      return;
    }
    if (name === "github_publish_done") {
      App.busy.update = false;
      const _bar = $("#githubPublishBar");
      if (_bar) _bar.firstElementChild.style.width = "100%";
      const _st = $("#githubPublishStatus");
      if (_st) _st.textContent = "发布完成 100%";
      const _cb2 = $("#githubPublishCancel");
      if (_cb2) _cb2.style.display = "none";
      toast(data.message || L("已发布到 GitHub", "Published to GitHub"));
      refreshState();
      return;
    }
    if (name === "github_publish_error") {
      App.busy.update = false;
      const _cb3 = $("#githubPublishCancel");
      if (_cb3) _cb3.style.display = "none";
      toast(L("GitHub 发布失败：", "GitHub publish failed: ") + (data.error || ""));
      render();
      return;
    }
    if (name === "push_done") {
      App.busy.update = false;
      toast(t("push_ok"));
      refreshState();
      return;
    }
  }

  async function refreshState() {
    const data = await call("refresh_state");
    App.state = data.state;
    render();
  }
  async function loadState() {
    const data = await call("get_state");
    App.state = data.state;
    App.onboarding = !!App.state.onboarding &&
      localStorage.getItem("si_onboarding_done") !== "1";
    App.onboardingStep = 1;
    const hash = (location.hash || "").replace("#", "");
    if (hash === "paperImport") { App.page = "import"; App.importCat = "papers"; }
    else if (PAGES.includes(hash)) App.page = hash;
    render();
    $("#boot").classList.add("hide");
  }

  /* ---------- chrome: macOS sidebar (source list) + toolbar ----------
     HIG: a Mac app navigates with a sidebar + toolbar, not an iOS
     bottom tab bar. Selection is the official macOS behaviour: click
     switches directly, the selection pill slides a short distance to
     the target row (~220ms ease), hover is a light fill, and the
     keyboard (arrows when the sidebar is focused, Ctrl+1~7 in sidebar order) navigates.
     No droplet drag: macOS sidebars do not have one. */
  const NAV_GROUPS = [
    { label: { zh: "学习", en: "Study" }, pages: ["overview", "charts", "analysis", "papers", "plan"] },
    { label: { zh: "数据", en: "Data" }, pages: ["import", "reports"] },
    { label: { zh: "系统", en: "System" }, pages: ["settings"] },
  ];
  function pageTitle(page) {
    return { overview: t("overview"), plan: lang() === "en" ? "Action Plan" : "行动计划", import: t("import"), charts: t("charts"),
      analysis: t("analysis"), papers: t("paper_library"), paperImport: t("import_paper"), reports: t("reports"), settings: t("settings") }[page];
  }
  function sidebarCollapsed() {
    try { return localStorage.getItem("si_sidebar_collapsed") === "1"; }
    catch (e) { return false; }
  }
  function renderChrome() {
    const s = App.state;
    document.body.classList.toggle("sidebar-collapsed", sidebarCollapsed());
    $("#sidebarApp").textContent = t("app_name");
    const ai = $("#toolbarAi");
    ai.textContent = s.ai_ready ? t("ai_ready") : t("ai_not_ready");
    ai.className = "capsule ai " + (s.ai_ready ? "good" : "warn");
    ai.title = t("ai_status");
    $("#toolbarImport").textContent = "+ " + t("import");
    $("#sidebarMeta").textContent = "v" + (s.version || "") + " · 开发者 · Haotische";
    const studentBox = $("#sidebarStudent");
    if (s.students && s.students.length > 1) {
      studentBox.innerHTML = '<select id="studentPicker" aria-label="' + esc(t("student")) + '">' +
        s.students.map(st => '<option value="' + st.id + '"' +
          (st.id === s.student_id ? " selected" : "") + ">" + esc(st.name || ("#" + st.id)) +
          "</option>").join("") + "</select>";
      $("#studentPicker").addEventListener("change", async (ev) => {
        try {
          const data = await call("select_student", { student_id: Number(ev.target.value) });
          App.state = data.state; App.analysisData = null; App.report = null; render();
        } catch (err) { fail(err); }
      });
    } else {
      studentBox.innerHTML = s.profile && s.profile.name
        ? '<div class="sidebar-profile"><span class="avatar">' +
          esc(String(s.profile.name).slice(0, 1)) + '</span><span class="profile-name">' +
          esc(s.profile.name) + "</span></div>" : "";
    }
    const nav = $("#sidebarNav");
    nav.innerHTML = NAV_GROUPS.map(group =>
      '<div class="nav-group"><div class="nav-group-label">' +
      esc(group.label[lang()] || group.label.zh) + "</div>" +
      group.pages.map(page =>
        '<button type="button" class="nav-item' +
        (page === App.page && !App.onboarding ? " selected" : "") +
        '" data-page="' + page + '" aria-label="' + esc(pageTitle(page)) +
        '" title="' + esc(pageTitle(page)) + '">' + icon(page) +
        '<span class="nav-label">' + esc(pageTitle(page)) + "</span></button>"
      ).join("") + "</div>"
    ).join("");
    $all(".nav-item", nav).forEach(btn => {
      btn.addEventListener("click", () => go(btn.dataset.page));
    });
    updateSelection(Boolean(Selection.page && Selection.page !== App.page));
    document.documentElement.style.setProperty("--accent", s.accent || "#0088ff");
    applyAppearance(s);
  }
  function applyAppearance(s) {
    const app = (s.config && s.config.app) || {};
    const theme = app.theme || "system";
    const dark = theme === "dark" ||
      (theme === "system" && window.matchMedia &&
       window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.body.dataset.theme = dark ? "dark" : "light";
    document.body.dataset.font = app.font_size || "standard";
    const zoom = Number(app.ui_zoom) || 100;
    document.getElementById("app").style.zoom = zoom === 100 ? "" : String(zoom / 100);
    // Primary-button contrast: light accents get dark text.
    const hex = String(s.accent || "#0088ff").replace("#", "");
    if (/^[0-9a-fA-F]{6}$/.test(hex)) {
      const r = parseInt(hex.slice(0, 2), 16) / 255;
      const g = parseInt(hex.slice(2, 4), 16) / 255;
      const b = parseInt(hex.slice(4, 6), 16) / 255;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      document.documentElement.style.setProperty(
        "--on-accent", lum > 0.62 ? "#1d1d1f" : "#ffffff");
    }
  }

  const Selection = { page: null };
  const NAV_ORDER = NAV_GROUPS.flatMap(group => group.pages);
  function navCenters() {
    const side = $("#sidebar").getBoundingClientRect();
    const byPage = {};
    $all(".nav-item").forEach(btn => {
      const r = btn.getBoundingClientRect();
      byPage[btn.dataset.page] = r.top - side.top + r.height / 2;
    });
    return byPage;
  }
  function updateSelection(animate) {
    const anchor = $("#selectionAnchor");
    const center = navCenters()[App.page];
    if (!anchor || !center) return;
    if (!animate) anchor.classList.add("instant");
    anchor.style.transform = "translateY(" + (center - 17) + "px)";
    Selection.page = App.page;
    if (!animate) requestAnimationFrame(() => anchor.classList.remove("instant"));
  }
  function setupNav() {
    $("#sidebarToggle").innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true">' +
      '<rect x="3.5" y="5" width="17" height="14" rx="3" stroke-width="1.6"/>' +
      '<path d="M9.5 5v14" stroke-width="1.6"/></svg>';
    $("#sidebarToggle").addEventListener("click", () => {
      const next = !sidebarCollapsed();
      try { localStorage.setItem("si_sidebar_collapsed", next ? "1" : "0"); } catch (e) { /* noop */ }
      document.body.classList.toggle("sidebar-collapsed", next);
      requestAnimationFrame(() => updateSelection(false));
      setTimeout(() => updateSelection(false), 320);
    });
    // Page zoom is locked at 100% (native-app behaviour). The Python
    // host enforces it too; these guards stop the gestures in-page:
    // trackpad pinch arrives as synthetic Ctrl+wheel on Windows.
    window.addEventListener("wheel", (ev) => {
      if (ev.ctrlKey) ev.preventDefault();
    }, { passive: false });
    document.addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) &&
          ["+", "=", "-", "_", "0"].includes(ev.key)) {
        ev.preventDefault();
      }
    });
    ["gesturestart", "gesturechange", "gestureend"].forEach((name) =>
      document.addEventListener(name, (ev) => ev.preventDefault()));
    // No browser context menu (Back/Forward/Reload/Save page/View source)
    // in what is a native app window; text fields keep theirs so
    // right-click paste still works.
    document.addEventListener("contextmenu", (ev) => {
      const el = ev.target;
      if (el && el.closest &&
          el.closest("input, textarea, select, [contenteditable]")) return;
      ev.preventDefault();
    });
    window.addEventListener("resize", () => updateSelection(false));
    $("#scroll").addEventListener("scroll", () => {
      const sc = $("#scroll");
      $("#scrollEdge").style.opacity = sc.scrollTop > 8 ? "1" : "0";
    }, { passive: true });
    document.addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && (ev.key === "k" || ev.key === "K")) {
        ev.preventDefault(); openPalette(); return;
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.key >= "1" && ev.key <= "7") {
        ev.preventDefault();
        go(PAGES[Number(ev.key) - 1]);
        return;
      }
      // Official sidebar keyboard navigation: arrows move the
      // selection when focus is inside the sidebar.
      if ((ev.key === "ArrowDown" || ev.key === "ArrowUp") &&
          ev.target.closest && ev.target.closest("#sidebar")) {
        ev.preventDefault();
        const i = NAV_ORDER.indexOf(App.page);
        const next = NAV_ORDER[Math.max(0, Math.min(NAV_ORDER.length - 1,
          i + (ev.key === "ArrowDown" ? 1 : -1)))];
        if (next && next !== App.page) {
          go(next);
          const btn = $('.nav-item[data-page="' + next + '"]');
          if (btn) btn.focus();
        }
      }
    });
    // AI status capsule always lands on the AI category, even if the
    // settings page was last left on another category. Sidebar entry
    // keeps the last category.
    $("#toolbarAi").addEventListener("click", () => {
      App.settingsCat = "ai";
      go("settings");
    });
    $("#toolbarImport").addEventListener("click", () => go("import"));
  }


  function openPalette() {
    if (!App.state) return;
    const items = [];
    PAGES.forEach(pg => items.push({ kind: L("页面", "Page"), label: pageTitle(pg),
      run: () => go(pg) }));
    exams().slice().reverse().forEach(e => items.push({
      kind: L("考试", "Exam"), label: e.exam_name,
      run: () => { App.analysisExamId = e.exam_id; go("analysis"); } }));
    (App.state.papers || []).forEach(p => items.push({
      kind: L("试卷", "Paper"), label: (p.title || p.file_name || "") + " · " + (p.subject || ""),
      run: async () => { go("papers");
        try { const d = await call("get_paper", { paper_id: Number(p.id) });
          openPaperDetailModal(d.paper); } catch (err) { fail(err); } } }));
    (App.state.reports || []).forEach(r => items.push({
      kind: L("报告", "Report"), label: r.title || "",
      run: async () => { go("reports");
        try { const d = await call("get_report", { report_id: Number(r.id) });
          App.report = d.report; render(); } catch (err) { fail(err); } } }));
    const root = $("#modalRoot");
    root.innerHTML = '<div class="palette-backdrop"><div class="palette" role="dialog">' +
      '<input type="search" id="paletteInput" placeholder="' +
      esc(L("搜索考试、试卷、报告、页面…", "Search exams, papers, reports, pages…")) + '">' +
      '<div class="palette-list" id="paletteList"></div></div></div>';
    const input = $("#paletteInput", root), list = $("#paletteList", root);
    let shown = [];
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      shown = items.filter(i => !q || i.label.toLowerCase().includes(q)).slice(0, 30);
      list.innerHTML = shown.map((i, idx) =>
        '<button class="palette-item' + (idx === 0 ? " active" : "") +
        '" data-palette="' + idx + '"><span class="kind">' + esc(i.kind) +
        "</span><span>" + esc(i.label) + "</span></button>").join("") ||
        '<div class="hint-text" style="padding:10px">' + esc(L("没有结果", "No results")) + "</div>";
      $all("[data-palette]", list).forEach(btn => btn.addEventListener("click", () => {
        root.innerHTML = ""; shown[Number(btn.dataset.palette)].run();
      }));
    };
    input.addEventListener("input", draw);
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && shown.length) { root.innerHTML = ""; shown[0].run(); }
      if (ev.key === "Escape") root.innerHTML = "";
    });
    $(".palette-backdrop", root).addEventListener("click", (ev) => {
      if (ev.target.classList.contains("palette-backdrop")) root.innerHTML = "";
    });
    draw(); input.focus();
  }
  function go(page) {
    App.page = page;
    App.onboarding = false;
    document.body.classList.remove("si-onboarding");
    render();
    $("#scroll").scrollTop = 0;
    const content = $("#content");
    content.classList.remove("page-enter");
    void content.offsetWidth; // restart spring entrance
    content.classList.add("page-enter");
  }

  /* ---------- shared fragments ---------- */
  function sectionHead(title, right) {
    return '<div class="section-head"><span>' + esc(title) + "</span>" +
      (right ? '<span class="spacer"></span>' + right : "") + "</div>";
  }
  function emptyState(title, body, actionHtml) {
    return '<div class="card"><div class="empty"><div class="title">' + esc(title) +
      '</div><div class="body">' + esc(body) + "</div>" + (actionHtml || "") + "</div></div>";
  }
  function confirmModal(title, body, confirmLabel, danger) {
    return new Promise((resolve) => {
      const root = $("#modalRoot");
      root.innerHTML = '<div class="modal-backdrop"><div class="modal" role="dialog">' +
        "<h2>" + esc(title) + '</h2><div class="hint-text" style="white-space:pre-wrap">' +
        esc(body || "") + '</div><div class="actions">' +
        '<button class="btn" data-act="cancel">' + esc(t("cancel")) + "</button>" +
        '<button class="btn ' + (danger ? "danger" : "primary") + '" data-act="ok">' +
        esc(confirmLabel || t("ok")) + "</button></div></div></div>";
      let settled = false;
      const close = (value) => { if (settled) return; settled = true;
        root.innerHTML = ""; resolve(value); };
      // 右上角叉/切页由外层清空弹层时，同样按取消处理
      new MutationObserver((_, obs) => {
        if (!root.querySelector(".modal-backdrop")) { obs.disconnect();
          if (!settled) { settled = true; resolve(false); } }
      }).observe(root, { childList: true });
      $('[data-act="cancel"]', root).addEventListener("click", () => close(false));
      $('[data-act="ok"]', root).addEventListener("click", () => close(true));
      $(".modal-backdrop", root).addEventListener("click", (ev) => {
        if (ev.target.classList.contains("modal-backdrop")) close(false);
      });
    });
  }
  function examChoiceModal(item) {
    return new Promise((resolve) => {
      const host = document.createElement("div");
      host.innerHTML = '<div class="modal-backdrop"><div class="modal" role="dialog">' +
        "<h2>" + esc(t("exam_choice_title")) + '</h2><div class="hint-text">' +
        esc(item.body || t("exam_choice_body").replace("{name}", item.name || "")) + "</div>" +
        '<div class="btn-row" style="flex-direction:column;align-items:stretch;margin-top:12px">' +
        (item.candidates || []).map(c =>
          '<button class="btn" data-choice="' + c.id + '">' +
          esc(t("exam_choice_overwrite")) + "「" + esc(c.label) + "」</button>").join("") +
        '<button class="btn primary" data-choice="new">' + esc(item.newLabel || t("exam_choice_new")) + "</button>" +
        '<button class="btn" data-choice="cancel">' + esc(t("cancel")) + "</button></div></div></div>";
      document.body.appendChild(host);
      const close = (value) => { host.remove(); resolve(value); };
      $all("[data-choice]", host).forEach(btn => btn.addEventListener("click", () => {
        if (btn.dataset.choice === "cancel") close(null);
        else if (btn.dataset.choice === "new") close({ action: "new" });
        else close({ action: "overwrite", exam_id: Number(btn.dataset.choice) });
      }));
    });
  }
  async function withExamChoices(firstData, retry) {
    let data = firstData;
    if (!data.needs_exam_choice) return data;
    const decisions = {};
    for (const item of data.needs_exam_choice) {
      const choice = await examChoiceModal(item);
      if (!choice) return null;
      decisions[item.index] = choice;
    }
    return retry(decisions);
  }
  function promptModal(title, label, initial) {
    return new Promise((resolve) => {
      const root = $("#modalRoot");
      root.innerHTML = '<div class="modal-backdrop"><div class="modal" role="dialog">' +
        "<h2>" + esc(title) + '</h2><div class="form-row"><label>' + esc(label) +
        '</label><div class="control"><input type="text" id="promptInput" value="' +
        esc(initial || "") + '"></div></div><div class="actions">' +
        '<button class="btn" data-act="cancel">' + esc(t("cancel")) + "</button>" +
        '<button class="btn primary" data-act="ok">' + esc(t("ok")) + "</button></div></div></div>";
      const input = $("#promptInput", root);
      input.focus(); input.select();
      const close = (value) => { root.innerHTML = ""; resolve(value); };
      $('[data-act="cancel"]', root).addEventListener("click", () => close(null));
      $('[data-act="ok"]', root).addEventListener("click", () => close(input.value));
      input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") close(input.value); });
    });
  }
  function preserveForms(root) {
    $all("[data-keep]", root).forEach(el => {
      const key = el.dataset.keep;
      if (App.forms[key] !== undefined) {
        if (el.type === "checkbox") el.checked = App.forms[key];
        else el.value = App.forms[key];
      }
      el.addEventListener("input", () => {
        App.forms[key] = el.type === "checkbox" ? el.checked : el.value;
      });
      el.addEventListener("change", () => {
        App.forms[key] = el.type === "checkbox" ? el.checked : el.value;
      });
    });
  }
  function result() { return (App.state && App.state.result) || null; }
  function exams() { const r = result(); return (r && r.exams) || []; }
  function hasData() { return exams().length > 0; }

  /* ---------- overview ---------- */
  function metricHtml(label, value, hint, small) {
    return '<div class="metric' + (small ? " small" : "") + '"><div class="label">' +
      esc(label) + '</div><div class="value">' + esc(value) + '</div><div class="hint">' +
      esc(hint || "") + "</div></div>";
  }
  function overviewHtml() {
    const s = App.state, r = result();
    const head = '<div class="page-head"><div class="grow"><h1>' + esc(t("overview")) +
      "</h1></div>" +
      '<button class="btn primary" data-go="import">' + esc(t("import_scores")) + "</button></div>";
    if (!hasData()) {
      return head + emptyState(t("empty_title"), "",
        '<button class="btn primary" data-go="import">' + esc(t("go_import")) + "</button>");
    }
    const latest = exams()[exams().length - 1];
    const prevExam = exams()[exams().length - 2];
    const rate = latest.total_full ? num(latest.total_score) / num(latest.total_full) * 100 : null;
    const delta = prevExam && num(prevExam.total_full) === num(latest.total_full)
      ? num(latest.total_score) - num(prevExam.total_score) : null;
    const summary = '<div class="section">' + sectionHead(t("latest_exam")) +
      '<div class="card"><div class="summary-grid">' +
      metricHtml(latest.exam_name, fmt(latest.total_score) + " / " + fmt(latest.total_full, 0),
        t("score_rate") + " " + (rate == null ? "—" : fmt(rate) + "%") +
        (delta == null ? "" : " · " + t("vs_prev") + " " + (delta >= 0 ? "+" : "") + fmt(delta))) +
      metricHtml(t("grade_rank"), latest.grade_rank == null ? "—" : String(latest.grade_rank),
        latest.grade_rank_count ? t("of_n").replace("{n}", latest.grade_rank_count) : "") +
      metricHtml(t("class_rank"), latest.class_rank == null ? "—" : String(latest.class_rank),
        latest.class_rank_count ? t("of_n").replace("{n}", latest.class_rank_count) : "") +
      "</div>" +
      '<div class="count-row">' + t("exam_count") + " <b>" + exams().length + "</b> · " +
      t("report_count") + " <b>" + (s.reports || []).length + "</b> · " +
      t("basis_scaled") + "</div></div></div>";
    const insights = r.insights || [];
    const insightRows = insights.slice(0, 8).map(item =>
      '<div class="row"><span class="dot"></span><span>' +
      esc(typeof item === "string" ? item : (item.text || item.title || "")) +
      "</span></div>").join("");
    const insightSection = '<div class="section">' + sectionHead(t("key_insights"),
      '<button class="btn small" data-go="analysis">' + esc(t("view_analysis")) + "</button>") +
      '<div class="card">' + (insightRows || '<div class="hint-text">' + esc(t("no_insights")) + "</div>") +
      "</div></div>";
    const warnings = r.warnings || [];
    const warnSection = warnings.length
      ? '<div class="section">' + sectionHead(t("data_warnings")) + '<div class="card">' +
        warnings.map(w => '<div class="row"><span class="dot warn"></span><span>' +
          esc(w) + "</span></div>").join("") + "</div></div>"
      : "";
    const rows = exams().slice().reverse().map(e => {
      const er = e.total_full ? num(e.total_score) / num(e.total_full) * 100 : null;
      return "<tr><td class=\"left\">" + esc(e.exam_name) + "</td><td>" +
        esc(e.exam_date || "—") + "</td><td>" + fmt(e.total_score) + " / " +
        fmt(e.total_full, 0) + "</td><td>" + (er == null ? "—" : fmt(er) + "%") +
        "</td><td>" + (e.grade_rank == null ? "—" : e.grade_rank) + "</td><td>" +
        (e.class_rank == null ? "—" : e.class_rank) + "</td>" +
        '<td><button class="btn small" data-edit-meta="' + e.exam_id + '">' +
        esc(L("编辑信息", "Edit info")) + '</button> ' +
        '<button class="btn small" data-edit-scores="' + e.exam_id + '">' +
        esc(t("edit_scores")) + '</button> ' +
        '<button class="btn small danger" data-delete-exam="' + e.exam_id + '">' +
        esc(t("delete")) + "</button></td></tr>";
    }).join("");
    const examRows = rows ? rows.split("</tr>").filter(Boolean).map(r => r + "</tr>") : [];
    const examsOpen = !!App.examsExpanded;
    const shownRows = examsOpen ? examRows : examRows.slice(0, 3);
    const examToggle = examRows.length > 3
      ? '<div style="padding:10px 12px"><button class="btn small" id="toggleExams">' +
        esc(examsOpen ? L("收起", "Show less")
          : L("展开其余 " + (examRows.length - 3) + " 项", "Show " + (examRows.length - 3) + " more")) +
        "</button></div>" : "";
    const table = '<div class="section">' + sectionHead(t("exam_history")) +
      '<div class="card flush"><div class="table-wrap"><table><thead><tr>' +
      '<th class="left">' + esc(t("exam")) + "</th><th>" + esc(t("date")) + "</th><th>" +
      esc(t("total")) + "</th><th>" + esc(t("score_rate")) + "</th><th>" +
      esc(t("grade_rank")) + "</th><th>" + esc(t("class_rank")) + "</th><th></th>" +
      "</tr></thead><tbody>" + shownRows.join("") + "</tbody></table></div>" +
      examToggle + "</div></div>";
    const integrity = growth().integrity || [];
    const integrityOpen = !!App.integrityExpanded;
    const shownIntegrity = integrityOpen ? integrity : integrity.slice(0, 3);
    const integrityToggle = integrity.length > 3
      ? '<div style="padding-top:10px"><button class="btn small" id="toggleIntegrity">' +
        esc(integrityOpen ? L("收起", "Show less")
          : L("展开其余 " + (integrity.length - 3) + " 项", "Show " + (integrity.length - 3) + " more")) +
        "</button></div>" : "";
    const integritySection = integrity.length
      ? '<div class="section">' + sectionHead(L("数据完整性提示", "Data completeness")) +
        '<div class="card">' + shownIntegrity.map(w =>
          '<div class="row"><span class="dot warn"></span><span><b>' +
          esc(w.exam_name) + "</b>：" + esc((w.issues || []).join("；")) +
          "</span></div>").join("") + integrityToggle + "</div></div>"
      : "";
    return head + summary + insightSection + warnSection + integritySection + table;
  }
  function openEditScoresModal(exam) {
    const rows = ((result() || {}).scores || [])
      .filter(r => String(r.exam_id) === String(exam.exam_id));
    const val = (v) => (v == null ? "" : String(v));
    const body = rows.map(r =>
      '<tr><td class="left">' + esc(r.subject) + "</td>" +
      ["raw_score", "scaled_score", "full_score", "grade_rank", "class_rank"].map(f =>
        '<td><input type="text" inputmode="decimal" data-edit-' + f + '="' +
        esc(r.subject) + '" value="' + esc(val(r[f])) + '"></td>').join("") +
      "</tr>").join("");
    const root = $("#modalRoot");
    root.innerHTML = '<div class="modal-backdrop"><div class="modal" role="dialog">' +
      "<h2>" + esc(t("edit_scores")) + " · " + esc(exam.exam_name || "") + "</h2>" +
      '<div class="hint-text">' + esc(t("edit_scores_hint")) + "</div>" +
      '<div class="table-wrap"><table><thead><tr><th class="left">' + esc(t("subject")) +
      "</th><th>" + esc(t("raw_score")) + "</th><th>" + esc(t("scaled_score")) +
      "</th><th>" + esc(t("full_score")) + "</th><th>" + esc(t("grade_rank")) +
      "</th><th>" + esc(t("class_rank")) + "</th></tr></thead><tbody>" + body +
      "</tbody></table></div>" +
      '<div class="actions"><button class="btn" data-act="cancel">' + esc(t("cancel")) +
      '</button><button class="btn primary" data-act="save">' + esc(t("save")) +
      "</button></div></div></div>";
    $('[data-act="cancel"]', root).addEventListener("click", () => { root.innerHTML = ""; });
    $(".modal-backdrop", root).addEventListener("click", (ev) => {
      if (ev.target.classList.contains("modal-backdrop")) root.innerHTML = "";
    });
    $('[data-act="save"]', root).addEventListener("click", async () => {
      const edits = rows.map(r => {
        const edit = { subject: r.subject, _clear: [] };
        ["raw_score", "scaled_score", "full_score", "grade_rank", "class_rank"]
          .forEach(f => {
            const el = $('[data-edit-' + f + '="' + r.subject + '"]', root);
            const text = el ? el.value.trim() : "";
            const key = { raw_score: "raw", scaled_score: "scaled" }[f] || f;
            if (text === "" || text === "-") edit._clear.push(key);
            else edit[key] = Number(text);
          });
        return edit;
      });
      try {
        const data = await call("update_scores",
          { exam_id: Number(exam.exam_id), edits });
        root.innerHTML = "";
        App.state = data.state; App.analysisData = null; render();
        toast(t("scores_updated"));
      } catch (err) { fail(err); }
    });
  }
  function openEditMetaModal(examId) {
    const meta = (growth().exam_meta || []).find(e => String(e.id) === String(examId)) || {};
    const terms = growth().exam_terms || ["上学期", "下学期"];
    const types = growth().exam_types || [];
    const opt = (v, cur) => '<option value="' + esc(v) + '"' +
      (v === cur ? " selected" : "") + ">" + esc(v) + "</option>";
    const root = $("#modalRoot");
    root.innerHTML = '<div class="modal-backdrop"><div class="modal" role="dialog">' +
      "<h2>" + esc(L("编辑考试信息", "Edit exam info")) + " · " + esc(meta.name || "") + "</h2>" +
      '<div class="form-row"><label>' + esc(L("名称", "Name")) +
      '</label><div class="control"><input type="text" id="metaName" value="' + esc(meta.name || "") + '"></div></div>' +
      '<div class="form-row"><label>' + esc(L("日期", "Date")) +
      '</label><div class="control"><input type="date" id="metaDate" value="' + esc(meta.exam_date || "") + '"></div></div>' +
      '<div class="form-row"><label>' + esc(L("年级", "Grade")) +
      '</label><div class="control"><input type="text" id="metaGrade" value="' + esc(meta.grade || "") + '" placeholder="高二"></div></div>' +
      '<div class="form-row"><label>' + esc(L("学期", "Term")) +
      '</label><div class="control"><select id="metaTerm"><option value="">—</option>' +
      terms.map(v => opt(v, meta.term)).join("") + "</select></div></div>" +
      '<div class="form-row"><label>' + esc(L("类型", "Type")) +
      '</label><div class="control"><select id="metaType"><option value="">—</option>' +
      types.map(v => opt(v, meta.exam_type)).join("") + "</select></div></div>" +
      '<div class="form-row"><label>' + esc(L("备注", "Notes")) +
      '</label><div class="control"><input type="text" id="metaNotes" value="' + esc(meta.notes || "") + '"></div></div>' +
      '<div class="actions"><button class="btn" data-act="cancel">' + esc(t("cancel")) +
      '</button><button class="btn primary" data-act="save">' + esc(t("save")) +
      "</button></div></div></div>";
    $('[data-act="cancel"]', root).addEventListener("click", () => { root.innerHTML = ""; });
    $(".modal-backdrop", root).addEventListener("click", (ev) => {
      if (ev.target.classList.contains("modal-backdrop")) root.innerHTML = "";
    });
    $('[data-act="save"]', root).addEventListener("click", async () => {
      try {
        const data = await call("update_exam_meta", { exam_id: Number(examId), meta: {
          name: $("#metaName", root).value, exam_date: $("#metaDate", root).value,
          grade: $("#metaGrade", root).value, term: $("#metaTerm", root).value,
          exam_type: $("#metaType", root).value, notes: $("#metaNotes", root).value } });
        root.innerHTML = ""; App.state = data.state; App.analysisData = null; render();
        toast(data.message || t("saved"));
      } catch (err) { fail(err); }
    });
  }
  function bindOverview(root) {
    const te = $("#toggleExams", root);
    if (te) te.addEventListener("click", () => { App.examsExpanded = !App.examsExpanded; render(); });
    const ti = $("#toggleIntegrity", root);
    if (ti) ti.addEventListener("click", () => { App.integrityExpanded = !App.integrityExpanded; render(); });
    $all("[data-edit-meta]", root).forEach(btn =>
      btn.addEventListener("click", () => openEditMetaModal(btn.dataset.editMeta)));
    $all("[data-edit-scores]", root).forEach(btn => {
      btn.addEventListener("click", () => {
        const exam = exams().find(e => String(e.exam_id) === btn.dataset.editScores);
        if (exam) openEditScoresModal(exam);
      });
    });
    $all("[data-delete-exam]", root).forEach(btn => {
      btn.addEventListener("click", async () => {
        const exam = exams().find(e => String(e.exam_id) === btn.dataset.deleteExam);
        const paperCount = (App.state.papers || [])
          .filter(p => String(p.exam_id) === btn.dataset.deleteExam).length;
        let deletePapers = false;
        if (paperCount > 0) {
          const choice = await examChoiceModal({
            name: exam ? exam.exam_name : "",
            body: t("delete_exam_papers").replace("{count}", paperCount),
            newLabel: t("keep_papers"),
            candidates: [{ id: 1, label: t("delete_with_papers") }],
          }).catch(() => null);
          // Reuse modal shape but interpret: overwrite=delete papers, new=keep.
          if (!choice) return;
          deletePapers = choice.action === "overwrite";
        } else {
          const yes = await confirmModal(t("delete_exam"),
            t("delete_exam_confirm").replace("{name}", exam ? exam.exam_name : ""),
            t("delete"), true);
          if (!yes) return;
        }
        try {
          const data = await call("delete_exam", {
            exam_id: Number(btn.dataset.deleteExam), delete_papers: deletePapers });
          App.state = data.state; App.analysisData = null; render();
          toast(t("deleted"));
        } catch (err) { fail(err); }
      });
    });
  }

  /* ---------- import ---------- */
  function importHtml() {
    // Layered like Settings but the sub-nav sits on top (horizontal
    // segmented control) so content keeps the full page width.
    // Both panes stay in the DOM so bindings/inputs behave as before.
    const cats = [
      { id: "scores", icon: "import", label: t("import_scores") },
      { id: "papers", icon: "paperImport", label: t("import_paper") },
    ];
    const active = cats.some(c => c.id === App.importCat) ? App.importCat : "scores";
    let html = '<div class="page-head"><div class="grow"><h1>' + esc(t("import")) +
      "</h1></div></div>";
    html += '<div class="tabs import-cats" role="tablist" aria-label="' +
      esc(t("import")) + '">' +
      cats.map(cat =>
        '<button type="button" role="tab" class="' +
        (cat.id === active ? "active" : "") +
        '" data-import-cat="' + cat.id + '" aria-selected="' +
        (cat.id === active ? "true" : "false") + '">' + esc(cat.label) + "</button>"
      ).join("") + "</div>" +
      '<div data-import-pane="scores"' + (active === "scores" ? "" : " hidden") + ">" +
      scoresImportHtml() + "</div>" +
      '<div data-import-pane="papers"' + (active === "papers" ? "" : " hidden") + ">" +
      paperImportHtml() + "</div>";
    return html;
  }
  function scoresImportHtml() {
    const s = App.state;
    let html = "";
    if (s.undo) {
      html += '<div class="section"><div class="card"><div class="inline">' +
        "<span>" + esc(t("last_import")) + ": " + esc(s.undo.source_name || "") +
        (s.undo.exam_count ? " · " + s.undo.exam_count + " " + esc(t("exams_unit")) : "") +
        '</span><span class="spacer" style="flex:1"></span>' +
        '<button class="btn" id="undoImport">' + esc(t("undo_import")) + "</button>" +
        "</div></div></div>";
    }
    // AI import
    html += '<div class="section">' + sectionHead(t("ai_import")) + '<div class="card">' +
      '<div class="drop" id="dropZone"><div class="big">' + esc(t("drop_title")) +
      "</div><div>" + esc(t("drop_body")) + '</div><div class="btn-row" style="justify-content:center;margin-top:14px">' +
      '<button class="btn" id="pickFiles">' + esc(t("choose_files")) + "</button>" +
      '<button class="btn" id="pickImages">' + esc(t("choose_images")) + "</button>" +
      '<button class="btn" id="pasteImage">' + esc(t("paste_image")) + "</button>" +
      "</div></div>" +
      '<div class="file-list" id="fileList">' + fileListHtml() + "</div>" +
      '<div class="form-row"><label>' + esc(t("paste_text")) + '</label><div class="control">' +
      '<textarea data-keep="importText" id="importText" placeholder="' +
      esc(t("paste_text_placeholder")) + '"></textarea></div></div>' +
      '<div class="btn-row"><button class="btn primary" id="startAi" ' +
      (App.busy.ai ? "disabled" : "") + ">" +
      esc(App.busy.ai ? t("recognizing") : t("start_recognize")) + "</button>" +
      (s.ai_ready ? "" : '<span class="notice">' + esc(t("ai_not_ready_hint")) + "</span>") +
      '</div><div class="progress" id="aiProgress"></div>' +
      aiPreviewHtml() +
      "</div></div>";
    // manual + local
    html += '<div class="pair-grid">' +
      '<div class="section">' + sectionHead(t("manual_entry")) + '<div class="card">' +
      '<button class="btn" id="openManual">' + esc(t("manual_entry")) + "</button></div></div>" +
      '<div class="section">' + sectionHead(t("local_import")) + '<div class="card">' +
      '<button class="btn" id="openLocal">' + esc(t("choose_spreadsheet")) + "</button>" +
      localPreviewHtml() +
      "</div></div></div>";
    return html;
  }
  /* ---------- papers (试卷库) ---------- */
  const PAPER_DURATION_DEFAULTS = {"语文":150,"数学":120,"英语":120,"物理":90,"化学":90,"生物":90,"政治":60,"历史":60,"地理":60};
  function papersHtml() {
    let html = '<div class="page-head"><div class="grow"><h1>' + esc(t("paper_library")) +
      "</h1></div>" +
      '<button class="btn primary" data-go="import" data-import-cat-link="papers">' + esc(t("import_paper")) + "</button></div>";
    html += (App.state.papers || []).length
      ? '<div class="section"><div class="card">' + paperLibraryHtml() + "</div></div>"
      : emptyState(t("papers_empty"), "",
          '<button class="btn primary" data-go="import" data-import-cat-link="papers">' + esc(t("import_paper")) + "</button>");
    return html;
  }
  function paperImportHtml() {
    const s = App.state;
    const mode = App.paperImportMode === "batch" ? "batch" : "single";
    let html = '<div class="section">' + sectionHead(t("import_paper")) +
      '<div class="card paper-import-card">' +
      '<div class="tabs paper-import-tabs" role="tablist" aria-label="' + esc(t("import_paper")) + '">' +
      '<button type="button" role="tab" data-paper-import-mode="single" aria-selected="' + (mode === "single") + '" class="' + (mode === "single" ? "active" : "") + '">' + esc(t("paper_import_single")) + "</button>" +
      '<button type="button" role="tab" data-paper-import-mode="batch" aria-selected="' + (mode === "batch") + '" class="' + (mode === "batch" ? "active" : "") + '">' + esc(t("paper_import_batch")) + "</button></div>";
    if (mode === "single") {
      html += '<div class="paper-import-panel">' +
        '<div class="paper-import-fields">' +
        '<label class="paper-field"><span>' + esc(t("subject")) + '</span><select id="paperSubjectPick">' +
        (s.subjects || []).map(sub => '<option value="' + esc(sub) + '">' + esc(sub) + "</option>").join("") +
        '</select></label>' +
        '<label class="paper-field grow"><span>' + esc(t("linked_exam")) + '</span><select id="paperExamPick"><option value="">' +
        esc(t("not_linked")) + "</option>" +
        exams().slice().reverse().map(e => '<option value="' + e.exam_id + '">' +
          esc(e.exam_name) + "</option>").join("") + "</select></label>" +
        '<label class="paper-field duration"><span>' + esc(t("duration_minutes")) + '</span><input type="number" min="1" max="600" id="paperDurationPick" data-keep="paperDuration" value="' +
        (PAPER_DURATION_DEFAULTS[(s.subjects || [])[0]] || 90) + '"></label></div>' +
        '<div class="btn-row"><label class="inline"><input type="checkbox" id="eraseHandwritingSingle" ' +
        (App.eraseHandwriting ? "checked" : "") + ">" + esc(t("erase_handwriting")) +
        "</label></div>" +
        '<div class="btn-row"><button class="btn primary" id="pickPaper" ' +
        (App.busy.paper ? "disabled" : "") + ">" +
        esc(App.busy.paper ? t("recognizing") : t("import_paper")) + "</button>" +
        '<button class="btn" id="manualPaper">' + esc(t("manual_paper")) + "</button></div></div>";
    } else {
      html += '<div class="paper-import-panel">' +
        '<div class="paper-batch-durations"><div class="hint-text">' + esc(t("batch_duration_hint")) + "</div>" +
        '<div class="paper-duration-grid">' +
        (s.subjects || []).map(sub => '<label class="paper-field"><span>' + esc(sub) +
          '</span><input type="number" min="1" max="600" data-batch-duration="' +
          esc(sub) + '" data-keep="batchDuration_' + esc(sub) + '" value="' +
          (PAPER_DURATION_DEFAULTS[sub] || 90) + '"></label>').join("") + "</div></div>" +
        '<div class="btn-row"><label class="inline"><input type="checkbox" id="eraseHandwritingBatch" ' +
        (App.eraseHandwriting ? "checked" : "") + ">" + esc(t("erase_handwriting")) +
        "</label></div>" +
        '<div class="btn-row"><button class="btn primary" id="batchPaperFolder" ' +
        (App.busy.paperBatch ? "disabled" : "") + ">" +
        esc(App.busy.paperBatch ? t("recognizing") : t("batch_choose_folder")) + "</button>" +
        '<button class="btn" id="batchPaperFiles" ' +
        (App.busy.paperBatch ? "disabled" : "") + ">" +
        esc(t("batch_choose_files")) + "</button></div></div>";
    }
    html += '<div class="progress" id="paperProgress"></div>' +
      paperBatchSummaryHtml() +
      paperPreviewHtml() +
      "</div></div>";
    return html;
  }
  function paperBatchSummaryHtml() {
    const s = App.paperBatchSummary;
    if (!s) return "";
    let text = t("batch_import_done")
      .replace("{total}", s.total || 0)
      .replace("{imported}", s.imported || 0)
      .replace("{skipped}", s.skipped || 0)
      .replace("{failed}", (s.failed || []).length)
      .replace("{ignored}", s.ignored || 0);
    if (!s.ai) text += " " + t("batch_import_no_ai");
    const hw = s.handwriting || {};
    if (hw.cleaned) text += " " + t("handwriting_batch").replace("{count}", hw.cleaned);
    if (hw.unavailable) text += " " + hw.unavailable;
    (hw.failed || []).forEach(f => { text += " " + (f.name || "") + " 去手写失败，已保留原文件。"; });
    (hw.notes || []).forEach(n => { text += " " + n; });
    const fails = (s.failed || []).map(f =>
      '<div class="row"><span class="badge danger">' + esc(f.name) + "</span>" +
      '<span class="hint-text">' + esc(f.error || "") + "</span></div>").join("");
    return '<div class="card plain" style="margin-top:10px"><div>' + esc(text) +
      "</div>" + fails + "</div>";
  }
  function fileListHtml() {
    if (!App.importFiles.length) return "";
    return App.importFiles.map((f, i) =>
      '<div class="row"><span>' + esc(f.name) + '</span><span class="spacer" style="flex:1"></span>' +
      '<button class="btn small" data-remove-file="' + i + '">' + esc(t("remove")) +
      "</button></div>").join("") +
      '<div class="btn-row" style="margin-top:8px"><button class="btn small" id="clearFiles">' +
      esc(t("clear_files")) + "</button></div>";
  }
  function aiPreviewHtml() {
    const p = App.aiPreview;
    if (!p) return "";
    const rows = (p.exams || []).map((e, i) =>
      '<div class="row"><input type="text" data-ai-name="' + i + '" value="' +
      esc(e.exam_name || "") + '" style="max-width:320px">' +
      '<span class="badge ' + (e.existing_id || e.needs_choice ? "warn" : "accent") + '">' +
      esc(e.needs_choice ? t("will_choose") : e.existing_id ? t("will_update") : t("will_create")) + "</span>" +
      '<span class="hint-text">' + esc(e.summary || "") + "</span></div>").join("");
    return '<div class="section" style="margin-top:16px">' + sectionHead(t("ai_preview")) +
      '<div class="card plain">' + rows +
      ((p.notes || []).length
        ? '<div class="reason-text">' + p.notes.map(esc).join("<br>") + "</div>" : "") +
      '<div class="btn-row" style="margin-top:12px">' +
      '<button class="btn primary" id="confirmAi">' + esc(t("confirm_import")) + "</button>" +
      '<button class="btn" id="discardAi">' + esc(t("discard")) + "</button></div></div></div>";
  }
  function localPreviewHtml() {
    const p = App.localPreview;
    if (!p) return "";
    const roles = p.roles || ["ignore"];
    const labels = p.role_labels || {};
    const mapping = (p.columns || []).map(col =>
      '<div class="form-row"><label>' + esc(col) + '</label><div class="control">' +
      '<select data-local-role="' + esc(col) + '">' + roles.map(role =>
        '<option value="' + esc(role) + '"' +
        ((p.mapping || {})[col] === role ? " selected" : "") + ">" +
        esc(labels[role] || role) + "</option>").join("") + "</select></div></div>").join("");
    const previewCols = p.preview_columns || p.columns || [];
    const previewRows = (p.preview || []).slice(0, 200).map(row =>
      "<tr>" + previewCols.map(col => "<td>" + esc(row[col] == null ? "" : row[col]) +
        "</td>").join("") + "</tr>").join("");
    const issues = (p.issues || []).map(issue =>
      '<div class="row"><span class="badge ' +
      (issue["级别"] === "错误" ? "danger" : issue["级别"] === "警告" ? "warn" : "") +
      '">' + esc(issue["级别"] || "") + "</span><span>" + esc(issue["说明"] || "") +
      "</span></div>").join("");
    return '<div style="margin-top:16px">' +
      '<div class="form-row"><label>' + esc(t("sheet")) + '</label><div class="control">' +
      '<select id="localSheet">' + (p.sheets || []).map(name =>
        '<option value="' + esc(name) + '"' + (name === p.sheet ? " selected" : "") +
        ">" + esc(name) + "</option>").join("") + "</select></div></div>" +
      '<div class="form-row"><label>' + esc(t("exam_name_override")) +
      '</label><div class="control"><input type="text" id="localExamName" value="' +
      esc(p.exam_name || "") + '"></div></div>' + mapping +
      '<div class="hint-text" style="margin-top:8px">' +
      esc(p.format || "") + " · " +
      esc(t("local_preview_summary").replace("{rows}", p.row_count || 0)
        .replace("{exams}", p.exam_count || 0)) +
      (p.exam_names && p.exam_names.length
        ? " · " + p.exam_names.slice(0, 4).map(esc).join("、") : "") + "</div>" +
      (issues ? '<div class="card plain" style="margin-top:10px">' + issues + "</div>" : "") +
      '<div class="table-wrap" style="margin-top:12px;max-height:320px;overflow-y:auto"><table><thead><tr>' +
      previewCols.map(col => "<th>" + esc(col) + "</th>").join("") +
      "</tr></thead><tbody>" + previewRows + "</tbody></table></div>" +
      '<div class="btn-row" style="margin-top:12px">' +
      '<button class="btn" id="reparseLocal">' + esc(t("reparse")) + "</button>" +
      '<button class="btn primary" id="confirmLocal" ' +
      (p.can_confirm && !App.localStale ? "" : "disabled") + ">" +
      esc(t("confirm_import")) + "</button>" +
      '<button class="btn" id="discardLocal">' + esc(t("discard")) + "</button>" +
      (App.localStale
        ? '<span class="notice">' + esc(t("local_stale")) + "</span>" : "") +
      "</div></div>";
  }
  function paperFormHtml(p, prefix) {
    const items = (p.items || []).map((item, i) =>
      "<tr><td>" + esc(item.kind === "topic" ? t("topic") : t("section")) + "</td>" +
      '<td><input type="text" data-' + prefix + '-name="' + i + '" value="' +
      esc(item.name || "") + '"></td>' +
      '<td><input type="number" step="1" data-' + prefix + '-count="' + i + '" value="' +
      esc(item.question_count == null ? "" : item.question_count) + '"></td>' +
      '<td><input type="number" step="any" data-' + prefix + '-score="' + i + '" value="' +
      esc(item.score == null ? "" : item.score) + '"></td>' +
      '<td><input type="number" step="0.01" min="0" max="0.99" data-' + prefix +
      '-difficulty="' + i + '" value="' +
      esc(item.difficulty == null ? "" : item.difficulty) + '"></td></tr>').join("");
    const examOptions = '<option value="">' + esc(t("not_linked")) + "</option>" +
      exams().slice().reverse().map(e => '<option value="' + e.exam_id + '"' +
        (String(p.exam_id || "") === String(e.exam_id) ? " selected" : "") + ">" +
        esc(e.exam_name) + "</option>").join("");
    const subjectOptions = (App.state.subjects || []).map(sub =>
      '<option value="' + esc(sub) + '"' + (p.subject === sub ? " selected" : "") + ">" +
      esc(sub) + "</option>").join("");
    return '<div class="form-row"><label>' + esc(t("paper_title")) +
      '</label><div class="control"><input type="text" id="' + prefix + 'Title" value="' +
      esc(p.title || p.file_name || "") + '"></div></div>' +
      '<div class="form-row"><label>' + esc(t("subject")) +
      '</label><div class="control"><select id="' + prefix + 'Subject">' + subjectOptions +
      "</select></div></div>" +
      '<div class="form-row"><label>' + esc(t("linked_exam")) +
      '</label><div class="control"><select id="' + prefix + 'Exam">' + examOptions +
      "</select></div></div>" +
      '<div class="form-row"><label>' + esc(t("full_score")) +
      '</label><div class="control inline">' +
      '<input type="number" step="any" id="' + prefix + 'Full" value="' +
      esc(p.full_score == null ? "" : p.full_score) + '" placeholder="' + esc(t("full_score")) + '">' +
      '<input type="number" step="1" id="' + prefix + 'Count" value="' +
      esc(p.question_count == null ? "" : p.question_count) + '" placeholder="' +
      esc(t("question_count")) + '">' +
      '<input type="number" step="1" id="' + prefix + 'Duration" value="' +
      esc(p.duration_minutes == null ? "" : p.duration_minutes) + '" placeholder="' +
      esc(t("duration_minutes")) + '"></div></div>' +
      '<div class="form-row"><label>' + esc(t("difficulty")) +
      '</label><div class="control inline">' +
      '<input type="number" step="0.01" min="0" max="0.99" id="' + prefix +
      'Difficulty" value="' + esc(p.difficulty == null ? "" : p.difficulty) + '">' +
      '<input type="number" step="0.01" id="' + prefix + 'Discrimination" value="' +
      esc(p.discrimination == null ? "" : p.discrimination) + '" placeholder="' +
      esc(t("discrimination")) + '"></div></div>' +
      '<div class="form-row"><label>' + esc(t("note")) +
      '</label><div class="control"><input type="text" id="' + prefix + 'Note" value="' +
      esc(p.note || "") + '"></div></div>' +
      (items
        ? '<div class="table-wrap" style="margin-top:12px;max-height:360px;overflow-y:auto"><table><thead><tr>' +
          "<th></th><th>" + esc(t("topic")) + "</th><th>" + esc(t("question_count")) +
          "</th><th>" + esc(t("score")) + "</th><th>" + esc(t("difficulty")) +
          "</th></tr></thead><tbody>" + items + "</tbody></table></div>"
        : "") +
      ((p.assumptions || []).length
        ? '<div class="reason-text">' + p.assumptions.map(esc).join("<br>") + "</div>" : "");
  }
  function readPaperForm(root, prefix, base) {
    const val = (id) => { const el = $("#" + prefix + id, root); return el ? el.value : ""; };
    const items = ((base && base.items) || []).map((item, i) => ({
      kind: item.kind,
      name: ($('[data-' + prefix + '-name="' + i + '"]', root) || {}).value || item.name,
      question_count: ($('[data-' + prefix + '-count="' + i + '"]', root) || {}).value || "",
      score: ($('[data-' + prefix + '-score="' + i + '"]', root) || {}).value || "",
      difficulty: ($('[data-' + prefix + '-difficulty="' + i + '"]', root) || {}).value || "",
      discrimination: item.discrimination,
    }));
    return {
      title: val("Title"), subject: val("Subject"), exam_id: val("Exam"),
      full_score: val("Full"), question_count: val("Count"),
      duration_minutes: val("Duration"), difficulty: val("Difficulty"),
      discrimination: val("Discrimination"), note: val("Note"), items,
    };
  }
  function paperPreviewHtml() {
    const p = App.paperPreview;
    if (!p) return "";
    return '<div style="margin-top:16px">' + paperFormHtml(p, "paper") +
      '<div class="btn-row" style="margin-top:12px">' +
      '<button class="btn primary" id="confirmPaper">' + esc(t("save_paper")) + "</button>" +
      '<button class="btn" id="discardPaper">' + esc(t("discard")) + "</button></div></div>";
  }
  function paperLibraryHtml() {
    const all = App.state.papers || [];
    if (!all.length) return "";
    const query = (App.paperQuery || "").trim().toLowerCase();
    const papers = all.filter(p =>
      (!App.paperSubject || p.subject === App.paperSubject) &&
      (!App.paperExam || String(p.exam_id || "") === String(App.paperExam)) &&
      (!query || [p.title, p.file_name, p.subject, p.exam_name]
        .some(v => String(v || "").toLowerCase().includes(query))));
    const filterHtml = '<div class="paper-toolbar">' +
      '<input type="search" id="paperSearch" placeholder="' + esc(t("paper_search")) +
      '" value="' + esc(App.paperQuery || "") + '">' +
      '<select id="paperSubjectFilter"><option value="">' + esc(t("paper_all_subjects")) + "</option>" +
      (App.state.subjects || []).map(sub => '<option value="' + esc(sub) + '"' +
        (App.paperSubject === sub ? " selected" : "") + ">" + esc(sub) + "</option>").join("") +
      '</select><select id="paperExamFilter"><option value="">' + esc(t("paper_all_exams")) + "</option>" +
      exams().slice().reverse().map(e => '<option value="' + e.exam_id + '"' +
        (String(App.paperExam || "") === String(e.exam_id) ? " selected" : "") + ">" +
        esc(e.exam_name) + "</option>").join("") + "</select>" +
      '<span class="hint-text">' + papers.length + " / " + all.length + "</span></div>";
    const rowHtml = (p) =>
      '<div class="row paper-row" data-detail-paper="' + p.id + '"><span class="paper-main"><b>' +
      esc(p.title || p.file_name || t("paper")) + "</b> · " + esc(p.subject || "") + "</span>" +
      '<span class="hint-text">' + esc(t("difficulty")) + " " +
      (p.difficulty == null ? "—" : fmt(p.difficulty, 2)) +
      (p.difficulty_label ? " " + esc(p.difficulty_label) : "") + " · " +
      (p.item_count != null ? p.item_count : (p.items || []).length) + " " + esc(t("items_unit")) +
      ((p.file_count || 0) > 1
        ? " · " + esc(t("paper_files_count").replace("{count}", p.file_count)) : "") + "</span>" +
      (p.stored_path
        ? '<button class="btn small" data-preview-paper="' + p.id + '">' +
          esc(t("preview_original")) + "</button>" : "") +
      '<span class="more-menu"><button class="btn small" data-more-paper="' + p.id + '">' +
      esc(L("更多", "More")) + "</button>" +
      (String(App.paperMoreId || "") === String(p.id)
        ? '<span class="more-pop">' +
          '<button data-edit-paper="' + p.id + '">' + esc(t("edit")) + "</button>" +
          (p.stored_path
            ? '<button data-open-paper="' + p.id + '">' + esc(t("open_original")) + "</button>" : "") +
          '<button class="danger" data-delete-paper="' + p.id + '">' + esc(t("delete")) +
          "</button></span>" : "") +
      "</span></div>";
    // Group by exam, newest exam first; unlinked papers last.
    const groups = new Map();
    papers.forEach(p => {
      const key = p.exam_name || L("未关联考试", "No exam");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    });
    const examOrder = exams().slice().reverse().map(e => e.exam_name);
    const keys = Array.from(groups.keys()).sort((a, b) => {
      const ia = examOrder.indexOf(a), ib = examOrder.indexOf(b);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    });
    const body = papers.length
      ? keys.map(k => '<div class="paper-group-head">' + esc(k) + " · " +
          groups.get(k).length + "</div>" + groups.get(k).map(rowHtml).join("")).join("")
      : '<div class="hint-text">' + esc(L("没有符合条件的试卷", "No matching papers")) + "</div>";
    return filterHtml + body;
  }
  function openPaperModal(paper) {
    const root = $("#modalRoot");
    root.innerHTML = '<div class="modal-backdrop"><div class="modal" role="dialog">' +
      "<h2>" + esc(paper.id ? t("edit_paper") : t("manual_paper")) + "</h2>" +
      paperFormHtml(paper, "editPaper") +
      '<div class="btn-row" style="margin-top:10px"><button class="btn small" data-act="attach">' +
      esc(t("attach_paper_files")) + '</button><span class="hint-text" id="attachNames"></span></div>' +
      '<div class="actions"><button class="btn" data-act="cancel">' + esc(t("cancel")) +
      '</button><button class="btn primary" data-act="save">' + esc(t("save")) +
      "</button></div></div></div>";
    let attachPaths = [];
    const attachBtn = $('[data-act="attach"]', root);
    if (attachBtn) attachBtn.addEventListener("click", async () => {
      try {
        const picked = await call("choose_files", { kind: "paper" });
        attachPaths = (picked.files || []).map(f => f.path);
        const names = $("#attachNames", root);
        if (names) names.textContent = (picked.files || []).map(f => f.name).join("、");
      } catch (err) { fail(err); }
    });
    $('[data-act="cancel"]', root).addEventListener("click", () => { root.innerHTML = ""; });
    $('[data-act="save"]', root).addEventListener("click", async () => {
      const payload = readPaperForm(root, "editPaper", paper);
      if (attachPaths.length) payload.attach_paths = attachPaths;
      if (!payload.difficulty) {
        const yes = await confirmModal(t("save_paper"),
          t("paper_no_difficulty"), t("save"));
        if (!yes) return;
      }
      try {
        if (paper.id) payload.paper_id = paper.id;
        const data = await call("confirm_paper_import", payload);
        root.innerHTML = "";
        App.state = data.state; App.analysisData = null;
        toast(t("paper_saved"));
        render();
      } catch (err) { fail(err); }
    });
  }
  function openPaperDetailModal(paper) {
    const root = $("#modalRoot");
    const itemTable = (title, items) => items && items.length
      ? '<div class="section-head" style="margin-top:16px">' + esc(title) + "</div>" +
        '<div class="table-wrap"><table><thead><tr><th class="left">' + esc(t("topic")) +
        "</th><th>" + esc(t("question_count")) + "</th><th>" + esc(t("score")) +
        "</th><th>" + esc(t("difficulty")) + "</th></tr></thead><tbody>" +
        items.map(item => '<tr><td class="left">' + esc(item.name || "") + "</td><td>" +
          esc(item.question_count == null ? "—" : item.question_count) + "</td><td>" +
          esc(item.score == null ? "—" : fmt(item.score)) + "</td><td>" +
          esc(item.difficulty == null ? "—" : fmt(item.difficulty, 2)) +
          "</td></tr>").join("") + "</tbody></table></div>"
      : "";
    root.innerHTML = '<div class="modal-backdrop"><div class="modal" role="dialog">' +
      "<h2>" + esc(paper.subject || "") + " · " +
      esc(paper.title || paper.file_name || t("paper")) + "</h2>" +
      '<div class="hint-text">' + esc(paper.exam_name || t("not_linked")) + " · " +
      esc(paper.source === "manual" ? t("manual_paper") : "AI") +
      (paper.file_name ? " · " + esc(paper.file_name) : "") + "</div>" +
      '<div class="secondary-grid" style="margin-top:12px">' +
      metricHtml(t("difficulty"),
        paper.difficulty == null ? "—" : fmt(paper.difficulty, 2),
        (paper.difficulty_label || "") +
        (paper.expected_rate == null ? "" : " · " + fmt(paper.expected_rate) + "%"), true) +
      metricHtml(t("discrimination"),
        paper.discrimination == null ? "—" : fmt(paper.discrimination, 2),
        paper.discrimination_label || "", true) +
      metricHtml(t("full_score"), paper.full_score == null ? "—" : fmt(paper.full_score, 0),
        (paper.question_count || "—") + " " + t("items_unit"), true) +
      metricHtml(t("duration_minutes"),
        paper.duration_minutes == null ? "—" : String(paper.duration_minutes), "", true) +
      "</div>" +
      (paper.note ? '<div class="reason-text">' + esc(paper.note) + "</div>" : "") +
      itemTable(t("section"), paper.sections) +
      itemTable(t("topic"), paper.topics) +
      '<div class="actions"><button class="btn" data-act="cancel">' + esc(t("close")) +
      "</button></div></div></div>";
    $('[data-act="cancel"]', root).addEventListener("click", () => { root.innerHTML = ""; });
    $(".modal-backdrop", root).addEventListener("click", (ev) => {
      if (ev.target.classList.contains("modal-backdrop")) root.innerHTML = "";
    });
  }
  function openPaperPreviewModal(data) {
    const root = $("#modalRoot");
    let body = "";
    if (!data.exists) body = '<div class="hint-text">' + esc(t("paper_missing")) + "</div>";
    else if (data.kind === "pdf" && data.pages && data.pages.length) {
      body = '<div style="overflow:auto;max-height:70vh;text-align:center;background:#8882">' +
        data.pages.map((src, i) =>
          '<img src="' + src + '" alt="" style="display:block;width:100%;margin:0 auto 8px">'
        ).join("") +
        (data.page_count > data.pages.length
          ? '<div class="hint-text">' + data.pages.length + " / " + data.page_count + "</div>" : "") +
        "</div>";
    } else if (data.kind === "pdf") {
      body = '<iframe src="' + esc(data.url) + '" style="width:100%;height:70vh;border:0"></iframe>';
    } else if (data.kind === "image") {
      body = '<div style="overflow:auto;max-height:70vh;text-align:center">' +
        '<img src="' + esc(data.url) + '" style="max-width:100%" alt=""></div>';
    } else {
      body = '<div class="hint-text">' + esc(t("paper_text_preview")) + "</div>" +
        '<pre style="white-space:pre-wrap;max-height:70vh;overflow:auto">' +
        esc(data.text || (data.warnings || []).join("\n")) + "</pre>";
    }
    root.innerHTML = '<div class="modal-backdrop"><div class="modal" role="dialog">' +
      "<h2>" + esc(data.title || t("paper")) + '</h2><div class="hint-text">' +
      esc(data.file_name || "") +
      (data.size_kb ? " · " + data.size_kb + " KB" : "") + "</div>" + body +
      '<div class="actions"><button class="btn" data-act="cancel">' + esc(t("close")) +
      "</button></div></div></div>";
    $('[data-act="cancel"]', root).addEventListener("click", () => { root.innerHTML = ""; });
  }
  function bindImport(root) {
    $all("[data-import-cat]", root).forEach(btn =>
      btn.addEventListener("click", () => {
        App.importCat = btn.dataset.importCat;
        $all("[data-import-cat]", root).forEach(b => {
          const on = b.dataset.importCat === App.importCat;
          b.classList.toggle("active", on);
          b.setAttribute("aria-selected", on ? "true" : "false");
        });
        $all("[data-import-pane]", root).forEach(el => {
          el.hidden = el.dataset.importPane !== App.importCat;
        });
      }));
    bindPapers(root);
    const undo = $("#undoImport", root);
    if (undo) undo.addEventListener("click", async () => {
      const yes = await confirmModal(t("undo_import"), t("undo_confirm"), t("undo_import"));
      if (!yes) return;
      try {
        const data = await call("undo_import");
        App.state = data.state; App.analysisData = null; render();
        toast(t("undone"));
      } catch (err) { fail(err); }
    });
    const addFiles = async (kind) => {
      try {
        const data = await call("choose_files", { kind });
        (data.files || []).forEach(f => {
          if (!App.importFiles.some(x => x.path === f.path)) App.importFiles.push(f);
        });
        render();
      } catch (err) { fail(err); }
    };
    $("#pickFiles", root).addEventListener("click", () => addFiles("files"));
    $("#pickImages", root).addEventListener("click", () => addFiles("images"));
    $("#pasteImage", root).addEventListener("click", async () => {
      try {
        const data = await call("paste_clipboard_image");
        if (data.file) App.importFiles.push(data.file);
        render();
      } catch (err) { fail(err); }
    });
    $all("[data-remove-file]", root).forEach(btn => btn.addEventListener("click", () => {
      App.importFiles.splice(Number(btn.dataset.removeFile), 1);
      render();
    }));
    const clear = $("#clearFiles", root);
    if (clear) clear.addEventListener("click", () => { App.importFiles = []; render(); });
    const drop = $("#dropZone", root);
    ["dragenter", "dragover"].forEach(name => drop.addEventListener(name, (ev) => {
      ev.preventDefault(); drop.classList.add("over");
    }));
    ["dragleave", "drop"].forEach(name => drop.addEventListener(name, (ev) => {
      ev.preventDefault(); drop.classList.remove("over");
    }));
    drop.addEventListener("drop", (ev) => {
      // QtWebEngine exposes local paths on dropped files in desktop builds;
      // when it does not, point the user at the native picker instead of
      // silently doing nothing.
      const files = Array.from((ev.dataTransfer && ev.dataTransfer.files) || []);
      const paths = files.map(f => f.path).filter(Boolean);
      if (paths.length) {
        paths.forEach(path => {
          if (!App.importFiles.some(x => x.path === path)) {
            App.importFiles.push({ path, name: path.split(/[\\/]/).pop() });
          }
        });
        render();
      } else if (files.length) {
        toast(t("drop_no_path"));
      }
    });
    $("#startAi", root).addEventListener("click", async () => {
      const text = ($("#importText", root) || {}).value || "";
      if (!App.importFiles.length && !text.trim()) { toast(t("nothing_to_import")); return; }
      App.busy.ai = true; render();
      try {
        await call("start_ai_extract", {
          paths: App.importFiles.map(f => f.path), text,
        });
      } catch (err) { App.busy.ai = false; fail(err); render(); }
    });
    const confirmAi = $("#confirmAi", root);
    if (confirmAi) confirmAi.addEventListener("click", async () => {
      const names = $all("[data-ai-name]", root).map(el => el.value);
      try {
        let data = await call("confirm_ai_import", { exam_names: names });
        data = await withExamChoices(data, (decisions) =>
          call("confirm_ai_import", { exam_names: names, exam_decisions: decisions }));
        if (!data) return;
        App.state = data.state; App.aiPreview = null; App.importFiles = [];
        App.forms.importText = ""; App.analysisData = null;
        toast(t("imported"));
        go("overview");
      } catch (err) { fail(err); }
    });
    const discardAi = $("#discardAi", root);
    if (discardAi) discardAi.addEventListener("click", async () => {
      await call("discard_ai_import").catch(() => {});
      App.aiPreview = null; render();
    });
    $("#openManual", root).addEventListener("click", openManualModal);
    $("#openLocal", root).addEventListener("click", async () => {
      try {
        const picked = await call("choose_files", { kind: "spreadsheet" });
        const file = (picked.files || [])[0];
        if (!file) return;
        const data = await call("local_import_open", { path: file.path });
        App.localPreview = data.preview;
        App.localStale = false;
        render();
      } catch (err) { fail(err); }
    });
    const localPayload = () => {
      const mapping = {};
      $all("[data-local-role]", root).forEach(sel => { mapping[sel.dataset.localRole] = sel.value; });
      return {
        sheet: ($("#localSheet", root) || {}).value || "",
        exam_name: ($("#localExamName", root) || {}).value || "",
        mapping,
      };
    };
    const reparse = $("#reparseLocal", root);
    if (reparse) reparse.addEventListener("click", async () => {
      try {
        const data = await call("local_import_reparse", localPayload());
        App.localPreview = data.preview;
        App.localStale = false;
        render();
      } catch (err) { fail(err); }
    });
    $all("[data-local-role]", root).forEach(sel =>
      sel.addEventListener("change", () => {
        App.localStale = true;
        render();
      }));
    const localName = $("#localExamName", root);
    if (localName) localName.addEventListener("input", () => {
      if (!App.localStale) {
        App.localStale = true;
        const btn = $("#confirmLocal", root);
        if (btn) btn.disabled = true;
      }
    });
    const sheetSel = $("#localSheet", root);
    if (sheetSel) sheetSel.addEventListener("change", async () => {
      try {
        const data = await call("local_import_reparse", localPayload());
        App.localPreview = data.preview;
        App.localStale = false;
        render();
      } catch (err) { fail(err); }
    });
    const confirmLocal = $("#confirmLocal", root);
    if (confirmLocal) confirmLocal.addEventListener("click", async () => {
      try {
        let data = await call("local_import_confirm", localPayload());
        data = await withExamChoices(data, (decisions) =>
          call("local_import_confirm", { ...localPayload(), exam_decisions: decisions }));
        if (!data) return;
        App.state = data.state; App.localPreview = null; App.analysisData = null;
        toast(t("imported"));
        go("overview");
      } catch (err) { fail(err); }
    });
    const discardLocal = $("#discardLocal", root);
    if (discardLocal) discardLocal.addEventListener("click", () => {
      App.localPreview = null; render();
    });
  }

  function bindPapers(root) {
    const search = $("#paperSearch", root);
    if (search) search.addEventListener("input", () => {
      App.paperQuery = search.value;
      const pos = search.selectionStart;
      render();
      const again = $("#paperSearch");
      if (again) { again.focus(); again.setSelectionRange(pos, pos); }
    });
    const subjFilter = $("#paperSubjectFilter", root);
    if (subjFilter) subjFilter.addEventListener("change", () => {
      App.paperSubject = subjFilter.value; render();
    });
    const examFilter = $("#paperExamFilter", root);
    if (examFilter) examFilter.addEventListener("change", () => {
      App.paperExam = examFilter.value; render();
    });
    $all("[data-paper-import-mode]", root).forEach(btn => btn.addEventListener("click", () => {
      App.paperImportMode = btn.dataset.paperImportMode; render();
    }));
    ["#eraseHandwritingSingle", "#eraseHandwritingBatch"].forEach(sel => {
      const box = $(sel, root);
      if (box) box.addEventListener("change", () => { App.eraseHandwriting = box.checked; });
    });
    const pickPaper = $("#pickPaper", root);
    if (pickPaper) pickPaper.addEventListener("click", async () => {
      try {
        const picked = await call("choose_files", { kind: "paper" });
        const files = picked.files || [];
        if (!files.length) return;
        App.busy.paper = true; render();
        await call("start_paper_extract", {
          paths: files.map(f => f.path),
          subject: ($("#paperSubjectPick", root) || {}).value || "",
          exam_id: ($("#paperExamPick", root) || {}).value || "",
          duration_minutes: Number(($("#paperDurationPick", root) || {}).value) || null,
          erase_handwriting: !!App.eraseHandwriting,
        });
      } catch (err) { App.busy.paper = false; fail(err); render(); }
    });
    const subjPick = $("#paperSubjectPick", root);
    if (subjPick) subjPick.addEventListener("change", () => {
      const dur = $("#paperDurationPick", root);
      if (dur && PAPER_DURATION_DEFAULTS[subjPick.value]) {
        dur.value = PAPER_DURATION_DEFAULTS[subjPick.value];
        App.forms.paperDuration = dur.value;
      }
    });
    const startBatch = async (kind) => {
      try {
        const picked = await call("choose_files", { kind });
        const files = picked.files || [];
        if (!files.length) return;
        App.busy.paperBatch = true; App.paperBatchSummary = null; render();
        const durations = {};
        $all("[data-batch-duration]", root).forEach(el => {
          const v = Number(el.value);
          if (v > 0) durations[el.dataset.batchDuration] = v;
        });
        await call("start_paper_batch_import", {
          paths: files.map(f => f.path),
          durations,
          erase_handwriting: !!App.eraseHandwriting,
        });
      } catch (err) { App.busy.paperBatch = false; fail(err); render(); }
    };
    const batchFolder = $("#batchPaperFolder", root);
    if (batchFolder) batchFolder.addEventListener("click", () => startBatch("directory"));
    const batchFiles = $("#batchPaperFiles", root);
    if (batchFiles) batchFiles.addEventListener("click", () => startBatch("paper"));
    const manualPaper = $("#manualPaper", root);
    if (manualPaper) manualPaper.addEventListener("click", () => {
      openPaperModal({
        subject: ($("#paperSubjectPick", root) || {}).value || "",
        exam_id: ($("#paperExamPick", root) || {}).value || "",
        items: [],
      });
    });
    const confirmPaper = $("#confirmPaper", root);
    if (confirmPaper) confirmPaper.addEventListener("click", async () => {
      const payload = readPaperForm(root, "paper", App.paperPreview);
      if (!payload.difficulty) {
        const yes = await confirmModal(t("save_paper"),
          t("paper_no_difficulty"), t("save"));
        if (!yes) return;
      }
      try {
        const data = await call("confirm_paper_import", payload);
        App.state = data.state; App.paperPreview = null; App.analysisData = null;
        toast(data.message || t("paper_saved"));
        render();
      } catch (err) { fail(err); }
    });
    const discardPaper = $("#discardPaper", root);
    if (discardPaper) discardPaper.addEventListener("click", async () => {
      await call("discard_paper_import").catch(() => {});
      App.paperPreview = null; render();
    });
    $all("[data-edit-paper]", root).forEach(btn => btn.addEventListener("click", async () => {
      try {
        const data = await call("get_paper", { paper_id: Number(btn.dataset.editPaper) });
        openPaperModal(data.paper);
      } catch (err) { fail(err); }
    }));
    $all("[data-more-paper]", root).forEach(btn => btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      App.paperMoreId = String(App.paperMoreId || "") === String(btn.dataset.morePaper)
        ? null : btn.dataset.morePaper;
      render();
    }));
    $all("[data-detail-paper]", root).forEach(btn => btn.addEventListener("click", async (ev) => {
      if (ev.target.closest("button") && ev.target.closest("button") !== btn) return;
      try {
        const data = await call("get_paper", { paper_id: Number(btn.dataset.detailPaper) });
        openPaperDetailModal(data.paper);
      } catch (err) { fail(err); }
    }));
    $all("[data-preview-paper]", root).forEach(btn => btn.addEventListener("click", async () => {
      try {
        const data = await call("paper_preview", {
          paper_id: Number(btn.dataset.previewPaper),
          file_index: Number(btn.dataset.fileIndex || 0) });
        openPaperPreviewModal(data);
      } catch (err) { fail(err); }
    }));
    $all("[data-open-paper]", root).forEach(btn => btn.addEventListener("click", async () => {
      try { await call("open_paper", { paper_id: Number(btn.dataset.openPaper) }); }
      catch (err) { fail(err); }
    }));
    $all("[data-delete-paper]", root).forEach(btn => btn.addEventListener("click", async () => {
      const yes = await confirmModal(t("delete_paper"), t("delete_paper_confirm"),
        t("delete"), true);
      if (!yes) return;
      try {
        const data = await call("delete_paper", { paper_id: Number(btn.dataset.deletePaper) });
        App.state = data.state; App.analysisData = null; render();
      } catch (err) { fail(err); }
    }));
  }

  /* manual entry modal (mirrors desktop/manual_entry.py fields) */
  function openManualModal() {
    const s = App.state;
    const subjects = s.subjects || [];
    const full = s.subject_full || {};
    const rows = subjects.map(sub =>
      "<tr><td class=\"left\">" + esc(sub) + "</td>" +
      '<td><input type="number" step="any" data-manual-raw="' + esc(sub) + '"></td>' +
      '<td><input type="number" step="any" data-manual-scaled="' + esc(sub) + '"></td>' +
      '<td><input type="number" step="any" data-manual-full="' + esc(sub) + '" value="' +
      esc(full[sub] == null ? "" : full[sub]) + '"></td>' +
      '<td><input type="number" step="1" data-manual-grank="' + esc(sub) + '"></td>' +
      '<td><input type="number" step="1" data-manual-crank="' + esc(sub) + '"></td></tr>'
    ).join("");
    const root = $("#modalRoot");
    root.innerHTML = '<div class="modal-backdrop"><div class="modal" role="dialog">' +
      "<h2>" + esc(t("manual_entry")) + '</h2><div class="hint-text">' +
      esc(t("manual_hint")) + "</div>" +
      '<div class="form-row"><label>' + esc(t("exam_name")) +
      '</label><div class="control"><input type="text" id="manualName"></div></div>' +
      '<div class="form-row"><label>' + esc(t("date")) +
      '</label><div class="control"><input type="date" id="manualDate"></div></div>' +
      '<div class="form-row"><label>' + esc(t("grade")) +
      '</label><div class="control inline">' +
      '<input type="text" id="manualGrade" value="' +
      esc((App.state.profile || {}).grade || "") + '" placeholder="' + esc(t("grade")) + '">' +
      '<input type="text" id="manualTerm" placeholder="' + esc(t("term")) + '">' +
      '<input type="text" id="manualType" placeholder="' + esc(t("exam_type")) +
      '"></div></div>' +
      '<div class="table-wrap"><table><thead><tr><th class="left">' + esc(t("subject")) +
      "</th><th>" + esc(t("raw_score")) + "</th><th>" + esc(t("scaled_score")) +
      "</th><th>" + esc(t("full_score")) + "</th><th>" + esc(t("grade_rank")) +
      "</th><th>" + esc(t("class_rank")) + "</th><th>" + esc(t("grade_rank_count")) +
      "</th><th>" + esc(t("class_rank_count")) + "</th></tr></thead><tbody>" + rows +
      "</tbody></table></div>" +
      '<div class="form-row"><label>' + esc(t("grade_rank")) +
      '</label><div class="control inline"><input type="number" id="manualGradeRank" placeholder="' +
      esc(t("grade_rank")) + '"><input type="number" id="manualClassRank" placeholder="' +
      esc(t("class_rank")) + '"></div></div>' +
      '<div class="form-row"><label>' + esc(t("total")) +
      '</label><div class="control" id="manualTotals">—</div></div>' +
      '<div class="actions"><button class="btn" data-act="cancel">' + esc(t("cancel")) +
      '</button><button class="btn primary" data-act="save">' + esc(t("save")) +
      "</button></div></div></div>";
    const collect = () => {
      const subjectsPayload = {};
      subjects.forEach(sub => {
        const get = (kind) => {
          const el = $('[data-manual-' + kind + '="' + sub + '"]', root);
          return el ? el.value : "";
        };
        subjectsPayload[sub] = {
          raw: get("raw"), scaled: get("scaled"), full: get("full"),
          grade_rank: get("grank"), class_rank: get("crank"),
          grade_count: "", class_count: "",
        };
      });
      return {
        exam: {
          name: $("#manualName", root).value,
          date: $("#manualDate", root).value,
          grade: $("#manualGrade", root).value,
          term: $("#manualTerm", root).value,
          exam_type: $("#manualType", root).value,
          grade_rank: $("#manualGradeRank", root).value,
          grade_count: "",
          class_rank: $("#manualClassRank", root).value,
          class_count: "",
        },
        subjects: subjectsPayload,
      };
    };
    let timer = null;
    const updateTotals = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const data = await call("manual_totals", collect());
          const tot = data.totals || {};
          $("#manualTotals", root).textContent =
            fmt(tot.used_total) + " / " + fmt(tot.total_full, 0) +
            (tot.raw_total != null
              ? " · " + t("raw_total") + " " + fmt(tot.raw_total) : "") +
            (tot.scaled_total != null
              ? " · " + t("scaled_score") + " " + fmt(tot.scaled_total) : "");
        } catch (e) { /* totals are advisory */ }
      }, 250);
    };
    $all("input", root).forEach(el => el.addEventListener("input", updateTotals));
    updateTotals();
    $('[data-act="cancel"]', root).addEventListener("click", () => { root.innerHTML = ""; });
    $('[data-act="save"]', root).addEventListener("click", async () => {
      try {
        const payload = collect();
        let data = await call("manual_save", payload);
        data = await withExamChoices(data, (decisions) =>
          call("manual_save", { ...payload, exam_decisions: decisions }));
        if (!data) return;
        root.innerHTML = "";
        App.state = data.state; App.analysisData = null;
        toast(t("imported"));
        go("overview");
      } catch (err) { fail(err); }
    });
  }

  /* ---------- charts ---------- */
  function radarBlock(examId, flat) {
    const labels = {
      empty: t("no_chart_data"), current: t("radar_current"), usual: t("radar_usual"),
    };
    const panel = (mode, title) =>
      '<div class="radar-panel chart-card"><div class="radar-panel-title">' + esc(title) + "</div>" +
      window.ScoreCharts.radarChart(result(), labels,
        App.state.subjects || [], examId, mode) + "</div>";
    if (flat) return panel("rank", t("radar_mode_rank")) +
      panel("score", t("radar_mode_score"));
    return '<div class="radar-grid">' +
      panel("rank", t("radar_mode_rank")) +
      panel("score", t("radar_mode_score")) + "</div>";
  }

  function chartsHtml() {
    const head = '<div class="page-head"><div class="grow"><h1>' + esc(t("charts")) +
      '</h1></div>' +
      '<button class="btn" id="exportCharts">' + esc(t("export_charts")) + "</button></div>";
    if (!hasData()) {
      return head + emptyState(t("empty_title"), "",
        '<button class="btn primary" data-go="import">' + esc(t("go_import")) + "</button>");
    }
    // 所有图表统一小卡片两列并排，一行两个；分组标题占整行。
    const r = result();
    const labels = {
      total: t("total"), rate: t("score_rate"), gradeRank: t("grade_rank"),
      classRank: t("class_rank"), delta: t("rate_delta"), mean: t("mean_rate"),
      volatility: t("volatility"), gain: t("scaling_gain"), empty: t("no_chart_data"),
      rank: t("chart_rank"),
      noScaling: t("no_scaling_data"), current: t("radar_current"),
      usual: t("radar_usual"),
    };
    const chartHead = title =>
      '<div class="section-head chart-grid-head">' + esc(title) + "</div>";
    return head + '<div class="chart-grid">' +
      chartHead(t("chart_total")) +
      window.ScoreCharts.totalChart(r, labels) +
      chartHead(t("chart_subjects")) +
      window.ScoreCharts.subjectTrends(r, labels, App.state.subjects || []) +
      chartHead(t("chart_profile")) +
      window.ScoreCharts.profileChart(r, labels) +
      chartHead(t("chart_radar")) +
      radarBlock(null, true) +
      chartHead(t("chart_scaling")) +
      window.ScoreCharts.scalingChart(r, labels) + "</div>";
  }
  function bindCharts(root) {
    const btn = $("#exportCharts", root);
    if (btn) btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        const data = await call("export_charts");
        if (!data.cancelled) toast(t("exported") + " " + ((data.files || []).length));
      } catch (err) { fail(err); }
      btn.disabled = false;
    });
  }

  /* ---------- analysis ---------- */
  function barRow(label, value, maxAbs, display, negative) {
    const pct = maxAbs ? Math.min(50, Math.abs(value) / maxAbs * 50) : 0;
    const left = negative ? 50 - pct : 50;
    return '<div class="bar-row"><span>' + esc(label) + '</span><span class="bar-track">' +
      '<span class="bar-zero" style="left:50%"></span>' +
      '<span class="bar-fill' + (negative ? " neg" : "") + '" style="left:' + left +
      "%;width:" + pct + '%"></span></span><span class="bar-value">' +
      esc(display) + "</span></div>";
  }
  function metricById(data, id) {
    return ((data && data.metrics) || []).find(m => m.metric_id === id) || null;
  }
  function statValue(metric, digits) {
    if (!metric || !metric.available || metric.value == null) return "—";
    let text = fmt(metric.value, digits);
    if (metric.unit === "%") {
      if (!text.includes(".")) text += "." + "0".repeat(digits);
      return text + "%";
    }
    return metric.unit ? text + " " + metric.unit : text;
  }
  function metricCard(title, metric, bodyHtml, badgeHtml) {
    const available = metric && metric.available;
    const sample = available && !metric.sample_sufficient
      ? '<span class="badge warn">' + esc(t("analysis_sample_insufficient")) + "</span>" : "";
    const badge = available ? (badgeHtml || "")
      : '<span class="badge warn">' + esc(t("analysis_unavailable")) + "</span>";
    const inner = available
      ? (metric.conclusion
          ? '<div class="hint-text" style="margin-bottom:10px">' + esc(metric.conclusion) + "</div>" : "") +
        (bodyHtml || '<div class="hint-text">' + esc(t("analysis_no_items")) + "</div>")
      : '<div class="reason-text">' +
        esc((metric && metric.reason) || t("analysis_no_items")) + "</div>";
    return '<div class="section">' + sectionHead(title,
      '<span class="btn-row">' + sample + badge + "</span>") +
      '<div class="card">' + inner + "</div></div>";
  }
  function analysisHtml() {
    const head = '<div class="page-head"><div class="grow"><h1>' +
      esc(t("analysis_title")) + "</h1></div></div>";
    if (!hasData()) {
      return head + emptyState(t("analysis_empty_title"), "",
        '<button class="btn primary" data-go="import">' +
        esc(t("analysis_empty_button")) + "</button>");
    }
    const data = App.analysisData || App.state.latest_insights;
    const examId = App.analysisExamId || (data && data.exam_id) ||
      exams()[exams().length - 1].exam_id;
    const basis = data && String(data.basis || "").toLowerCase() === "scaled"
      ? t("analysis_basis_scaled") : t("analysis_basis_raw");
    const picker = '<div class="section"><div class="card"><div class="inline">' +
      '<select id="analysisExam" style="max-width:420px">' +
      exams().slice().reverse().map(e => '<option value="' + e.exam_id + '"' +
        (String(e.exam_id) === String(examId) ? " selected" : "") + ">" +
        esc(e.exam_name) + "</option>").join("") + "</select>" +
      '<span class="badge accent">' + esc(basis) + "</span></div></div></div>";
    if (!data) return head + picker + '<div class="card hint-text">' + esc(t("loading")) + "</div>";
    let html = head + picker;
    const warnings = (data.warnings || []).filter(w => String(w).trim());
    if (warnings.length) {
      html += '<div class="error-box">' + esc(t("analysis_warnings")) + " " +
        warnings.map(esc).join(" ") + "</div>";
    }
    const a1 = metricById(data, "A1"), a2 = metricById(data, "A2"), a3 = metricById(data, "A3");
    const rankHint = (metric) => {
      if (!metric || !metric.available) return (metric && metric.reason) || "—";
      const d = metric.detail || {};
      if (d.rank != null || d.count != null) {
        return t("analysis_rank").replace("{rank}", fmt(d.rank, 0))
          .replace("{count}", fmt(d.count, 0));
      }
      return metric.conclusion || "";
    };
    const a1Detail = (a1 && a1.detail) || {};
    html += '<div class="section">' + sectionHead(lang() === "en" ? "Exam summary" : "本次考试摘要") +
      '<div class="card"><div class="summary-grid">' +
      metricHtml(t("analysis_stat_rate"), statValue(a1, 1),
        a1Detail.total != null && a1Detail.full != null
          ? fmt(a1Detail.total) + " / " + fmt(a1Detail.full, 0)
          : ((a1 && (a1.available ? a1.conclusion : a1.reason)) || "—")) +
      metricHtml(t("analysis_stat_grade"), statValue(a2, 2), rankHint(a2)) +
      metricHtml(t("analysis_stat_class"), statValue(a3, 2), rankHint(a3)) +
      "</div></div></div>";
    html += '<div class="section">' + sectionHead(t("radar_title")) +
      '<div class="card">' + radarBlock(examId) + "</div></div>";
    // A4 subject Z (diverging bars)
    const a4 = metricById(data, "A4");
    const a4Items = (a4 && a4.items) || [];
    const a4Ceil = Math.max.apply(null, a4Items.map(i => Math.abs(i.value || 0)).concat([1]));
    html += metricCard(t("analysis_a4_title"), a4,
      a4Items.map(item => barRow(item.subject, item.value || 0, a4Ceil,
        item.label || ("Z=" + ((item.value || 0) >= 0 ? "+" : "") + fmt(item.value, 2)),
        (item.value || 0) < 0) +
        (item.note ? '<div class="reason-text">' + esc(item.note) + "</div>" : "")
      ).join(""),
      a4 ? '<span class="badge">' + esc(a4.name) + "</span>" : "");
    // paper difficulty
    const review = data.paper_review || {};
    if (review.has_papers) {
      const rows = (review.rows || []).map(row => {
        if (!row.has_paper) {
          return '<div class="row"><span>' + esc(row.subject || "—") + " " +
            fmt(row.rate) + '%</span><span class="spacer" style="flex:1"></span>' +
            '<span class="hint-text">' + esc(t("analysis_paper_missing")) + "</span></div>";
        }
        const delta = row.delta;
        return barRow(row.subject || "—", delta || 0, 25,
          fmt(row.rate) + "% · " + (delta == null ? "—" :
            (delta >= 0 ? "+" : "") + fmt(delta)) +
            (row.difficulty == null ? "" : " · " + fmt(row.difficulty, 2)),
          (delta || 0) < 0) +
          (row.hardest && row.hardest.length
            ? '<div class="reason-text">' + esc(t("analysis_paper_hardest")
                .replace("{names}", row.hardest.slice(0, 2).join("、"))) + "</div>" : "");
      }).join("");
      html += '<div class="section">' + sectionHead(t("analysis_paper_title"),
        '<span class="btn-row"><span class="badge">' +
        esc(t("analysis_paper_badge")
          .replace("{label}", review.difficulty_label || "")
          .replace("{value}", review.mean_difficulty == null ? "—" : fmt(review.mean_difficulty, 2))) +
        '</span><button class="btn small" data-go="papers">' +
        esc(t("analysis_paper_library")) + "</button></span>") +
        '<div class="card">' +
        (review.conclusion ? '<div class="hint-text" style="margin-bottom:10px">' +
          esc(review.conclusion) + "</div>" : "") + rows + "</div></div>";
    } else {
      html += '<div class="section">' + sectionHead(t("analysis_paper_title"),
        '<button class="btn small" data-go="papers">' +
        esc(t("analysis_paper_library")) + "</button>") +
        '<div class="card"><div class="inline"><span class="hint-text">' +
        esc(t("analysis_paper_empty").replace("{count}",
          (App.state.paper_inventory || {}).total || 0)) +
        '</span><span class="spacer" style="flex:1"></span>' +
        '<button class="btn small" data-go="papers">' +
        esc(t("analysis_paper_import")) + "</button></div></div></div>";
    }
    // C1 contribution
    const c1 = metricById(data, "C1");
    const c1Detail = (c1 && c1.detail) || {};
    const c1Items = (c1 && c1.items) || [];
    const c1Ceil = Math.max.apply(null,
      c1Items.map(i => Math.abs((i.detail || {}).abs_share || 0)).concat([1]));
    html += metricCard(t("analysis_c1_title"), c1,
      c1Items.map(item => {
        const d = item.detail || {};
        return barRow(item.subject, d.abs_share || 0, c1Ceil,
          (item.label || ((item.value || 0) >= 0 ? "+" : "") + fmt(item.value)) +
          " · " + ((d.share || 0) >= 0 ? "+" : "") + fmt(d.share) + "%",
          (item.value || 0) < 0) +
          (item.note ? '<div class="reason-text">' + esc(item.note) + "</div>" : "");
      }).join("") +
      '<div class="reason-text">' +
      ((c1Detail.total_delta || 0) >= 0 ? "+" : "") + fmt(c1Detail.total_delta) + " " +
      esc((c1 && c1.unit) || "") + " · " + esc(t("analysis_vs_previous")) +
      ((c1 && c1.exams && c1.exams.length)
        ? "（" + c1.exams.map(esc).join(" → ") + "）" : "") + "</div>",
      '<span class="badge accent">' +
      ((c1Detail.total_delta || 0) >= 0 ? "+" : "") + fmt(c1Detail.total_delta) + " " +
      esc((c1 && c1.unit) || "") + "</span>");
    // C3 priorities
    const c3 = metricById(data, "C3");
    const c3Items = (c3 && c3.items) || [];
    const c3Ceil = Math.max.apply(null, c3Items.map(i => i.value || 0).concat([1]));
    html += metricCard(t("analysis_c3_title"), c3,
      c3Items.map(item => {
        const d = item.detail || {};
        return barRow(item.subject, item.value || 0, c3Ceil,
          t("analysis_gap").replace("{value}", fmt(d.gap)) + " · " + fmt(item.value) +
          (d.difficulty_label && d.difficulty_label !== "—"
            ? " · " + t("analysis_difficulty") + " " + d.difficulty_label : ""),
          false) +
          (item.note ? '<div class="reason-text">' + esc(item.note) + "</div>" : "");
      }).join(""),
      (c3 && c3.detail && c3.detail.top_subject)
        ? '<span class="badge accent">' + esc(c3.detail.top_subject) + "</span>" : "");
    // C2 + C4 pair
    const c2 = metricById(data, "C2");
    const c2Items = ((c2 && c2.items) || []).filter(i => (i.value || 0) > 1e-9);
    const c2Ceil = Math.max.apply(null, c2Items.map(i => i.value || 0).concat([1]));
    const c2Html = metricCard(t("analysis_c2_title"), c2,
      c2Items.map(item => barRow(item.subject, item.value || 0, c2Ceil,
        fmt(item.value) + " 分", true) +
        '<div class="reason-text">' + esc(item.note ||
          (lang() === "en" ? "Rate " : "得分率 ") +
          fmt((item.detail || {}).rate) + "%") + "</div>").join(""),
      '<span class="badge warn">' + fmt(c2 && c2.value) + " " +
      esc((c2 && c2.unit) || "") + "</span>");
    const c4 = metricById(data, "C4");
    const c4Items = (c4 && c4.items) || [];
    const c4Html = metricCard(t("analysis_c4_title"), c4,
      c4Items.map(item => {
        const rate = (item.detail || {}).avg_rate != null
          ? item.detail.avg_rate : (item.value || 0);
        return barRow(item.subject, rate, 100, fmt(rate) + "%", false) +
          (item.note ? '<div class="reason-text">' + esc(item.note) + "</div>" : "");
      }).join("") +
      (c4 && c4.detail && c4.detail.threshold != null
        ? '<div class="reason-text">' + esc(t("analysis_threshold_note")
            .replace("{value}", fmt(c4.detail.threshold, 0))) + "</div>" : ""),
      '<span class="badge accent">' + fmt(c4 && c4.value) + " " +
      esc((c4 && c4.unit) || "") + "</span>");
    html += '<div class="pair-grid">' + c2Html + c4Html + "</div>" +
      '<div style="height:24px"></div>';
    // C5 + B2/B3 trend
    const c5 = metricById(data, "C5");
    const c5Items = (c5 && c5.items) || [];
    const c5Ceil = Math.max.apply(null, c5Items.map(i => i.value || 0).concat([1]));
    const trendRow = (metric, kind) => {
      if (!metric) return "";
      let text;
      if (!metric.available) text = metric.reason || t("analysis_unavailable");
      else {
        const d = metric.detail || {};
        const n = d.n_exams != null ? d.n_exams : metric.sample_size;
        if (kind === "B2") {
          const r2 = d.r2;
          text = (r2 != null && r2 < 0.3) ? metric.conclusion
            : (lang() === "en"
                ? ((d.slope || 0) >= 0 ? "+" : "") + fmt(d.slope) + " pts/exam" +
                  (r2 != null ? " (R²=" + fmt(r2, 2) + ", " + n + " exams)" : " (" + n + " exams)")
                : "每场 " + ((d.slope || 0) >= 0 ? "+" : "") + fmt(d.slope) + " 分" +
                  (r2 != null ? "（R²=" + fmt(r2, 2) + "，" + n + " 场）" : "（" + n + " 场）"));
        } else {
          const std = d.std != null ? d.std : metric.value;
          text = lang() === "en"
            ? "σ=" + fmt(std) + " pts, max drawdown " + fmt(d.max_drawdown) +
              " pts (" + n + " exams)"
            : "σ=" + fmt(std) + " 分，最大回撤 " + fmt(d.max_drawdown) +
              " 分（" + n + " 场）";
        }
      }
      return '<div class="row"><span><b>' + esc(metric.name) + "</b> " + esc(text) +
        "</span>" + (metric.available && !metric.sample_sufficient
          ? '<span class="badge warn">' + esc(t("analysis_sample_insufficient")) + "</span>"
          : "") + "</div>";
    };
    html += metricCard(t("analysis_c5_title"), c5,
      c5Items.map(item => barRow(item.subject, item.value || 0, c5Ceil,
        item.label || ("σ=" + fmt(item.value)), false) +
        (item.note ? '<div class="reason-text">' + esc(item.note) + "</div>" : "")
      ).join("") +
      '<div class="section-head" style="margin-top:16px">' +
      esc(t("analysis_trend_title")) + "</div>" +
      trendRow(metricById(data, "B2"), "B2") + trendRow(metricById(data, "B3"), "B3"),
      '<span class="badge warn">' + fmt(c5 && c5.value) + " " +
      esc((c5 && c5.unit) || "") + "</span>");
    return html;
  }
  function bindAnalysis(root) {
    const sel = $("#analysisExam", root);
    if (sel) sel.addEventListener("change", async () => {
      App.analysisExamId = Number(sel.value);
      try {
        const data = await call("insights_for_exam", { exam_id: App.analysisExamId });
        App.analysisData = data.insights;
        render();
      } catch (err) { fail(err); }
    });
    $all("[data-open-paper]", root).forEach(btn => btn.addEventListener("click", async () => {
      try { await call("open_paper", { paper_id: Number(btn.dataset.openPaper) }); }
      catch (err) { fail(err); }
    }));
  }

  /* ---------- reports ---------- */
  function markdownHtml(md) {
    const lines = String(md || "").split(/\r?\n/);
    let html = "", inList = false, table = null;
    const inline = (s) => esc(s)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
    const flushTable = () => {
      if (!table) return;
      html += "<table>" + table.map((row, i) =>
        "<tr>" + row.map(cell => (i === 0 ? "<th>" : "<td>") + inline(cell) +
          (i === 0 ? "</th>" : "</td>")).join("") + "</tr>").join("") + "</table>";
      table = null;
    };
    lines.forEach(line => {
      const trimmed = line.trim();
      if (/^\|.*\|$/.test(trimmed)) {
        if (/^\|[\s:|-]+\|$/.test(trimmed)) return;
        (table = table || []).push(trimmed.slice(1, -1).split("|").map(c => c.trim()));
        return;
      }
      flushTable();
      if (/^[-*]\s+/.test(trimmed)) {
        if (!inList) { html += "<ul>"; inList = true; }
        html += "<li>" + inline(trimmed.replace(/^[-*]\s+/, "")) + "</li>";
        return;
      }
      if (inList) { html += "</ul>"; inList = false; }
      if (!trimmed) return;
      if (trimmed.startsWith("### ")) html += "<h3>" + inline(trimmed.slice(4)) + "</h3>";
      else if (trimmed.startsWith("## ")) html += "<h2>" + inline(trimmed.slice(3)) + "</h2>";
      else if (trimmed.startsWith("# ")) html += "<h1>" + inline(trimmed.slice(2)) + "</h1>";
      else if (/^-{3,}$/.test(trimmed)) html += "<hr>";
      else html += "<p>" + inline(trimmed) + "</p>";
    });
    flushTable();
    if (inList) html += "</ul>";
    return html;
  }
  function reportsHtml() {
    const s = App.state;
    const head = '<div class="page-head"><div class="grow"><h1>' + esc(t("reports")) +
      "</h1></div></div>";
    if (!hasData()) {
      return head + emptyState(t("empty_title"), "",
        '<button class="btn primary" data-go="import">' + esc(t("go_import")) + "</button>");
    }
    const kinds = [["exam", t("report_exam")], ["change", t("report_change")],
      ["history", t("report_history")]];
    const controls = '<div class="section">' + sectionHead(t("generate_report")) +
      '<div class="card">' +
      '<div class="form-row"><label>' + esc(t("report_kind")) +
      '</label><div class="control"><select id="reportKind">' + kinds.map(([k, label]) =>
        '<option value="' + k + '">' + esc(label) + "</option>").join("") +
      "</select></div></div>" +
      '<div class="form-row"><label>' + esc(t("exam")) +
      '</label><div class="control"><select id="reportExam">' +
      exams().slice().reverse().map(e => '<option value="' + e.exam_id + '">' +
        esc(e.exam_name) + "</option>").join("") + "</select></div></div>" +
      '<div class="btn-row" style="margin-top:10px">' +
      '<button class="btn primary" id="generateReport" ' + (App.busy.report ? "disabled" : "") +
      ">" + esc(App.busy.report ? t("generating") : t("generate")) + "</button>" +
      (s.ai_ready ? "" : '<span class="notice">' + esc(t("ai_not_ready_hint")) + "</span>") +
      '</div><div class="progress" id="reportProgress"></div></div></div>';
    const kindLabel = (k) => ({ exam: t("report_exam"), change: t("report_change"),
      history: t("report_history") }[k] || L("报告", "Report"));
    const examName = (id) => {
      const e = exams().find(x => String(x.exam_id) === String(id));
      return e ? e.exam_name : L("全部考试", "All exams");
    };
    const itemHtml = (r) =>
      '<div class="report-item" data-report-id="' + r.id + '"><div class="grow">' +
      '<div class="t">' + esc(r.title || t("report")) + '</div><div class="d">' +
      '<span class="badge accent">' + esc(kindLabel(r.kind)) + "</span> " +
      esc(String(r.created_at || "").slice(0, 16)) + "</div></div>" +
      '<span class="report-actions">' +
      '<button data-report-pin="' + r.id + '" class="' + (r.pinned ? "on" : "") +
      '" title="' + esc(L("置顶收藏", "Pin")) + '">' + (r.pinned ? "★" : "☆") + "</button>" +
      '<button data-report-rename="' + r.id + '" title="' + esc(L("重命名", "Rename")) + '">✎</button>' +
      '<button data-report-delete="' + r.id + '" title="' + esc(t("delete")) + '">✕</button>' +
      "</span></div>";
    // Group by exam; same exam+kind keeps latest visible, older folded.
    const groups = new Map();
    (s.reports || []).slice()
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.id - a.id)
      .forEach(r => {
        const key = examName(r.exam_id);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
      });
    const list = Array.from(groups.entries()).map(([name, items]) => {
      const seen = new Set(), main = [], older = [];
      items.forEach(r => {
        const k = r.kind || "";
        if (r.pinned || !seen.has(k)) { seen.add(k); main.push(r); }
        else older.push(r);
      });
      const open = App.reportOlderOpen && App.reportOlderOpen[name];
      return '<div class="report-group-head">' + esc(name) + " · " + items.length + "</div>" +
        main.map(itemHtml).join("") +
        (older.length
          ? (open ? older.map(itemHtml).join("") : "") +
            '<button class="btn small" data-report-older="' + esc(name) + '">' +
            esc(open ? L("收起旧版本", "Hide older")
              : L("展开旧版本 " + older.length + " 份", "Older versions (" + older.length + ")")) +
            "</button>" : "");
    }).join("");
    const history = '<div class="section">' + sectionHead(L("全部报告", "All reports")) +
      '<div class="card"><div class="report-list">' +
      (list || '<div class="hint-text">' + esc(t("no_reports")) + "</div>") +
      "</div></div></div>";
    const viewer = App.report
      ? '<div class="section">' + sectionHead(App.report.title || t("report"),
          '<span class="btn-row"><button class="btn small" id="extractActions">' +
          esc(L("提取行动项", "Extract actions")) + '</button><button class="btn small" id="exportHtml">' +
          esc(t("export_html")) + '</button><button class="btn small" id="exportPdf">' +
          esc(t("export_pdf")) + "</button></span>") +
        '<div class="card plain"><div class="markdown">' +
        markdownHtml(App.report.content) + "</div></div></div>"
      : '<div class="section">' + sectionHead(t("report")) +
        emptyState(t("no_report_selected"), "", "") + "</div>";
    return head + '<div class="reports-grid"><div>' + controls + history +
      "</div><div>" + viewer + "</div></div>";
  }
  function bindReports(root) {
    const gen = $("#generateReport", root);
    if (gen) gen.addEventListener("click", async () => {
      App.busy.report = true; render();
      try {
        await call("generate_report", {
          kind: $("#reportKind", root).value,
          exam_id: Number($("#reportExam", root).value),
        });
      } catch (err) { App.busy.report = false; fail(err); render(); }
    });
    const meta = async (payload) => {
      try {
        const data = await call("update_report_meta", payload);
        App.state = data.state; render();
      } catch (err) { fail(err); }
    };
    $all("[data-report-pin]", root).forEach(btn => btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const r = (App.state.reports || []).find(x => String(x.id) === btn.dataset.reportPin);
      meta({ report_id: Number(btn.dataset.reportPin), action: "pin", pinned: !(r && r.pinned) });
    }));
    $all("[data-report-delete]", root).forEach(btn => btn.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      const yes = await confirmModal(L("删除报告", "Delete report"),
        L("确定删除这份报告吗？", "Delete this report?"), t("delete"), true);
      if (!yes) return;
      if (App.report && String(App.report.id) === btn.dataset.reportDelete) App.report = null;
      meta({ report_id: Number(btn.dataset.reportDelete), action: "delete" });
    }));
    $all("[data-report-rename]", root).forEach(btn => btn.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      const r = (App.state.reports || []).find(x => String(x.id) === btn.dataset.reportRename);
      const title = await promptModal(L("重命名报告", "Rename report"),
        L("新标题", "New title"), (r && r.title) || "");
      if (title && title.trim()) {
        meta({ report_id: Number(btn.dataset.reportRename), action: "rename", title: title.trim() });
      }
    }));
    $all("[data-report-older]", root).forEach(btn => btn.addEventListener("click", () => {
      App.reportOlderOpen = App.reportOlderOpen || {};
      const k = btn.dataset.reportOlder;
      App.reportOlderOpen[k] = !App.reportOlderOpen[k];
      render();
    }));
    $all("[data-report-id]", root).forEach(el => el.addEventListener("click", async () => {
      try {
        const data = await call("get_report", { report_id: Number(el.dataset.reportId) });
        App.report = data.report;
        render();
      } catch (err) { fail(err); }
    }));
    const exportAs = async (format) => {
      try {
        const data = await call("export_report", {
          report_id: App.report && App.report.id, format,
        });
        if (!data.cancelled) toast(t("exported") + " " + (data.path || ""));
      } catch (err) { fail(err); }
    };
    const extractBtn = $("#extractActions", root);
    if (extractBtn) extractBtn.addEventListener("click", async () => {
      try {
        const data = await call("extract_actions", { report_id: App.report.id });
        App.state = data.state; render(); toast(data.message || "");
      } catch (err) { fail(err); }
    });
    const htmlBtn = $("#exportHtml", root);
    if (htmlBtn) htmlBtn.addEventListener("click", () => exportAs("html"));
    const pdfBtn = $("#exportPdf", root);
    if (pdfBtn) pdfBtn.addEventListener("click", () => exportAs("pdf"));
    if (!App.report && (App.state.reports || []).length) {
      call("latest_report").then(data => {
        if (data.report) { App.report = data.report; render(); }
      }).catch(() => {});
    }
  }


  /* ---------- action plan: goal / actions / losses ---------- */
  function planHtml() {
    const g = growth();
    const head = '<div class="page-head"><div class="grow"><h1>' +
      esc(L("行动计划", "Action Plan")) + "</h1></div></div>";
    if (!hasData()) {
      return head + emptyState(t("empty_title"), "",
        '<button class="btn primary" data-go="import">' + esc(t("go_import")) + "</button>");
    }
    const latest = exams()[exams().length - 1];
    const goal = g.goal || {};
    // Goal gap + per-subject decomposition by headroom share.
    let goalBody = "";
    if (goal.target_total != null) {
      const gap = num(goal.target_total) - num(latest.total_score);
      goalBody += '<div class="summary-grid">' +
        metricHtml(L("目标总分", "Target total"), fmt(goal.target_total, 0),
          L("最近一场", "Latest") + " " + fmt(latest.total_score) + " / " + fmt(latest.total_full, 0)) +
        metricHtml(L("还差", "Gap"), gap > 0 ? fmt(gap) : L("已达成", "Reached"),
          gap > 0 ? L("分", "pts") : "") +
        metricHtml(L("目标排名", "Target rank"),
          goal.target_rank == null ? "—" : String(goal.target_rank),
          latest.grade_rank == null ? "" : L("当前年级排名", "Current rank") + " " + latest.grade_rank) +
        "</div>";
      if (gap > 0) {
        const rows = ((result() || {}).scores || [])
          .filter(r => String(r.exam_id) === String(latest.exam_id) && r.full_score);
        const headroom = rows.map(r => ({
          subject: r.subject,
          room: Math.max(0, num(r.full_score) - num(r.score)),
        })).filter(r => r.room > 0);
        const roomSum = headroom.reduce((a, r) => a + r.room, 0) || 1;
        goalBody += '<div class="hint-text" style="margin-top:10px">' +
          esc(L("按各科剩余空间分解（粗略参考）：", "Split by remaining headroom (rough guide):")) +
          "</div>" + headroom.map(r =>
            '<div class="row"><span class="dot"></span><span>' + esc(r.subject) +
            " +" + fmt(Math.min(r.room, gap * r.room / roomSum)) +
            L(" 分（空间 ", " pts (room ") + fmt(r.room) + ")</span></div>").join("");
      }
    } else {
      goalBody = '<div class="hint-text">' +
        esc(L("还没定目标。定一个目标总分或目标排名，这里会算还差多少、分解到各科。",
              "No goal yet. Set a target total or rank to see the gap.")) + "</div>";
    }
    const goalSection = '<div class="section">' + sectionHead(L("目标与差距", "Goal & gap")) +
      '<div class="card">' + goalBody +
      '<div class="form-row" style="margin-top:12px"><label>' + esc(L("目标总分", "Target total")) +
      '</label><div class="control"><input type="text" inputmode="decimal" id="goalTotal" value="' +
      esc(goal.target_total == null ? "" : goal.target_total) + '"></div></div>' +
      '<div class="form-row"><label>' + esc(L("目标排名", "Target rank")) +
      '</label><div class="control"><input type="text" inputmode="numeric" id="goalRank" value="' +
      esc(goal.target_rank == null ? "" : goal.target_rank) + '"></div></div>' +
      '<div class="btn-row" style="margin-top:10px"><button class="btn primary" id="saveGoal">' +
      esc(t("save")) + "</button></div></div></div>";
    // Actions
    const statusLabel = { todo: L("待做", "To do"), doing: L("进行中", "Doing"), done: L("已完成", "Done") };
    const actions = g.actions || [];
    const actionRows = actions.map(a =>
      '<div class="row" style="align-items:center;gap:8px">' +
      '<select data-action-status="' + a.id + '">' +
      ["todo", "doing", "done"].map(st =>
        '<option value="' + st + '"' + (a.status === st ? " selected" : "") + ">" +
        esc(statusLabel[st]) + "</option>").join("") + "</select>" +
      '<span style="flex:1;' + (a.status === "done" ? "opacity:.55;text-decoration:line-through" : "") + '">' +
      esc(a.title) +
      (a.subject ? ' <span class="badge">' + esc(a.subject) + "</span>" : "") +
      (a.due_date ? ' <span class="hint-text">' + esc(L("截止", "due")) + " " + esc(a.due_date) + "</span>" : "") +
      (a.exam_name ? ' <span class="hint-text">' + esc(a.exam_name) + "</span>" : "") +
      '</span><button class="btn small danger" data-action-delete="' + a.id + '">' +
      esc(t("delete")) + "</button></div>").join("");
    const subjectOptions = '<option value="">' + esc(L("不关联学科", "No subject")) + "</option>" +
      (App.state.subjects || []).map(s => '<option value="' + esc(s) + '">' + esc(s) + "</option>").join("");
    const actionSection = '<div class="section">' + sectionHead(L("行动项清单", "Action items"),
      '<button class="btn small" data-go="reports">' + esc(L("从报告提取", "From reports")) + "</button>") +
      '<div class="card">' +
      (actionRows || '<div class="hint-text">' +
        esc(L("暂无行动项。去报告页点「提取行动项」，或在下面手动添加。",
              "No actions yet. Extract from a report or add one below.")) + "</div>") +
      '<div class="form-row" style="margin-top:12px"><label>' + esc(L("新行动项", "New action")) +
      '</label><div class="control"><input type="text" id="actionTitle" placeholder="' +
      esc(L("具体、可检查的一件事", "One specific, checkable thing")) + '"></div></div>' +
      '<div class="form-row"><label>' + esc(L("学科", "Subject")) +
      '</label><div class="control"><select id="actionSubject">' + subjectOptions + "</select></div></div>" +
      '<div class="form-row"><label>' + esc(L("截止日期", "Due date")) +
      '</label><div class="control"><input type="date" id="actionDue"></div></div>' +
      '<div class="btn-row" style="margin-top:10px"><button class="btn primary" id="addAction">' +
      esc(L("添加", "Add")) + "</button></div></div></div>";
    // Losses
    const summary = g.loss_summary || {};
    const topRows = (summary.top || []).map((x, i) =>
      '<div class="row"><span class="dot warn"></span><span><b>' + (i + 1) + ". " +
      esc(x.knowledge) + "</b>（" + esc(x.subject) + "）" +
      esc(L("累计失分", "lost")) + " " + fmt(x.points) + L(" 分 · ", " pts · ") +
      x.count + L(" 次", " times") + "</span></div>").join("");
    const reasonRows = (summary.by_reason || []).map(x =>
      '<span class="badge warn" style="margin-right:6px">' + esc(x.reason) + " " +
      fmt(x.points) + "</span>").join("");
    const lossRows = (g.losses || []).map(l =>
      "<tr><td class=\"left\">" + esc(l.exam_name || "") + "</td><td>" + esc(l.subject) +
      "</td><td>" + fmt(l.points) + "</td><td class=\"left\">" + esc(l.knowledge || "—") +
      "</td><td>" + esc(l.reason || "—") +
      '</td><td><button class="btn small danger" data-loss-delete="' + l.id + '">' +
      esc(t("delete")) + "</button></td></tr>").join("");
    const examOptions = exams().slice().reverse().map(e =>
      '<option value="' + e.exam_id + '">' + esc(e.exam_name) + "</option>").join("");
    const reasonOptions = '<option value="">—</option>' + (g.loss_reasons || []).map(r =>
      '<option value="' + esc(r) + '">' + esc(r) + "</option>").join("");
    const lossSection = '<div class="section">' + sectionHead(L("失分登记与最该补的点", "Score losses")) +
      '<div class="card">' +
      (topRows || '<div class="hint-text">' +
        esc(L("还没登记失分。每场考试后把失分按知识点记下来，这里会自动排出最该补的 3 个点。",
              "No losses recorded yet.")) + "</div>") +
      (reasonRows ? '<div style="margin-top:8px">' + reasonRows + "</div>" : "") +
      '<div class="form-row" style="margin-top:12px"><label>' + esc(t("exam")) +
      '</label><div class="control"><select id="lossExam">' + examOptions + "</select></div></div>" +
      '<div class="form-row"><label>' + esc(L("学科", "Subject")) +
      '</label><div class="control"><select id="lossSubject">' +
      (App.state.subjects || []).map(s => '<option value="' + esc(s) + '">' + esc(s) + "</option>").join("") +
      "</select></div></div>" +
      '<div class="form-row"><label>' + esc(L("失分分值", "Points lost")) +
      '</label><div class="control"><input type="text" inputmode="decimal" id="lossPoints"></div></div>' +
      '<div class="form-row"><label>' + esc(L("知识点", "Knowledge point")) +
      '</label><div class="control"><input type="text" id="lossKnowledge" placeholder="' +
      esc(L("如：导数、电磁感应", "e.g. derivatives")) + '"></div></div>' +
      '<div class="form-row"><label>' + esc(L("失分原因", "Reason")) +
      '</label><div class="control"><select id="lossReason">' + reasonOptions + "</select></div></div>" +
      '<div class="btn-row" style="margin-top:10px"><button class="btn primary" id="addLoss">' +
      esc(L("登记失分", "Record loss")) + "</button></div></div>" +
      (lossRows ? '<div class="card flush" style="margin-top:12px"><div class="table-wrap"><table><thead><tr>' +
        '<th class="left">' + esc(t("exam")) + "</th><th>" + esc(L("学科", "Subject")) +
        "</th><th>" + esc(L("失分", "Lost")) + '</th><th class="left">' + esc(L("知识点", "Knowledge")) +
        "</th><th>" + esc(L("原因", "Reason")) + "<th></th></tr></thead><tbody>" +
        lossRows + "</tbody></table></div></div>" : "") +
      "</div>";
    return head + goalSection + actionSection + lossSection;
  }
  function bindPlan(root) {
    const apply = async (promise) => {
      try {
        const data = await promise;
        App.state = data.state; render();
        if (data.message) toast(data.message);
      } catch (err) { fail(err); }
    };
    const saveGoal = $("#saveGoal", root);
    if (saveGoal) saveGoal.addEventListener("click", () => apply(call("save_goal", { goal: {
      target_total: $("#goalTotal", root).value, target_rank: $("#goalRank", root).value } })));
    const addAction = $("#addAction", root);
    if (addAction) addAction.addEventListener("click", () => apply(call("save_action_item", { item: {
      title: $("#actionTitle", root).value, subject: $("#actionSubject", root).value,
      due_date: $("#actionDue", root).value } })));
    $all("[data-action-status]", root).forEach(sel =>
      sel.addEventListener("change", () => {
        const item = (growth().actions || []).find(a => String(a.id) === sel.dataset.actionStatus);
        if (item) apply(call("save_action_item", { item: { ...item, status: sel.value } }));
      }));
    $all("[data-action-delete]", root).forEach(btn =>
      btn.addEventListener("click", () =>
        apply(call("delete_action_item", { id: Number(btn.dataset.actionDelete) }))));
    const addLoss = $("#addLoss", root);
    if (addLoss) addLoss.addEventListener("click", () => apply(call("save_score_loss", { loss: {
      exam_id: Number($("#lossExam", root).value), subject: $("#lossSubject", root).value,
      points: $("#lossPoints", root).value, knowledge: $("#lossKnowledge", root).value,
      reason: $("#lossReason", root).value } })));
    $all("[data-loss-delete]", root).forEach(btn =>
      btn.addEventListener("click", () =>
        apply(call("delete_score_loss", { id: Number(btn.dataset.lossDelete) }))));
  }

  /* ---------- settings ---------- */
  function aiFormHtml(compact) {
    const s = App.state;
    const ai = (s.config && s.config.ai) || {};
    const providers = s.providers || [];
    const providerOptions = providers.map(p =>
      '<option value="' + esc(p.name) + '"' +
      (p.name === ai.provider ? " selected" : "") + ">" + esc(p.name) + "</option>").join("");
    let html =
      '<div class="form-row"><label>' + esc(t("provider")) +
      '</label><div class="control"><select data-keep="aiProvider" id="aiProvider">' +
      providerOptions + "</select></div></div>" +
      '<div class="form-row"><label>' + esc(t("base_url")) +
      '</label><div class="control"><input type="text" data-keep="aiBase" id="aiBase" value="' +
      esc(ai.base_url || "") + '" placeholder="https://api.deepseek.com/v1">' +
      '<div class="hint">' + esc(t("base_url_hint")) + "</div></div></div>" +
      '<div class="form-row"><label>' + esc(t("model")) +
      '</label><div class="control"><input type="text" data-keep="aiModel" id="aiModel" value="' +
      esc(ai.model || "") + '" placeholder="deepseek-chat"></div></div>' +
      '<div class="form-row"><label>' + esc(t("vision_model")) +
      '</label><div class="control"><input type="text" data-keep="aiVision" id="aiVision" value="' +
      esc(ai.vision_model || "") + '"></div></div>' +
      '<div class="form-row"><label>' + esc(t("api_key")) +
      '</label><div class="control"><div class="inline">' +
      '<input type="password" data-keep="aiKey" id="aiKey" value="' + esc(ai.api_key || "") +
      '" style="flex:1"><button class="btn small" id="toggleKey" type="button">' +
      esc(t("show")) + '</button></div><div class="hint">' +
      esc(window.__SI_IS_NATIVE__
        ? L("保存在本机系统钥匙串中，不随备份导出。", "Stored in the system keychain on this device; not included in backups.")
        : L("保存在本机浏览器存储中，仅这台设备可读；备份导出不包含密钥。清除浏览器数据会一并清掉。",
            "Stored in this browser's local storage on this device only; backups exclude the key. Clearing browser data removes it.")) +
      "</div></div></div>";
    if (!compact) {
      html += '<details class="advanced"><summary>' + esc(t("advanced")) + "</summary>" +
        '<div class="form-row"><label>' + esc(t("temperature")) +
        '</label><div class="control"><input type="number" data-keep="aiTemp" id="aiTemp" ' +
        'min="0" max="2" step="0.1" value="' + esc(ai.temperature == null ? 0.7 : ai.temperature) +
        '"></div></div>' +
        '<div class="form-row"><label>' + esc(t("max_tokens")) +
        '</label><div class="control"><input type="number" data-keep="aiTokens" id="aiTokens" ' +
        'min="500" max="64000" step="500" value="' + esc(ai.max_tokens || 8000) + '"></div></div>' +
        '<div class="form-row"><label>' + esc(t("timeout")) +
        '</label><div class="control"><input type="number" data-keep="aiTimeout" id="aiTimeout" ' +
        'min="20" max="600" step="10" value="' + esc(ai.timeout || 180) + '"></div></div>' +
        "</details>";
    }
    html += '<div class="btn-row" style="margin-top:12px">' +
      '<button class="btn" id="testAiBtn">' + esc(t("test_connection")) + "</button>" +
      '<span id="testAiStatus" class="hint-text"></span></div>';
    return html;
  }
  function readAiForm(root) {
    const val = (id) => { const el = $(id, root); return el ? el.value : ""; };
    return {
      provider: val("#aiProvider"), base_url: val("#aiBase"), model: val("#aiModel"),
      vision_model: val("#aiVision"), api_key: val("#aiKey"),
      temperature: val("#aiTemp"), max_tokens: val("#aiTokens"), timeout: val("#aiTimeout"),
    };
  }
  function bindAiForm(root) {
    const provider = $("#aiProvider", root);
    if (provider) provider.addEventListener("change", () => {
      const preset = (App.state.providers || []).find(p => p.name === provider.value);
      if (!preset) return;
      // Mirrors AIForm._provider_changed: defaults overwrite base/model/vision.
      const set = (id, key, value) => {
        const el = $(id, root);
        if (el) { el.value = value || ""; App.forms[key] = el.value; }
      };
      set("#aiBase", "aiBase", preset.base_url);
      set("#aiModel", "aiModel", preset.model);
      set("#aiVision", "aiVision", preset.vision_model);
    });
    const toggle = $("#toggleKey", root);
    if (toggle) toggle.addEventListener("click", () => {
      const input = $("#aiKey", root);
      const showing = input.type === "text";
      input.type = showing ? "password" : "text";
      toggle.textContent = showing ? t("show") : t("hide");
    });
    const test = $("#testAiBtn", root);
    if (test) test.addEventListener("click", async () => {
      App.busy.testAi = true;
      test.disabled = true;
      test.textContent = t("testing");
      const status = $("#testAiStatus", root);
      if (status) { status.textContent = ""; status.style.color = ""; }
      try { await call("test_ai", readAiForm(root)); }
      catch (err) {
        App.busy.testAi = false;
        test.disabled = false;
        test.textContent = t("test_connection");
        if (status) { status.textContent = String(err.message || err); status.style.color = "var(--danger)"; }
      }
    });
  }

  function settingsHtml() {
    const s = App.state;
    const profile = s.profile || {};
    const updates = (s.config && s.config.updates) || {};
    const app = (s.config && s.config.app) || {};
    let html = '<div class="page-head"><div class="grow"><h1>' + esc(t("settings")) +
      "</h1></div></div>";
    // Four categories (user-defined): AI / study / appearance / data-system.
    // All panes stay in the DOM (hidden ones included) so every existing
    // binding and save button behaves exactly as before.
    const SETTINGS_CATS = [
      { id: "ai", icon: "catAi", label: t("settings_cat_ai") },
      { id: "study", icon: "catStudy", label: t("settings_cat_study") },
      { id: "appearance", icon: "catAppearance", label: t("settings_cat_appearance") },
      { id: "system", icon: "catSystem", label: t("settings_cat_system") },
      { id: "update", icon: "catUpdate", label: t("software_update") },
    ];
    const activeCat = SETTINGS_CATS.some(c => c.id === App.settingsCat)
      ? App.settingsCat : "ai";
    const panes = { ai: "", study: "", appearance: "", system: "", update: "", about: "" };
    const paneOpen = (cat) => '<div class="section" data-settings-pane="' + cat + '"' +
      (cat === activeCat ? "" : " hidden") + ">";
    // AI
    panes.ai += paneOpen("ai") + sectionHead(t("ai_settings")) + '<div class="card">' +
      aiFormHtml(false) +
      '<div class="btn-row" style="margin-top:12px"><button class="btn primary" id="saveAi">' +
      esc(t("save")) + "</button></div></div></div>";
    // profile
    const gradeValues = ["高一", "高二", "高三"];
    if (profile.grade && !gradeValues.includes(profile.grade)) gradeValues.push(profile.grade);
    const gradeOptions = gradeValues.map(g =>
      '<option value="' + esc(g) + '"' + (profile.grade === g ? " selected" : "") + ">" +
      esc(g) + "</option>").join("");
    const comboListFor = (mode) => mode === "3+3"
      ? (s.combinations_33 || s.combinations || [])
      : (s.combinations_312 || s.combinations || []);
    const comboOptions = comboListFor(profile.exam_mode || "3+1+2").map(c =>
      '<option value="' + esc(c) + '"' + (profile.combo === c ? " selected" : "") + ">" +
      esc(c) + "</option>").join("");
    panes.study += paneOpen("study") + sectionHead(t("student_profile")) + '<div class="card">' +
      '<div class="form-row"><label>' + esc(t("name")) +
      '</label><div class="control"><input type="text" data-keep="profileName" id="profileName" value="' +
      esc(profile.name || "") + '"></div></div>' +
      '<div class="form-row"><label>' + esc(t("class_name")) +
      '</label><div class="control"><input type="text" data-keep="profileClass" id="profileClass" value="' +
      esc(profile.class_name || "") + '"></div></div>' +
      '<div class="form-row"><label>' + esc(t("grade")) +
      '</label><div class="control"><select data-keep="profileGrade" id="profileGrade">' +
      gradeOptions + "</select></div></div>" +
      '<div class="form-row"><label>' + esc(t("exam_mode")) +
      '</label><div class="control"><select data-keep="profileMode" id="profileMode">' +
      ["3+1+2", "3+3"].map(mode => '<option value="' + mode + '"' +
        ((profile.exam_mode || "3+1+2") === mode ? " selected" : "") + ">" + mode +
        "</option>").join("") + "</select></div></div>" +
      '<div class="form-row"><label>' + esc(t("combo")) +
      '</label><div class="control"><select data-keep="profileCombo" id="profileCombo">' +
      comboOptions + "</select></div></div>" +
      '<div class="btn-row" style="margin-top:12px"><button class="btn primary" id="saveProfile">' +
      esc(t("save")) + "</button></div></div></div>";
    // cohort sizes (grade total + per-subject counts)
    const counts = (s.config && s.config.counts) || {};
    const subjectCounts = counts.subjects || {};
    const countInput = (id, value) =>
      '<input type="number" min="1" step="1" data-keep="' + id + '" id="' + id +
      '" value="' + esc(value == null ? "" : value) + '">';
    panes.study += paneOpen("study") + sectionHead(t("count_settings")) + '<div class="card">' +
      '<div class="form-row"><label>' + esc(t("grade_total_count")) +
      '</label><div class="control">' + countInput("countGradeTotal", counts.grade_total) + "</div></div>" +
      '<div class="form-row"><label>' + esc(t("class_total_count")) +
      '</label><div class="control">' + countInput("countClassTotal", counts.class_total) + "</div></div>" +
      '<div class="form-row"><label>' + esc(t("subject_count")) +
      '</label><div class="control"><div class="table-wrap"><table><tbody>' +
      (s.subjects || []).map(sub =>
        '<tr><td class="left">' + esc(sub) + '</td><td>' +
        '<input type="number" min="1" step="1" data-count-subject="' + esc(sub) +
        '" value="' + esc(subjectCounts[sub] == null ? "" : subjectCounts[sub]) +
        '"></td></tr>').join("") +
      "</tbody></table></div></div></div>" +
      '<div class="btn-row" style="margin-top:12px"><button class="btn primary" id="saveCounts">' +
      esc(t("save")) + "</button></div></div></div>";
    // student management (inside the study category)
    const editing = (s.students || []).find(st => st.id === App.editingStudentId) || null;
    const stuGradeValues = ["高一", "高二", "高三"];
    if (editing && editing.grade && !stuGradeValues.includes(editing.grade)) {
      stuGradeValues.push(editing.grade);
    }
    const stuMode = (editing && editing.exam_mode) || "3+1+2";
    const stuComboOptions = comboListFor(stuMode).map(c =>
      '<option value="' + esc(c) + '"' +
      (editing && editing.combo === c ? " selected" : "") + ">" + esc(c) +
      "</option>").join("");
    panes.study += paneOpen("study") + sectionHead(t("student_management")) +
      '<div class="card">' +
      (s.students || []).map(st =>
        '<div class="row"><span><b>' + esc(st.name || "") + "</b>" +
        (st.id === s.student_id
          ? ' <span class="badge accent">' + esc(t("current_student")) + "</span>" : "") +
        '<div class="hint-text">' +
        esc([st.class_name, st.grade, st.combo, st.exam_mode].filter(Boolean).join(" · ")) +
        " · " + esc(t("exam_count")) + " " + (st.exam_count || 0) + "</div></span>" +
        '<span class="spacer" style="flex:1"></span>' +
        (st.id === s.student_id ? ""
          : '<button class="btn small" data-stu-current="' + st.id + '">' +
            esc(t("set_current_student")) + "</button>") +
        '<button class="btn small" data-stu-edit="' + st.id + '">' +
        esc(t("edit")) + "</button>" +
        '<button class="btn small danger" data-stu-delete="' + st.id +
        '" data-stu-name="' + esc(st.name || "") + '">' +
        esc(t("delete")) + "</button></div>"
      ).join("") +
      '<div class="section-head" style="margin-top:16px">' +
      esc(editing ? t("edit_student") : t("add_student")) + "</div>" +
      '<div class="form-row"><label>' + esc(t("name")) +
      '</label><div class="control"><input type="text" id="stuName" value="' +
      esc(editing ? editing.name || "" : "") + '"></div></div>' +
      '<div class="form-row"><label>' + esc(t("class_name")) +
      '</label><div class="control"><input type="text" id="stuClass" value="' +
      esc(editing ? editing.class_name || "" : "") + '"></div></div>' +
      '<div class="form-row"><label>' + esc(t("grade")) +
      '</label><div class="control"><select id="stuGrade">' +
      stuGradeValues.map(g => '<option value="' + esc(g) + '"' +
        (editing && editing.grade === g ? " selected" : "") + ">" + esc(g) +
        "</option>").join("") + "</select></div></div>" +
      '<div class="form-row"><label>' + esc(t("exam_mode")) +
      '</label><div class="control"><select id="stuMode">' +
      ["3+1+2", "3+3"].map(mode => '<option value="' + mode + '"' +
        (stuMode === mode ? " selected" : "") + ">" + mode + "</option>").join("") +
      "</select></div></div>" +
      '<div class="form-row"><label>' + esc(t("combo")) +
      '</label><div class="control"><select id="stuCombo">' + stuComboOptions +
      "</select></div></div>" +
      '<div class="btn-row" style="margin-top:12px">' +
      '<button class="btn primary" id="saveStudent">' +
      esc(editing ? t("save") : t("add_student")) + "</button>" +
      (editing
        ? '<button class="btn" id="cancelEditStudent">' + esc(t("cancel")) + "</button>"
        : "") +
      "</div></div></div>";
    // interface
    const accentIsDefault =
      String(s.accent || "").toLowerCase() === "#0088ff";
    const swatches = (s.accent_presets || []).map((preset) => {
      const color = preset.color;
      const name = preset[lang()] || preset.zh || color;
      return '<button type="button" class="swatch' +
      (String(color).toLowerCase() === String(s.accent).toLowerCase() ? " selected" : "") +
      '" data-accent="' + esc(color) + '"><span class="chip" style="background:' +
      esc(color) + '">' +
      (String(color).toLowerCase() === String(s.accent).toLowerCase() ? "✓" : "") +
      '</span><span class="name">' + esc(name) + "</span></button>";
    }).join("");
    panes.appearance += paneOpen("appearance") + sectionHead(t("interface")) + '<div class="card">' +
      '<div class="form-row"><label>' + esc(t("primary_color")) +
      '</label><div class="control"><span class="badge">' +
      esc(String(s.accent || "").toUpperCase()) + '</span><div class="swatches">' + swatches +
      '</div><div class="btn-row"><button class="btn small" id="customAccent">' +
      esc(t("custom_color")) +
      '</button><button class="btn small" id="resetAccent"' +
      (accentIsDefault ? " disabled" : "") + ' title="' +
      esc(accentIsDefault
        ? (lang() === "en" ? "Already the default" : "已是默认")
        : (lang() === "en" ? "Restore blue #0088FF" : "恢复蓝 #0088FF")) +
      '">' + esc(lang() === "en" ? "Restore default" : "恢复默认") +
      "</button></div></div></div>" +
      '<div class="form-row"><label>' + esc(t("language")) +
      '</label><div class="control"><select id="languageSelect">' +
      '<option value="zh"' + (s.lang === "zh" ? " selected" : "") + ">中文</option>" +
      '<option value="en"' + (s.lang === "en" ? " selected" : "") + ">English</option>" +
      "</select></div></div>" +
      '<div class="form-row"><label>' + esc(L("外观", "Appearance")) +
      '</label><div class="control"><select id="themeSelect">' +
      [["system", L("跟随系统", "System")], ["light", L("浅色", "Light")],
       ["dark", L("深色", "Dark")]].map(([v, label]) =>
        '<option value="' + v + '"' +
        (((s.config.app || {}).theme || "system") === v ? " selected" : "") +
        ">" + esc(label) + "</option>").join("") + "</select></div></div>" +
      '<div class="form-row"><label>' + esc(L("字号", "Font size")) +
      '</label><div class="control"><select id="fontSelect">' +
      [["standard", L("标准", "Standard")], ["large", L("大", "Large")],
       ["xlarge", L("特大", "Extra large")]].map(([v, label]) =>
        '<option value="' + v + '"' +
        (((s.config.app || {}).font_size || "standard") === v ? " selected" : "") +
        ">" + esc(label) + "</option>").join("") + "</select></div></div>" +
      '<div class="form-row"><label>' + esc(L("界面缩放", "Interface zoom")) +
      '</label><div class="control"><select id="zoomSelect">' +
      [90, 100, 110, 125].map(v =>
        '<option value="' + v + '"' +
        (Number((s.config.app || {}).ui_zoom || 100) === v ? " selected" : "") +
        ">" + v + "%</option>").join("") + "</select></div></div>" +
      '<div class="form-row"><label>' + esc(t("auto_reports")) +
      '</label><div class="control"><label class="inline"><input type="checkbox" id="autoReports" ' +
      (app.auto_reports === false ? "" : "checked") + "></label></div></div>" +
      "</div></div>";
    // data
    const stats = s.data_stats || {};
    panes.system += paneOpen("system") + sectionHead(t("data_management")) + '<div class="card">' +
      '<div class="hint-text" style="margin-bottom:12px">' + esc(s.db_path || "") +
      " · " + esc(t("exam_count")) + " " + (stats.exams || 0) + " · " +
      esc(t("report_count")) + " " + (stats.reports || 0) + " · " +
      esc(t("import_count")) + " " + (stats.imports || 0) + "</div>" +
      '<div class="btn-row">' +
      '<button class="btn" id="backupDb">' + esc(t("backup_db")) + "</button>" +
      '<button class="btn" id="restoreBackup">' + esc(t("restore_backup")) + "</button>" +
      (s.restore_snapshot
        ? '<button class="btn" id="undoRestore">撤回上次恢复</button>' : "") +
      '<button class="btn" id="exportAll">' + esc(t("export_csv")) + "</button>" +
      '<button class="btn" id="openDataFolder">' + esc(t("open_data_folder")) + "</button>" +
      '<button class="btn danger" id="clearAll">' + esc(t("clear_all")) + "</button>" +
      "</div></div></div>";
    // updates
    panes.update += paneOpen("update") + sectionHead(t("software_update")) + '<div class="card">' +
      '<div class="hint-text" style="margin-bottom:8px">' + esc(t("current_version")) +
      " " + esc(s.version) + " · " + esc(t("developer")) + " Haotische</div>" +
      '<div class="form-row"><label>' + esc(t("update_server_url")) +
      '</label><div class="control"><input type="text" data-keep="updateUrl" id="updateUrl" value="' +
      esc(updates.server_url || "") + '" placeholder="http://192.168.1.10:8765"></div></div>' +
      '<div class="form-row"><label>' + esc(t("auto_check")) +
      '</label><div class="control"><input type="checkbox" id="autoCheck" ' +
      (updates.auto_check === false ? "" : "checked") + "></div></div>" +
      '<div class="btn-row"><button class="btn" id="checkUpdates" ' +
      (App.busy.update ? "disabled" : "") + ">" + esc(t("check_updates")) + "</button>" +
      '<button class="btn" id="openDownloadPage">' + esc(t("open_download_page")) +
      '</button><span class="hint-text" id="updateStatus"></span></div>' +
      (updates.developer_mode === true ?
      '<div class="form-row" style="margin-top:12px"><label>' + esc(t("static_publish")) +
      '</label><div class="control"><button class="btn" id="openStatic">' +
      esc(t("static_publish")) + '</button><div class="hint">' +
      esc(t("static_publish_hint")) + "</div></div></div>" +
      '<div class="form-row"><label>' + esc(t("host_server")) +
      '</label><div class="control"><div class="btn-row">' +
      '<input type="checkbox" id="hostServer" ' + (s.update_server_running ? "checked" : "") + ">" +
      '<button class="btn" id="toggleServer">' +
      esc(s.update_server_running ? t("stop_server") : t("start_server")) + "</button>" +
      '<button class="btn" id="copyServerUrl">' + esc(t("copy_server_url")) + "</button>" +
      '</div><div class="hint" id="serverUrlText">' +
      esc(s.update_server_url || "") + "</div></div></div>" +
      '<div class="form-row"><label>' + esc(t("publish_token")) +
      '</label><div class="control"><input type="password" data-keep="publishToken" id="publishToken" value="' +
      esc(updates.publish_token || "") + '"></div></div>' +
      '<div class="btn-row"><button class="btn" id="pushUpdate" ' +
      (App.busy.update ? "disabled" : "") + ">" + esc(t("push_update")) + "</button>" +
      '<button class="btn primary" id="githubPublish" ' +
      (App.busy.update ? "disabled" : "") + ">" +
      esc(L("一键推送 GitHub 更新", "Publish to GitHub")) + "</button>" +
      '<button class="btn" id="githubPublishCancel" style="display:none">' +
      esc(L("中断", "Cancel")) + "</button></div>" +
      '<div class="hint" id="githubPublishStatus"></div>' +
      '<div id="githubPublishBar" style="display:none;height:6px;' +
      'border-radius:3px;background:rgba(127,127,127,.25);' +
      'margin-top:6px;overflow:hidden"><div style="height:100%;' +
      'width:0%;border-radius:3px;background:var(--accent,#0a84ff);' +
      'transition:width .3s"></div></div>' : "") +
      "</div></div>";
    // about
    panes.about += '<div class="si-about-bottom">' + sectionHead(t("about")) + '<div class="card">' +
      '<div class="row"><span>' + esc(t("developer")) +
      '</span><span class="spacer" style="flex:1"></span><span>Haotische</span></div>' +
      '<div class="row"><span>' + esc(t("current_version")) +
      '</span><span class="spacer" style="flex:1"></span><span>' + esc(s.version) +
      "</span></div>" +
      '<div class="reason-text">' + esc(t("disclaimer")) + "</div></div></div>";
    html += '<div class="settings-layout"><nav class="settings-cats" aria-label="' +
      esc(t("settings")) + '">' +
      SETTINGS_CATS.map(cat =>
        '<button type="button" class="settings-cat' +
        (cat.id === activeCat ? " selected" : "") +
        '" data-settings-cat="' + cat.id + '" aria-pressed="' +
        (cat.id === activeCat ? "true" : "false") + '">' + icon(cat.icon) +
        '<span class="settings-cat-label">' + esc(cat.label) + "</span></button>"
      ).join("") + '</nav><div class="settings-panes">' +
      panes.ai + panes.study + panes.appearance + panes.system + panes.update +
      "</div>" + panes.about +
      "</div>";
    return html;
  }
  function bindSettings(root) {
    // Category switching only toggles visibility: unsaved inputs in other
    // panes are preserved and no save logic changes.
    $all("[data-settings-cat]", root).forEach(btn =>
      btn.addEventListener("click", () => {
        App.settingsCat = btn.dataset.settingsCat;
        $all("[data-settings-cat]", root).forEach(b => {
          const on = b.dataset.settingsCat === App.settingsCat;
          b.classList.toggle("selected", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
        $all("[data-settings-pane]", root).forEach(el => {
          el.hidden = el.dataset.settingsPane !== App.settingsCat;
        });
      }));
    bindAiForm(root);
    $("#saveAi", root).addEventListener("click", async () => {
      try {
        const data = await call("save_ai_settings", readAiForm(root));
        App.state = data.state;
        ["aiProvider", "aiBase", "aiModel", "aiVision", "aiKey",
         "aiTemp", "aiTokens", "aiTimeout"].forEach(k => delete App.forms[k]);
        toast(t("saved"));
        render();
      } catch (err) { fail(err); }
    });
    const modeSelect = $("#profileMode", root);
    if (modeSelect) modeSelect.addEventListener("change", () => {
      const s2 = App.state;
      const list = modeSelect.value === "3+3"
        ? (s2.combinations_33 || []) : (s2.combinations_312 || []);
      const comboSelect = $("#profileCombo", root);
      const current = comboSelect.value;
      comboSelect.innerHTML = list.map(c =>
        '<option value="' + esc(c) + '">' + esc(c) + "</option>").join("");
      if (list.includes(current)) {
        comboSelect.value = current;
      } else {
        // Auto-map: keep the same first-choice subject when possible.
        const first = current.charAt(0);
        comboSelect.value = list.find(c => c.charAt(0) === first) || list[0] || "";
        toast(t("combo_mode_mismatch"));
      }
      delete App.forms.profileCombo;
    });
    const saveCountsBtn = $("#saveCounts", root);
    if (saveCountsBtn) saveCountsBtn.addEventListener("click", async () => {
      try {
        const subjects = {};
        $all("[data-count-subject]", root).forEach(el => {
          subjects[el.dataset.countSubject] = el.value;
        });
        const data = await call("save_count_settings", {
          grade_total: $("#countGradeTotal", root).value,
          class_total: $("#countClassTotal", root).value,
          subjects,
        });
        App.state = data.state; App.analysisData = null;
        delete App.forms.countGradeTotal;
        delete App.forms.countClassTotal;
        toast(data.message || t("counts_saved"));
        render();
      } catch (err) { fail(err); }
    });
    $("#saveProfile", root).addEventListener("click", async () => {
      try {
        const data = await call("save_profile", {
          name: $("#profileName", root).value,
          class_name: $("#profileClass", root).value,
          grade: $("#profileGrade", root).value,
          combo: $("#profileCombo", root).value,
          exam_mode: $("#profileMode", root).value,
        });
        App.state = data.state; App.analysisData = null;
        ["profileName", "profileClass", "profileGrade", "profileCombo",
         "profileMode"].forEach(k => delete App.forms[k]);
        toast(t("saved"));
        render();
      } catch (err) { fail(err); }
    });
    $all("[data-accent]", root).forEach(btn => btn.addEventListener("click", async () => {
      try {
        const data = await call("set_accent", { color: btn.dataset.accent });
        App.state = data.state;
        render();
      } catch (err) { fail(err); }
    }));
    const resetAccent = $("#resetAccent", root);
    if (resetAccent) resetAccent.addEventListener("click", async () => {
      try {
        const data = await call("set_accent", { color: "#0088ff" });
        App.state = data.state;
        render();
      } catch (err) { fail(err); }
    });
    $("#customAccent", root).addEventListener("click", async () => {
      try {
        const data = await call("pick_custom_accent");
        if (!data.cancelled && data.state) { App.state = data.state; render(); }
      } catch (err) { fail(err); }
    });
    $("#languageSelect", root).addEventListener("change", async (ev) => {
      try {
        const data = await call("set_language", { lang: ev.target.value });
        App.state = data.state; App.analysisData = null;
        App.forms = {};
        render();
      } catch (err) { fail(err); }
    });
    const appearance = async (payload) => {
      try {
        const data = await call("set_appearance", payload);
        App.state = data.state; render();
      } catch (err) { fail(err); }
    };
    const themeSel = $("#themeSelect", root);
    if (themeSel) themeSel.addEventListener("change", () => appearance({ theme: themeSel.value }));
    const fontSel = $("#fontSelect", root);
    if (fontSel) fontSel.addEventListener("change", () => appearance({ font_size: fontSel.value }));
    const zoomSel = $("#zoomSelect", root);
    if (zoomSel) zoomSel.addEventListener("change", () => appearance({ ui_zoom: Number(zoomSel.value) }));
    $("#autoReports", root).addEventListener("change", async (ev) => {
      try {
        const data = await call("set_auto_reports", { enabled: ev.target.checked });
        App.state = data.state;
        toast(t("saved"));
      } catch (err) { fail(err); }
    });
    const stuModeSelect = $("#stuMode", root);
    if (stuModeSelect) stuModeSelect.addEventListener("change", () => {
      const list = stuModeSelect.value === "3+3"
        ? (App.state.combinations_33 || []) : (App.state.combinations_312 || []);
      const comboSelect = $("#stuCombo", root);
      const current = comboSelect.value;
      comboSelect.innerHTML = list.map(c =>
        '<option value="' + esc(c) + '">' + esc(c) + "</option>").join("");
      if (list.includes(current)) comboSelect.value = current;
      else {
        const first = current.charAt(0);
        comboSelect.value = list.find(c => c.charAt(0) === first) || list[0] || "";
        toast(t("combo_mode_mismatch"));
      }
    });
    const saveStudentBtn = $("#saveStudent", root);
    if (saveStudentBtn) saveStudentBtn.addEventListener("click", async () => {
      try {
        const data = await call("save_student", {
          id: App.editingStudentId,
          name: $("#stuName", root).value,
          class_name: $("#stuClass", root).value,
          grade: $("#stuGrade", root).value,
          exam_mode: $("#stuMode", root).value,
          combo: $("#stuCombo", root).value,
        });
        App.state = data.state; App.analysisData = null;
        App.editingStudentId = null;
        toast(t("saved"));
        render();
      } catch (err) { fail(err); }
    });
    const cancelEditBtn = $("#cancelEditStudent", root);
    if (cancelEditBtn) cancelEditBtn.addEventListener("click", () => {
      App.editingStudentId = null;
      render();
    });
    $all("[data-stu-edit]", root).forEach(btn =>
      btn.addEventListener("click", () => {
        App.editingStudentId = Number(btn.dataset.stuEdit);
        render();
      }));
    $all("[data-stu-current]", root).forEach(btn =>
      btn.addEventListener("click", async () => {
        try {
          const data = await call("select_student",
            { student_id: Number(btn.dataset.stuCurrent) });
          App.state = data.state; App.analysisData = null; App.report = null;
          render();
        } catch (err) { fail(err); }
      }));
    $all("[data-stu-delete]", root).forEach(btn =>
      btn.addEventListener("click", async () => {
        const yes = await confirmModal(t("delete_student"),
          btn.dataset.stuName + "：" + t("delete_student_confirm"),
          t("delete"), true);
        if (!yes) return;
        try {
          const data = await call("delete_student",
            { student_id: Number(btn.dataset.stuDelete) });
          App.state = data.state; App.analysisData = null; App.report = null;
          if (App.editingStudentId === Number(btn.dataset.stuDelete)) {
            App.editingStudentId = null;
          }
          toast(data.message || t("saved"));
          render();
        } catch (err) { fail(err); }
      }));
    const dataAction = (id, method, done) => {
      const btn = $(id, root);
      if (btn) btn.addEventListener("click", async () => {
        btn.disabled = true;
        try {
          const data = await call(method);
          if (done) done(data);
          else if (!data.cancelled) toast(t("exported") + " " + (data.path || ""));
        } catch (err) { fail(err); }
        btn.disabled = false;
      });
    };
    dataAction("#backupDb", "backup_db");
    const restoreBtn = $("#restoreBackup", root);
    if (restoreBtn) restoreBtn.addEventListener("click", async () => {
      restoreBtn.disabled = true;
      try {
        const data = await call("restore_backup");
        if (data.needs_restore_confirm) {
          const m = data.summary || {};
          const body = "备份时间：" + (m.created_at || "未知") +
            (m.platform ? "（" + m.platform + (m.version ? " v" + m.version : "") + "）" : "") +
            "\n学生 " + (m.students || 0) + " 人 · 考试 " + (m.exams || 0) +
            " 场 · 成绩 " + (m.scores || 0) + " 条 · 报告 " + (m.reports || 0) +
            " 份 · 试卷 " + (m.papers || 0) + " 份（原卷文件 " +
            (m.paper_files || 0) + " 个）" +
            "\n\n恢复会替换当前全部数据。恢复前会自动保存当前数据，恢复后可在数据管理里撤回。";
          const yes = await confirmModal(t("restore_backup"), body,
            t("restore_backup"), true);
          if (!yes) { toast("已取消恢复，现有数据未改动"); return; }
          const done = await call("restore_backup_confirm");
          if (done.state) { App.state = done.state; App.analysisData = null;
            App.report = null; render(); }
          toast(done.message || t("saved"));
        } else if (!data.cancelled) toast(data.message || t("saved"));
      } catch (err) { fail(err); }
      restoreBtn.disabled = false;
    });
    const undoBtn = $("#undoRestore", root);
    if (undoBtn) undoBtn.addEventListener("click", async () => {
      const snap = (App.state || {}).restore_snapshot || {};
      const yes = await confirmModal("撤回上次恢复",
        "将回到 " + (snap.created_at || "") +
        " 恢复前的数据。当前数据也会自动保存，可再次撤回切回。",
        "撤回", true);
      if (!yes) return;
      undoBtn.disabled = true;
      try {
        const data = await call("undo_restore");
        if (data.state) { App.state = data.state; App.analysisData = null;
          App.report = null; render(); }
        toast(data.message || t("saved"));
      } catch (err) { fail(err); }
      undoBtn.disabled = false;
    });
    dataAction("#exportAll", "export_all_data");
    dataAction("#openDataFolder", "open_data_folder", () => {});
    $("#clearAll", root).addEventListener("click", async () => {
      const typed = await promptModal(t("clear_all"), t("clear_confirm"), "");
      if (typed === null) return;
      try {
        const data = await call("clear_all_data", { confirm: typed });
        App.state = data.state; App.analysisData = null; App.report = null;
        toast(t("cleared"));
        render();
      } catch (err) { fail(err); }
    });
    const saveUpdateSettings = async () => {
      const data = await call("save_update_settings", {
        server_url: $("#updateUrl", root).value,
        auto_check: $("#autoCheck", root).checked,
        host_server: ($("#hostServer", root) || {}).checked || false,
        publish_token: ($("#publishToken", root) || {}).value || "",
      });
      App.state = data.state;
      delete App.forms.updateUrl;
      delete App.forms.publishToken;
      return data;
    };
    $("#updateUrl", root).addEventListener("blur", () => saveUpdateSettings().catch(fail));
    const _el_publishToken = $("#publishToken", root); if (_el_publishToken) _el_publishToken.addEventListener("blur", () => saveUpdateSettings().catch(fail));
    $("#autoCheck", root).addEventListener("change", () => saveUpdateSettings().catch(fail));
    $("#checkUpdates", root).addEventListener("click", async () => {
      try {
        await saveUpdateSettings();
        App.busy.update = true; render();
        await call("check_updates", { manual: true });
      } catch (err) { App.busy.update = false; fail(err); render(); }
    });
    $("#openDownloadPage", root).addEventListener("click", async () => {
      try { await saveUpdateSettings(); await call("open_download_page"); }
      catch (err) { fail(err); }
    });
    const _el_copyServerUrl = $("#copyServerUrl", root); if (_el_copyServerUrl) _el_copyServerUrl.addEventListener("click", async () => {
      try {
        await saveUpdateSettings();
        const data = await call("copy_server_url");
        toast(t("copied") + " " + (data.url || ""));
      } catch (err) { fail(err); }
    });
    const toggleServer = async () => {
      try {
        await saveUpdateSettings();
        const data = await call("toggle_update_server");
        App.state = data.state;
        render();
      } catch (err) { fail(err); render(); }
    };
    const _el_toggleServer = $("#toggleServer", root); if (_el_toggleServer) _el_toggleServer.addEventListener("click", toggleServer);
    const _el_hostServer = $("#hostServer", root); if (_el_hostServer) _el_hostServer.addEventListener("change", toggleServer);
    const _el_openStatic = $("#openStatic", root); if (_el_openStatic) _el_openStatic.addEventListener("click", () => openStaticModal(root));
    const _el_github = $("#githubPublish", root);
    if (_el_github) _el_github.addEventListener("click", () => openGithubModal());
    const _el_gh_cancel = $("#githubPublishCancel", root);
    if (_el_gh_cancel) _el_gh_cancel.addEventListener("click", async () => {
      _el_gh_cancel.disabled = true;
      _el_gh_cancel.textContent = L("中断中…", "Cancelling…");
      try { await call("github_publish_cancel"); } catch (e) { fail(e); }
    });
    const _el_pushUpdate = $("#pushUpdate", root); if (_el_pushUpdate) _el_pushUpdate.addEventListener("click", async () => {
      try {
        await saveUpdateSettings();
        const picked = await call("choose_files", { kind: "installer" });
        const file = (picked.files || [])[0];
        if (!file) return;
        const match = /(\d+\.\d+\.\d+)/.exec(file.name);
        const version = await promptModal(t("push_update"), t("version"),
          match ? match[1] : App.state.version);
        if (version === null) return;
        const notes = await promptModal(t("push_update"), t("release_notes"), "");
        if (notes === null) return;
        const yes = await confirmModal(t("push_update"),
          file.name + " · " + version, t("push_update"));
        if (!yes) return;
        App.busy.update = true; render();
        await call("push_update", { path: file.path, version, notes });
      } catch (err) { App.busy.update = false; fail(err); render(); }
    });
  }

  function openGithubModal() {
    const root = $("#modalRoot");
    root.innerHTML = '<div class="modal-backdrop"><div class="modal" role="dialog">' +
      "<h2>" + esc(L("一键推送 GitHub 更新", "Publish to GitHub")) + "</h2>" +
      '<div class="hint-text">' + esc(L(
        "填版本号和更新公告，软件自动打包当前版本并上传 GitHub，其他用户检查更新即可收到。公告只写效果和修复，开发者页相关更改不要写进公告。",
        "Enter version and notes; the app builds and uploads to GitHub automatically.")) + "</div>" +
      '<div class="form-row"><label>' + esc(t("version")) +
      '</label><div class="control"><input type="text" id="ghVersion" value="' +
      esc(App.state.version || "") + '" placeholder="2.0.3"></div></div>' +
      '<div class="form-row"><label>' + esc(t("release_notes")) +
      '</label><div class="control"><textarea id="ghNotes" rows="8" placeholder="' +
      esc(L("本次更新实现了什么效果、修复了什么…", "What changed…")) +
      '"></textarea></div></div>' +
      '<div class="actions"><button class="btn" data-act="cancel">' + esc(t("cancel")) +
      '</button><button class="btn primary" data-act="publish">' +
      esc(L("打包并推送", "Build & publish")) + "</button></div></div></div>";
    $('[data-act="cancel"]', root).addEventListener("click", () => { root.innerHTML = ""; });
    $(".modal-backdrop", root).addEventListener("click", (ev) => {
      if (ev.target.classList.contains("modal-backdrop")) root.innerHTML = "";
    });
    $('[data-act="publish"]', root).addEventListener("click", async () => {
      const version = $("#ghVersion", root).value.trim();
      const notes = $("#ghNotes", root).value.trim();
      if (!version || !notes) {
        toast(L("请填写版本号和更新公告", "Version and notes are required"));
        return;
      }
      const yes = await confirmModal(L("一键推送 GitHub 更新", "Publish to GitHub"),
        L("将打包 v" + version + " 并发布到 GitHub，其他用户会收到更新。确定吗？",
          "Build and publish v" + version + " to GitHub?"),
        L("打包并推送", "Build & publish"));
      if (!yes) return;
      root.innerHTML = "";
      App.busy.update = true; render();
      try {
        await call("github_publish", { version, notes });
        toast(L("正在打包并推送，进度看设置页…", "Building and publishing…"));
      } catch (err) { App.busy.update = false; fail(err); render(); }
    });
  }
  function openStaticModal(settingsRoot) {
    const root = $("#modalRoot");
    const base = ($("#updateUrl", settingsRoot) || {}).value || "";
    root.innerHTML = '<div class="modal-backdrop"><div class="modal" role="dialog">' +
      "<h2>" + esc(t("static_publish")) + '</h2><div class="hint-text">' +
      esc(t("static_publish_hint")) + "</div>" +
      '<div class="form-row"><label>' + esc(t("installer")) +
      '</label><div class="control inline"><input type="text" id="staticInstaller" style="flex:1">' +
      '<button class="btn small" id="staticPickInstaller">' + esc(t("browse")) +
      "</button></div></div>" +
      '<div class="form-row"><label>' + esc(t("version")) +
      '</label><div class="control"><input type="text" id="staticVersion" value="' +
      esc(App.state.version) + '"></div></div>' +
      '<div class="form-row"><label>' + esc(t("update_server_url")) +
      '</label><div class="control"><input type="text" id="staticBase" value="' +
      esc(base) + '"></div></div>' +
      '<div class="form-row"><label>' + esc(t("installer_url")) +
      '</label><div class="control"><input type="text" id="staticInstallerUrl"></div></div>' +
      '<div class="form-row"><label>' + esc(t("release_notes")) +
      '</label><div class="control"><textarea id="staticNotes" style="min-height:72px"></textarea></div></div>' +
      '<div class="form-row"><label>' + esc(t("output_dir")) +
      '</label><div class="control inline"><input type="text" id="staticOutput" style="flex:1">' +
      '<button class="btn small" id="staticPickOutput">' + esc(t("browse")) +
      "</button></div></div>" +
      '<div class="hint-text" id="staticStatus" style="white-space:pre-wrap"></div>' +
      '<div class="actions"><button class="btn" id="staticOpenOutput" disabled>' +
      esc(t("open_output_folder")) + '</button><button class="btn" data-act="cancel">' +
      esc(t("cancel")) + '</button><button class="btn primary" data-act="generate">' +
      esc(t("generate")) + "</button></div></div></div>";
    let outputDir = "";
    $("#staticPickInstaller", root).addEventListener("click", async () => {
      try {
        const picked = await call("choose_files", { kind: "installer" });
        const file = (picked.files || [])[0];
        if (!file) return;
        $("#staticInstaller", root).value = file.path;
        const versionInput = $("#staticVersion", root);
        const match = /(\d+\.\d+\.\d+)/.exec(file.name);
        if (match && (!versionInput.value || versionInput.value === App.state.version)) {
          versionInput.value = match[1];
        }
      } catch (err) { fail(err); }
    });
    $("#staticPickOutput", root).addEventListener("click", async () => {
      try {
        const picked = await call("choose_files", { kind: "directory" });
        const dir = (picked.files || [])[0];
        if (dir) $("#staticOutput", root).value = dir.path;
      } catch (err) { fail(err); }
    });
    $('[data-act="cancel"]', root).addEventListener("click", () => { root.innerHTML = ""; });
    $('[data-act="generate"]', root).addEventListener("click", async () => {
      try {
        const data = await call("static_publish", {
          installer: $("#staticInstaller", root).value,
          version: $("#staticVersion", root).value,
          base_url: $("#staticBase", root).value,
          installer_url: $("#staticInstallerUrl", root).value,
          notes: $("#staticNotes", root).value,
          output_dir: $("#staticOutput", root).value,
        });
        outputDir = data.output_dir || "";
        const m = data.manifest || {};
        $("#staticStatus", root).textContent =
          (data.path || "") + "\n" + t("size") + " " + (m.size || "") +
          "\nSHA256 " + (m.sha256 || "") + "\n" + (m.url || "") +
          "\n" + t("static_upload_order");
        $("#staticOpenOutput", root).disabled = !outputDir;
      } catch (err) {
        $("#staticStatus", root).textContent = String(err.message || err);
      }
    });
    $("#staticOpenOutput", root).addEventListener("click", async () => {
      try { await call("open_external", { target: outputDir }); }
      catch (err) { fail(err); }
    });
  }

  /* ---------- onboarding ----------
     首启独立流程：先选导入成绩或手动录入，AI 配置是可选步骤；
     首启期间隐藏常规导航与顶栏重复入口（body.si-onboarding +
     原生外壳同步隐藏底栏/胶囊）。完成任一选择后不再出现。 */
  function finishOnboarding(page) {
    try { localStorage.setItem("si_onboarding_done", "1"); } catch (e) { /* noop */ }
    go(page || "import");
  }
  function onboardingHtml() {
    const head = '<div class="onboarding"><div class="hero">' +
      esc(t("app_name")) + "</div>" +
      '<div class="form-row" style="margin-top:18px"><label>' +
      esc(t("language")) +
      '</label><div class="control"><select id="onboardingLanguage">' +
      '<option value="zh"' + (lang() === "zh" ? " selected" : "") + ">中文</option>" +
      '<option value="en"' + (lang() === "en" ? " selected" : "") + ">English</option>" +
      "</select></div></div>";
    if (App.onboardingStep === 2) {
      return head +
        '<div class="card"><div class="section-head">' +
        esc(L("配置 AI（可选）", "Set up AI (optional)")) + "</div>" +
        '<div class="hint-text" style="margin-bottom:12px">' +
        esc(L("AI 用于拍照/粘贴识别成绩和生成报告。不配置也能用表格导入和手动录入，之后可在设置里补。",
              "AI is for photo/paste recognition and reports. You can skip it and use spreadsheet import or manual entry; set it up later in Settings.")) +
        "</div>" + aiFormHtml(true) +
        '<div class="btn-row" style="margin-top:14px">' +
        '<button class="btn primary" id="onboardingSaveImport">' +
        esc(t("save_and_import")) + "</button>" +
        '<button class="btn" id="onboardingSkipAi">' +
        esc(L("暂不配置，去导入", "Skip for now")) + "</button>" +
        "</div></div></div>";
    }
    return head +
      '<div style="margin-top:22px">' +
      '<button class="si-onboard-choice" id="onboardingImport">' +
      '<div class="t">' + esc(L("导入成绩", "Import scores")) + "</div>" +
      '<div class="d">' + esc(L("表格文件可直接导入；拍照或粘贴识别需要先配置 AI（可选）。",
        "Spreadsheet files import directly; photo/paste recognition needs optional AI setup.")) +
      "</div></button>" +
      '<button class="si-onboard-choice" id="onboardingManual">' +
      '<div class="t">' + esc(t("manual_entry")) + "</div>" +
      '<div class="d">' + esc(L("逐科填分数和排名，不需要 AI。",
        "Enter scores and ranks subject by subject. No AI needed.")) +
      "</div></button>" +
      '<button class="si-onboard-choice" id="onboardingOverview">' +
      '<div class="t">' + esc(L("先看看示例数据", "Look at the sample data first")) + "</div>" +
      '<div class="d">' + esc(L("进入总览，示例数据可随时删除。",
        "Open the overview; sample data can be deleted anytime.")) +
      "</div></button></div></div>";
  }
  function bindOnboarding(root) {
    document.body.classList.add("si-onboarding");
    const langSel = $("#onboardingLanguage", root);
    if (langSel) langSel.addEventListener("change", async (ev) => {
      try {
        const data = await call("set_language", { lang: ev.target.value });
        App.state = data.state;
        App.forms = {};
        render();
      } catch (err) { fail(err); }
    });
    const imp = $("#onboardingImport", root);
    if (imp) imp.addEventListener("click", () => {
      App.onboardingStep = 2;
      render();
    });
    const manual = $("#onboardingManual", root);
    if (manual) manual.addEventListener("click", () => {
      finishOnboarding("import");
      setTimeout(() => { const b = $("#openManual"); if (b) b.click(); }, 60);
    });
    const overview = $("#onboardingOverview", root);
    if (overview) overview.addEventListener("click", () => finishOnboarding("overview"));
    if (App.onboardingStep === 2) {
      bindAiForm(root);
      $("#onboardingSaveImport", root).addEventListener("click", async () => {
        try {
          const data = await call("save_ai_settings", readAiForm(root));
          App.state = data.state;
          App.forms = {};
          toast(t("saved"));
          finishOnboarding("import");
        } catch (err) { fail(err); }
      });
      $("#onboardingSkipAi", root).addEventListener("click", () => finishOnboarding("import"));
    }
  }

  /* ---------- render + boot ---------- */
  function renderPage() {
    const root = $("#content");
    if (!App.state) return;
    if (App.onboarding) {
      root.innerHTML = onboardingHtml();
      preserveForms(root);
      bindOnboarding(root);
      return;
    }
    const builders = {
      overview: [overviewHtml, bindOverview],
      import: [importHtml, bindImport],
      charts: [chartsHtml, bindCharts],
      analysis: [analysisHtml, bindAnalysis],
      papers: [papersHtml, bindPapers],
      reports: [reportsHtml, bindReports],
      plan: [planHtml, bindPlan],
      settings: [settingsHtml, bindSettings],
    };
    const [build, bind] = builders[App.page] || builders.overview;
    root.innerHTML = build();
    preserveForms(root);
    bind(root);
    $all("[data-go]", root).forEach(btn =>
      btn.addEventListener("click", () => {
        if (btn.dataset.importCatLink) App.importCat = btn.dataset.importCatLink;
        go(btn.dataset.go);
      }));
  }
  function render() {
    if (!App.state) return;
    renderChrome();
    renderPage();
    if (window.LiquidGlass) {
      // Re-attach refraction filters to any glass that lost them in a
      // re-render (sidebar/toolbar persist, so this is normally a no-op).
      window.LiquidGlass.init(document);
      // Regular Liquid Glass (HIG Materials): sidebar + toolbar clusters
      // are the functional layer. Adaptivity off: fills are tuned to the
      // regular variant and must not flip. Selection is a plain pill.
      const sidebar = $("#sidebar");
      if (sidebar) window.LiquidGlass.attach(sidebar, { scale: 22, rim: 26, chroma: false, adapt: false });
      $all(".toolbar-cluster").forEach(el =>
        window.LiquidGlass.attach(el, { scale: 26, rim: 24, chroma: false, adapt: false }));
    }
  }

  function bootError(message) {
    const boot = $("#boot");
    boot.classList.remove("hide");
    $("#bootSub").innerHTML = esc(message) +
      '<br><br>' + esc("可设置环境变量 SCORE_INSIGHT_NATIVE_UI=1 回退旧界面。");
  }
  function start() {
    setupNav();
    if (window.__MOCK_BRIDGE__) {
      // Local screenshot harness only; never present inside the app.
      App.bridge = window.__MOCK_BRIDGE__;
      if (App.bridge.event && App.bridge.event.connect) {
        App.bridge.event.connect(onEvent);
      }
      loadState().catch(err => bootError(String(err.message || err)));
      return;
    }
    if (typeof QWebChannel === "undefined" ||
        !window.qt || !window.qt.webChannelTransport) {
      bootError("QWebChannel 不可用，界面无法连接本地数据。");
      return;
    }
    new QWebChannel(window.qt.webChannelTransport, (channel) => {
      App.bridge = channel.objects.bridge;
      if (!App.bridge) {
        bootError("桥接对象 bridge 未注册。");
        return;
      }
      App.bridge.event.connect(onEvent);
      loadState().catch(err => bootError(String(err.message || err)));
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
