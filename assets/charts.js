/* Hand-written SVG charts for the ScoreInsight web UI.
   No chart library, no CDN.  Data shapes come from the bridge state
   (analysis result): exams[], scores[], subject_summary, subject_latest.
   Colours mirror desktop/charts_web.py (Apple system palette). */
(function () {
  "use strict";
  const PALETTE = ["#0088ff", "#34c759", "#ff8d28", "#ff2d55", "#cb30e0",
    "#6159f5", "#00c3d0", "#ff383c", "#00c8b3", "#8e8e93"];
  const INK = "#1d1d1f", SECONDARY = "#6e6e73", GRID = "rgba(60,60,67,0.12)";
  /* 手机版 UI 适配：窄屏时按手机宽度重新排图表几何（更窄的画布、
     更大的字），避免桌面 1120 宽的图缩到手机上被压成细条；
     高度只略高于桌面比例，一屏能并列看多个图表，不再一个图占一屏。
     数据与计算口径不变；宽屏保持电脑版原样。 */
  const NARROW = typeof window !== "undefined" && window.innerWidth < 640;
  /* v3.2.6：所有图表统一小卡片两列并排，折线图按半宽卡片重排几何：
     画布收窄、字号相对放大，标签抽样后在半宽内仍可读。 */
  const FS = NARROW ? 15 : 12;
  const CW = NARROW ? 340 : 1120;
  const chH = h => NARROW ? Math.round(h * 0.92) : h;

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function num(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  function fmt(v, digits) {
    const n = num(v);
    if (n == null) return "—";
    const d = digits == null ? 1 : digits;
    return n.toFixed(d).replace(/\.0+$/, "").replace(/(\.\d)0$/, "$1");
  }
  function shortName(name) {
    const s = String(name || "");
    const max = NARROW ? 4 : 7;
    return s.length > max ? s.slice(0, max) + "…" : s;
  }
  /* 横轴标签策略：按可用宽度抽样（首/末必显），并去掉所有标签的
     公共前缀（如「高二上」），剩下的部分更能区分各场考试；
     完整名称与数值在点按详情里。 */
  function axisLabels(labels, iw) {
    const list = (labels || []).map(v => String(v == null ? "" : v));
    if (!list.length) return [];
    let prefix = list[0];
    list.forEach(v => {
      let i = 0;
      while (i < prefix.length && i < v.length && prefix[i] === v[i]) i++;
      prefix = prefix.slice(0, i);
    });
    // 前缀只去掉整段的年级/学期部分，至少给每项留 2 个字
    if (list.some(v => v.length - prefix.length < 2)) prefix = "";
    const shown = list.map(v => shortName(prefix ? v.slice(prefix.length) : v));
    const slot = NARROW ? 92 : 96; // 一个标签约占的 SVG 单位
    const maxLabels = Math.max(2, Math.floor(iw / slot) + 1);
    if (list.length <= maxLabels) return shown.map((t, i) => ({ i, t }));
    const step = Math.ceil((list.length - 1) / (maxLabels - 1));
    const out = [];
    for (let i = 0; i < list.length; i += step) out.push({ i, t: shown[i] });
    if (out[out.length - 1].i !== list.length - 1) {
      // 末项必显；与倒数第二个太近时替换掉它，避免挤在一起
      if (list.length - 1 - out[out.length - 1].i < step / 2) out.pop();
      out.push({ i: list.length - 1, t: shown[list.length - 1] });
    }
    return out;
  }
  /* 点按数据点看完整名称与数值（SVG <title> 在触屏上不显示） */
  let tipBound = false;
  function bindChartTips() {
    if (tipBound || typeof document === "undefined") return;
    tipBound = true;
    document.addEventListener("click", ev => {
      const hit = ev.target.closest && ev.target.closest(".chart-hit");
      document.querySelectorAll(".si-chart-tip").forEach(el => el.remove());
      if (!hit) return;
      const tip = document.createElement("div");
      tip.className = "si-chart-tip";
      tip.textContent = hit.getAttribute("data-note") || "";
      tip.style.left = ev.clientX + "px";
      tip.style.top = ev.clientY + "px";
      document.body.appendChild(tip);
      setTimeout(() => tip.remove(), 2600);
    });
  }
  bindChartTips();

  /* Generic multi-series line chart.
     series: [{name, color, points:[{x:index,label,y,note}], dashed, markers}]
     opts: {height, yMin, yMax, invertY, yFormat, refLines:[{y,label,color}],
            xLabels:[...], area} */
  function lineChart(series, opts) {
    const o = Object.assign({ height: 360 }, opts || {});
    const W = CW, H = chH(o.height), L = NARROW ? 46 : 64, R = NARROW ? 12 : 24, T = NARROW ? 30 : 26, B = NARROW ? 42 : 44;
    const iw = W - L - R, ih = H - T - B;
    let values = [];
    series.forEach(s => s.points.forEach(p => { if (p.y != null) values.push(p.y); }));
    (o.refLines || []).forEach(r => values.push(r.y));
    if (!values.length) return emptyBox(o.emptyText);
    let lo = o.yMin != null ? o.yMin : Math.min.apply(null, values);
    let hi = o.yMax != null ? o.yMax : Math.max.apply(null, values);
    if (hi === lo) { hi += 1; lo -= 1; }
    if (o.yMin == null) lo -= (hi - lo) * 0.08;
    if (o.yMax == null) hi += (hi - lo) * 0.08;
    const n = Math.max.apply(null, series.map(s => s.points.length).concat([1]));
    const X = i => L + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
    const Y = v => o.invertY
      ? T + ((v - lo) / (hi - lo)) * ih
      : T + ih - ((v - lo) / (hi - lo)) * ih;
    const yFmt = o.yFormat || (v => fmt(v, 0));
    let out = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img">'];
    // Nice round tick steps (1/2/5 x 10^k) instead of raw quartiles.
    const rawStep = (hi - lo) / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep || 1)));
    const step = [1, 2, 5, 10].map(m => m * mag).find(v => v >= rawStep) || mag * 10;
    const tickLo = Math.ceil(lo / step) * step;
    for (let v = tickLo; v <= hi + step * 0.001; v += step) {
      const y = Y(v);
      out.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y +
        '" stroke="' + GRID + '"/>');
      out.push('<text x="' + (L - 8) + '" y="' + (y + 4) + '" text-anchor="end" ' +
        'font-size="' + FS + '" fill="' + SECONDARY + '">' + esc(yFmt(v)) + "</text>");
    }
    (o.refLines || []).forEach(r => {
      const y = Y(r.y);
      out.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y +
        '" stroke="' + (r.color || "#ff8d28") + '" stroke-dasharray="5 4"/>');
      if (r.label) out.push('<text x="' + (W - R) + '" y="' + (y - 5) +
        '" text-anchor="end" font-size="' + FS + '" fill="' + (r.color || "#ff8d28") + '">' +
        esc(r.label) + "</text>");
    });
    axisLabels(o.xLabels || [], iw).forEach(({ i, t }) => {
      const anchor = i === 0 ? "start" : (i === (o.xLabels || []).length - 1 ? "end" : "middle");
      const x = i === 0 ? Math.max(X(i) - 30, 2)
        : (i === (o.xLabels || []).length - 1 ? Math.min(X(i) + 30, W - 2) : X(i));
      out.push('<text x="' + x + '" y="' + (H - (NARROW ? 20 : 16)) + '" text-anchor="' + anchor + '" ' +
        'font-size="' + FS + '" fill="' + SECONDARY + '">' + esc(t) + "</text>");
    });
    series.forEach(s => {
      const pts = s.points.filter(p => p.y != null);
      if (s.area && pts.length > 1) {
        const path = pts.map((p, i) => (i ? "L" : "M") + X(p.x) + " " + Y(p.y)).join(" ");
        out.push('<path d="' + path + " L" + X(pts[pts.length - 1].x) + " " + (T + ih) +
          " L" + X(pts[0].x) + " " + (T + ih) + ' Z" fill="' + s.color + '" opacity="0.10"/>');
      }
      if (pts.length > 1) {
        out.push('<path d="' + pts.map((p, i) => (i ? "L" : "M") + X(p.x) + " " + Y(p.y)).join(" ") +
          '" fill="none" stroke="' + s.color + '" stroke-width="' + (s.width || (NARROW ? 3 : 2.5)) + '"' +
          (s.dashed ? ' stroke-dasharray="6 4"' : "") + ' stroke-linejoin="round" stroke-linecap="round"/>');
      }
      if (s.markers !== false) {
        pts.forEach(p => {
          out.push('<circle cx="' + X(p.x) + '" cy="' + Y(p.y) + '" r="' + (NARROW ? 4.5 : 4) + '" fill="#fff" stroke="' +
            s.color + '" stroke-width="2.5"><title>' + esc(p.note || "") + "</title></circle>");
          if (p.note) out.push('<circle class="chart-hit" data-note="' + esc(p.note) +
            '" cx="' + X(p.x) + '" cy="' + Y(p.y) + '" r="' + (NARROW ? 24 : 16) +
            '" fill="transparent"/>');
        });
      }
      if (s.labels) {
        const keep = new Set(axisLabels(pts.map(p => String(p.x)), iw).map(o2 => o2.i));
        pts.forEach((p, idx) => {
          if (pts.length > 6 && !keep.has(idx)) return;
          out.push('<text x="' + X(p.x) + '" y="' + (Y(p.y) - 10 - (p.labelDy || 0)) + '" text-anchor="middle" ' +
            'font-size="' + FS + '" font-weight="600" fill="' + INK + '">' + esc(p.label) + "</text>");
        });
      }
    });
    out.push("</svg>");
    return out.join("");
  }

  function emptyBox(text) {
    return '<div class="empty"><div class="body">' + esc(text || "暂无数据") + "</div></div>";
  }
  function panelTitle(text) {
    return '<div class="chart-title">' + esc(text) + "</div>";
  }
  /* 小卡片：标题 + 图表 + 图例都在卡内，两列并排 */
  function chartCard(title, body, legendItems) {
    return '<div class="chart-card">' + (title ? panelTitle(title) : "") +
      body + (legendItems && legendItems.length ? legend(legendItems) : "") + "</div>";
  }
  function legend(items) {
    return '<div class="legend">' + items.map(i =>
      '<span><span class="sw" style="background:' + i.color + '"></span>' +
      esc(i.name) + "</span>").join("") + "</div>";
  }

  function totalChart(result, t) {
    const exams = result.exams || [];
    // Default to score-rate so full-mark changes (900/500/600) do not
    // look like crashes; raw total + full mark live in the tooltip and
    // the full mark is annotated under each point label.
    const pts = exams.map((e, i) => {
      const rate = e.total_full ? num(e.total_score) / num(e.total_full) * 100 : null;
      return { x: i, y: rate,
        label: rate == null ? "" : fmt(rate) + "%",
        note: e.exam_name + " " + t.total + " " + fmt(e.total_score) + " / " +
          fmt(e.total_full, 0) + " · " + t.rate + " " + (rate == null ? "—" : fmt(rate) + "%") };
    });
    const fullNote = exams.map(e => fmt(e.total_full, 0)).filter(Boolean);
    const rankPanel = (key, countKey, title, color, dashed) => {
      const points = exams.map((e, i) => {
        const rank = e[key] == null ? null : num(e[key]);
        const count = e[countKey] == null ? null : num(e[countKey]);
        return { x: i, y: rank, label: rank == null ? "" : String(Math.round(rank)),
          note: e.exam_name + " " + title + " " + (rank == null ? "—" : Math.round(rank)) +
            (count ? " / " + Math.round(count) : "") };
      });
      const vals = points.map(p2 => p2.y).filter(v => v != null);
      if (!vals.length) return "";
      return chartCard(title, '<div class="chart-box">' + lineChart(
        [{ name: title, color, points, labels: true, dashed: !!dashed }],
        { height: 250, xLabels: exams.map(e => e.exam_name), invertY: true,
          yMin: Math.max(1, Math.min.apply(null, vals) - 2),
          yMax: Math.max.apply(null, vals) + 2,
          yFormat: v => String(Math.round(v)), emptyText: t.empty }) + "</div>",
        [{ name: title, color }]);
    };
    const gradePanel = rankPanel("grade_rank", "grade_count", t.gradeRank, PALETTE[3], false);
    const classPanel = rankPanel("class_rank", "class_count", t.classRank, PALETTE[2], true);
    return chartCard(t.rate + "（" + t.total + " / 满分）",
      '<div class="chart-box">' +
      lineChart([{ name: t.rate, color: PALETTE[0], points: pts, area: true, labels: true }],
        { height: 290, xLabels: exams.map((e, i) => NARROW ? String(e.exam_name) : String(e.exam_name).slice(0, 5) + "·满分" + (fullNote[i] || "—")),
          yMin: 0, yMax: 105, yFormat: v => fmt(v, 0) + "%",
          refLines: [{ y: 60, label: "60%", color: "#ff8d28" }], emptyText: t.empty }) +
      "</div>", [{ name: t.rate, color: PALETTE[0] }]) + gradePanel + classPanel;
  }

  function rankChart(result, t) {
    const exams = result.exams || [];
    const panel = (key, title, color) => {
      const points = exams.map((e, i) => ({ x: i, y: e[key] == null ? null : num(e[key]),
        label: e[key] == null ? "" : String(Math.round(num(e[key]))),
        note: e.exam_name + " " + title + " " + (e[key] == null ? "—" : Math.round(num(e[key]))) }));
      const vals = points.map(p2 => p2.y).filter(v => v != null);
      if (!vals.length) return "";
      return chartCard(title, '<div class="chart-box">' + lineChart(
        [{ name: title, color, points, labels: true }],
        { height: 260, xLabels: exams.map(e => e.exam_name), invertY: true,
          yMin: Math.max(1, Math.min.apply(null, vals) - 2),
          yMax: Math.max.apply(null, vals) + 2,
          yFormat: v => String(Math.round(v)), emptyText: t.empty }) + "</div>",
        [{ name: title, color }]);
    };
    const html = panel("grade_rank", t.gradeRank, PALETTE[0]) +
      panel("class_rank", t.classRank, PALETTE[2]);
    return html || emptyBox(t.empty);
  }

  function rateChart(result, t) {
    const exams = result.exams || [];
    const rates = exams.map((e, i) => ({
      x: i, y: e.total_full ? num(e.total_score) / num(e.total_full) * 100 : null,
      label: e.total_full ? fmt(num(e.total_score) / num(e.total_full) * 100) + "%" : "",
      note: e.exam_name + " " + (e.total_full ? fmt(num(e.total_score) / num(e.total_full) * 100) + "%" : "—"),
    }));
    // delta bars under the rate line
    const W = CW, H = chH(230), L = NARROW ? 46 : 64, R = NARROW ? 12 : 24, T = NARROW ? 30 : 24, B = NARROW ? 42 : 44;
    const iw = W - L - R, ih = H - T - B;
    const deltas = rates.map((p, i) => i === 0 || p.y == null || rates[i - 1].y == null
      ? null : p.y - rates[i - 1].y);
    const maxAbs = Math.max.apply(null, deltas.filter(v => v != null).map(Math.abs).concat([1]));
    const n = Math.max(exams.length, 1);
    const X = i => L + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
    const zeroY = T + ih / 2, scale = (ih / 2 - 14) / maxAbs;
    let bars = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img">'];
    bars.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + zeroY + '" y2="' + zeroY +
      '" stroke="' + GRID + '"/>');
    deltas.forEach((d, i) => {
      if (d == null) return;
      const h = Math.abs(d) * scale, y = d >= 0 ? zeroY - h : zeroY;
      bars.push('<rect x="' + (X(i) - (NARROW ? 13 : 16)) + '" y="' + y + '" width="' + (NARROW ? 26 : 32) + '" height="' + Math.max(h, 1) +
        '" rx="4" fill="' + (d >= 0 ? PALETTE[1] : "#ff383c") + '"><title>' +
        esc(exams[i].exam_name + " " + (d >= 0 ? "+" : "") + fmt(d) + "pp") + "</title></rect>");
      if (exams.length <= 8) bars.push('<text x="' + X(i) + '" y="' + (d >= 0 ? y - 6 : y + h + 16) +
        '" text-anchor="middle" font-size="' + FS + '" font-weight="600" fill="' + INK + '">' +
        (d >= 0 ? "+" : "") + fmt(d) + "</text>");
    });
    axisLabels(exams.map(e => e.exam_name), iw).forEach(({ i, t }) => {
      bars.push('<text x="' + X(i) + '" y="' + (H - (NARROW ? 20 : 16)) + '" text-anchor="middle" font-size="' + FS + '" fill="' +
        SECONDARY + '">' + esc(t) + "</text>");
    });
    bars.push("</svg>");
    return chartCard(t.rate, '<div class="chart-box">' + lineChart(
      [{ name: t.rate, color: PALETTE[0], points: rates, area: true, labels: true }],
      { height: 290, xLabels: exams.map(e => e.exam_name), yMin: 0, yMax: 105,
        yFormat: v => fmt(v, 0) + "%",
        refLines: [{ y: 60, label: "60%", color: "#ff8d28" }], emptyText: t.empty }) + "</div>",
      [{ name: t.rate, color: PALETTE[0] }]) +
      chartCard(t.delta, '<div class="chart-box">' + bars.join("") + "</div>",
      [{ name: t.delta, color: PALETTE[1] }]);
  }

  function subjectTrends(result, t, subjects) {
    const exams = result.exams || [];
    const scores = result.scores || [];
    const byExamSubject = {};
    scores.forEach(s => { byExamSubject[s.exam_id + "|" + s.subject] = s; });
    const blocks = subjects.map((subject, si) => {
      const pts = exams.map((e, i) => {
        const s = byExamSubject[e.exam_id + "|" + subject];
        const rate = s && s.full_score ? num(s.score) / num(s.full_score) * 100 : null;
        return { x: i, y: rate, label: rate == null ? "" : fmt(rate) + "%",
          note: e.exam_name + " " + subject + " " + (s ? fmt(s.score) + " / " + fmt(s.full_score, 0) : "—") };
      });
      if (!pts.some(p => p.y != null)) return "";
      // Subject rank trend under the score-rate line, when rank data exists.
      const rankPts = exams.map((e, i) => {
        const s = byExamSubject[e.exam_id + "|" + subject];
        const rank = s && s.subject_rank != null ? num(s.subject_rank) : null;
        return { x: i, y: rank, label: rank == null ? "" : String(Math.round(rank)),
          note: e.exam_name + " " + subject + " " + (t.rank || "排名") + " " +
            (rank == null ? "—" : Math.round(rank)) };
      });
      const rankValues = rankPts.map(p => p.y).filter(v => v != null);
      const color = PALETTE[si % PALETTE.length];
      const rateCard = chartCard(subject + " · " + t.rate,
        '<div class="chart-box">' +
        lineChart([{ name: subject, color, points: pts, area: true, labels: true }],
          { height: 260, xLabels: exams.map(e => e.exam_name), yMin: 0, yMax: 105,
            yFormat: v => fmt(v, 0) + "%", emptyText: t.empty }) + "</div>",
        [{ name: subject, color }]);
      const rankCard = rankValues.length
        ? chartCard(subject + " · " + (t.rank || "排名"),
            '<div class="chart-box">' + lineChart(
              [{ name: subject + " " + (t.rank || "排名"), color: PALETTE[9],
                 points: rankPts, labels: true, dashed: true }],
              { height: 260, xLabels: exams.map(e => e.exam_name), invertY: true,
                yMin: Math.max(1, Math.min.apply(null, rankValues) - 2),
                yMax: Math.max.apply(null, rankValues) + 2,
                yFormat: v => String(Math.round(v)), emptyText: t.empty }) + "</div>",
            [{ name: subject + " " + (t.rank || "排名"), color: PALETTE[9] }])
        : "";
      return rateCard + rankCard;
    }).filter(Boolean);
    return blocks.length ? blocks.join("") : emptyBox(t.empty);
  }

  function profileChart(result, t) {
    const summary = result.subject_summary || [];
    if (!summary.length) return emptyBox(t.empty);
    /* 每科一张小卡片两列并排：均值带 + 均值刻度，数值在卡内 */
    return summary.map((s, i) => {
      const mean = num(s.avg_rate);
      const std = num(s.volatility) || 0;
      const color = PALETTE[i % PALETTE.length];
      const W = CW, H = NARROW ? 122 : 150, L = 18, R = 18, T = 26;
      const iw = W - L - R;
      const X = v => L + (Math.max(0, Math.min(100, v)) / 100) * iw;
      let out = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img">'];
      [0, 50, 100].forEach(v => {
        out.push('<line x1="' + X(v) + '" x2="' + X(v) + '" y1="' + (T - 8) +
          '" y2="' + (H - 44) + '" stroke="' + GRID + '"/>');
        out.push('<text x="' + X(v) + '" y="' + (H - 16) + '" text-anchor="middle" font-size="' +
          FS + '" fill="' + SECONDARY + '">' + v + "%</text>");
      });
      out.push('<rect x="' + L + '" y="' + T + '" width="' + iw +
        '" height="18" rx="9" fill="rgba(120,120,128,0.14)"/>');
      if (mean != null) {
        const lo = Math.max(0, mean - std), hi = Math.min(100, mean + std);
        out.push('<rect class="chart-hit" data-note="' +
          esc(s.subject + " " + t.mean + " " + fmt(mean) + "% ± " + fmt(std) + "pp") +
          '" x="' + X(lo) + '" y="' + T + '" width="' + Math.max(X(hi) - X(lo), 3) +
          '" height="18" rx="9" fill="' + color + '" opacity="0.35"><title>' +
          esc(s.subject + " " + t.mean + " " + fmt(mean) + "% ± " + fmt(std) + "pp") +
          "</title></rect>");
        out.push('<rect x="' + (X(mean) - 2.5) + '" y="' + (T - 5) +
          '" width="5" height="28" rx="2.5" fill="' + color + '"/>');
        out.push('<text x="' + (W / 2) + '" y="' + (T + 50) + '" text-anchor="middle" font-size="' +
          FS + '" fill="' + SECONDARY + '">' +
          esc(t.mean + " " + fmt(mean) + "% · " + t.volatility + " " + fmt(std) + "pp") +
          "</text>");
      }
      out.push("</svg>");
      return chartCard(s.subject, '<div class="chart-box">' + out.join("") + "</div>",
        [{ name: s.subject, color }]);
    }).join("");
  }

  function radarChart(result, t, subjects, examId, mode) {
    const exams = result.exams || [];
    const scores = result.scores || [];
    if (!exams.length || !scores.length) return emptyBox(t.empty);
    const exam = exams.find(e => String(e.exam_id) === String(examId)) || exams[exams.length - 1];
    const order = {};
    (subjects || []).forEach((name, i) => { order[name] = i; });
    const clamp = (v) => v == null ? null : Math.max(0, Math.min(100, v));
    const val = (v) => (v == null || v === "" ? null : num(v));
    const rateOf = (row) => {
      if (!row) return null;
      if (mode === "rank") {
        // 样本内名次样本太少时不算排名（只有本人时恒为第1名/100%），
        // 与后端 MIN_COHORT_FOR_RANK 口径一致，防旧数据把平均顶成满格。
        const rank = val(row.subject_rank), count = val(row.subject_rank_count);
        if (row.subject_rank_source === "已导入样本" && !(count >= 10)) return null;
        const pct = val(row.subject_percentile);
        if (pct != null) return clamp(pct);
        if (rank != null && count) return clamp((1 - (rank - 1) / count) * 100);
        return null;
      }
      const rate = val(row.score_rate);
      if (rate != null) return clamp(rate);
      if (row.full_score && val(row.score) != null) {
        return clamp(val(row.score) / val(row.full_score) * 100);
      }
      return null;
    };
    const currentRows = scores.filter(row =>
      String(row.exam_id) === String(exam.exam_id) && rateOf(row) != null);
    currentRows.sort((a, b) =>
      (order[a.subject] == null ? 99 : order[a.subject]) -
      (order[b.subject] == null ? 99 : order[b.subject]));
    if (currentRows.length < 3) return emptyBox(t.empty);
    const examIndex = {};
    exams.forEach((e, i) => { examIndex[e.exam_id] = i; });
    const thisIndex = examIndex[exam.exam_id];
    const axes = currentRows.map(row => {
      const prior = scores.filter(other =>
        other.subject === row.subject &&
        examIndex[other.exam_id] != null && examIndex[other.exam_id] < thisIndex)
        .map(rateOf).filter(v => v != null);
      return {
        subject: row.subject,
        current: rateOf(row),
        usual: prior.length
          ? prior.reduce((sum, v) => sum + v, 0) / prior.length : null,
        priorCount: prior.length,
        rank: val(row.subject_rank), rankCount: val(row.subject_rank_count),
      };
    });
    const hasUsual = axes.filter(a => a.usual != null).length >= 3;
    const W = NARROW ? 430 : 560, H = NARROW ? 408 : 540,
      cx = W / 2, cy = NARROW ? 200 : 258, R = NARROW ? 138 : 168;
    const point = (i, value) => {
      const angle = -Math.PI / 2 + i * Math.PI * 2 / axes.length;
      const r = R * Math.max(0, Math.min(100, value)) / 100;
      return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
    };
    const polygon = (values) => values.map((v, i) => {
      const p = point(i, v);
      return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1);
    }).join(" ") + " Z";
    let out = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" ' +
      'style="max-width:560px;margin:0 auto">'];
    [100 / 6, 200 / 6, 50, 400 / 6, 500 / 6, 100].forEach(level => {
      out.push('<path d="' + polygon(axes.map(() => level)) +
        '" fill="none" stroke="' + GRID + '"/>');
    });
    axes.forEach((axis, i) => {
      const outer = point(i, 100);
      const label = point(i, NARROW ? 122 : 119);
      const anchor = Math.abs(label[0] - cx) < 24 ? "middle"
        : (label[0] > cx ? "start" : "end");
      out.push('<line x1="' + cx + '" y1="' + cy + '" x2="' + outer[0].toFixed(1) +
        '" y2="' + outer[1].toFixed(1) + '" stroke="' + GRID + '"/>');
      out.push('<text x="' + label[0].toFixed(1) + '" y="' + (label[1] + 5).toFixed(1) +
        '" text-anchor="' + anchor + '" font-size="' + (NARROW ? 21 : 16) + '" font-weight="600" fill="' +
        INK + '">' + esc(axis.subject) + "</text>");
    });
    if (hasUsual) {
      const present = axes.map((a, i) => ({ a, i })).filter(x => x.a.usual != null);
      if (present.length === axes.length) {
        out.push('<path d="' + polygon(axes.map(a => a.usual)) +
          '" fill="none" stroke="#ff8d28" stroke-width="' + (NARROW ? 4 : 2.5) + '" ' +
          'stroke-linejoin="round"/>');
      } else {
        for (let k = 0; k < axes.length; k++) {
          const a = axes[k], b = axes[(k + 1) % axes.length];
          if (a.usual == null || b.usual == null) continue;
          const p1 = point(k, a.usual), p2 = point((k + 1) % axes.length, b.usual);
          out.push('<line x1="' + p1[0].toFixed(1) + '" y1="' + p1[1].toFixed(1) +
            '" x2="' + p2[0].toFixed(1) + '" y2="' + p2[1].toFixed(1) +
            '" stroke="#ff8d28" stroke-width="' + (NARROW ? 4 : 2.5) + '" stroke-linecap="round"/>');
        }
      }
      present.forEach(({ a, i }) => {
        const p = point(i, a.usual);
        out.push('<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) +
          '" r="4.5" fill="#fff" stroke="#ff8d28" stroke-width="' + (NARROW ? 4 : 2.5) + '"><title>' +
          esc(a.subject + " " + t.usual + " " + fmt(a.usual) + "%" +
            (a.priorCount ? " (" + a.priorCount + ")" : "")) + "</title></circle>");
      });
    }
    out.push('<path d="' + polygon(axes.map(a => a.current)) +
      '" fill="none" stroke="#0088ff" stroke-width="' + (NARROW ? 4.5 : 3) + '" ' +
      'stroke-linejoin="round"/>');
    axes.forEach((axis, i) => {
      const p = point(i, axis.current);
      out.push('<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) +
        '" r="5.5" fill="#0088ff" stroke="#fff" stroke-width="2"><title>' +
        esc(axis.subject + " " + t.current + " " + fmt(axis.current) + "%" +
          (mode === "rank" && axis.rank != null
            ? " (" + fmt(axis.rank, 0) +
              (axis.rankCount ? "/" + fmt(axis.rankCount, 0) : "") + ")" : "") +
          (axis.usual == null ? "" :
            " · " + t.usual + " " + fmt(axis.usual) + "%")) + "</title></circle>");
    });
    out.push("</svg>");
    const items = [{ name: t.current, color: "#0088ff" }];
    if (hasUsual) items.push({ name: t.usual, color: "#ff8d28" });
    return '<div class="chart-box">' + out.join("") + "</div>" + legend(items);
  }

  function scalingChart(result, t) {
    const exams = result.exams || [];
    const scores = result.scores || [];
    const scaledSubjects = Array.from(new Set(
      scores.filter(s => s.raw_score != null && num(s.raw_score) !== num(s.score))
        .map(s => s.subject)));
    if (!scaledSubjects.length) return emptyBox(t.noScaling);
    const byExamSubject = {};
    scores.forEach(s => { byExamSubject[s.exam_id + "|" + s.subject] = s; });
    const activeIdx = exams.map((e, i) => i).filter(i =>
      scaledSubjects.some(subject => {
        const s = byExamSubject[exams[i].exam_id + "|" + subject];
        return s && s.raw_score != null && num(s.score) !== num(s.raw_score);
      }));
    const shownExams = activeIdx.length ? activeIdx.map(i => exams[i]) : exams;
    const series = scaledSubjects.map((subject, si) => ({
      name: subject + " " + t.gain,
      color: PALETTE[si % PALETTE.length],
      labels: si === 0,
      points: shownExams.map((e, i) => {
        const s = byExamSubject[e.exam_id + "|" + subject];
        const gain = s && s.raw_score != null ? num(s.score) - num(s.raw_score) : null;
        return { x: i, y: gain, label: gain == null || gain === 0 ? "" : (gain >= 0 ? "+" : "") + fmt(gain),
          note: e.exam_name + " " + subject + " " + (s
            ? fmt(s.raw_score) + " → " + fmt(s.score) : "—") };
      }),
    }));
    return chartCard(t.gain, '<div class="chart-box">' + lineChart(series, {
      height: 290, xLabels: shownExams.map(e => e.exam_name),
      refLines: [{ y: 0, label: "0", color: SECONDARY }],
      yFormat: v => fmt(v, 0), emptyText: t.noScaling,
    }) + "</div>", series.map(s => ({ name: s.name, color: s.color })));
  }

  window.ScoreCharts = {
    totalChart, rankChart, rateChart, subjectTrends, profileChart, radarChart, scalingChart,
    esc, fmt, num, PALETTE,
  };
})();
