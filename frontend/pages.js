import { E, L, badge, recorded, p, title, link, list, detail, section, flow, table, timeline, fmt, pct, delta, dl, figure, pressureFigure, repo, source } from "./ui.js";

const actions = (...items) => '<div class="actions">' + items.join("") + '</div>';
const card = (name, body, cta) => '<article class="panel open-card"><h3>' + E(name) + '</h3>' + p(body) + cta + '</article>';
const btn = (href, text, primary = false) => link(href, text, "button" + (primary ? " primary" : ""));
const panel = content => '<div class="panel stack">' + content + '</div>';

export function overview({ findings: a }, sample) {
  const { baseline_mean: baseline, window_mean: current } = a.step1;
  const hero = '<section aria-labelledby="overview-title" class="hero"><div><p class="eyebrow">' +
    E(L("Plasma etching · Chamber pressure control", "電漿蝕刻 · 腔體壓力控制")) +
    '</p><h1 id="overview-title">' + E(L("Investigate equipment performance with evidence.", "用證據調查設備效能。")) +
    '</h1><p class="lead">' + E(L("Find cited engineering explanations and retrieve the operating data you need to investigate a production change.",
      "查找有來源的工程解釋，取得調查產出變化所需的設備營運資料。")) + '</p>' +
    actions(btn("#demo", L("Try the Demo", "試用 Demo") + " →", true), btn("#case-study", L("Explore the Case Study", "閱讀分析案例"))) + '</div>' +
    '<div class="hero-chart"><p class="eyebrow">' + E(L("Tool C · Recorded case study", "Tool C · 錄製分析案例")) +
    '</p><h2>' + E(L("The productivity decline", "產出下降")) + '</h2><div class="hero-stat"><span>' +
    E(fmt(baseline, 0) + " → " + fmt(current, 0)) + '</span><small>' + E(L("wafers/day", "片／日")) + '</small></div>' +
    '<div class="muted">' + E(delta((current - baseline) / baseline) + L(" against the historical baseline", " 對歷史基準")) + '</div>' +
    (sample ? timeline(sample.daily, a.window.start, L("Daily output · synthetic data", "每日產出 · 合成資料"), true) : "") +
    '</div></section>';
  return hero + '<div class="meta-strip"><span><strong>' + E(L("Dataset", "資料集")) + '</strong> · ' +
    E(L("Synthetic equipment data", "合成設備資料")) + '</span><span><strong>' + E(L("Demo modes", "展示模式")) +
    '</strong> · ' + E(L("Prototype and Recorded", "原型與錄製")) + '</span>' + link(repo, L("View GitHub", "查看 GitHub") + " ↗") + '</div>' +
    '<h2 class="section-title">' + E(L("Two assistants for the investigation", "兩個協助調查的助理")) + '</h2><div class="split">' +
    card(L("Engineering Knowledge Assistant", "工程知識助理"), L("Ask about plasma etching or chamber pressure. Review the answer, supporting evidence and original references.",
      "詢問電漿蝕刻或腔壓控制問題，查看回答、佐證與原始來源。"), link("#demo", L("Open knowledge assistant", "開啟知識助理") + " →")) +
    card(L("Equipment Data Assistant", "設備資料助理"), L("Retrieve a synthetic operating-data package for Tool A, B or C. Compare history and download chamber-day data.",
      "取得 Tool A、B 或 C 的合成營運資料，比較歷史表現並下載腔體日資料。"), link("#equipment", L("Open equipment data assistant", "開啟設備資料助理") + " →")) + '</div>' +
    section(L("From customer report to recommendation", "從客戶回報到改善建議"), flow([
      [L("Customer reports a decline", "客戶回報產出下降"), L("Tool C, last seven days", "Tool C 最近七天")],
      [L("Retrieve operations data", "取得營運資料"), L("Output, states, recipes and sensor summaries", "產出、狀態、配方與感測器摘要")],
      [L("Investigate in parallel", "從兩條路徑調查"), L("Engineering knowledge + independent analytics", "工程知識＋獨立分析")],
      [L("Present findings", "提出發現"), L("Make recommendations and define follow-up checks", "排序建議並規劃驗證")]
    ]));
}

const steps = [
  ["Understand the problem","理解問題",["Fleet output and history","設備群產出與歷史"],["Descriptive and comparative statistics","描述與比較統計"],["Confirm the decline and affected tool","確認下降是否存在與影響範圍"],["A Tool C-specific decline to explain","待解釋的 Tool C 產出下降"]],
  ["Decompose the problem","拆解問題",["The decline, productive time, throughput and runs","下降幅度、生產時間、速率與批次"],["KPI decomposition and shift-share","KPI 分解與組成分析"],["Separate time, production mix and speed","拆分時間、配方組成與速度"],["Candidate factors to test","待檢驗的因素"]],
  ["Form and test hypotheses","建立並檢驗假設",["Candidate factors plus chamber, recipe, sensor and event data","候選因素與腔體、配方、感測器及事件資料"],["Comparative models, mix test and control charts","比較模型、組成檢定與管制圖"],["Assess each explanation and isolate chamber-level signals","評估各假設並辨別腔體訊號"],["Supported findings and unresolved causal claims","獲得支持的發現與待釐清的因果主張"]],
  ["Quantify operational impact","量化營運影響",["Estimated effects and supported contributors","估計效果與有證據的影響因素"],["Log-share allocation and one-factor scenarios","對數貢獻拆解與單因素情境"],["Estimate wafers/day affected and account for interactions","估計每日產出影響並考量交互作用"],["Impact estimates to prioritize","供排序使用的影響估計"]],
  ["Recommend next steps","提出下一步建議",["Impact estimates and evidence strength","影響估計與證據強度"],["Decision prioritization","比較並排序行動"],["Assign investigations to planning, operations, equipment and data owners","將調查分派給規劃、營運、設備與資料負責人"],["Prioritized actions to validate","待驗證的優先行動"]],
  ["Validate and monitor","驗證與持續追蹤",["Prioritized actions and future measurements","優先行動及後續量測"],["Fleet comparisons and ongoing signal monitoring","設備群比較與持續訊號監測"],["Verify change beyond ordinary variation","驗證變化是否超過日常波動"],["A follow-up measurement plan","後續量測計畫"]]
];

export function caseStudy(site, { findings: a }) {
  const { step1, decomposition: d, h3, h2_by_chamber: chamber, h4_first_signal: signal } = a;
  const metric = (val, label) => '<div class="kpi"><b>' + E(val) + '</b><small>' + E(label) + '</small></div>';
  const executive = badge(recorded()) + '<div class="kpis">' +
    metric(fmt(step1.baseline_mean, 0) + " → " + fmt(step1.window_mean, 0), L("Output · wafers/day","每日產出 · 片／日")) +
    metric(fmt(d.prod_h_base) + " → " + fmt(d.prod_h_win), L("Productive chamber-hours/day","每日生產腔體時數")) +
    metric(pct(h3["share_R-L_baseline"]) + " → " + pct(h3["share_R-L_window"]), L("Long recipe share of lots","長配方批次占比")) +
    metric(delta(chamber["C-CH2"].pct), L("C-CH2 same-recipe processing time","C-CH2 同配方處理時間")) + '</div>' +
    p(L("The customer reported a decline in productivity for Tool C over the past seven days and requested assistance with the investigation.",
      "客戶回報 Tool C 最近七天生產力下降，希望釐清原因。")) +
    dl([[L("Observation","查詢期"),a.window.start+" → "+a.window.end],
      [L("Baseline","基準期"),a.baseline_window.start+" → "+a.baseline_window.end]]) +
    p(L("C-CH2’s pressure deviation signalled on ", "C-CH2 壓力偏差首次出現訊號於 ") + signal["C-CH2"] +
      L(". The temporal association merits verification. Causality remains unresolved.", "。時間上的關聯值得確認，因果關係仍待驗證。")) +
    p(L("Comparable tool output changed ", "同類設備產出變化 ") + "A " + delta(step1.other_tools_change.A) + " · B " + delta(step1.other_tools_change.B) + ".") +
    p(L("The decomposition attributes about ", "產出下降分解顯示，約 ") +
      pct(a.allocation_wafers_per_day["Productive time per day"] / (step1.baseline_mean - step1.window_mean)) +
      L(" of the loss to reduced productive time and ", " 來自生產時間減少，") +
      pct(a.allocation_wafers_per_day["Recipe / chamber mix (minutes per wafer)"] / (step1.baseline_mean - step1.window_mean)) +
      L(" to recipe and chamber mix. This sizes the operational impact of each contributor.", " 來自配方與腔體組成變化。此分解量化各因素的營運影響。")) +
    actions(link("./case-study/report.html", L("Customer Findings Report", "客戶發現報告") + " ↗"), link("#equipment", L("Get the Tool C data package", "取得 Tool C 資料包") + " →"));
  const treeBranches = [
    [L("Less productive time?", "生產時間減少？"), L("More standby or downtime?", "待機或停機增加？")],
    [L("Slower processing?", "處理速度下降？"), L("Which chamber, and how much longer?", "哪個腔體？延長多少？")],
    [L("Different production mix?", "生產組成改變？"), L("More long-duration recipes?", "長時間配方增加？")],
    [L("Changed equipment conditions?", "設備狀況改變？"), L("Abnormal sensors? Association with process time?", "感測值異常？是否與處理時間相關？")]
  ];
  const recs = L(null, [
    "確認長配方占比上升是否來自計畫需求，據此校正產出預期。",
    "檢查物料配送及派工，釐清 Tool C 待料時間增加。",
    "由設備工程師檢查 C-CH2，與相同配方的其他腔體比較。",
    "先查感測校正和資料品質，再共同檢視壓力偏差及處理時間。",
    "補齊感測器與狀態紀錄缺口，再執行追蹤量測。"
  ]) ?? a.recommendations.map(r => r.owner + " · " + r.action);
  return title(L("Tool C productivity investigation", "Tool C 生產力調查"), L("An independent, analyst-led case study on synthetic data.", "分析師主導的獨立合成資料案例。"),
    L("Analytics case study", "分析案例")) +
    section(L("Customer problem and findings", "客戶問題與主要發現"), panel(executive)) +
    section(L("Recommendations and validation", "改善建議與驗證"), panel(list(recs, true) +
      '<h3>' + E(L("How to verify improvement", "如何確認改善")) + '</h3>' +
      p(L("Track daily output, productive share, material waits and same-recipe chamber speed. Compare the follow-up period against Tools A and B and monitor drift with control charts.",
        "追蹤每日產出、生產時間占比、待料及腔體同配方速度。以 Tool A、B 為同期對照，搭配管制圖觀察變化。")))) +
    section(L("How the analysis was done", "分析如何進行"), panel(
      '<h3>' + E(L("Data acquisition", "取得資料")) + '</h3>' +
      p(L("The assistant provides joined tables and descriptive statistics. The analyst uses the chamber-day CSV, historical data and comparable tools to test hypotheses. Findings inform recommendations to the customer.",
        "助理提供整合表格與描述統計。分析師使用腔體日 CSV、歷史基準及同期設備檢驗假設，並依據結果提出客戶建議。")) +
      '<h3>' + E(L("Problem tree", "問題樹")) + '</h3><div class="problem-tree"><strong>' + E(L("Tool C productivity decline", "Tool C 生產力下降")) +
      '</strong><ul>' + treeBranches.map(([name, child]) => '<li><strong>' + E(name) + '</strong>' + list([child]) + '</li>').join("") + '</ul></div>' +
      '<h3 id="methodology">' + E(L("Six-step analytics framework", "六步驟分析框架")) + '</h3><ol class="steps">' +
      steps.map(([name, zh, ...fields], index) => '<li>' + detail(L(name, zh), dl(fields.map((field, i) =>
        [L(...[["Given","給定"],["Use","方法"],["To","目的"],["Output","產出"]][i]), L(...field)])), index === 0) + '</li>').join("") + '</ol>')) +
    section(L("Technical details and reproducibility", "技術細節與重現方式"),
      detail(L("Methods, assumptions and limitations", "模型、假設與限制"),
        list([
          L("Step 1 uses HAC intervals to account for serial correlation. Its short window limits precision.", "第一步用 HAC 信賴區間處理時間序列相依性，短觀察期限制精確度。"),
          L("Step 3 uses fixed-effects difference-in-differences for same-recipe speed, chi-square for recipe mix, and EWMA for drift. Comparisons rely on a suitable baseline, enough support and plausible comparable trends.", "第三步用固定效果差異中的差異評估同配方速度、卡方檢定比較配方組成、EWMA 監測偏移。比較依賴適合的基準期、樣本支持及合理的對照趨勢。"),
          L("Scenario estimates vary one contributor at a time. Interactions limit additivity. The synthetic ground truth includes a shared driver for pressure and processing time.", "情境估計逐一改變因素，交互作用限制直接相加。合成真值中的壓力與處理時間有共同驅動因素。")
        ]) + table([L("Hypothesis","假設"),L("Evidence","證據"),L("Injected ground truth","注入真值")],
          site.case_study.verdicts.map(v => [v.hypothesis, v.verdict, v.injected])) +
          table([L("Allocated contributor","貢獻因素"),L("Wafers/day","片／日")],Object.entries(a.allocation_wafers_per_day).map(([key,val]) => [key,fmt(val)])) +
          table([L("One-factor scenario","單因素情境"),L("Estimated wafers/day restored","估計恢復片／日")],
            Object.entries(a.scenarios).map(([key,val]) => [key,fmt(val)]))) +
      detail(L("Notebook figures", "Notebook 圖表"), '<div class="split">' + site.case_study.figures.map(f =>
        figure("./" + f.src, f.alt, L("Executed Tool C notebook · synthetic data", "已執行的 Tool C Notebook · 合成資料"))).join("") + '</div>') +
      actions(link("./case-study/notebook.html", L("View Jupyter Notebook", "查看 Jupyter Notebook") + " ↗"),
        link("./case-study/report.html", L("Customer Findings Report", "客戶發現報告") + " ↗"),
        link("#methodology", L("Analysis methodology", "分析方法")), link("#dictionary", L("Data dictionary", "資料字典")),
        link(source("analytics/tool_productivity_investigation.ipynb"), L("GitHub source", "GitHub 原始碼") + " ↗")));
}

export function architecture() {
  return title(L("System architecture", "系統架構"), L("Repository implementation and its relationship to the static demo.", "說明 Repository 實作與靜態 Demo 的關係。")) +
    section(L("End-to-end workflow", "端到端流程"), panel(
      flow([[L("User → Frontend","使用者 → 前端"),L("Question, role and output language","問題、角色與輸出語言")],
        [L("FastAPI request processing","FastAPI 請求處理"),L("Validation, signed sandbox session, authorization, rate and budget checks, intent","驗證、沙盒簽章、權限、額度與意圖")]]) +
      '<div class="split"><div class="notice"><strong>' + E(L("Knowledge Service", "知識服務")) + '</strong>' +
      p(L("RAG → authorized evidence → offline mock generation","RAG → 授權證據 → 離線 Mock 生成")) + '</div><div class="notice"><strong>' +
      E(L("Data Service", "資料服務")) + '</strong>' + p(L("Fixed SQL → Python descriptive statistics → data package","固定 SQL → Python 描述統計 → 資料包")) + '</div></div>' +
      flow([[L("Response validation","回應驗證"),L("Citation IDs or data quality status","引用識別或資料品質狀態")],
        [L("Response + local logging","回應與本機日誌"),L("Response codes, latency and optional feedback","回應碼、延遲與選填回饋")]]) +
      p(L("The API, local RAG pipeline and SQL service are implemented in the repository. This preview uses a prototype adapter for knowledge and recorded data for equipment. Managed gateway and production deployment are pending.",
        "Repository 已有 API、本機 RAG 與 SQL 資料服務。此預覽以知識原型與錄製設備資料呈現。代管閘道及正式部署待驗證。")))) +
    section("RAG Pipeline", panel(flow([
      [L("Source documents and images","文件與圖片"),L("Public source manifest and reviewed captions","公開來源清單與人工審閱圖說")],
      [L("Parsing","解析"),L("PDF extraction and OCR repairs","PDF 抽取與 OCR 修正")],
      [L("Chunking + metadata","切段與中繼資料"),L("Preserve page, section, license and ACL","保留頁碼、段落、授權與 ACL")],
      [L("Embedding","嵌入"),L("Local multilingual MiniLM ONNX","本機多語 MiniLM ONNX")],
      [L("Vector index","向量索引"),L("Versioned NumPy cosine search","有版本的 NumPy 餘弦搜尋")],
      [L("Permission-aware retrieval","權限感知檢索"),L("Mask inaccessible chunks before scoring","計分前排除無權限片段")],
      [L("Context construction","建立脈絡"),L("Rank evidence and gate weak results","排序證據並擋下弱證據")],
      [L("LLM generation","LLM 生成"),L("Offline mock verified; real provider pending","離線 Mock 有紀錄；真實模型待驗證")],
      [L("Citation validation → answer","引用驗證 → 回答"),L("Check cited IDs against the provided evidence","比對引用 ID 與提供的證據")]
    ]))) +
    section(L("Data pipeline","資料流程"), panel(flow([
      L("Natural-language request","自然語言請求"), L("Parameter extraction","擷取參數"), L("Validation","驗證"),
      L("Fixed SQL query","固定 SQL 查詢"), L("Data integration","整合資料"), L("Python descriptive statistics","Python 描述統計"),
      L("Data quality checks","資料品質檢查"), L("Visualization and export","圖表及匯出")
    ]) + p(L("All equipment statistics are calculated with fixed SQL and Python. The recorded snapshots are produced by that service.",
      "設備數值由固定 SQL 與 Python 計算。本網站使用該服務產生的錄製快照。")))) +
    section(L("Governance","治理"), table([L("Control","機制"),L("Repository behavior","Repository 行為"),L("Public demo","公開 Demo")], [
      ["Function authorization", "Server-issued HMAC sandbox token → function permission", "Prototype role switch"],
      ["Document authorization", "ACL filter before scoring; authorized image endpoint", "Public role-play exercise"],
      ["Token limits", "Per-session allowance and input validation", "Simulated requests only"],
      ["Daily / monthly budget", "SQLite atomic reserve and settle; unknown usage stays charged", "No provider calls"],
      ["Error handling", "Structured response codes and fallback link", "Interactive prototype and recorded fallback"],
      ["Logging and feedback", "Local request metadata and feedback files", "Recorded test traffic; session feedback"]
    ]) + actions(link(source("docs/TECHNICAL_DESIGN.md"), L("Technical design","技術設計") + " ↗"),
      link(source("docs/SECURITY.md"), L("Security design","安全設計") + " ↗")));
}

export function evaluation(site) {
  const { evaluation: v } = site;
  return title(L("Evaluation","評估"), L("Read the denominators, definitions and limits behind the offline results.", "查看離線結果的分母、定義與限制。")) +
    section(L("Evaluation design","評估設計"), panel(p(L("Four core knowledge questions appear in multiple paraphrases. Development examples include English, Traditional Chinese and mixed inputs. A held-out split and deterministic regression tests serve different purposes.",
      "以多種問法測試四個知識問題。開發集含英文、繁體中文與混合輸入。保留集與確定性回歸測試各有用途。")) +
      p(L("Offline Mock Provider · mock-extractive-v1. Dev has 14 knowledge cases, held-out has 10. Each run has 6 equipment cases.",
      "離線 Mock Provider · mock-extractive-v1。開發集有 14 筆知識案例，保留集有 10 筆。各執行包含 6 筆設備案例。")))) +
    section(L("Knowledge retrieval and generation","知識檢索與生成"), badge(recorded()) +
      table([L("Metric","指標"), ...v.columns], v.rows.filter(r => r.metric.startsWith("Knowledge:")).map(row => [row.metric.replace("Knowledge: ",""), ...row.values])) +
      detail(L("Metric definitions and limitations","指標定義與限制"), list([
        L("Hit Rate@5: at least one qualifying evidence item in the first five results. Key-fact recall proxy: expected facts found among those results.","Hit Rate@5 是前五筆結果至少有一筆合格證據。關鍵事實召回代理指標衡量前五筆涵蓋的預期事實。"),
        L("Response code accuracy measures exact code match. Refusal counts whether the system declined. False rejection counts in-scope cases declined.","回應碼正確率衡量完全符合預期的回應碼；拒答統計是否拒絕，誤拒計算範圍內卻遭拒的案例。"),
        L("Citation precision and answer fact coverage are automated proxies for how citations qualify and how many expected facts appear in outputs. Related paraphrases are correlated.","引用精確率與回答事實涵蓋是自動代理指標，分別反映引用合格與回答涵蓋預期事實的程度。相似改寫案例互相關聯。")
      ]))) +
    section(L("Data accuracy","資料正確性"), table([L("Metric","指標"), ...v.columns], v.rows.filter(r => r.metric.startsWith("Data:")).map(row => [row.metric.replace("Data: ",""), ...row.values])) +
      p(L("Parameter exact match checks tool and days. Numeric match checks outputs against independent SQL. Deterministic service tests separately check export consistency and completeness flags.",
        "參數完全吻合檢查機台與天數。數值吻合對照獨立 SQL。服務回歸測試另外涵蓋匯出一致性及資料完整性旗標。"))) +
    section(L("Authorization","授權"), panel(list([
      L("Local tests cover role matrix, signature and expiry validation, and endpoint access without a valid token.","本機測試涵蓋角色矩陣、簽章、到期驗證及無有效權杖時的端點存取。"),
      L("Permissions are checked before retrieval scoring and image access. SQLite budget tests exercise concurrent reservations.","權限在檢索計分及圖片存取前檢查，SQLite 額度測試涵蓋並行保留。"),
      L("Scope: regression tests for the sandbox implementation. Enterprise security certification is outside this evaluation.","範圍為沙盒實作的回歸測試。此評估未包含企業安全認證。")
    ]) + actions(link(source("tests/test_security.py"), L("Security tests","安全測試") + " ↗"),
      link(source("tests/test_application.py"), L("Budget and application tests","額度與應用測試") + " ↗")))) +
    section(L("Cost and latency","成本與延遲"), panel(
      badge("Pending Real-provider Evaluation", true) +
      p(L("Track input/output tokens, cost per request, cost per correct answer, mean and P95 latency, and comparisons between real models.",
        "待評估輸入／輸出 token、每次請求成本、每次正確回答成本、平均值與 P95 延遲，以及真實模型之間的比較。")) +
      p(L("The monitoring page shows historical, local mock latency and estimated token counts.", "持續改善區展示本機 Mock 歷史延遲與估計 token。")) +
      actions(link(source("docs/EVALUATION_SPECIFICATION.md"),L("Evaluation specification","評估規格") + " ↗"),
        link(source("evaluation/results/release_v1_heldout.json"),L("Held-out artifact","保留集原始結果") + " ↗"),
        link("#improvement",L("Local monitoring","本機監測")))));
}

export function improvement(site) {
  return title(L("Continuous improvement","持續改善"), L("Use observed failures to change one variable at a time, then inspect the trade-offs.", "依實際失敗案例逐一調整變因，並檢查成果取捨。")) +
    section(L("Error analysis workflow","錯誤分析流程"), flow([
      L("Baseline","建立基準"),L("Evaluate","執行評估"),L("Identify failures","找出失敗案例"),L("Classify errors","分類錯誤"),
      L("Form a hypothesis","形成假設"),L("Controlled experiment","控制實驗"),L("Compare results","比較前後"),
      L("Adopt or reject","採用或否決"),L("Regression and monitoring","回歸與監測")
    ])) +
    section(L("Experiments and before / after","實驗及前後比較"), badge(recorded()) +
      site.experiments.filter(e => e.id.startsWith("EXP")).map((e, index) => detail(e.id + " · " +
        L(...[["PDF parsing repairs","PDF 解析修正"],["Smaller chunks","縮小切段"],["Evidence threshold","重設證據門檻"]][index]),
        dl([[L("Problem","問題"),e.problem],[L("Changed variable","變更變因"),e.change],
          [L("Results","前後成果"),e.result],[L("Decision","決定"),e.decision],
          [L("Limitation","限制"),L(...[
            ["Line-split words and some OCR noise remain.", "部分斷行與 OCR 雜訊仍在。"],
            ["Larger top-k with smaller chunks was not tested.", "未測試小片段搭配較大的 top-k。"],
            ["Lowering the floor admits weaker evidence and more model calls.", "降低門檻會納入較弱的證據並增加模型呼叫。"]
          ][index])]]), index === 0)).join("") +
      p(L("NOTE-001 corrected two expected data labels to PARTIAL_DATA after confirming the generator’s NULL readings.", "NOTE-001 確認生成資料有 NULL 感測值後，將兩筆預期標籤更正為 PARTIAL_DATA。")) +
      actions(link(source("docs/EXPERIMENT_LOG.md"),L("Experiment log","實驗紀錄") + " ↗"))) +
    section(L("Monitoring","監測"), panel(badge(recorded()) +
      p(L("Local test traffic · 41 requests · offline Mock Provider. Feedback was scripted to exercise the pipeline.",
        "本機測試流量 · 41 筆請求 · 離線 Mock Provider。回饋由測試腳本送出以檢查流程。")) +
      dl([[L("Input language","輸入語言"),"22 en · 19 zh-Hant"],
        [L("Intent","意圖"),"25 knowledge · 13 equipment · 3 pre-intent refusals"],
        [L("Response codes","回應碼"),"21 SUCCESS · 6 PARTIAL_DATA · 14 expected refusals / validation results"],
        [L("Latency","延遲"),"879.3 ms mean · 5914.4 ms P95"],
        [L("Estimated tokens","估計 token"),"28,778 input · 2,326 output"],
        [L("Mock cost","Mock 成本"),"$0.00"],
        [L("Scripted feedback","腳本回饋"),"13 helpful · 7 not helpful"]]) +
      p(L("The monitoring plan includes request volume, language, intent, response codes, error categories, latency, tokens, cost and feedback.",
        "監測項目涵蓋請求量、語言、意圖、回應碼、錯誤分類、延遲、token、成本和回饋。")) +
      actions(link(source("docs/MONITORING_REPORT.md"), L("Local monitoring report","本機監測報告") + " ↗"))));
}

export function references(site, evidence, dictionaryOpen) {
  const locators = ["Mechanism / Equipment", "Introduction / Plasma etcher / Applications", "PDF pp. 7–12 · Background / Detailed Description / Claims"];
  const knowledge = site.references.slice(0, 3);
  return title(L("References","參考資料"), L("Source provenance, table definitions and project limits.", "查閱來源、資料定義與專案限制。")) +
    section(L("Knowledge sources","知識來源"), '<ul class="ref-list">' + knowledge.map((s, i) =>
      '<li>' + link(s.url, s.title + " ↗") + dl([
        [L("Publisher","發布者"),s.publisher],[L("Document","文件"),(i < 2 ? "Encyclopedia article · " : "US patent · ") + s.version],
        [L("Relevant section","相關章節"),locators[i]],[L("License","授權"),s.license],[L("Limits","限制"),i < 2 ?
          L("General educational background.","一般教育背景。") : L("Example patented design; current industry practice may differ.","專利中的設計實例，現行業界做法可能不同。")]
      ]) + '</li>').join("") + '</ul>') +
    section(L("Image sources","圖片來源"), '<div class="split">' + panel(pressureFigure() +
      actions(link(source("knowledge/images/pressure_control_loop.svg"), L("Schematic source","示意圖原始檔") + " ↗"))) +
      panel(p(L("Original plots from the executed case-study notebook. Source data is synthetic.", "已執行分析 Notebook 的原創圖表，來源為合成資料。")) +
        actions(link("./case-study/notebook.html", L("Notebook image source","Notebook 圖表來源") + " ↗"),link(source("LICENSE"),"MIT ↗"))) + '</div>') +
    section(L("Synthetic dataset","合成資料集"), p(L("The seeded generator simulates 60 days of state, wafer runs, recipe mix, equipment events and pressure summaries for Tools A, B and C, with two chambers per tool. It injects controlled shifts and data gaps. Wafers do not cross midnight in the simulation.",
      "有種子的生成器模擬三台設備（Tool A、B、C）、每台兩個腔體、共 60 天的狀態、晶圓處理、配方組合、事件和壓力摘要。資料含預先設定的變化與缺口，並假設晶圓處理不跨午夜。")) +
      detail(L("Data dictionary and export definitions","資料字典與匯出欄位定義"), table(
        [L("Column","欄位"),L("Type","型別"),L("Unit","單位"),L("Definition","定義")], evidence.dictionary), dictionaryOpen) +
      actions(link(source("docs/DATA_SPECIFICATION.md"),L("Data generation methodology","資料生成方法") + " ↗"),
        link(source("backend/workbench/data/generator.py"),L("Generator source","生成器原始碼") + " ↗"))) +
    section(L("Project limitations","專案限制"), panel(list([
      L("Small public corpus confined to plasma etching and chamber pressure control.","公開語料量小，知識範圍為電漿蝕刻設備與腔壓控制。"),
      L("All operational data is synthetic. Real fabrication equipment validation is pending.","所有營運資料均為合成，仍待真實製程設備驗證。"),
      L("Public sandbox role switching is a prototype. The repository implements signed local sandbox tokens.","公開沙盒角色切換是原型，Repository 有本機沙盒簽章權杖。"),
      L("Recorded local runs used the mock provider. Real-provider evaluation and production deployment remain pending.","本機錄製使用 Mock Provider；真實模型評估與正式部署仍待完成。")
    ]) + actions(link(source("docs/REFERENCES.md"), L("Source manifest and license notes","來源清單與授權備註") + " ↗"))));
}
