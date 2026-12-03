import { $, E, L, copy, state, title, p, list, link, table, detail, badge, recorded, responseCode, json } from "./ui.js";
import { initialInterfaceLanguage, rememberInterfaceLanguage } from "./ui.js";
import { questions, restrictedQuestion, weakQuestion, knowledgeResult, recordedKnowledge, classifyKnowledge } from "./knowledge-demo.js";
import { parseEquipment, loadPackage, equipmentResult, download, saveCsv } from "./equipment-demo.js";
import { normalize } from "./equipment-params.js";
import { routeIntent } from "./intent.js";
import { apiBase } from "./config.js";
import { askLive, createSession, expired, exportLive, LiveError } from "./live-api.js";
import { overview, architecture, evaluation, improvement, references } from "./pages.js";
import { caseStudy } from "./case-study.js";

const main = $("#main");
const scrollableTables = new ResizeObserver(entries => {
  for (const { target } of entries) {
    target.tabIndex = target.scrollWidth > target.clientWidth ? 0 : -1;
  }
});
function observeTables() {
  scrollableTables.disconnect();
  main.querySelectorAll(".table-wrap").forEach(table => scrollableTables.observe(table));
}
const names = {
  overview: ["Overview", "總覽"], demo: [apiBase ? "Live Demo" : "Interactive Demo", "操作 Demo"], "case-study": ["Case Study", "分析案例"],
  architecture: ["Architecture", "系統架構"], evaluation: ["Evaluation", "評估"],
  improvement: ["Improvement", "持續改善"], references: ["References", "參考資料"]
};
const roles = { viewer: ["Viewer", "檢視者"], engineer: ["Engineer", "工程師"], analyst: ["Analyst", "分析師"] };
const maxRequests = 8;
const equipmentRequest = (tool, days) => L(`Provide operational data for Tool ${tool} over the past ${days} days.`,
  `請提供 Tool ${tool} 最近 ${days} 天的營運資料。`);
const recordedPath = type => link(type === "equipment" ? "#recorded-equipment" : "#recorded",
  L("Browse Recorded Examples", "查看預存範例") + " →", "button");
const activeClass = active => active ? ' aria-current="page"' : "";
const assistantName = () => L("AI Engineering Assistant", "AI 工程助理");
const draft = { text: "", result: null, tool: "C", days: "7" };
let mode = apiBase && new URLSearchParams(location.search).get("mode") !== "recorded" ? "live" : "recorded";
let sessionContext;
let exportTimer;
let navigation = 0;
let sampleLoading;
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
}

function currentRoute() {
  return location.hash.slice(1) || "overview";
}

const roleNotes = {
  viewer: ["General knowledge", "可查詢一般知識"],
  engineer: ["General and restricted knowledge exercise", "一般知識及受限知識演練"],
  analyst: ["General knowledge, equipment data and CSV export", "一般知識、設備資料及 CSV 匯出"]
};

function permissions() {
  const yes = L("Yes", "可"), no = L("No", "否");
  return detail(L("Role permissions", "角色權限"), p(L(
    "These public role controls demonstrate the access model. The restricted exercise is fictional public copy.",
    "切換模擬角色可試用不同權限。標示受限的題目使用可公開閱讀的虛構教材。")) + table(
    [L("Permission","權限"), ...Object.values(roles).map(r => L(...r))], [
      [L("General knowledge","一般知識"),yes,yes,yes],
      [L("Restricted knowledge exercise","受限知識演練"),no,yes,no],
      [L("Equipment data","設備資料"),no,no,yes],
      [L("Data export","資料匯出"),no,no,yes]
    ], L("Permissions by simulated role", "各模擬角色的權限")));
}

function roleControl() {
  return '<div class="role-control"><label for="role">' + E(L("Simulated role", "模擬角色")) + '</label><select id="role">' +
    options(Object.entries(roles).map(([r,n]) => [r,L(...n)]), state.role) + '</select><small class="hint" id="role-note">' +
    E(L(...roleNotes[state.role])) + '</small></div>';
}

const liveLabel = () => L("F2 Local Live", "F2 本機即時查詢");
const recordedLabel = () => L("F2 Recorded", "F2 預存資料");

function modeControl() {
  const control = apiBase ? '<label for="execution-mode">' + E(L("Equipment data mode", "設備資料模式")) +
    '</label><select id="execution-mode">' + options([["live", liveLabel()], ["recorded", recordedLabel()]], mode) + '</select>' :
    badge(recordedLabel());
  return '<div>' + control + '<small class="hint" id="session-status" role="status"></small></div>';
}

function updateSessionStatus() {
  const status = $("#session-status");
  if (!status) return;
  const phase = sessionContext?.phase;
  status.textContent = mode !== "live" ? "" : phase === "loading" ? L("Starting sandbox session…", "正在建立沙盒工作階段…") :
    phase === "ready" ? L("Synthetic snapshot · sandbox session ready", "合成資料快照 · 沙盒工作階段已就緒") :
    L("Submit to start a sandbox session.", "送出問題即可建立沙盒工作階段。");
}

function ensureSession() {
  if (!sessionContext || sessionContext.phase === "failed" ||
      (sessionContext.session && expired(sessionContext.session.expires_at))) {
    const context = { phase: "loading" };
    sessionContext = context;
    context.pending = createSession(state.role).then(session => {
      context.phase = "ready";
      context.session = session;
      return session;
    }, error => {
      context.phase = "failed";
      context.error = error;
      return null;
    }).finally(() => {
      if (context === sessionContext) updateSessionStatus();
    });
  }
  updateSessionStatus();
  return sessionContext;
}

function controlBar() {
  const output = '<div><label for="out-lang">' + E(L("Output language", "回答語言")) +
    '</label><select id="out-lang" aria-describedby="out-lang-hint">' + options([["auto",L("Auto (match input)", "自動（依輸入）")],["en","English"],["zh-Hant","繁體中文"]],state.output) +
    '</select><small class="hint" id="out-lang-hint">' + E(L("Auto uses the interface language when it can’t identify the input language.",
      "無法判斷輸入語言時，自動模式會使用介面語言。")) + '</small></div>';
  if (mode === "live") return output;
  return '<div class="controls">' + output + '<div><label for="scenario">' + E(L("Simulated condition", "模擬情境")) + '</label><select id="scenario">' +
    options([["normal",L("Normal", "正常")],["quota",L("Simulate quota exceeded", "模擬額度用完")],
      ["unavailable",L("Simulate service unavailable", "模擬服務中斷")]],state.scenario) + '</select></div>' +
    '<div class="control-status"><small class="hint">' + E(L("Simulated Usage · daily requests", "模擬用量 · 每日請求")) +
    '</small><strong id="quota" role="status">' + E(quotaText()) + '</strong><small class="hint">' +
    E(L("Requests may be counted after a denial. This demo uses no model tokens or paid budget.",
      "請求即使遭拒，也可能計入額度。這個 Demo 不會使用模型 Token 或產生費用。")) + '</small></div></div>';
}

function quotaText() {
  const available = (state.scenario === "quota" ? 0 : state.requests) + " / " + maxRequests;
  return L(available + " remaining", "剩餘 " + available);
}

function suggestions() {
  return '<div class="suggestions">' +
    questions.map(({en,zh}, i) => '<button type="button" data-suggest="' + i + '">' + E(L(en,zh)) +
      '<small lang="' + L("zh-Hant","en") + '">' + E(L(zh,en)) + '</small></button>').join("") +
    '</div>' + detail(L("Try an edge case", "試用例外情境"), '<div class="suggestions">' +
      '<button type="button" data-fill="restricted">' + E(L("Document permission exercise", "文件權限演練")) + '</button>' +
      '<button type="button" data-fill="weak">' + E(L("Insufficient evidence", "證據不足")) + '</button>' +
      '<button type="button" data-fill="scope">' + E(L("Outside supported domain", "超出知識範圍")) + '</button></div>');
}

function equipmentInput() {
  const { tool, days } = draft;
  return '<fieldset><legend>' + E(L("Help write a query", "協助撰寫查詢")) + '</legend><div class="fields">' +
    '<label for="tool">' + E(L("Tool", "機台")) + '<select id="tool">' +
    options(["A","B","C"].map(t => [t,"Tool "+t]),tool) + '</select></label><label for="days">' +
    E(L("Days (1–30)", "天數（1–30）")) + '<input id="days" type="number" min="1" max="30" value="' + E(days) + '"></label></div>' +
    '<button type="button" class="space" data-fill="builder">' + E(L("Use these parameters", "填入這組參數")) + '</button></fieldset>' +
    detail(L("Try a validation case", "試用輸入驗證"), '<div class="suggestions">' +
      ["invalid_tool","invalid_range","missing"].map((key, i) => '<button type="button" data-fill="' + key +
      '">' + E(L(...[["Invalid equipment","無效設備"],["Invalid time range","無效天數"],["Missing days","缺少天數"]][i])) + '</button>').join("") + '</div>');
}

function assistant() {
  return title(assistantName()) +
    '<div class="workspace"><section class="panel stack" aria-labelledby="settings-heading"><h2 id="settings-heading">' +
    E(L("Simulation settings", "模擬設定")) + '</h2><div class="simulation-settings">' + roleControl() + modeControl() +
    detail(mode === "live" ? L("Answer language and permissions", "回答語言及權限") :
      L("Answer language, usage and permissions", "回答語言、用量及權限"), controlBar() + permissions()) +
    '</div></section>' +
    '<form id="query" class="panel stack"><h2>' + E(L("Ask a question", "輸入問題")) + '</h2>' +
    '<div><label class="sr" for="question">' + E(L("Engineering question or data request", "工程問題或設備資料查詢")) +
    '</label><textarea id="question" maxlength="500" aria-describedby="question-hint" placeholder="' +
    E(L("e.g. Show Tool C data for the past 7 days", "例如：請提供 Tool C 最近七天的營運資料")) + '">' + E(draft.text) +
    '</textarea><small class="hint" id="question-hint">' + E(L("English, Traditional Chinese or mixed input · 500 characters", "英文、繁體中文或混合輸入 · 500 字元")) + '</small></div>' +
    '<div class="actions"><button type="submit" class="primary" id="submit">' + E(L("Submit question", "送出問題")) +
    '</button><button type="button" data-fill="clear">' + E(L("Clear", "清除")) + '</button></div>' +
    '<div class="split"><div class="stack"><h3>' + E(L("Engineering knowledge", "工程知識")) + '</h3>' + suggestions() +
    '</div><div class="stack"><h3>' + E(L("Equipment data", "設備資料")) + '</h3><div class="suggestions">' +
    '<button type="button" data-fill="sample">' + E(equipmentRequest("C", 7)) + '</button></div>' +
    detail(L("Build an equipment query", "組合設備查詢條件"), equipmentInput()) + '</div></div></form>' +
    '<section class="sheet result" id="result" aria-labelledby="result-heading" aria-busy="false"></section></div>' +
    '<div id="announcer" class="sr" role="status"></div>';
}

const fallback = type => '<div class="actions">' + recordedPath(type) + '</div>';
const errors = {
  AMBIGUOUS_INTENT: ["Question needs clarification", "請補充查詢目的"],
  MIXED_INTENT: ["Two requests in one question", "一句話包含兩種查詢"],
  UNSUPPORTED_DIAGNOSIS: ["Root-cause diagnosis unavailable", "目前無法判定故障原因"],
  ACCESS_DENIED: ["Access denied", "拒絕存取"],
  OUT_OF_SCOPE: ["I can’t answer this question yet", "目前無法回答這個問題"],
  INSUFFICIENT_EVIDENCE: ["Insufficient evidence", "證據不足"],
  INVALID_EQUIPMENT: ["Invalid equipment", "無效設備"],
  INVALID_TIME_RANGE: ["Invalid time range", "無效查詢期間"],
  AMBIGUOUS_PARAMETERS: ["Ambiguous parameters", "查詢條件不明確"],
  CLARIFICATION_REQUIRED: ["I need a little more information", "請再補充一些資訊"],
  QUOTA_EXCEEDED: ["Quota exceeded", "已超過額度"],
  SERVICE_UNAVAILABLE: ["Service unavailable", "服務無法使用"],
  UNAUTHORIZED: ["Sandbox session ended", "沙盒工作階段已結束"],
  INVALID_RESPONSE: ["The local API sent an unreadable response", "無法讀取本機 API 的回應"],
  TIMEOUT: ["The local API timed out", "本機 API 回應逾時"],
  NOT_FOUND: ["CSV result is no longer available", "此查詢的 CSV 已無法取得"]
};

function errorMessage(value, type) {
  const messages = {
    AMBIGUOUS_INTENT: ["Ask about an engineering principle, or request a specific tool and historical period.", "請說明想了解哪個工程原理，或指定要查詢的機台與回溯天數。"],
    MIXED_INTENT: ["Submit the engineering question and the equipment data request separately.", "請把工程知識問題和設備資料分成兩次查詢。"],
    UNSUPPORTED_DIAGNOSIS: ["The demo can provide operating records for investigation. An equipment engineer needs to confirm the cause.", "可以先查設備營運紀錄，再由設備工程師查證故障原因。"],
    ACCESS_DENIED: type === "equipment" ? ["Switch to Analyst to retrieve and export equipment data.", "請切換至 Analyst（分析師）以查詢及匯出設備資料。"] :
      ["The document exercise requires the Engineer role. Switch roles and ask the same question again.", "這題需要 Engineer 角色才能查看文件。切換角色後，可直接再送出原問題。"],
    OUT_OF_SCOPE: ["I can help with engineering knowledge and equipment operations data. Try a question about one of those topics.",
      "目前支援工程知識與設備營運資料查詢，請重新輸入相關問題。"],
    INSUFFICIENT_EVIDENCE: ["The public corpus does not establish that detail. Try a general question or consult documentation for your equipment.", "公開資料不足以確認該細節。請改問一般性問題或查閱對應設備的文件。"],
    INVALID_EQUIPMENT: ["Use Tool A, B or C.", "請指定 Tool A、B 或 C。"],
    INVALID_TIME_RANGE: ["Choose a historical lookback of 1–30 whole days.", "請指定截至快照日的回溯天數，限 1–30 天的整數。"],
    AMBIGUOUS_PARAMETERS: ["Choose one tool and one lookback in whole days. Edit the request above and submit again.",
      "每次只能查一台設備與一個回溯天數。請修改原本的輸入，再送出查詢。"],
    CLARIFICATION_REQUIRED: type === "equipment" ? ["Specify both a tool and a number of days.", "請同時指定設備及天數。"] : ["Enter a question or choose a suggestion.", "請輸入問題或選擇建議。"],
    QUOTA_EXCEEDED: ["This simulated daily allowance is exhausted. Recorded examples use no requests. Reset the simulated usage to continue.", "模擬每日額度已用完。查看錄製範例不消耗請求，可重設模擬額度後繼續。"],
    SERVICE_UNAVAILABLE: ["The request did not complete. Check the local service and try again, or open Recorded Examples.",
      "查詢未完成。請確認本機服務後重試，或開啟預存範例。"],
    UNAUTHORIZED: ["Submit again to start a new session for this role.", "請重新送出，以這個角色建立新的工作階段。"],
    INVALID_RESPONSE: ["The request did not complete. Check the local service and try again.", "查詢未完成。請確認本機服務後重試。"],
    TIMEOUT: ["Wait a moment and submit the query again.", "請稍候再送出查詢。"]
  };
  return messages[value];
}

function renderResult(announce = false) {
  const value = draft.result;
  const el = $("#result");
  el.ariaBusy = String(value?.kind === "loading");
  const resultLabel = value?.kind === "data" ? L("Equipment data", "設備資料") :
    value?.kind === "knowledge" ? L("Knowledge answer", "知識回答") : L("Result", "回答與查詢結果");
  const heading = '<div class="result-head"><h2 id="result-heading" tabindex="-1">' + E(resultLabel) + '</h2></div>';
  let body;
  let announcement = "", announcementLang = state.lang;
  if (!value) {
    body = '<div class="blank">' + p(L("Submit a question to see the answer here. You can also browse saved examples.",
      "送出問題後，即可在這裡查看回答或資料。也可以直接查看預存範例。")) + fallback() + '</div>';
  } else if (value.kind === "loading") {
    announcement = L("Processing request…", "處理請求中…");
    body = '<div class="notice">' + p(announcement) + '</div>';
  } else if (value.kind === "error") {
    announcementLang = value.lang;
    const A = ([en, zh] = errors.SERVICE_UNAVAILABLE) => copy(en, zh, value.lang);
    announcement = value.message || A(errors[value.code]);
    const serviceCondition = ["QUOTA_EXCEEDED", "SERVICE_UNAVAILABLE"].includes(value.code);
    body = '<div class="notice' + (serviceCondition ? ' warn' : '') + '"><div lang="' + E(value.lang) +
      '"><h3>' + E(announcement) + '</h3>' + p(value.action || A(errorMessage(value.code, value.type))) + '</div>' +
      responseCode(value.code) + '</div>' +
      (value.code === "QUOTA_EXCEEDED" || value.code === "SERVICE_UNAVAILABLE" ? fallback(value.type) : "") +
      (value.code === "QUOTA_EXCEEDED" ? '<div class="actions"><button type="button" data-reset>' +
        E(L("Reset simulated usage", "重設模擬用量")) + '</button></div>' : "");
  } else if (value.kind === "data") {
    announcement = L("Equipment data ready", "設備資料已就緒");
    body = '<div class="response-body">' + equipmentResult(value.data, value.lang, {
      canExport: value.source !== "live" || (!value.exportState && !expired(value.answer.result_expires_at)),
      liveCode: value.answer?.code
    }) + '</div>';
  } else {
    announcement = L("Knowledge answer ready", "知識回答已就緒");
    body = '<div class="response-body knowledge-result">' + knowledgeResult(value) + '</div>';
  }
  const submitted = value?.query ? '<p class="submitted-question"><strong>' + E(L("Submitted question", "送出的問題")) +
    '</strong> <bdi>' + E(value.query) + '</bdi></p>' : "";
  const source = value?.source === "live" ? liveLabel() : value?.source === "recorded" ? recordedLabel() :
    value?.source === "prototype" ? L("F1 Prototype", "F1 知識原型") : "";
  const requestId = value?.answer?.request_id ?? value?.requestId;
  const provenance = source || requestId ? '<p class="hint">' + E([source,
    requestId ? L("API request ID · ", "API 請求 ID · ") + requestId : ""].filter(Boolean).join(" · ")) + '</p>' : "";
  el.innerHTML = heading + submitted + provenance + (value && value.kind !== "loading" ?
    '<p id="draft-note" class="notice" hidden>' + E(L("Draft edited. This result and any CSV correspond to the last submitted request.",
      "草稿已修改。畫面結果與可下載的 CSV 仍對應上一次送出的查詢。")) + '</p>' : "") + body;
  updateDraftNote();
  if (value?.kind === "data" && value.source === "live") updateExportStatus(value);
  observeTables();
  if (feedbackValue && value?.kind === "knowledge") updateFeedback();
  if (announce) {
    $("#announcer").lang = announcementLang;
    $("#announcer").textContent = announcement;
  }
}

function updateDraftNote() {
  const note = $("#draft-note");
  if (note) note.hidden = $("#question").value === draft.result.query;
}

function syncBuilder(text) {
  const { tool, days, error } = parseEquipment(text);
  if (error) return;
  Object.assign(draft, { tool, days: String(days) });
  $("#tool").value = tool;
  $("#days").value = days;
}

function outputLanguage(query) {
  if (state.output !== "auto") return state.output;
  const text = query.normalize("NFKC");
  if (/\p{Script=Han}/u.test(text)) return "zh-Hant";
  return /(?=\p{Letter})\p{Script=Latin}/u.test(text) ? "en" : state.lang;
}

function prototypeResult(result, role) {
  const code = result === "restricted" && role !== "engineer" ? "ACCESS_DENIED" :
    result === "weak" ? "INSUFFICIENT_EVIDENCE" : result === "scope" ? "OUT_OF_SCOPE" : null;
  return { kind: code ? "error" : "knowledge", source: "prototype", code, result };
}

async function submit(event) {
  event.preventDefault();
  const original = $("#question").value;
  const query = original.trim();
  const lang = outputLanguage(query);
  const run = ++revision;
  clearTimeout(exportTimer);
  feedbackValue = "";
  const finish = (result) => {
    if (run !== revision) return;
    draft.result = { lang, ...result, query: original };
    const showResult = result.kind !== "loading" &&
      (["submit", "question"].includes(document.activeElement.id) || document.activeElement === document.body);
    renderResult(true);
    if (showResult) $("#result-heading").focus();
  };
  if (mode === "live") {
    finish({ kind: "loading", source: "live" });
    const context = ensureSession();
    const { output, lang: ui } = state;
    const current = () => run === revision && context === sessionContext && mode === "live";
    try {
      const session = await context.pending;
      if (!current()) return;
      if (!session) throw context.error;
      const reply = await askLive(session, original, output, ui);
      if (!current()) return;
      const { answer } = reply;
      const common = { answer, lang: answer.output_language };
      if (reply.kind === "prototype") {
        return finish({ ...common, ...prototypeResult(classifyKnowledge(normalize(query)), session.role) });
      }
      if (reply.kind === "error") {
        if (answer.code === "UNAUTHORIZED") {
          sessionContext = undefined;
          updateSessionStatus();
        }
        return finish({ ...common, kind: "error", source: "live", code: answer.code,
          message: answer.message, action: answer.code === "UNAUTHORIZED" ? "" : answer.user_action });
      }
      finish({ ...common, kind: "data", source: "live", data: reply.data, session });
      const accepted = draft.result;
      exportTimer = setTimeout(() => {
        if (draft.result === accepted && route === "demo") updateExportStatus(accepted);
      }, Math.max(0, answer.result_expires_at * 1000 - Date.now() + 1));
    } catch (error) {
      const safe = error instanceof LiveError ? error : new LiveError("INVALID_RESPONSE", draft.result?.answer?.request_id);
      finish({ kind: "error", source: "live", code: safe.code, requestId: safe.requestId });
    }
    return;
  }
  finish({ kind: "loading" });
  await new Promise(resolve => setTimeout(resolve, 240));
  if (run !== revision) return;
  const intent = routeIntent(query);
  const err = code => finish({ kind: "error", code, type: intent.type });
  if (state.scenario === "unavailable") return err("SERVICE_UNAVAILABLE");
  if (state.scenario === "quota" || state.requests <= 0) return err("QUOTA_EXCEEDED");
  if (!query) return err("CLARIFICATION_REQUIRED");
  state.requests--;
  $("#quota").textContent = quotaText();
  if (intent.error) return err(intent.error);
  if (intent.type === "knowledge") return finish(prototypeResult(intent.knowledge, state.role));
  if (state.role !== "analyst") return err("ACCESS_DENIED");
  const { tool, days, error } = parseEquipment(query);
  if (error) return err(error);
  try {
    finish({ kind: "data", source: "recorded", data: await loadPackage(tool, days) });
  } catch {
    err("SERVICE_UNAVAILABLE");
  }
}

const exportMessages = {
  pending: ["Preparing CSV…", "正在準備 CSV…"],
  expired: ["CSV has expired. Submit the query again.", "CSV 已過期。請重新提交查詢。"],
  NOT_FOUND: ["This CSV is no longer available. Submit the query again.", "此 CSV 已無法取得。請重新提交查詢。"],
  UNAUTHORIZED: ["The sandbox session ended. Submit the query again.", "沙盒工作階段已結束。請重新提交查詢。"],
  ACCESS_DENIED: ["The API denied this export. Check your role and submit again.", "API 拒絕匯出。請確認角色後重新提交查詢。"],
  TIMEOUT: ["CSV export timed out. Try downloading again.", "CSV 匯出逾時。請重試下載。"],
  INVALID_RESPONSE: ["The API did not return a readable CSV. Try again.", "API 未回傳可讀的 CSV。請重試下載。"],
  SERVICE_UNAVAILABLE: ["CSV export failed. Check the local API and try again.", "CSV 匯出失敗。請確認本機 API 後重試。"]
};

function updateExportStatus(result) {
  const button = $("#result [data-export]");
  const status = $("#result #download-status");
  if (!button || !status) return;
  const key = expired(result.answer.result_expires_at) ? "expired" : result.exportState ?? result.exportError;
  button.disabled = key === "expired" || Boolean(result.exportState);
  status.textContent = key ? L(...exportMessages[key]) :
    result.filename ? L("Download started · ", "開始下載 · ") + result.filename : "";
}

async function downloadLive(result) {
  if (result.exportState || expired(result.answer.result_expires_at) || result.session !== sessionContext?.session) return;
  const startingPage = navigation;
  const current = () => navigation === startingPage && route === "demo" && draft.result === result &&
    mode === "live" && sessionContext?.session === result.session;
  result.exportState = "pending";
  result.exportError = null;
  result.filename = null;
  updateExportStatus(result);
  try {
    const blob = await exportLive(result.session, result.answer.result_reference);
    if (current() && !expired(result.answer.result_expires_at)) {
      result.filename = saveCsv(blob, result.answer.parameters);
    }
    result.exportState = null;
  } catch (error) {
    const code = error instanceof LiveError ? error.code : "SERVICE_UNAVAILABLE";
    if (code === "UNAUTHORIZED" && current()) {
      sessionContext = undefined;
      updateSessionStatus();
    }
    result.exportState = ["NOT_FOUND", "UNAUTHORIZED", "ACCESS_DENIED"].includes(code) ? code : null;
    result.exportError = code;
  }
  if (draft.result === result && route === "demo") updateExportStatus(result);
}

function gallery(site, sample, fromEquipment = false) {
  const knowledge = '<h2>' + E(L("Saved knowledge answers", "預存的知識回答")) + '</h2>' +
    site.examples.filter(e => e.role === "viewer" && e.response.code === "SUCCESS").map((example, i) =>
      detail(example.question, recordedKnowledge(example), !fromEquipment && i === 0)).join("");
  const equipment = '<h2>' + E(L("Saved equipment package", "預存的設備資料包")) + '</h2>' +
    detail(L("Tool C · 7-day recorded package", "Tool C · 七天預存資料包"), state.role === "analyst" && sample ?
      badge(recorded()) + equipmentResult(sample, state.lang) : p(state.role === "analyst" ?
        L("The recorded package is unavailable.", "預存資料包目前無法開啟。") :
        L("Switch to Analyst to view and export this data package.", "請切換至 Analyst 角色，才能查看及匯出這份資料。")), fromEquipment || state.role === "analyst");
  return title(L("Recorded Examples", "預存範例"), L("Static fallback from prior local runs. Browsing these examples uses no simulated requests.",
    "這裡保留了先前在本機執行的結果。即使服務中斷或額度用完，仍可以查看。")) +
    '<div class="actions">' + link("#demo", L("Return to the Engineering Assistant", "返回工程助理"), "button") +
    '<label for="recorded-role">' + E(L("Simulated role", "模擬角色")) + '</label><select id="recorded-role">' +
    options(Object.entries(roles).map(([r,n]) => [r,L(...n)]),state.role) + '</select></div>' +
    (state.scenario === "normal" ? "" : p(L("To retry, return to the assistant and select Normal under simulation settings.",
      "回到原助理後，請在模擬情境選擇「正常」，再試一次。"))) +
    '<div class="stack space">' + (fromEquipment ? equipment + knowledge : knowledge + equipment) + '</div>';
}

function render({ focus = false } = {}) {
  const { site, evidence, sample } = articleData;
  let hash = currentRoute();
  if (hash === "equipment-case" || hash === "knowledge-case" || hash === "equipment") {
    if (hash !== "equipment" || !draft.text) {
      resetActiveResults();
      Object.assign(draft, { text: hash === "knowledge-case" ? L(questions[2].en, questions[2].zh) : equipmentRequest("C", 7),
        tool: "C", days: "7" });
    }
    history.replaceState(null, "", "#demo");
    hash = "demo";
  }
  const routes = {
    overview: () => overview(), demo: assistant,
    recorded: () => gallery(site, sample), "recorded-equipment": () => gallery(site, sample, true), "case-study": () => caseStudy(site, evidence, sample),
    methodology: () => caseStudy(site, evidence, sample), architecture, evaluation: () => evaluation(site),
    improvement: () => improvement(site), references: () => references(site, evidence, false),
    dictionary: () => references(site, evidence, true)
  };
  if (hash === "main") { main.focus(); return; }
  route = Object.hasOwn(routes, hash) ? hash : "overview";
  const navRoute = { equipment: "demo", recorded: "demo", "recorded-equipment": "demo", methodology: "case-study", dictionary: "references" }[route] ?? route;
  nav(navRoute);
  main.innerHTML = routes[route]();
  if (route === "demo") renderResult();
  else observeTables();
  if (route === "demo") updateSessionStatus();
  if (sample === undefined && ["recorded", "recorded-equipment", "case-study", "methodology"].includes(route) && !sampleLoading) {
    sampleLoading = loadPackage("C", 7).catch(() => null).then(value => {
      articleData.sample = value;
      if (["recorded", "recorded-equipment", "case-study", "methodology"].includes(route)) render();
    });
  }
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
  clearTimeout(exportTimer);
  feedbackValue = "";
  draft.result = null;
}

function updateFeedback() {
  document.querySelectorAll("[data-feedback]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.feedback === feedbackValue)));
  $("#feedback-status").textContent = L("Feedback saved in this demo session.", "回饋已記錄於此 Demo 工作階段。");
}

main.addEventListener("submit", event => {
  if (event.target.id === "query") submit(event);
});
main.addEventListener("input", event => {
  const { id, value } = event.target;
  if (id === "question") {
    draft.text = value;
    syncBuilder(value);
    updateDraftNote();
  }
  if (id === "tool" || id === "days") draft[id] = value;
});
main.addEventListener("change", event => {
  const { id, value } = event.target;
  if (id === "role" || id === "recorded-role") {
    state.role = value;
    sessionContext = undefined;
    resetActiveResults();
    if (id === "recorded-role") { render(); $("#recorded-role").focus(); }
    else { $("#role-note").textContent = L(...roleNotes[value]); renderResult(); }
    if (mode === "live") ensureSession();
  }
  if (id === "out-lang") state.output = value;
  if (id === "scenario") {
    state.scenario = value;
    if (mode === "live") return;
    resetActiveResults();
    $("#quota").textContent = quotaText();
    renderResult();
  }
  if (id === "execution-mode") {
    mode = value;
    sessionContext = undefined;
    resetActiveResults();
    render();
    $("#execution-mode").focus();
  }
});
main.addEventListener("click", async event => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.hasAttribute("data-copy-code")) {
    const row = button.closest(".response-code");
    const code = row.querySelector("code");
    const status = row.querySelector("[role=status]");
    try {
      await navigator.clipboard.writeText(code.textContent);
      status.textContent = L("Code copied.", "已複製代碼。");
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = L("Code selected. Copy it manually.", "已選取代碼，請手動複製。");
    }
    return;
  }
  const { suggest, fill, feedback } = button.dataset;
  if (suggest !== undefined || fill !== undefined) {
    const fields = {
      clear: "", sample: equipmentRequest("C", 7), restricted: restrictedQuestion(), weak: weakQuestion(),
      scope: L("What is the weather in Taipei?", "臺北的天氣如何？"),
      invalid_tool: "Tool D, past seven days", invalid_range: L("Tool A over the past 45 days", "Tool A 最近 45 天"),
      missing: L("Tool B operating data", "Tool B 營運資料")
    };
    const text = suggest !== undefined ? L(questions[suggest].en, questions[suggest].zh) : fill === "builder" ?
      L("Provide operational data for Tool " + $("#tool").value + " over the past " + $("#days").value + " days.",
        "請提供 Tool " + $("#tool").value + " 最近 " + $("#days").value + " 天的營運資料。") : fields[fill];
    $("#question").value = text;
    $("#question").dispatchEvent(new Event("input", { bubbles: true }));
    $("#question").focus();
  }
  if (feedback) { feedbackValue = feedback; updateFeedback(); }
  if (button.hasAttribute("data-quality")) $("#data-quality").focus();
  if (button.hasAttribute("data-reset")) {
    state.requests = maxRequests;
    state.scenario = "normal";
    $("#scenario").value = "normal";
    $("#quota").textContent = quotaText();
    resetActiveResults();
    renderResult();
    $("#question").focus();
  }
  if (button.hasAttribute("data-export") && state.role === "analyst") {
    if (route === "demo" && draft.result?.source === "live") return downloadLive(draft.result);
    const result = route.startsWith("recorded") ? articleData.sample : draft.result?.data;
    if (result) {
      const filename = download(result);
      $("#download-status").textContent = L("Download started · ", "開始下載 · ") + filename;
    }
  }
});
const languageSelector = $("#ui-lang");
function applyInterfaceLanguage(lang) {
  state.lang = lang;
  languageSelector.value = lang;
  document.documentElement.lang = lang;
}

applyInterfaceLanguage(initialInterfaceLanguage());
languageSelector.addEventListener("change", () => {
  const lang = rememberInterfaceLanguage(languageSelector.value);
  if (lang) {
    applyInterfaceLanguage(lang);
    if (articleData) render();
  }
});
window.addEventListener("hashchange", () => {
  if (!articleData) return;
  navigation++;
  if (route === "demo" && draft.result?.kind === "loading") {
    revision++;
    draft.result = null;
  }
  render({ focus: true });
});

try {
  const [site, evidence] = await Promise.all([
    json("./data/site.json"), json("./data/demo-evidence.json")
  ]);
  articleData = { site, evidence };
  render();
} catch {
  main.innerHTML = '<div class="notice warn" role="alert"><h1>Demo data unavailable</h1><p>Open this site through the local HTTP preview.</p>' +
    link("./case-study/report.html", "Open the English findings report") + '</div>';
}
