/* Equipment Investigation Workbench – frontend (no build step). All server text is inserted as text, never as HTML. */
(() => {
  "use strict";
  const API = (window.EIW_API_BASE || "").replace(/\/$/, "");
  const $ = (s, el = document) => el.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null) continue;
      if (k === "class") n.className = v; else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v);
    }
    for (const k of kids.flat()) if (k != null) n.append(k instanceof Node ? k : document.createTextNode(String(k)));
    return n;
  };
  const COLORS = { C: "#2a78d6", A: "#eb6834", B: "#1baf7a", base: "#b8b7b0" };

  // ---------------------------------------------------------------- i18n
  const T = {
    en: {
      skip: "Skip to the live demo", tagline: "Knowledge retrieval, equipment data and reproducible investigations",
      "nav.overview": "Overview", "nav.demo": "Live demo", "nav.case": "Case study", "nav.arch": "Architecture",
      "nav.eval": "Evaluation", "nav.improve": "Improvement", "nav.refs": "References",
      "overview.title": "Project overview",
      "overview.lead": "Two focused assistants and one human-led analysis, built to show the full lifecycle: data, retrieval, authorization, cost control, evaluation and improvement.",
      "f1.title": "Function 1 · Engineering Knowledge Assistant",
      "f1.body": "Answers four questions about plasma etching and chamber pressure control with citations to retrieved, authorised evidence (RAG). If the evidence is not enough, it says so.",
      "f2.title": "Function 2 · Equipment Data Assistant",
      "f2.body": "\"Provide operational data for Tool X over the past N days.\" Returns a validated data package computed by Python and SQL. It stops at trustworthy data and does not claim root causes.",
      "overview.synthetic": "All equipment data in this demo is generated. Public documents keep their original publishers and licences.",
      "demo.title": "Live demo", "demo.lead": "Pick a sandbox role, ask a question or click a suggestion. Roles demonstrate access control; they are not real accounts.",
      "demo.role": "Sandbox role", "demo.outlang": "Answer language", "lang.auto": "Auto (match question)", "demo.question": "Question",
      "demo.hint": "Up to 500 characters. English, 繁體中文 or mixed.", "demo.ask": "Ask", "demo.clear": "Clear",
      "demo.empty": "Responses appear here.", "demo.loading": "Working: checking access, retrieving evidence or querying data…",
      "case.title": "Analytics case study",
      "case.lead": "\"The customer reported a decline in productivity for Tool C over the past seven days.\" A parameterised notebook takes the Function 2 data package through six Given → Use → To steps. This is a human-led analysis, not a third assistant.",
      "arch.title": "System architecture", "arch.lead": "One FastAPI backend, two service modules, deterministic checks before any paid call.",
      "eval.title": "Evaluation results", "eval.lead": "Small, hand-labelled case set (36 cases) split into development and held-out cases. Counts are shown instead of percentages because the samples are small.",
      "improve.title": "Continuous improvement", "improve.lead": "Every change starts from an observed failure and is compared against the baseline on development cases only.",
      "refs.title": "References", "refs.lead": "Knowledge sources, versions and licences. Publicly accessible does not mean freely redistributable; see the manifest for decisions.",
      footer: "Portfolio demo. Not affiliated with any equipment vendor. Synthetic equipment data; not validated in a real fab.",
      "footer.static": "Recorded examples",
      role: { viewer: "Viewer: general knowledge only.", engineer: "Engineer: general + restricted (synthetic) knowledge.", analyst: "Analyst: general knowledge + equipment data + CSV export." },
      backendDown: "Live backend unavailable. You can still browse the project and the recorded examples below (clearly marked).",
      mockOn: "Model provider: offline MOCK. Knowledge answers are extractive placeholders; retrieval, access control and validation are real.",
      answer: "Answer", evidence: "References", limitations: "Limitations", image: "Relevant image",
      helpful: "Helpful", notHelpful: "Not helpful", thanks: "Thanks, feedback recorded.", feedbackQ: "Was this useful?",
      quota: (q) => `Requests left this session today: ${q.session_requests_remaining} · Demo model budget left today: $${q.global_daily_remaining_usd.toFixed(3)}`,
      download: "Download analysis-ready CSV", dataSource: "Data source", snapshot: "Snapshot", window: "Window", baseline: "Baseline",
      kpiSummary: "KPI summary", historical: "Historical comparison", chambers: "Chamber comparison", fleet: "Comparable tools",
      states: "Equipment state distribution (share of chamber-hours)", recipes: "Recipe distribution", sensor: "Pressure deviation by chamber-day",
      events: "Equipment events in window", dq: "Data quality and availability", trend: "Daily output (wafers/day)",
      related: "Related knowledge questions", diagNote: "Diagnostic data supports investigation; it does not establish a root cause.",
      recorded: "Recorded example", recordedNote: (r, p) => `Recorded on ${r} with the ${p === "mock" ? "offline mock" : p} provider. Not a live response.`,
      suggested: "Suggested questions", requestId: "Request ID",
      kpi: { output_per_day: "Output", throughput_wph: "Throughput", productive_share: "Productive share", avg_process_min: "Avg process time",
             productive_h_per_day: "Productive h/day", standby_h_per_day: "Standby h/day", no_material_h_per_day: "No-material h/day",
             unscheduled_down_h_per_day: "Unscheduled down h/day", scheduled_down_h_per_day: "Scheduled down h/day" },
      units: { output_per_day: "wafers/day", throughput_wph: "wafers per productive chamber-hour", productive_share: "of known time", avg_process_min: "min/wafer" },
      vsBaseline: "vs baseline", col: { kpi: "KPI", window: "Window", baseline: "Baseline", change: "Change", chamber: "Chamber", tool: "Tool",
        output: "Output", recipe: "Recipe", nominal: "Nominal min", shareW: "Share (window)", shareB: "Share (baseline)", state: "State" },
    },
    "zh-Hant": {
      skip: "跳到線上示範", tagline: "知識檢索、設備數據與可重現的調查分析",
      "nav.overview": "專案概覽", "nav.demo": "線上示範", "nav.case": "分析案例", "nav.arch": "系統架構",
      "nav.eval": "評估結果", "nav.improve": "持續改善", "nav.refs": "參考資料",
      "overview.title": "專案概覽",
      "overview.lead": "兩個聚焦的助理功能，加上一份由人主導的分析，完整呈現資料、檢索、授權、成本控制、評估與改善的生命週期。",
      "f1.title": "功能一 · 工程知識助理",
      "f1.body": "回答電漿蝕刻與腔體壓力控制的四個核心問題，並引用經授權且實際檢索到的證據（RAG）。證據不足時會明確說明。",
      "f2.title": "功能二 · 設備數據助理",
      "f2.body": "「提供 Tool X 過去 N 天的營運數據」。回傳由 Python 與 SQL 計算並驗證的數據包；功能止於可信資料，不宣稱根本原因。",
      "overview.synthetic": "本示範中的所有設備數據皆為合成資料。公開文件保留原出版者與授權資訊。",
      "demo.title": "線上示範", "demo.lead": "選擇示範角色，輸入問題或點選建議問題。角色僅用於展示權限控管，並非真實帳號。",
      "demo.role": "示範角色", "demo.outlang": "回答語言", "lang.auto": "自動（依問題語言）", "demo.question": "問題",
      "demo.hint": "最多 500 字元，可使用英文、繁體中文或中英混合。", "demo.ask": "送出", "demo.clear": "清除",
      "demo.empty": "回答會顯示在這裡。", "demo.loading": "處理中：檢查權限、檢索證據或查詢數據…",
      "case.title": "分析案例",
      "case.lead": "「客戶反映 Tool C 過去七天生產力下降。」參數化 Notebook 以功能二的數據包為起點，依 Given → Use → To 六個步驟分析。這是由人主導的分析，不是第三個助理功能。",
      "arch.title": "系統架構", "arch.lead": "單一 FastAPI 後端、兩個服務模組；任何付費呼叫前先完成確定性檢查。",
      "eval.title": "評估結果", "eval.lead": "小規模人工標註題庫（36 題），分為開發集與保留集。樣本小，因此以次數呈現而非百分比。",
      "improve.title": "持續改善", "improve.lead": "每項改動都源自實際觀察到的錯誤，且只在開發集上與 Baseline 比較。",
      "refs.title": "參考資料", "refs.lead": "知識來源、版本與授權。可公開取得不代表可自由散布，決策請見來源清單。",
      footer: "作品集示範。與任何設備廠商無關。設備數據為合成資料，未在真實晶圓廠驗證。",
      "footer.static": "錄製範例",
      role: { viewer: "檢視者：僅一般知識。", engineer: "工程師：一般知識＋受限（合成）知識。", analyst: "分析師：一般知識＋設備數據＋CSV 匯出。" },
      backendDown: "線上後端目前無法使用。您仍可瀏覽專案內容與下方的錄製範例（已明確標示）。",
      mockOn: "模型供應：離線模擬（MOCK）。知識回答為擷取式占位內容；檢索、權限控管與驗證皆為實際執行。",
      answer: "回答", evidence: "參考來源", limitations: "限制", image: "相關圖片",
      helpful: "有幫助", notHelpful: "沒幫助", thanks: "感謝，已記錄回饋。", feedbackQ: "這個回答有用嗎？",
      quota: (q) => `本工作階段今日剩餘請求：${q.session_requests_remaining} · 示範模型今日剩餘額度：$${q.global_daily_remaining_usd.toFixed(3)}`,
      download: "下載分析用 CSV", dataSource: "資料來源", snapshot: "快照日期", window: "查詢期間", baseline: "比較基準",
      kpiSummary: "KPI 摘要", historical: "歷史比較", chambers: "腔體比較", fleet: "同型機台比較",
      states: "設備狀態分布（腔體小時占比）", recipes: "Recipe 分布", sensor: "各腔體每日壓力偏差",
      events: "期間內設備事件", dq: "資料品質與可用性", trend: "每日產出（片/日）",
      related: "相關知識問題", diagNote: "診斷用數據僅支援後續調查，不代表已確認根本原因。",
      recorded: "錄製範例", recordedNote: (r, p) => `於 ${r} 以${p === "mock" ? "離線模擬" : p}供應者錄製，並非即時回應。`,
      suggested: "建議問題", requestId: "請求編號",
      kpi: { output_per_day: "產出", throughput_wph: "產能（每生產小時）", productive_share: "生產時間占比", avg_process_min: "平均處理時間",
             productive_h_per_day: "生產小時/日", standby_h_per_day: "待機小時/日", no_material_h_per_day: "待料小時/日",
             unscheduled_down_h_per_day: "非計畫停機小時/日", scheduled_down_h_per_day: "計畫停機小時/日" },
      units: { output_per_day: "片/日", throughput_wph: "片／每生產腔體小時", productive_share: "占已知時間", avg_process_min: "分鐘/片" },
      vsBaseline: "相對基準", col: { kpi: "KPI", window: "查詢期間", baseline: "基準", change: "變化", chamber: "腔體", tool: "機台",
        output: "產出", recipe: "Recipe", nominal: "標準分鐘", shareW: "占比（期間）", shareB: "占比（基準）", state: "狀態" },
    },
  };
  let uiLang = localStorage.getItem("eiw-ui-lang") || ((navigator.language || "").startsWith("zh") ? "zh-Hant" : "en");
  let bannerKey = null;
  const t = (k) => T[uiLang][k] ?? T.en[k] ?? k;

  function applyI18n() {
    document.documentElement.lang = uiLang;
    document.querySelectorAll("[data-i18n]").forEach((n) => { const v = t(n.dataset.i18n); if (typeof v === "string") n.textContent = v; });
    $("#ui-lang").value = uiLang;
    $("#question").placeholder = uiLang === "en" ? "e.g. How is chamber pressure controlled?" : "例如：腔體壓力是如何控制的？";
    $("#role-desc").textContent = t("role")[$("#role").value];
    if (bannerKey) $("#status-banner").textContent = t(bannerKey);
    renderSuggestions(); renderSite();
  }

  // ---------------------------------------------------------------- state
  const state = { tokens: {}, live: false, health: null, meta: null, site: null, lastRequestId: null };

  async function api(path, opts = {}) {
    const res = await fetch(API + path, { ...opts, headers: { "Content-Type": "application/json", ...(opts.headers || {}) } });
    let body = null;
    try { body = await res.json(); } catch { body = null; }
    return { status: res.status, body };
  }
  async function token(role) {
    const cached = state.tokens[role];
    if (cached && cached.expires_at * 1000 > Date.now() + 60000) return cached.token;
    const { body } = await api("/api/session", { method: "POST", body: JSON.stringify({ role }) });
    state.tokens[role] = body;
    return body.token;
  }
  const authHeaders = async () => ({ Authorization: `Bearer ${await token($("#role").value)}` });

  // ---------------------------------------------------------------- formatting
  const fmt = (v, d = 1) => v == null ? "–" : Number(v).toLocaleString(uiLang === "en" ? "en-US" : "zh-TW", { maximumFractionDigits: d, minimumFractionDigits: d });
  const pct = (v, d = 1) => v == null ? "–" : `${v > 0 ? "+" : ""}${(v * 100).toFixed(d)}%`;
  const share = (v) => v == null ? "–" : `${(v * 100).toFixed(1)}%`;
  function table(headers, rows, caption) {
    return el("table", { class: "data" }, caption ? el("caption", { class: "visually-hidden", text: caption }) : null,
      el("thead", {}, el("tr", {}, headers.map((h) => el("th", { scope: "col", text: h })))),
      el("tbody", {}, rows.map((r) => el("tr", {}, r.map((c) => c instanceof Node ? el("td", {}, c) : el("td", { text: c }))))));
  }

  // ---------------------------------------------------------------- suggestions & quota
  function renderSuggestions() {
    const box = $("#suggestions"); box.replaceChildren(el("div", { class: "hint", text: t("suggested") }));
    const list = (state.meta && state.meta.suggested_questions[uiLang]) || (state.site && state.site.suggested_questions[uiLang]) || [];
    list.forEach((q) => box.append(el("button", { type: "button", text: q, onclick: () => { $("#question").value = q; submit(); } })));
    if (!state.live && state.site) {
      box.append(el("div", { class: "hint", text: t("recorded") }));
      state.site.examples.forEach((ex, i) => box.append(el("button", { type: "button", onclick: () => showRecorded(i) },
        el("span", { class: "tag static", text: t("recorded") }), " ", `[${ex.role}] ${ex.question}`)));
    }
  }
  async function refreshQuota() {
    if (!state.live) return;
    const { status, body } = await api("/api/quota", { headers: await authHeaders() });
    if (status === 200) $("#quota").textContent = t("quota")(body);
  }

  // ---------------------------------------------------------------- ask
  async function submit() {
    const q = $("#question").value.trim();
    const out = $("#response");
    if (!q) return;
    if (!state.live) { out.replaceChildren(el("div", { class: "banner warn", text: t("backendDown") })); return; }
    $("#ask").disabled = true; out.setAttribute("aria-busy", "true");
    out.replaceChildren(el("div", { class: "loading", text: t("demo.loading") }));
    try {
      const { body } = await api("/api/ask", { method: "POST", headers: await authHeaders(),
        body: JSON.stringify({ question: q, output_language: $("#out-lang").value }) });
      renderResponse(body || { code: "SERVICE_UNAVAILABLE", message: "No response" }, false);
    } catch (e) {
      out.replaceChildren(el("div", { class: "banner warn", text: t("backendDown") }));
    } finally {
      $("#ask").disabled = false; out.setAttribute("aria-busy", "false"); refreshQuota();
    }
  }

  function renderResponse(body, recorded, recordedAt, provider) {
    const out = $("#response");
    const head = el("div", { class: "row" }, el("span", { class: `code-pill ${body.code}`, text: body.code }),
      recorded ? el("span", { class: "tag static", text: t("recorded") }) : null,
      body.request_id && !recorded ? el("span", { class: "hint", text: `${t("requestId")}: ${body.request_id}` }) : null);
    const kids = [head];
    if (recorded) kids.push(el("div", { class: "banner info", text: t("recordedNote")(recordedAt, provider) }));
    if (body.answer) kids.push(...renderKnowledge(body));
    else if (body.data_package) kids.push(...renderData(body, recorded));
    else {
      kids.push(el("p", { text: body.message }), body.user_action ? el("p", { class: "hint", text: body.user_action }) : null);
      if (body.suggested_questions) kids.push(el("ul", {}, body.suggested_questions.map((s) => el("li", {}, el("a", { href: "#demo", text: s, onclick: (e) => { e.preventDefault(); $("#question").value = s; submit(); } })))));
      if (body.static_demo) kids.push(el("p", {}, el("a", { href: "static-demo.html", text: t("footer.static") })));
    }
    if (!recorded && body.request_id) kids.push(feedbackBox(body.request_id));
    out.replaceChildren(...kids.filter(Boolean));
    out.querySelectorAll("[data-plot]").forEach((n) => drawPlot(n));
  }

  function renderKnowledge(b) {
    const parts = [el("h3", { text: t("answer") }), el("div", { class: "answer", text: b.answer })];
    if (b.images && b.images.length) {
      const im = b.images[0];
      const img = el("img", { alt: im.caption, loading: "lazy" });
      if (im.url.startsWith("/api/")) {
        authHeaders().then((h) => fetch(API + im.url, { headers: h })).then((r) => r.ok ? r.blob() : null)
          .then((blob) => { if (blob) img.src = URL.createObjectURL(blob); });
      } else img.src = im.url;
      parts.push(el("h3", { text: t("image") }), el("figure", { class: "kb-image" }, img,
        el("figcaption", {}, im.caption, el("br"), `${im.attribution} · ${im.retrieval}`)));
    }
    parts.push(el("h3", { text: t("evidence") }), el("ol", { class: "refs" }, b.citations.map((c) => el("li", {},
      el("span", { class: "cite", text: `[${c.id}] ` }),
      c.url && c.url.startsWith("http") ? el("a", { href: c.url, target: "_blank", rel: "noopener", text: c.title }) : el("strong", { text: c.title }),
      ` · ${c.section}${c.page ? ` · p.${c.page}` : ""} · ${c.license}`,
      el("span", { class: "excerpt", text: c.excerpt })))));
    if (b.limitations && b.limitations.length) parts.push(el("h3", { text: t("limitations") }),
      el("ul", {}, b.limitations.map((l) => el("li", { text: l, class: /MOCK|模擬/.test(l) ? "tag mock" : null }))));
    if (b.usage) parts.push(el("p", { class: "hint", text: `${b.usage.provider} / ${b.usage.model} · in ${b.usage.input_tokens} · out ${b.usage.output_tokens} tokens · est. $${b.usage.estimated_cost_usd}` }));
    return parts;
  }

  function renderData(b, recorded) {
    const p = b.data_package, d = p.descriptive, K = t("kpi"), U = t("units"), C = t("col");
    const parts = [];
    if (b.message) parts.push(el("div", { class: "banner warn", text: b.message }));
    parts.push(el("p", {}, el("span", { class: "tag synthetic", text: "SYNTHETIC" }), " ",
      `${t("dataSource")}: ${p.data_source.dataset_version} · ${t("snapshot")}: ${p.data_source.snapshot_date} · ${t("window")}: ${p.window.start} – ${p.window.end}` +
      (p.baseline_window ? ` · ${t("baseline")}: ${p.baseline_window.start} – ${p.baseline_window.end}` : "")));
    // KPI summary (four KPIs only)
    const hist = d.historical_comparison.available ? Object.fromEntries(d.historical_comparison.rows.map((r) => [r.kpi, r])) : {};
    const kpiDefs = [["output_per_day", 1], ["throughput_wph", 2], ["productive_share", null], ["avg_process_min", 2]];
    parts.push(el("h3", { text: `Tool ${p.request.tool_id} · ${t("kpiSummary")}` }), el("div", { class: "kpis" }, kpiDefs.map(([k, dd]) => {
      const w = d.kpi_window[k], h = hist[k];
      return el("div", { class: "kpi" }, el("div", { class: "label", text: K[k] }),
        el("div", { class: "value", text: dd == null ? share(w) : fmt(w, dd) }), el("div", { class: "hint", text: U[k] }),
        h ? el("div", { class: "delta", text: `${pct(h.pct_change)} ${t("vsBaseline")}` }) : null);
    })));
    if (!recorded) parts.push(el("p", {}, el("button", { type: "button", class: "secondary", text: t("download"),
      onclick: () => downloadCsv(p.request.tool_id, p.request.lookback_days) })));
    // Trend chart
    const days = b.data_package.daily_trend;
    parts.push(el("h3", { text: t("trend") }), el("div", { class: "chart", "data-plot": "trend", "aria-label": t("trend"),
      "data-json": JSON.stringify({ days, window: p.window, tool: p.request.tool_id }) }));
    // historical comparison
    if (d.historical_comparison.available) parts.push(el("h3", { text: t("historical") }), table([C.kpi, C.window, C.baseline, C.change],
      d.historical_comparison.rows.map((r) => [K[r.kpi] || r.kpi, fmt(r.window, 3), fmt(r.baseline, 3), pct(r.pct_change)])));
    parts.push(el("h3", { text: t("chambers") }), table([C.chamber, `${C.output} (${C.window})`, `${K.output_per_day}`, K.throughput_wph, K.avg_process_min, K.productive_share],
      d.chamber_comparison.map((c) => [c.chamber_id, String(c.window.output_wafers), fmt(c.window.output_per_day), fmt(c.window.throughput_wph, 2), fmt(c.window.avg_process_min, 3), share(c.window.productive_share)])));
    parts.push(el("h3", { text: t("fleet") }), table([C.tool, `${K.output_per_day} (${C.window})`, `${K.output_per_day} (${C.baseline})`, C.change],
      d.comparable_tools.map((c) => [`Tool ${c.tool_id}${c.is_requested_tool ? " *" : ""}`, fmt(c.window.output_per_day), fmt(c.baseline && c.baseline.output_per_day), pct(c.output_per_day_change)])));
    // Diagnostic
    const dg = p.diagnostic;
    parts.push(el("div", { class: "banner info", text: t("diagNote") }));
    parts.push(el("div", { class: "charts2" },
      el("div", {}, el("h3", { text: t("recipes") }), el("div", { class: "chart", "data-plot": "recipes", "data-json": JSON.stringify(dg.recipe_distribution) })),
      el("div", {}, el("h3", { text: t("states") }), el("div", { class: "chart", "data-plot": "states", "data-json": JSON.stringify(dg.state_distribution) }))));
    parts.push(table([C.recipe, C.nominal, C.shareW, C.shareB], dg.recipe_distribution.map((r) => [r.recipe_id, fmt(r.nominal_process_min), share(r.share_window), share(r.share_baseline)])));
    const sensRows = dg.sensor_daily.filter((r) => r.day >= p.window.start);
    parts.push(el("details", {}, el("summary", { text: `${t("sensor")} (${sensRows.length})` }),
      table(["Chamber / day", "n", "mean dev (mTorr)", "sd (mTorr)", "valve %", "NULL", "invalid"],
        sensRows.map((r) => [`${r.chamber_id} ${r.day}`, String(r.n_valid), fmt(r.pressure_dev_mean, 3), fmt(r.pressure_dev_std, 3), fmt(r.valve_position_mean, 1), String(r.n_null), String(r.n_invalid)]))));
    parts.push(el("details", {}, el("summary", { text: `${t("events")} (${dg.events.length})` }),
      table(["Event", "Chamber", "Type", "Reason", "Start", "End"], dg.events.map((e) => [e.event_id, e.chamber_id, e.event_type, e.reason_code, e.start_ts, e.end_ts]))));
    const q = p.data_quality;
    parts.push(el("h3", { text: `${t("dq")}: ${q.status}` }),
      el("ul", {}, q.issues.map((i) => el("li", { text: `${i.type}${i.chamber_id ? " · " + i.chamber_id : ""}: ${i.detail}` }))),
      el("details", {}, el("summary", { text: t("limitations") }), el("ul", {}, q.limitations.map((l) => el("li", { text: l })))));
    if (b.related_knowledge) parts.push(el("h3", { text: t("related") }), el("ul", {}, b.related_knowledge.map((s) =>
      el("li", {}, el("a", { href: "#demo", text: s, onclick: (e) => { e.preventDefault(); $("#question").value = s; submit(); } })))));
    return parts;
  }

  function drawPlot(node) {
    if (!window.Plotly) { node.replaceWith(el("p", { class: "hint", text: "Chart library unavailable; see tables." })); return; }
    const data = JSON.parse(node.dataset.json);
    const layout = { margin: { l: 50, r: 10, t: 10, b: 40 }, paper_bgcolor: "#fcfcfb", plot_bgcolor: "#fcfcfb",
      font: { family: "Segoe UI, sans-serif", size: 12, color: "#52514e" }, xaxis: { gridcolor: "#e4e3df" },
      yaxis: { gridcolor: "#e4e3df", zeroline: false }, showlegend: false, hovermode: "x unified" };
    let traces = [];
    if (node.dataset.plot === "trend") {
      traces = [{ x: data.days.map((d) => d.day), y: data.days.map((d) => d.output_wafers), type: "scatter", mode: "lines+markers",
        line: { color: COLORS[data.tool] || COLORS.C, width: 2 }, marker: { size: 6 }, name: `Tool ${data.tool}`, hovertemplate: "%{y} wafers<extra></extra>" }];
      layout.shapes = [{ type: "rect", xref: "x", yref: "paper", x0: data.window.start, x1: data.window.end, y0: 0, y1: 1,
        fillcolor: "#e4e3df", opacity: 0.5, line: { width: 0 }, layer: "below" }];
      layout.yaxis.title = { text: "wafers/day" };
    } else if (node.dataset.plot === "recipes") {
      traces = [
        { x: data.map((r) => r.recipe_id), y: data.map((r) => r.share_baseline), type: "bar", name: t("baseline"), marker: { color: COLORS.base }, hovertemplate: "%{y:.1%}<extra>baseline</extra>" },
        { x: data.map((r) => r.recipe_id), y: data.map((r) => r.share_window), type: "bar", name: t("window"), marker: { color: COLORS.C }, hovertemplate: "%{y:.1%}<extra>window</extra>" }];
      layout.showlegend = true; layout.legend = { orientation: "h", y: 1.12 }; layout.yaxis.tickformat = ".0%"; layout.hovermode = "closest";
    } else if (node.dataset.plot === "states") {
      const st = Object.keys(data.window);
      traces = [
        { y: st, x: st.map((s) => data.baseline ? data.baseline[s] : null), type: "bar", orientation: "h", name: t("baseline"), marker: { color: COLORS.base }, hovertemplate: "%{x:.1%}<extra>baseline</extra>" },
        { y: st, x: st.map((s) => data.window[s]), type: "bar", orientation: "h", name: t("window"), marker: { color: COLORS.C }, hovertemplate: "%{x:.1%}<extra>window</extra>" }];
      layout.showlegend = true; layout.legend = { orientation: "h", y: 1.12 }; layout.xaxis.tickformat = ".0%"; layout.margin.l = 130; layout.hovermode = "closest";
    }
    Plotly.newPlot(node, traces, layout, { displayModeBar: false, responsive: true });
  }

  async function downloadCsv(tool, days) {
    const r = await fetch(`${API}/api/equipment/export.csv?tool_id=${encodeURIComponent(tool)}&days=${days}`, { headers: await authHeaders() });
    if (!r.ok) { const b = await r.json().catch(() => ({})); alert(b.message || r.status); return; }
    const url = URL.createObjectURL(await r.blob());
    const a = el("a", { href: url, download: `synthetic_tool_${tool}_${days}d_chamber_day.csv` }); document.body.append(a); a.click(); a.remove();
  }

  function feedbackBox(rid) {
    const box = el("div", { class: "feedback" }, `${t("feedbackQ")} `);
    const send = async (helpful) => {
      const category = helpful ? null : (prompt("Optional category: wrong_answer, missing_citation, wrong_citation, wrong_numbers, language, should_have_answered, should_have_refused, slow, other") || null);
      const { status } = await api("/api/feedback", { method: "POST", headers: await authHeaders(), body: JSON.stringify({ request_id: rid, helpful, category }) });
      box.replaceChildren(status === 200 ? t("thanks") : `Feedback not recorded (${status}).`);
    };
    box.append(el("button", { type: "button", class: "secondary", text: t("helpful"), onclick: () => send(true) }), " ",
      el("button", { type: "button", class: "secondary", text: t("notHelpful"), onclick: () => send(false) }));
    return box;
  }

  function showRecorded(i) {
    const ex = state.site.examples[i];
    $("#question").value = ex.question; $("#role").value = ex.role;
    renderResponse(ex.response, true, ex.recorded_at, ex.provider);
  }

  // ---------------------------------------------------------------- static site sections (from data/site.json)
  function renderSite() {
    const s = state.site; if (!s) return;
    $("#case-steps").replaceChildren(...s.case_study.steps.map((st) => el("li", {}, el("strong", { text: st.title }), el("br"), el("span", { class: "hint", text: st.given_use_to }))));
    $("#case-figs").replaceChildren(...s.case_study.figures.map((f) => el("figure", {}, el("img", { src: f.src, alt: f.alt, loading: "lazy" }), el("figcaption", { class: "hint", text: f.alt }))));
    $("#case-findings").replaceChildren(el("h3", { text: uiLang === "en" ? "Findings vs simulation ground truth" : "分析結果與模擬 Ground Truth 比較" }),
      table(["Hypothesis", "Verdict (analysis)", "Injected in simulation?"], s.case_study.verdicts.map((v) => [v.hypothesis, v.verdict, v.injected])),
      el("p", {}, el("a", { href: s.case_study.report_url, text: uiLang === "en" ? "One-page customer findings report" : "一頁式客戶調查報告" }), " · ",
        el("a", { href: s.case_study.notebook_url, text: "Notebook" })));
    $("#arch-facts").replaceChildren(table(["Component", "Choice", "Why"], s.architecture.map((a) => [a.component, a.choice, a.why])));
    const ev = $("#eval-tables"); ev.replaceChildren();
    ev.append(el("p", {}, el("span", { class: "tag mock", text: "Mock provider" }), " ", s.evaluation.note));
    ev.append(table(["Metric", ...s.evaluation.columns], s.evaluation.rows.map((r) => [r.metric, ...r.values])));
    $("#experiments").replaceChildren(table(["ID", "Problem", "Change", "Dev result (before → after)", "Decision"],
      s.experiments.map((x) => [x.id, x.problem, x.change, x.result, x.decision])));
    $("#refs").replaceChildren(table(["Source", "Publisher", "Version", "Licence / use"], s.references.map((r) => {
      const a = r.url && r.url.startsWith("http") ? el("a", { href: r.url, target: "_blank", rel: "noopener", text: r.title }) : el("span", { text: r.title });
      return [a, r.publisher, r.version, r.license];
    })));
  }

  // ---------------------------------------------------------------- boot
  async function boot() {
    $("#ui-lang").addEventListener("change", (e) => { uiLang = e.target.value; localStorage.setItem("eiw-ui-lang", uiLang); applyI18n(); refreshQuota(); });
    $("#role").addEventListener("change", () => { $("#role-desc").textContent = t("role")[$("#role").value]; refreshQuota(); });
    $("#ask").addEventListener("click", submit);
    $("#ask").disabled = true;   // enabled once the backend check has finished
    $("#clear").addEventListener("click", () => { $("#question").value = ""; $("#response").replaceChildren(el("div", { class: "empty", text: t("demo.empty") })); });
    $("#question").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(); });
    try { state.site = await (await fetch("data/site.json")).json(); } catch { state.site = null; }
    if (window.EIW_FORCE_STATIC) state.live = false;
    else try {
      const h = await api("/api/health");
      state.live = h.status === 200 && h.body && h.body.status === "ok";
      state.health = h.body;
      if (state.live) state.meta = (await api("/api/meta")).body;
    } catch { state.live = false; }
    const banner = $("#status-banner");
    if (!state.live) { banner.className = "banner warn"; bannerKey = "backendDown"; banner.hidden = false; }
    else if (state.health.provider_is_mock) { banner.className = "banner info"; bannerKey = "mockOn"; banner.hidden = false; }
    applyI18n();
    $("#ask").disabled = false;
    refreshQuota();
  }
  document.addEventListener("DOMContentLoaded", boot);
})();
