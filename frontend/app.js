import { $, E, L, state, title, p, list, link, table, detail, badge, prototype, recorded, json } from "./ui.js";
import { questions, restrictedQuestion, weakQuestion, classifyKnowledge, knowledgeResult, knowledgeMode, recordedKnowledge } from "./knowledge-demo.js";
import { parseEquipment, loadPackage, equipmentResult, download } from "./equipment-demo.js";
import { overview, caseStudy, architecture, evaluation, improvement, references } from "./pages.js";

const main = $("#main");
const names = {
  overview: ["Overview", "總覽"], demo: ["Live Demo", "操作 Demo"], "case-study": ["Case Study", "分析案例"],
  architecture: ["Architecture", "系統架構"], evaluation: ["Evaluation", "評估"],
  improvement: ["Improvement", "持續改善"], references: ["References", "參考資料"]
};
const roles = { viewer: ["Viewer", "訪客"], engineer: ["Engineer", "工程師"], analyst: ["Analyst", "分析師"] };
const maxRequests = 8;
const exampleRequest = () => L("Provide operational data for Tool C over the past seven days.", "請提供 Tool C 最近七天的營運資料。");
const recordedPath = () => link("#recorded", L("Browse Recorded Examples", "查看錄製範例") + " →", "button");
const activeClass = active => active ? ' aria-current="page"' : "";
const assistantName = type => type === "equipment" ? L("Equipment Data Assistant", "設備資料助理") : L("Engineering Knowledge Assistant", "工程知識助理");
const started = { demo: { text: "", result: null }, equipment: { text: null, result: null } };
let revision = 0;
let articleData;
let route = "";
let feedbackValue = "";

const options = (list, selected) => list.map(([value, label]) => '<option value="' + E(value) + '"' +
  (selected === value ? " selected" : "") + '>' + E(label) + '</option>').join("");

function nav(active) {
  $("#nav").innerHTML = Object.entries(names).map(([key, name]) => '<a href="#' + key + '"' + activeClass(active === key) + '>' + E(L(...name)) + '</a>').join("");
  $("#nav").ariaLabel = L("Main navigation", "主要導覽");
  $("#skip").textContent = L("Skip to main content", "跳至主要內容");
  $("#ui-label").textContent = L("Interface language", "介面語言");
  $("#footer-note").textContent = L("Synthetic equipment data · Local demo", "合成設備資料 · 本機 Demo");
  document.documentElement.lang = state.lang;
}

function currentRoute() {
  return location.hash.slice(1) || "overview";
}

const roleNotes = {
  viewer: ["General knowledge", "一般知識"],
  engineer: ["General and restricted knowledge exercise", "一般知識及受限知識演練"],
  analyst: ["General knowledge, equipment data and CSV export", "一般知識、設備資料及 CSV 匯出"]
};

function permissions() {
  const yes = L("Yes", "可"), no = L("No", "否");
  return detail(L("Sandbox role permissions", "沙盒角色權限"), p(L(
    "These public role controls demonstrate the access model. The restricted exercise is fictional public copy.",
    "公開角色控制用於演練權限。受限示例是虛構的公開內容。")) + table(
    [L("Permission","權限"), ...Object.values(roles).map(r => L(...r))], [
      [L("General knowledge","一般知識"),yes,yes,yes],
      [L("Restricted knowledge exercise","受限知識演練"),no,yes,no],
      [L("Equipment data","設備資料"),no,no,yes],
      [L("Data export","資料匯出"),no,no,yes]
    ]));
}

function controlBar() {
  return '<div class="panel controls"><div><label for="role">' + E(L("Sandbox role", "沙盒角色")) + '</label><select id="role">' +
    options(Object.entries(roles).map(([r,n]) => [r,L(...n)]), state.role) + '</select><small class="hint" id="role-note">' +
    E(L(...roleNotes[state.role])) + '</small></div><div><label for="out-lang">' + E(L("Output language", "輸出語言")) +
    '</label><select id="out-lang">' + options([["auto",L("Auto (match input)", "自動（依輸入）")],["en","English"],["zh-Hant","繁體中文"]],state.output) +
    '</select></div><div><label for="scenario">' + E(L("Sandbox condition", "沙盒情境")) + '</label><select id="scenario">' +
    options([["normal",L("Normal", "正常")],["quota",L("Simulate quota exceeded", "模擬額度用完")],
      ["unavailable",L("Simulate service unavailable", "模擬服務中斷")]],state.scenario) + '</select></div>' +
    '<div class="control-status"><small class="hint">' + E(L("Simulated Usage · daily requests", "模擬用量 · 每日請求")) +
    '</small><strong id="quota" role="status">' + E(quotaText()) + '</strong><small class="hint">' +
    E(L("Token allowance unavailable", "此模式無 token 額度")) + '</small></div></div>';
}

function quotaText() {
  return (state.scenario === "quota" ? 0 : state.requests) + " / " + maxRequests + L(" remaining", " 剩餘");
}

function suggestions() {
  return '<p class="hint">' + E(L("Suggested questions", "建議問題")) + '</p><div class="suggestions">' +
    questions.map(({en,zh}, i) => '<button type="button" data-suggest="' + i + '">' + E(L(en,zh)) +
      '<small lang="' + L("zh-Hant","en") + '">' + E(L(zh,en)) + '</small></button>').join("") +
    '</div>' + detail(L("Try an edge case", "試用例外情境"), '<div class="suggestions">' +
      '<button type="button" data-fill="restricted">' + E(L("Document permission exercise", "文件權限演練")) + '</button>' +
      '<button type="button" data-fill="weak">' + E(L("Insufficient evidence", "證據不足")) + '</button>' +
      '<button type="button" data-fill="scope">' + E(L("Outside supported domain", "超出知識範圍")) + '</button></div>');
}

function equipmentInput() {
  return '<fieldset><legend>' + E(L("Help write a query", "協助撰寫查詢")) + '</legend><div class="fields">' +
    '<label for="tool">' + E(L("Tool", "機台")) + '<select id="tool">' +
    options(["A","B","C"].map(t => [t,"Tool "+t]),"C") + '</select></label><label for="days">' +
    E(L("Days (1–30)", "天數（1–30）")) + '<input id="days" type="number" min="1" max="30" value="7"></label></div>' +
    '<button type="button" class="space" data-fill="builder">' + E(L("Use these parameters", "填入這組參數")) + '</button></fieldset>' +
    detail(L("Try a validation case", "試用輸入驗證"), '<div class="suggestions">' +
      ["invalid_tool","invalid_range","missing"].map((key, i) => '<button type="button" data-fill="' + key +
      '">' + E(L(...[["Invalid equipment","無效設備"],["Invalid time range","無效天數"],["Missing days","缺少天數"]][i])) + '</button>').join("") + '</div>');
}

function assistant(type) {
  const equip = type === "equipment";
  return title(L("Live Demo", "操作 Demo"), L("Ask a question or retrieve an equipment package using the sandbox controls below.",
    "透過沙盒控制試問知識問題，或取得設備資料包。")) +
    controlBar() + '<div class="space">' + permissions() + '</div>' +
    '<nav class="tabs" aria-label="' + E(L("Assistants", "助理")) + '"><a href="#demo"' + activeClass(!equip) + '>' +
    E(assistantName("demo")) + '</a><a href="#equipment"' + activeClass(equip) + '>' + E(assistantName("equipment")) + '</a></nav>' +
    '<div class="workspace"><form id="query" class="panel stack"><div><h2>' + E(L("Request", "請求")) + '</h2>' +
    p(equip ? L("A–C · two chambers each · 1–30 days ending at the snapshot.", "A–C · 各兩腔 · 查詢快照日前 1–30 天。") :
      L("Four supported topics on etching and pressure control.", "支援蝕刻及腔壓控制的四個主題。")) + '</div>' +
    '<div><label class="form-label" for="question">' + E(equip ? L("Operational data request", "設備資料請求") : L("Question", "問題")) +
    '</label><textarea id="question" maxlength="500" aria-describedby="question-hint">' + E(started[type].text ?? exampleRequest()) +
    '</textarea><small class="hint" id="question-hint">' + E(L("English, Traditional Chinese or mixed input · 500 characters", "英文、繁體中文或混合輸入 · 500 字元")) + '</small></div>' +
    '<div class="actions"><button type="submit" class="primary" id="submit">' + E(equip ? L("Get data package", "取得資料包") : L("Ask question", "送出問題")) +
    '</button><button type="button" data-fill="clear">' + E(L("Clear", "清除")) + '</button></div>' +
    (equip ? equipmentInput() : suggestions()) + '</form><section class="sheet result" id="result" aria-labelledby="result-heading" aria-busy="false">' +
    '</section></div><div id="announcer" class="sr" role="status"></div>';
}

const fallback = () => '<div class="actions">' + recordedPath() + '</div>';
const errors = {
  ACCESS_DENIED: ["Access denied", "拒絕存取"],
  OUT_OF_SCOPE: ["Out of scope", "超出範圍"],
  INSUFFICIENT_EVIDENCE: ["Insufficient evidence", "證據不足"],
  INVALID_EQUIPMENT: ["Invalid equipment", "無效設備"],
  INVALID_TIME_RANGE: ["Invalid time range", "無效查詢期間"],
  CLARIFICATION_REQUIRED: ["Missing parameters", "缺少參數"],
  QUOTA_EXCEEDED: ["Quota exceeded", "已超過額度"],
  SERVICE_UNAVAILABLE: ["Service unavailable", "服務無法使用"]
};

function errorMessage(value, type) {
  const messages = {
    ACCESS_DENIED: type === "equipment" ? ["Switch to Analyst to retrieve and export equipment data.", "請切換至 Analyst（分析師）以查詢及匯出設備資料。"] :
      ["The document exercise requires the Engineer role. Switch roles and ask the same question again.", "文件演練需 Engineer（工程師）角色。請切換角色後重新詢問同一個問題。"],
    OUT_OF_SCOPE: ["Choose a suggested question about plasma etching or chamber pressure control.", "請選擇電漿蝕刻或腔壓控制相關的建議問題。"],
    INSUFFICIENT_EVIDENCE: ["The public corpus does not establish that detail. Try a general question or consult documentation for your equipment.", "公開資料不足以確認該細節。請改問一般性問題或查閱對應設備的文件。"],
    INVALID_EQUIPMENT: ["Use Tool A, B or C.", "請指定 Tool A、B 或 C。"],
    INVALID_TIME_RANGE: ["Use a whole number between 1 and 30 days.", "請指定 1–30 天的整數。"],
    CLARIFICATION_REQUIRED: type === "equipment" ? ["Specify both a tool and a number of days.", "請同時指定設備及天數。"] : ["Enter a question or choose a suggestion.", "請輸入問題或選擇建議。"],
    QUOTA_EXCEEDED: ["This simulated daily allowance is exhausted. Recorded examples use no requests. Reset the sandbox usage to continue.", "模擬每日額度已用完。查看錄製範例不消耗請求，可重設沙盒額度後繼續。"],
    SERVICE_UNAVAILABLE: ["This path is unavailable. The static Recorded Examples remain available as a fallback.", "此路徑目前無法使用，可改看靜態錄製範例。"]
  };
  return messages[value];
}

function renderResult(type, announce = false) {
  const value = started[type].result;
  const el = $("#result");
  el.ariaBusy = String(value?.kind === "loading");
  const isEquipment = type === "equipment";
  let mode = value?.kind === "data" ? recorded() : isEquipment && !value ? prototype() + " / " + recorded() :
    value?.kind === "knowledge" && value.result !== "restricted" ? knowledgeMode() : prototype();
  const heading = '<div class="result-head"><h2 id="result-heading">' + E(assistantName(type)) + '</h2>' + badge(mode) + '</div>';
  let body;
  let announcement = "";
  if (!value) {
    body = '<div class="blank"><h3>' + E(L("Your result appears here", "查詢結果會顯示在這裡")) + '</h3>' +
      p(isEquipment ? L("Select Analyst and submit a query to see comparisons, diagnostics and CSV export.",
        "切換為分析師並送出查詢，查看比較、診斷相關資料與 CSV。") :
        L("Choose a question or enter your own wording. The interactive answers are curated prototypes.", "選擇問題或以自己的方式提問。互動回答為預先撰寫的原型。")) + fallback() + '</div>';
  } else if (value.kind === "loading") {
    announcement = L("Processing request…", "處理請求中…");
    body = '<div class="notice">' + p(announcement) + '</div>';
  } else if (value.kind === "error") {
    announcement = L(...errors[value.code]);
    const A = (en, zh) => value.lang === "zh-Hant" ? zh : en;
    body = '<div class="notice warn"><h3>' + E(announcement) + '</h3><p lang="' + E(value.lang) + '">' +
      E(A(...errorMessage(value.code, type))) + '</p><small><code>' + E(value.code) + '</code></small></div>' +
      (value.code === "QUOTA_EXCEEDED" || value.code === "SERVICE_UNAVAILABLE" ? fallback() : "") +
      (value.code === "QUOTA_EXCEEDED" ? '<div class="actions"><button type="button" data-reset>' +
        E(L("Reset simulated usage", "重設模擬用量")) + '</button></div>' : "");
  } else if (value.kind === "data") {
    announcement = L("Equipment data ready", "設備資料已就緒");
    body = equipmentResult(value.data, value.lang);
  } else {
    announcement = L("Knowledge answer ready", "知識回答已就緒");
    body = knowledgeResult(value);
  }
  el.innerHTML = heading + body;
  if (feedbackValue && value?.kind === "knowledge") updateFeedback();
  $("#submit").disabled = value?.kind === "loading";
  if (announce) $("#announcer").textContent = announcement;
}

function outputLanguage(query) {
  return state.output === "auto" ? (/\p{Script=Han}/u.test(query) ? "zh-Hant" : "en") : state.output;
}

async function submit(event) {
  event.preventDefault();
  const type = route;
  const current = started[type];
  const query = $("#question").value.trim();
  const lang = outputLanguage(query);
  const run = ++revision;
  feedbackValue = "";
  const finish = (result) => {
    if (run !== revision) return;
    current.result = { ...result, lang };
    if (route === type) {
      const showResult = result.kind !== "loading" && matchMedia("(max-width: 760px)").matches &&
        ($("#query").contains(document.activeElement) || document.activeElement === document.body);
      renderResult(type, true);
      if (showResult) {
        const heading = $("#result-heading");
        heading.tabIndex = -1;
        heading.focus();
      }
    }
  };
  const err = code => finish({ kind: "error", code });
  finish({ kind: "loading" });
  await new Promise(resolve => setTimeout(resolve, 240));
  if (run !== revision) return;
  if (state.scenario === "unavailable") return err("SERVICE_UNAVAILABLE");
  if (state.scenario === "quota" || state.requests <= 0) return err("QUOTA_EXCEEDED");
  if (!query) return err("CLARIFICATION_REQUIRED");
  state.requests--;
  $("#quota").textContent = quotaText();
  if (type === "demo") {
    const result = classifyKnowledge(query);
    if (result === "restricted" && state.role !== "engineer") return err("ACCESS_DENIED");
    if (result === "weak") return err("INSUFFICIENT_EVIDENCE");
    if (result === "scope") return err("OUT_OF_SCOPE");
    return finish({ kind: "knowledge", result });
  }
  if (state.role !== "analyst") return err("ACCESS_DENIED");
  const { tool, days } = parseEquipment(query);
  if (tool && !["A","B","C"].includes(tool)) return err("INVALID_EQUIPMENT");
  if (days !== null && (!Number.isInteger(days) || days < 1 || days > 30)) return err("INVALID_TIME_RANGE");
  if (!tool || days === null) return err("CLARIFICATION_REQUIRED");
  try {
    finish({ kind: "data", data: await loadPackage(tool, days) });
  } catch {
    err("SERVICE_UNAVAILABLE");
  }
}

function gallery(site, sample) {
  return title(L("Recorded Examples", "錄製範例"), L("Static fallback from prior local runs. Browsing these examples uses no simulated requests.",
    "使用先前本機執行結果的靜態替代方案。瀏覽這些範例不消耗模擬請求。")) +
    '<div class="actions">' + link("#demo", L("Return to Live Demo", "返回操作 Demo"), "button") +
    '<label for="recorded-role">' + E(L("Sandbox role", "沙盒角色")) + '</label><select id="recorded-role">' +
    options(Object.entries(roles).map(([r,n]) => [r,L(...n)]),state.role) + '</select></div>' +
    '<div class="stack space">' + site.examples.filter(e => e.role === "viewer" && e.response.code === "SUCCESS").map((example, i) =>
      detail(example.question, recordedKnowledge(example), i === 0)).join("") +
    detail(L("Tool C · 7-day recorded package", "Tool C · 七天錄製資料包"), state.role === "analyst" && sample ?
      badge(recorded()) + equipmentResult(sample, state.lang) : p(state.role === "analyst" ?
        L("The recorded package is unavailable.", "錄製資料包無法使用。") : L("Switch to Analyst to view and export this data package.", "切換到分析師以查看並匯出資料包。")), state.role === "analyst") + '</div>';
}

function render({ focus = false } = {}) {
  const { site, evidence, sample } = articleData;
  const hash = currentRoute();
  const routes = {
    overview: () => overview(evidence, sample), demo: () => assistant("demo"), equipment: () => assistant("equipment"),
    recorded: () => gallery(site, sample), "case-study": () => caseStudy(site, evidence),
    methodology: () => caseStudy(site, evidence), architecture, evaluation: () => evaluation(site),
    improvement: () => improvement(site), references: () => references(site, evidence, false),
    dictionary: () => references(site, evidence, true)
  };
  if (hash === "main") { main.focus(); return; }
  route = Object.hasOwn(routes, hash) ? hash : "overview";
  const navRoute = { equipment: "demo", recorded: "demo", methodology: "case-study", dictionary: "references" }[route] ?? route;
  nav(navRoute);
  main.innerHTML = routes[route]();
  if (route === "demo" || route === "equipment") renderResult(route);
  if (route === "methodology" || route === "dictionary") {
    const target = route === "methodology" ? $("#methodology") : $("details[open] summary");
    target?.setAttribute("tabindex", "-1");
    target?.focus();
  } else if (focus) {
    window.scrollTo(0, 0);
    const heading = $("main h1");
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}

function resetActiveResults() {
  revision++;
  feedbackValue = "";
  for (const input of Object.values(started)) input.result = null;
}

function updateFeedback() {
  document.querySelectorAll("[data-feedback]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.feedback === feedbackValue)));
  $("#feedback-status").textContent = L("Feedback saved in this demo session.", "回饋已記錄於此 Demo 工作階段。");
}

main.addEventListener("submit", event => {
  if (event.target.id === "query") submit(event);
});
main.addEventListener("input", event => {
  if (event.target.id === "question") started[route].text = event.target.value;
});
main.addEventListener("change", event => {
  const { id, value } = event.target;
  if (id === "role" || id === "recorded-role") {
    state.role = value;
    resetActiveResults();
    if (id === "recorded-role") { render(); $("#recorded-role").focus(); }
    else { $("#role-note").textContent = L(...roleNotes[value]); renderResult(route); }
  }
  if (id === "out-lang" || id === "scenario") {
    if (id === "out-lang") state.output = value;
    else state.scenario = value;
    resetActiveResults();
    $("#quota").textContent = quotaText();
    renderResult(route);
  }
});
main.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  const { suggest, fill, feedback } = button.dataset;
  if (suggest !== undefined || fill !== undefined) {
    const fields = {
      clear: "", restricted: restrictedQuestion(), weak: weakQuestion(),
      scope: L("What is the weather in Taipei?", "臺北的天氣如何？"),
      invalid_tool: "Tool D, past seven days", invalid_range: L("Tool A over the past 45 days", "Tool A 最近 45 天"),
      missing: L("Tool B operating data", "Tool B 營運資料")
    };
    const text = suggest !== undefined ? L(questions[suggest].en, questions[suggest].zh) : fill === "builder" ?
      L("Provide operational data for Tool " + $("#tool").value + " over the past " + $("#days").value + " days.",
        "請提供 Tool " + $("#tool").value + " 最近 " + $("#days").value + " 天的營運資料。") : fields[fill];
    $("#question").value = text;
    started[route].text = text;
    $("#question").focus();
  }
  if (feedback) { feedbackValue = feedback; updateFeedback(); }
  if (button.hasAttribute("data-reset")) {
    state.requests = maxRequests;
    state.scenario = "normal";
    $("#scenario").value = "normal";
    $("#quota").textContent = quotaText();
    resetActiveResults();
    renderResult(route);
    $("#question").focus();
  }
  if (button.hasAttribute("data-export") && state.role === "analyst") {
    const result = route === "recorded" ? articleData.sample : started.equipment.result?.data;
    if (result) download(result);
  }
});
$("#ui-lang").addEventListener("change", event => {
  state.lang = event.target.value;
  if (started.equipment.text === null && route === "equipment") $("#question").value = exampleRequest();
  if (articleData) render();
});
window.addEventListener("hashchange", () => {
  if (!articleData) return;
  if (["demo","equipment"].includes(route) && started[route].result?.kind === "loading") {
    revision++;
    started[route].result = null;
  }
  render({ focus: true });
});

try {
  const [site, evidence, sample] = await Promise.all([
    json("./data/site.json"), json("./data/demo-evidence.json"), loadPackage("C", 7).catch(() => null)
  ]);
  articleData = { site, evidence, sample };
  render();
} catch {
  main.innerHTML = '<div class="notice warn" role="alert"><h1>Demo data unavailable</h1><p>Open this site through the local HTTP preview.</p>' +
    link("./case-study/report.html", "Open the customer findings report") + '</div>';
}
