import { E, L, badge, recorded, p, title, link, list, detail, section, flow, table, dl, etchingFigure, pressureFigure, repo, source, specification } from "./ui.js";

const actions = (...items) => '<div class="actions">' + items.join("") + '</div>';
const card = (name, body, cta) => '<article class="panel open-card"><h3>' + E(name) + '</h3>' + p(body) + cta + '</article>';
const btn = (href, text, primary = false) => link(href, text, "button" + (primary ? " primary" : ""));
const panel = content => '<div class="panel stack">' + content + '</div>';

export function overview() {
  return '<section class="hero" aria-labelledby="overview-title"><div>' +
    '<h1 id="overview-title">' + E(L("How I use AI and data to investigate engineering problems",
      "我如何運用 AI 與資料分析協助工程問題調查")) + '</h1><p class="lead">' +
    E(L("I designed and built an AI engineering assistant to help engineers find technical answers they can trace to their sources and analysts quickly get the equipment data they need.",
      "我設計並實作一套 AI 工程助理，協助工程師查詢有來源的技術知識，並讓分析師能快速取得分析所需的設備資料。")) +
    '</p><p class="lead">' + E(L("In a simulated semiconductor equipment case, I start with an engineer’s report, break down the possible causes, test my hypotheses and use the results to recommend next steps.",
      "以半導體設備作為模擬情境，從工程師的回報出發，拆解問題的可能原因、檢驗假設，再根據數據結果提出後續建議。")) + '</p>' +
    actions(btn("#demo", L("Try the demo", "操作 Demo"), true), btn("#case-study", L("Read the case study", "閱讀分析案例"))) +
    '</div></section>' +
    section(L("One assistant for two kinds of work", "一個工程助理，兩種查詢能力"),
      '<div class="split">' +
      card(L("Find engineering knowledge", "查詢工程知識"), L("Find reliable technical information quickly and trace it back to the original sources.",
        "快速取得可靠的技術資訊，並可追溯原始來源。"), "") +
      card(L("Prepare equipment data", "整理設備資料"), L("Bring equipment records and statistical metrics together automatically, so analysts spend less time preparing data and can start investigating sooner.",
        "自動整合設備資料與統計指標，減少資料準備時間，加快分析流程。"), "") + '</div>') +
    section(L("Project context", "專案情境"),
      p(L("The case starts with a common problem. An engineer notices a drop in output and wants to find out why.",
        "案例從一個常見問題開始：工程師發現產出減少，想找出原因。")) +
      actions(btn("#case-study", L("Follow the investigation", "跟著案例看調查過程")))) +
    section(L("Explore the project", "專案展示內容"),
      '<ul class="showcase">' + [
        ["#demo", L("Interactive demo", "互動 Demo"), L("Ask a question to get engineering knowledge or equipment data within the supported scope.",
          "直接提出問題，即可取得支援範圍內的工程知識與設備資料。")],
        ["#case-study", L("Analytics case study", "分析案例"), L("Follow an investigation from the initial problem through data-driven hypothesis testing to recommendations.",
          "展示如何從實際問題出發，運用資料檢驗假設並提出改善建議。")],
        ["#architecture", L("System architecture", "系統架構"), L("See how I designed knowledge retrieval, data processing, access control and cost controls.",
          "了解我如何設計知識檢索、資料處理、權限管理及成本控制。")],
        ["#evaluation", L("Evaluation and continuous improvement", "評估與持續改善"), L("See how I measure system quality, identify problems and use test results to improve the system.",
          "了解我如何評估系統品質、找出問題，並根據測試結果持續改善。")]
      ].map(([href, label, description]) => '<li><h3>' + link(href, label) + '</h3>' + p(description) + '</li>').join("") +
      '</ul>' + actions(link("#improvement", L("View the improvement work", "查看持續改善紀錄")), link(repo, L("View the GitHub repository", "查看 GitHub 專案") + " ↗")));
}

export function architecture() {
  return title(L("System architecture", "系統架構"), L("How the local API processes requests and what this static demo shows.", "本機 API 如何處理請求，以及靜態 Demo 如何用同一入口展示知識與設備資料。")) +
    section(L("End-to-end workflow", "端到端流程"), panel(
      flow([
        [L("Unified input", "統一輸入入口"), L("One question and an answer language", "輸入一個問題並選擇回答語言")],
        [L("Input, session and rate checks", "輸入、工作階段與速率檢查"),
          L("FastAPI validates input and signed sessions, then checks request limits.", "FastAPI 驗證輸入與簽章權杖，再檢查請求額度。")],
        [L("Intent classification", "意圖辨識"), L("Rules identify the function. The browser prototype also asks users to split mixed requests.",
          "先以規則判斷要使用的功能。瀏覽器原型也會請使用者分開送出混合意圖。")],
        [L("Function authorization", "功能授權"), L("Check the routed capability against role permissions.", "依分流結果檢查角色是否有使用權限。")],
        [L("Applicable parameter validation", "依功能驗證參數"),
          L("Validate the equipment ID and historical lookback before retrieval.", "取得設備資料前，驗證機台代碼與歷史回溯天數。")]
      ]) +
      '<div class="split"><div class="notice"><strong>' + E(L("Knowledge pipeline", "知識流程")) + '</strong>' +
      p(L("ACL-filtered retrieval, evidence check, RAG context and generation.", "依 ACL 檢索、檢查證據、建立 RAG 脈絡並生成回答。")) +
      '</div><div class="notice"><strong>' + E(L("Equipment pipeline", "設備資料流程")) + '</strong>' +
      p(L("Fixed SQL, Python calculations, data quality, package and CSV.", "以固定 SQL 取數、用 Python 計算與檢查資料品質，提供資料包及 CSV。")) + '</div></div>' +
      flow([
        [L("Validate and render the response", "驗證並呈現回應"),
          L("Check citations and attach images, or render charts and data quality for an equipment package.", "核對引用並附上圖片，或呈現設備資料圖表及品質資訊。")],
        [L("Logging and evaluation", "記錄與評估"), L("Local response codes, latency, feedback and offline evaluation.", "記錄本機回應碼、延遲及回饋，供離線評估使用。")]
      ]) +
      p(L("In Local Live, the API routes the original question and validates equipment requests before running SQL and Python. Knowledge requests use the prepared Prototype answers. The static site uses Recorded equipment packages.",
        "本機即時模式由 API 判斷原始問句，驗證設備查詢後執行 SQL 與 Python。知識問句使用預寫的原型回答；靜態網站使用預存設備資料包。")))) +
    section("RAG Pipeline", panel(flow([
      [L("Source documents and images","文件與圖片"),L("Public source manifest and reviewed captions","公開來源清單與人工審閱圖說")],
      [L("Parsing","解析"),L("PDF extraction and OCR repairs","PDF 抽取與 OCR 修正")],
      [L("Chunking + metadata","切段與中繼資料"),L("Preserve page, section, license and ACL","保留頁碼、段落、授權與 ACL")],
      [L("Embedding","嵌入"),L("Local multilingual MiniLM ONNX","本機多語 MiniLM ONNX")],
      [L("Vector index","向量索引"),L("Versioned NumPy cosine search","有版本的 NumPy 餘弦搜尋")],
      [L("Permission-aware retrieval","權限感知檢索"),L("Mask inaccessible chunks before scoring","計分前排除無權限片段")],
      [L("Context construction","建立脈絡"),L("Rank evidence and gate weak results","排序證據並擋下弱證據")],
      [L("Budget reservation", "預留預算"), L("Reserve in the local SQLite ledger before generation.", "生成前先透過本機 SQLite 帳本預留預算。")],
      [L("LLM generation","LLM 生成"),L("Offline mock verified; real provider pending","離線 Mock 有紀錄；真實模型待驗證")],
      [L("Citation validation → answer","引用驗證 → 回答"),L("Check cited IDs and attach authorized images and references","核對引用 ID，再附上授權圖片和來源")]
    ]))) +
    section(L("Data pipeline","資料流程"), panel(flow([
      L("Natural-language request","自然語言請求"), L("Parameter extraction","擷取參數"), L("Validation","驗證"),
      L("Fixed SQL query","固定 SQL 查詢"), L("Data integration","整合資料"), L("Python descriptive statistics","Python 描述統計"),
      L("Data quality checks","資料品質檢查"), L("Visualization and export","圖表及匯出")
    ]) + p(L("Local Live computes statistics from the synthetic SQLite snapshot on each query. CSV export uses the accepted result and sandbox session. Choose Recorded to browse saved snapshots when offline.",
      "本機即時模式每次都從合成 SQLite 快照計算指標。CSV 綁定已接受的結果與沙盒工作階段。離線時可選擇預存模式查看快照。")))) +
    section(L("Governance","治理"), table([L("Control","機制"),L("Repository behavior","Repository 行為"),L("Public demo","公開 Demo")], [
      [L("Function authorization","功能授權"), L("A server-issued HMAC token determines function access.","伺服器簽發 HMAC 權杖，並依角色開放對應功能。"), L("Prototype role switch","原型角色切換")],
      [L("Document authorization","文件授權"), L("Filter by ACL before scoring and check image access separately.","檢索計分前先依 ACL 篩選文件，讀取圖片時也會檢查權限。"), L("Public role-play exercise","以公開教材演練權限")],
      [L("Request limit","請求限制"), L("Local defaults: 20 per session and 50 per IP per day. Controls volume and abuse.","本機預設每個工作階段每日 20 次、每個 IP 每日 50 次，用來限制請求量與濫用。"), L("8 simulated daily requests per page session","每次開啟頁面模擬 8 次每日請求")],
      [L("Token limit","Token 限制"), L("Local default: 40,000 model tokens per session per day.","本機預設每個工作階段每日最多使用 40,000 個模型 Token。"), L("No model calls","無模型呼叫")],
      [L("Daily / monthly cost budget","每日／每月成本預算"), L("Local defaults: USD 0.50/day and USD 5.00/month across the service. SQLite reserves and settles atomically; unknown usage retains the reservation.","全站本機預設每日 USD 0.50、每月 USD 5.00。SQLite 原子化預留與結算。如果用量不明，保留原預留額度。"), L("No paid model cost","無付費模型成本")],
      [L("Error handling","錯誤處理"), L("Structured response codes and fallback link","回傳結構化代碼並提供替代入口"), L("Interactive prototype and saved fallback","可操作的原型與預存範例")],
      [L("Logging and feedback","日誌與回饋"), L("Local request metadata and feedback files","在本機保存請求中繼資料與回饋"), L("Saved test traffic and session feedback","預存測試流量與當次回饋")]
    ], L("Local controls and demo behavior","本機管控與 Demo 行為")) +
    p(L("These values are development defaults. The local service tracks personal token limits through simulated sessions. Account policy and paid-provider budgets still need validation.",
      "表中的數字是開發預設值。本機服務以模擬工作階段追蹤個人 Token 用量，正式帳號政策及付費模型預算仍待驗證。")) +
    actions(link(specification("TECHNICAL_DESIGN.md#8-usage-and-budget-design"), L("Technical design","技術設計") + " ↗"))) +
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
    section(L("Unified assistant regression", "統一助理回歸驗證"), p(L(
      "Browser checks cover the Local Live equipment API, result-bound CSV, and the Prototype and Recorded interactions. The saved RAG held-out results below evaluate the offline knowledge pipeline.",
      "瀏覽器測試涵蓋本機即時設備 API、結果綁定的 CSV，以及原型與預存模式。下方的 RAG 保留集成績評估離線知識流程。"))) +
    section(L("Evaluation design","評估設計"), panel(p(L("I rewrote the four core knowledge questions in several forms. Development examples include English, Traditional Chinese and mixed inputs. A held-out split and deterministic regression tests serve different purposes.",
      "我把四個知識問題改寫成多種問法。開發集包含英文、繁體中文與混合輸入。保留集用來檢查未參與調整的題目，回歸測試則用已知的輸入與預期結果確認行為。")) +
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
        "我核對助理解析出的機台與天數，再用另一組 SQL 查詢核對產出數字。回歸測試也會比對 CSV 與畫面資料，並檢查服務是否標示缺漏。"))) +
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
      actions(link(specification("EVALUATION_SPECIFICATION.md#7-owner-acceptance-traceability"),L("Evaluation specification","評估規格") + " ↗"),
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
    section(L("Synthetic dataset","合成資料集"), p(L("The seeded generator simulates 60 days of state, wafer runs, recipe mix, equipment events and pressure summaries for Tools A, B and C, with two chambers per tool. It injects controlled shifts and data gaps.",
      "資料生成器用固定亂數種子，模擬 Tool A、B、C 各兩個腔體、共 60 天的設備狀態、晶圓處理、配方組合、事件及壓力摘要。模擬包含預先設定的變化與資料缺口。")) +
      detail(L("Data dictionary and export definitions","資料字典與匯出欄位定義"), table(
        [L("Column","欄位"),L("Type","型別"),L("Unit","單位"),L("Definition","定義")],
        evidence.dictionary.map(([id, type, unit, meaning]) => [id, type, L(unit, unitsZh[unit] ?? unit), L(meaning, dictionaryZh[id] ?? meaning)]),
        L("CSV data dictionary","CSV 資料字典")), dictionaryOpen) +
      actions(link(specification("DATA_SPECIFICATION.md#5-simulation-model"),L("Data generation methodology","資料生成方法") + " ↗"),
        link(source("backend/workbench/data/generator.py"),L("Generator source","生成器原始碼") + " ↗"))) +
    section(L("Project limitations","專案限制"), panel(list([
      L("Small public corpus confined to plasma etching and chamber pressure control.","公開語料量小，知識範圍為電漿蝕刻設備與腔壓控制。"),
      L("All operational data is synthetic. Real fabrication equipment validation is pending.","所有營運資料均為合成，仍待真實製程設備驗證。"),
      L("The website simulates role switching. The repository implements signed local sandbox tokens.","網站可切換模擬角色，本機 API 則使用簽章權杖。"),
      L("Recorded local runs used the mock provider. Real-provider evaluation and production deployment remain pending.","本機錄製使用 Mock Provider；真實模型評估與正式部署仍待完成。")
    ]) + actions(link(specification("REFERENCES.md#knowledge-sources-used"), L("Source manifest and license notes","來源清單與授權備註") + " ↗"))));
}
