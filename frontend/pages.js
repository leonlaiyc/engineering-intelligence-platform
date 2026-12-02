import { E, L, badge, recorded, p, title, link, list, detail, section, flow, table, timeline, fmt, delta, dl, etchingFigure, pressureFigure, repo, source } from "./ui.js";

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
      "遇到設備產出變化時，可以先查電漿蝕刻與腔壓控制的公開資料，再取得設備紀錄，找出值得追查的現象。")) + '</p>' +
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
      "可以詢問電漿蝕刻或腔壓控制的原理，並從回答附上的引用查閱原文。"), link("#demo", L("Open knowledge assistant", "開啟知識助理") + " →")) +
    card(L("Equipment Data Assistant", "設備資料助理"), L("Retrieve a synthetic operating-data package for Tool A, B or C. Compare history and download chamber-day data.",
      "選擇 Tool A、B 或 C，查看指定期間的合成資料，與歷史表現比較。也可下載按腔體和日期整理的 CSV。"), link("#equipment", L("Open equipment data assistant", "開啟設備資料助理") + " →")) + '</div>' +
    section(L("From customer report to recommendation", "從客戶回報到改善建議"), flow([
      [L("Customer reports a decline", "客戶回報產出下降"), L("Tool C, last seven days", "Tool C 最近七天")],
      [L("Retrieve operations data", "取得營運資料"), L("Output, states, recipes and sensor summaries", "產出、狀態、配方與感測器摘要")],
      [L("Investigate in parallel", "從兩條路徑調查"), L("Engineering knowledge + independent analytics", "工程知識＋獨立分析")],
      [L("Present findings", "提出發現"), L("Make recommendations and define follow-up checks", "排序建議並規劃驗證")]
    ]));
}

export function architecture() {
  return title(L("System architecture", "系統架構"), L("How the local API processes requests and what this static demo shows.", "本機 API 如何處理請求，以及靜態 Demo 如何展示兩個助理。")) +
    section(L("End-to-end workflow", "端到端流程"), panel(
      flow([[L("User → Frontend","使用者 → 前端"),L("Question, role and output language","問題、角色與輸出語言")],
        [L("Shared checks","共用檢查"),L("FastAPI validates input and signed session, checks authorization and request limits, then routes by intent.","FastAPI 驗證輸入與簽章權杖、檢查權限及請求額度，再依意圖分流。")]]) +
      '<div class="split"><div class="notice"><strong>' + E(L("Knowledge Service", "知識服務")) + '</strong>' +
      p(L("RAG → authorized evidence → offline mock generation","RAG → 授權證據 → 離線 Mock 生成")) + '</div><div class="notice"><strong>' +
      E(L("Data Service", "資料服務")) + '</strong>' + p(L("Fixed SQL → Python descriptive statistics → data package","固定 SQL → Python 描述統計 → 資料包")) + '</div></div>' +
      flow([[L("Response validation","回應驗證"),L("Citation IDs or data quality status","引用識別或資料品質狀態")],
        [L("Response + local logging","回應與本機日誌"),L("Response codes, latency and optional feedback","回應碼、延遲與選填回饋")]]) +
      p(L("The API, local RAG pipeline and SQL service are implemented in the repository. This preview uses a prototype adapter for knowledge and recorded data for equipment. Managed gateway and production deployment are pending.",
        "專案已實作本機 API、RAG 與 SQL 資料服務。靜態頁面的知識助理使用預先撰寫的回答，設備助理讀取預存資料包。代管閘道與正式部署仍待驗證。")))) +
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
      "服務用固定的 SQL 查詢取得設備資料，再用 Python 計算指標。後端離線時，仍能在這個 Demo 查看事先保存的查詢結果。")))) +
    section(L("Governance","治理"), table([L("Control","機制"),L("Repository behavior","Repository 行為"),L("Public demo","公開 Demo")], [
      [L("Function authorization","功能授權"), L("A server-issued HMAC token determines function access.","伺服器簽發 HMAC 權杖，並依角色開放對應功能。"), L("Prototype role switch","原型角色切換")],
      [L("Document authorization","文件授權"), L("Filter by ACL before scoring and check image access separately.","檢索計分前先依 ACL 篩選文件，讀取圖片時也會檢查權限。"), L("Public role-play exercise","以公開教材演練權限")],
      [L("Request limit","請求限制"), L("Local defaults: 20 per session and 50 per IP per day. Controls volume and abuse.","本機預設每個工作階段每日 20 次、每個 IP 每日 50 次，用來限制請求量與濫用。"), L("8 simulated daily requests per page session","每次開啟頁面模擬 8 次每日請求")],
      [L("Token limit","Token 限制"), L("Local default: 40,000 model tokens per session per day.","本機預設每個工作階段每日最多使用 40,000 個模型 Token。"), L("No model calls","無模型呼叫")],
      [L("Daily / monthly cost budget","每日／每月成本預算"), L("Local defaults: USD 0.50/day and USD 5.00/month across the service. SQLite reserves and settles atomically; unknown usage retains the reservation.","全站本機預設每日 USD 0.50、每月 USD 5.00。SQLite 原子化預留與結算。如果用量不明，保留原預留額度。"), L("No paid model cost","無付費模型成本")],
      [L("Error handling","錯誤處理"), L("Structured response codes and fallback link","回傳結構化代碼並提供替代入口"), L("Interactive prototype and saved fallback","可操作的原型與預存範例")],
      [L("Logging and feedback","日誌與回饋"), L("Local request metadata and feedback files","在本機保存請求中繼資料與回饋"), L("Saved test traffic and session feedback","預存測試流量與當次回饋")]
    ], L("Local controls and demo behavior","本機管控與 Demo 行為")) +
    p(L("These values are development defaults. Personal token limits are represented by sandbox sessions. Account policy and paid-provider budgets still need validation.",
      "表中的數字是開發預設值。個人 Token 限制目前以沙盒工作階段模擬，正式帳號政策及付費模型預算仍待驗證。")) +
    actions(link(source("docs/TECHNICAL_DESIGN.md"), L("Technical design","技術設計") + " ↗"))) +
    section(L("Hosted API and self-hosted comparison","代管 API 與自行部署比較"), table(
      [L("Dimension","比較面向"), L("Hosted API","代管 API"), L("Self-hosted","自行部署")], [
        [L("Cost basis","成本基礎"), L("Per-token charges and request volume","按 Token 單價及請求量估算"), L("GPU time, utilization and operations","估算 GPU 時數、使用率與維運成本")],
        [L("Validation","應量測項目"), L("Track cost per correct answer, P95 and provider limits","量測每次正確回答成本、P95 延遲及供應商限制"), L("Measure the same workload, including cold starts and capacity","用相同工作負載量測，也要計入冷啟動與容量限制")]
      ], L("Deployment comparison framework","部署方式比較框架")) +
      p(L("Real-provider and self-hosted measurements are pending.", "代管模型與自行部署的實測尚未進行。")));
}

const evaluationColumns = ["基準版（開發集）", "v1（開發集）", "v1（保留集）"];
const knowledgeMetrics = [
  "回應碼正確", "Hit Rate@5（範圍內）", "關鍵事實召回代理指標（平均）", "誤拒",
  "應拒答案例的拒答數", "拒答代碼正確", "引用精確率（自動代理指標）", "回答涵蓋事實（自動代理指標）"
];
const dataMetrics = ["回應碼正確", "設備與天數完全吻合", "產出與獨立 SQL 一致"];

export function evaluation(site) {
  const { evaluation: v } = site;
  const metrics = (category, labels, caption) => table([L("Metric","指標"), ...L(v.columns, evaluationColumns)],
    v.rows.filter(row => row.metric.startsWith(category + ":")).map((row, i) =>
      [L(row.metric.split(": ")[1], labels[i]), ...row.values]), caption);
  return title(L("Evaluation","評估"), L("Read the denominators, definitions and limits behind the offline results.", "查看離線結果的分母、定義與限制。")) +
    section(L("Evaluation design","評估設計"), panel(p(L("Four core knowledge questions appear in multiple paraphrases. Development examples include English, Traditional Chinese and mixed inputs. A held-out split and deterministic regression tests serve different purposes.",
      "我們把四個知識問題改寫成多種問法。開發集包含英文、繁體中文與混合輸入。保留集用來檢查未參與調整的題目，回歸測試則用已知的輸入與預期結果確認行為。")) +
      p(L("Offline Mock Provider · mock-extractive-v1. Dev has 14 knowledge cases, held-out has 10. Each run has 6 equipment cases.",
      "評估使用離線 Mock Provider（mock-extractive-v1）。開發集有 14 筆知識案例，保留集有 10 筆。每次評估另有 6 筆設備案例。")))) +
    section(L("Knowledge retrieval and generation","知識檢索與生成"), badge(recorded()) +
      p(L("Release v1 matched 13/14 dev response codes and 9/10 held-out codes. Hit Rate@5 counts in-scope cases with qualifying evidence among the first five retrieval results. Citation precision and fact coverage are automated proxies.",
        "v1 的回應碼與預期相符的案例，開發集為 13/14，保留集為 9/10。Hit Rate@5 只計算範圍內的題目，檢查前五筆檢索結果有沒有合格證據。引用精確率與事實涵蓋率是自動計算的代理指標。")) +
      metrics("Knowledge", knowledgeMetrics, L("Knowledge evaluation results","知識評估結果")) +
      detail(L("Metric definitions and limitations","指標定義與限制"), list([
        L("Hit Rate@5: at least one qualifying evidence item in the first five results. Key-fact recall proxy: expected facts found among those results.","Hit Rate@5 是前五筆結果至少有一筆合格證據。關鍵事實召回代理指標衡量前五筆涵蓋的預期事實。"),
        L("Response code accuracy measures exact code match. Refusal counts whether the system declined. False rejection counts in-scope cases declined.","回應碼正確率衡量完全符合預期的回應碼；拒答統計是否拒絕，誤拒計算範圍內卻遭拒的案例。"),
        L("Citation precision and answer fact coverage are automated proxies for how citations qualify and how many expected facts appear in outputs. Related paraphrases are correlated.","引用精確率與回答事實涵蓋是自動代理指標，分別反映引用合格與回答涵蓋預期事實的程度。相似改寫案例互相關聯。")
      ]))) +
    section(L("Data accuracy","資料正確性"), metrics("Data", dataMetrics, L("Equipment evaluation results","設備資料評估結果")) +
      p(L("Parameter exact match checks tool and days. Numeric match checks outputs against independent SQL. Deterministic service tests separately check export consistency and completeness flags.",
        "我們核對助理解析出的機台與天數，再用另一組 SQL 查詢核對產出數字。回歸測試也會比對 CSV 與畫面資料，並檢查服務是否標示缺漏。"))) +
    section(L("Authorization","授權"), panel(list([
      L("Local tests cover role matrix, signature and expiry validation, and endpoint access without a valid token.","本機測試涵蓋角色矩陣、簽章、到期驗證及無有效權杖時的端點存取。"),
      L("Permissions are checked before retrieval scoring and image access. SQLite budget tests exercise concurrent reservations.","系統在計算檢索分數及提供圖片前會先檢查權限。多筆請求同時進來時，測試會確認 SQLite 的總預留金額是否仍在預算內。"),
      L("Scope: regression tests for the sandbox implementation. Enterprise security certification is outside this evaluation.","範圍為沙盒實作的回歸測試。此評估未包含企業安全認證。")
    ]) + actions(link(source("tests/test_security.py"), L("Security tests","安全測試") + " ↗"),
      link(source("tests/test_application.py"), L("Budget and application tests","額度與應用測試") + " ↗")))) +
    section(L("Cost and latency","成本與延遲"), panel(
      badge(L("Pending real-provider evaluation","真實模型評估待執行"), true) +
      p(L("Track input/output tokens, cost per request, cost per correct answer, mean and P95 latency, and comparisons between real models.",
        "接入真實模型後，會比較輸入與輸出的 Token 數、每次請求及每次正確回答的成本，以及平均延遲與 P95 延遲。")) +
      p(L("The monitoring page shows historical, local mock latency and estimated token counts.", "持續改善區展示本機 Mock 歷史延遲與估計 token。")) +
      actions(link(source("docs/EVALUATION_SPECIFICATION.md"),L("Evaluation specification","評估規格") + " ↗"),
        link(source("evaluation/results/release_v1_heldout.json"),L("Held-out artifact","保留集原始結果") + " ↗"),
        link("#improvement",L("Local monitoring","本機監測")))));
}

const experimentText = {
  "EXP-001": [
    "辨識專利 PDF 時，OCR 把 fi、fl 等連字讀成問號，例如 con?gured，還把首頁兩欄交錯合併。",
    "根據實際出錯的字建立連字修正表，並排除首頁與圖紙。",
    "修好 131 處，另有 2 處未修正。索引已排除難以閱讀的摘要。",
    "採用這項解析修正。"
  ],
  "EXP-002": [
    "開發集有 2/12 題範圍內的問題遭拒，都是中文（Q2、Q4）。假設是 160 字的英文片段超過模型可讀的 128 個 Token，導致部分內容未進入向量。",
    "把片段與重疊長度從 160／40 個英文單字改為 80／20。沿用同一模型、top-k 5 與 0.45 門檻。",
    "正確回應碼由 11/14 增至 12/14，誤拒由 2 次減為 1 次。關鍵事實召回代理指標從 0.93 降到 0.63，引用代理指標從 0.87 降到 0.64。",
    "維持原片段長度。前五筆檢索結果涵蓋的事實變少。"
  ],
  "EXP-003": [
    "相同的兩筆誤拒中，相關片段都排在前面，但跨語言餘弦分數（0.40、0.45）低於 0.45 的證據門檻。分數為顯示用的四捨五入值。",
    "將證據門檻從 0.45 調至 0.38。這是開發集所有範圍內案例都能通過的最高值。",
    "正確回應碼由 11/14 增至 13/14，誤拒由 2 次降至 0 次，2/2 筆該拒答的案例仍被拒絕。引用代理指標由 0.87 降至 0.81。",
    "採用新門檻，隨後執行一次保留集評估。9/10 筆回應碼正確，範圍內 0/8 筆遭誤拒。"
  ]
};

export function improvement(site) {
  return title(L("Continuous improvement","持續改善"), L("Use observed failures to change one variable at a time, then inspect the trade-offs.", "依實際失敗案例逐一調整變因，並檢查成果取捨。")) +
    section(L("Experiments and before / after","實驗及前後比較"), badge(recorded()) +
      site.experiments.filter(e => e.id.startsWith("EXP")).map((e, index) => detail(e.id + " · " +
        L(...[["PDF parsing repairs","PDF 解析修正"],["Smaller chunks","縮小切段"],["Evidence threshold","重設證據門檻"]][index]),
        dl([[L("Problem","問題"),L(e.problem, experimentText[e.id][0])],[L("Changed variable","調整項目"),L(e.change, experimentText[e.id][1])],
          [L("Results","前後成果"),L(e.result, experimentText[e.id][2])],[L("Decision","決定"),L(e.decision, experimentText[e.id][3])],
          [L("Limitation","限制"),L(...[
            ["Line-split words and some OCR noise remain.", "部分斷行與 OCR 雜訊仍在。"],
            ["Larger top-k with smaller chunks was not tested.", "未測試小片段搭配較大的 top-k。"],
            ["Lowering the floor admits weaker evidence and can add model calls.", "調低門檻後，一些原本因相似度不足而被拒絕的問題有機會取得回答。系統也可能納入相關性較低的資料。接入付費模型時，呼叫次數與成本都可能增加。"]
          ][index])]]), index === 0)).join("") +
      p(L("NOTE-001 corrected two expected data labels to PARTIAL_DATA after confirming the generator’s NULL readings.", "NOTE-001 確認生成資料有 NULL 感測值後，將兩筆預期標籤更正為 PARTIAL_DATA。")) +
      actions(link(source("docs/EXPERIMENT_LOG.md"),L("Experiment log","實驗紀錄") + " ↗"))) +
    section(L("Monitoring","監測"), panel(badge(recorded()) +
      p(L("Local test traffic · 41 requests · offline Mock Provider. Feedback was scripted to exercise the pipeline.",
        "這 41 筆本機請求使用離線 Mock Provider。測試腳本也會送出回饋，檢查系統能否收到並記錄。")) +
      dl([[L("Input language","輸入語言"),"22 en · 19 zh-Hant"],
        [L("Intent","意圖"),L("25 knowledge · 13 equipment · 3 pre-intent refusals","知識 25 筆、設備 13 筆、意圖分流前拒絕 3 筆")],
        [L("Response codes","回應碼"),L("21 SUCCESS · 6 PARTIAL_DATA · 14 expected refusals / validation results","SUCCESS 21 筆、PARTIAL_DATA 6 筆、符合預期的拒答或驗證結果 14 筆")],
        [L("Latency","延遲"),L("879.3 ms mean · 5914.4 ms P95","平均 879.3 ms、P95 5914.4 ms")],
        [L("Estimated tokens","估計 Token"),L("28,778 input · 2,326 output","輸入 28,778、輸出 2,326")],
        [L("Mock cost","Mock 成本"),"$0.00"],
        [L("Scripted feedback","腳本回饋"),L("13 helpful · 7 not helpful","有幫助 13 筆、沒有幫助 7 筆")]]) +
      p(L("The monitoring plan includes request volume, language, intent, response codes, error categories, latency, tokens, cost and feedback.",
        "監測項目涵蓋請求量、語言、意圖、回應碼、錯誤分類、延遲、token、成本和回饋。")) +
      actions(link(source("docs/MONITORING_REPORT.md"), L("Local monitoring report","本機監測報告") + " ↗")))) +
    section(L("Error analysis workflow","錯誤分析流程"), flow([
      L("Establish and evaluate a baseline","建立基準並評估"), L("Identify and classify failures","找出失敗案例並分類"),
      L("Test one hypothesis at a time","一次檢驗一個假設"), L("Compare results and decide","比較結果、決定是否採用"),
      L("Check regressions and monitor","做回歸測試並持續監測")
    ]));
}

const dictionaryZh = {
  data_classification: "固定為 SYNTHETIC，表示這是 Demo 用的合成資料。",
  tool_id: "設備識別碼（A、B、C）。",
  chamber_id: "腔體識別碼，格式為 <tool>-CH<n>。",
  day: "日期，以模擬工廠的當地時間計算。",
  period: "window 為查詢期間，baseline 為查詢期之前的比較期間。",
  output_wafers: "該腔體當日完成的晶圓片數。",
  productive_h: "腔體處於 PRODUCTIVE 的時數。",
  standby_h: "腔體處於 STANDBY 的時數，包含所有待機原因。",
  no_material_h: "原因為 NO_MATERIAL 的待機時數。",
  scheduled_down_h: "腔體處於 SCHEDULED_DOWN 的時數，例如預防保養。",
  unscheduled_down_h: "腔體因警報或故障等事件處於 UNSCHEDULED_DOWN 的時數。",
  unknown_h: "缺少狀態紀錄的時數。",
  observed_h: "所有狀態的時數加總，每個腔體每天 24 小時。",
  productive_share: "以 productive_h 除以 observed_h 減去 unknown_h 後的已知狀態時數。",
  throughput_wph: "每生產腔體小時的片數，等於 output_wafers 除以 productive_h。",
  output_per_day: "每日平均片數，等於 output_wafers 除以天數。",
  avg_process_min: "每片晶圓的平均處理分鐘數。",
  "share_R-S|R-M|R-L": "使用各合成配方的晶圓片數占比。",
  "mean_process_min_R-*": "使用該配方的晶圓，平均每片處理的分鐘數。",
  pressure_dev_mean: "用有效讀值計算的腔壓偏差平均（實測值減設定值）。",
  pressure_dev_std: "腔壓偏差（實測值減設定值）的標準差。",
  valve_position_mean: "節流閥開度的平均值。",
  sensor_n_valid: "有效的感測讀值筆數，排除 NULL 與小於 0 的讀值。"
};
const unitsZh = {
  wafers: "片", "chamber-hours": "腔體小時", fraction: "比例", "wafers / productive chamber-hour": "片／生產腔體小時",
  "wafers / day": "片／日", "minutes / wafer": "分鐘／片", "% open": "% 開度", readings: "筆"
};

export function references(site, evidence, dictionaryOpen) {
  const locators = ["Mechanism / Equipment", "Introduction / Plasma etcher / Applications", "PDF pp. 7–12 · Background / Detailed Description / Claims"];
  const knowledge = site.references.slice(0, 3);
  return title(L("References","參考資料"), L("Source provenance, table definitions and project limits.", "查閱來源、資料定義與專案限制。")) +
    actions(btn("#dictionary", L("Open data dictionary","開啟資料字典"))) +
    section(L("Knowledge sources","知識來源"), '<ul class="ref-list">' + knowledge.map((s, i) =>
      '<li>' + link(s.url, s.title + " ↗") + dl([
        [L("Publisher","發布者"),s.publisher],[L("Document","文件"),(i < 2 ? L("Encyclopedia article · ","百科條目 · ") : L("US patent · ","美國專利 · ")) + s.version],
        [L("Relevant section","相關章節"),locators[i]],[L("License","授權"),s.license],[L("Limits","限制"),i < 2 ?
          L("General educational background.","一般教育背景。") : L("Example patented design; current industry practice may differ.","專利中的設計實例，現行業界做法可能不同。")]
      ]) + '</li>').join("") + '</ul>') +
    section(L("Image sources","圖片來源"), '<div class="split">' + panel(etchingFigure()) + panel(pressureFigure() +
      actions(link(source("knowledge/images/pressure_control_loop.svg"), L("Schematic source","示意圖原始檔") + " ↗"))) +
      panel(p(L("The case-study plots use synthetic data and come from the executed notebook.", "案例中的圖表由 Notebook 執行產生，使用的是合成設備資料。")) +
        actions(link("./case-study/notebook.html", L("Notebook image source","Notebook 圖表來源") + " ↗"),link(source("LICENSE"),"MIT ↗"))) + '</div>') +
    section(L("Synthetic dataset","合成資料集"), p(L("The seeded generator simulates 60 days of state, wafer runs, recipe mix, equipment events and pressure summaries for Tools A, B and C, with two chambers per tool. It injects controlled shifts and data gaps. Wafers do not cross midnight in the simulation.",
      "資料生成器用固定亂數種子，模擬 Tool A、B、C 各兩個腔體、共 60 天的設備狀態、晶圓處理、配方組合、事件及壓力摘要。模擬包含預先設定的變化與資料缺口，並假設每片晶圓都在同一天完成處理。")) +
      detail(L("Data dictionary and export definitions","資料字典與匯出欄位定義"), table(
        [L("Column","欄位"),L("Type","型別"),L("Unit","單位"),L("Definition","定義")],
        evidence.dictionary.map(([id, type, unit, meaning]) => [id, type, L(unit, unitsZh[unit] ?? unit), L(meaning, dictionaryZh[id] ?? meaning)]),
        L("CSV data dictionary","CSV 資料字典")), dictionaryOpen) +
      actions(link(source("docs/DATA_SPECIFICATION.md"),L("Data generation methodology","資料生成方法") + " ↗"),
        link(source("backend/workbench/data/generator.py"),L("Generator source","生成器原始碼") + " ↗"))) +
    section(L("Project limitations","專案限制"), panel(list([
      L("Small public corpus confined to plasma etching and chamber pressure control.","公開語料量小，知識範圍為電漿蝕刻設備與腔壓控制。"),
      L("All operational data is synthetic. Real fabrication equipment validation is pending.","所有營運資料均為合成，仍待真實製程設備驗證。"),
      L("Public sandbox role switching is a prototype. The repository implements signed local sandbox tokens.","公開沙盒角色切換是原型，Repository 有本機沙盒簽章權杖。"),
      L("Recorded local runs used the mock provider. Real-provider evaluation and production deployment remain pending.","本機錄製使用 Mock Provider；真實模型評估與正式部署仍待完成。")
    ]) + actions(link(source("docs/REFERENCES.md"), L("Source manifest and license notes","來源清單與授權備註") + " ↗"))));
}
