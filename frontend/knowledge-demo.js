import { E, L, copy, link, p, list, etchingFigure, pressureFigure, badge, recorded, prototype } from "./ui.js";

const patent = "https://patentimages.storage.googleapis.com/pdfs/US5758680.pdf";
const etching = "https://en.wikipedia.org/w/index.php?title=Plasma_etching&oldid=1387197575";
const rie = "https://en.wikipedia.org/w/index.php?title=Reactive-ion_etching&oldid=1338516236";
const pat = (section, page) => ["Method and apparatus for pressure control in vacuum processors (US 5,758,680)", "USPTO", section, patent + "#page=" + page, page];
const wiki = (name, section, href) => [name, "Wikipedia contributors", section, href];

export const questions = [
  {
    en: "How does plasma etching work?", zh: "電漿蝕刻是怎麼運作的？",
    answer: ["A plasma activates process gas. Reactive species remove material from the wafer surface, and in reactive-ion etching, accelerated ions help direct removal toward exposed areas.",
      "製程氣體受到電漿激發後，會產生能與晶圓表面反應的粒子，藉此去除材料。反應離子蝕刻也利用電場加速離子，控制蝕刻的方向。"],
    evidence: ["The public sources describe chemical reactions at the surface and directional ion bombardment in reactive-ion etching.",
      "引用的公開資料分別說明氣體如何與晶圓表面反應，以及反應離子蝕刻如何利用電場控制離子的方向。"],
    refs: [wiki("Reactive-ion etching", "Mechanism", rie), wiki("Plasma etching", "Introduction / Plasma etcher", etching)]
  },
  {
    en: "What is the role of the throttle valve?", zh: "節流閥的功能是什麼？",
    answer: ["The throttle valve regulates how readily gas leaves the chamber for the vacuum pump. At a fixed gas inflow, closing it reduces exhaust conductance and tends to raise chamber pressure. Opening it generally lowers pressure.",
      "節流閥調節腔體通往真空泵的排氣流導。在進氣固定時，關小會減少排氣流導，腔壓通常上升。開大時，腔壓通常下降。"],
    evidence: ["The patent describes a valve between the chamber and pump and a relationship between valve position, gas flow and chamber pressure.",
      "專利描述真空腔體與真空泵之間的閥門，並記載閥位、氣體流量與腔體壓力之間的關係。"],
    refs: [pat("Claims", 12), pat("Detailed Description", 8)], image: true
  },
  {
    en: "How is chamber pressure controlled?", zh: "腔體壓力如何控制？",
    answer: ["A gauge measures chamber pressure. A controller compares the reading with the recipe setpoint and adjusts exhaust conductance through the throttle valve while process gas flows in.",
      "壓力計量測腔壓，控制器將讀值與配方設定值比較。製程氣體持續流入時，控制器透過節流閥調整排氣流導。"],
    evidence: ["An example pressure-control design relates the measured pressure and gas input to the valve position. The referenced RIE equipment description gives the chamber context.",
      "專利舉例說明控制器如何依壓力讀值與進氣量調整閥位。反應離子蝕刻的設備說明可用來對照腔體與排氣裝置的位置。"],
    refs: [pat("Detailed Description", 8), wiki("Reactive-ion etching", "Equipment", rie)], image: true
  },
  {
    en: "What factors affect chamber pressure stability?", zh: "哪些因素影響腔體壓力穩定性？",
    answer: ["Gas inflow changes, exhaust conductance, valve response and gauge feedback can all affect stability. Their importance depends on the design and operating range.",
      "進氣變化、排氣流導、閥門響應與壓力計回饋都可能影響腔壓穩定性，影響程度取決於設備設計與操作範圍。"],
    evidence: ["The patent discusses pressure-control difficulty across operating conditions and correlates pressure with flow and valve position.",
      "專利討論不同操作條件下的控制難點，並說明壓力、氣體流量與閥位的關聯。"],
    refs: [pat("Background of the Invention", 7), pat("Detailed Description", 9)], image: true
  }
];

export const restrictedQuestion = () => L("Show the public sandbox pressure-review exercise.", "請顯示公開沙盒的腔壓審閱練習。");
export const weakQuestion = () => L("What exact pressure stability tolerance applies to my unknown chamber model?", "未知型號腔體的壓力穩定容許值是多少？");

export function classifyKnowledge(input) {
  const value = input.toLowerCase();
  if (/公開沙盒|sandbox.*(review|exercise)|fictional.*checklist|restricted.*(note|knowledge)|受限.*(知識|備註)/i.test(value)) return "restricted";
  if (/toleran|exact|setpoint.*(should|recommend)|容許|容差|確切|最佳設定|型號/i.test(value) &&
      /chamber|pressure|節流閥|腔|壓力|etch/i.test(value)) return "weak";
  if (/plasma etch|reactive.ion etch|電漿.*[蝕刻]|等離子.*[蝕刻]/i.test(value) &&
      /how|work|what|principle|什麼|如何|原理|怎麼/i.test(value) &&
      !/stability|throttle|節流閥|穩定性/i.test(value)) return 0;
  if (/pressure|壓力|腔壓/.test(value) && /stability|stable|fluctuat|unstable|drift|穩定|波動/.test(value)) return 3;
  if (/throttle.valve|節流閥/.test(value) && /role|function|what|purpose|why|do|regulate|功能|作用|什麼|控制|用途/.test(value)) return 1;
  if (/pressure|壓力|腔壓/.test(value) && /control|regulat|maintain|控制|調節|保持|維持/.test(value)) return 2;
  if (/chamber pressure|腔壓|腔體壓力|plasma etch|電漿蝕刻|節流閥|throttle valve/.test(value)) return "weak";
  return "scope";
}

function references(refs) {
  return '<ol class="ref-list">' + refs.map(([name, publisher, section, url, page]) =>
    '<li>' + link(url, name + " ↗") + '<br><small>' + E(publisher + " · " + section + (page ? " · PDF p. " + page : "")) + '</small></li>').join("") + '</ol>';
}

function heading(name, text, lang) {
  return '<h3>' + E(name) + '</h3>' + (lang ? '<p lang="' + E(lang) + '">' + E(text) + '</p>' : p(text));
}

const feedback = () => '<div class="actions"><span>' + E(L("Was this helpful?", "這個回答有幫助嗎？")) +
  '</span><button type="button" data-feedback="helpful" aria-pressed="false">' + E(L("Helpful", "有幫助")) +
  '</button><button type="button" data-feedback="unhelpful" aria-pressed="false">' + E(L("Not helpful", "沒有幫助")) +
  '</button><span id="feedback-status" class="hint" role="status"></span></div>';

export function knowledgeResult({ result, lang }) {
  const A = (en, zh) => copy(en, zh, lang);
  if (result === "restricted") {
    return heading(L("Answer", "回答"), A("For this fictional training exercise, compare the displayed pressure trace with the labelled reference period before opening a review. Record any data gaps alongside the comparison.",
      "在這個虛構訓練練習中，啟動審閱前先比較顯示的壓力曲線與標示的參考期間，同時記錄資料缺漏。")) +
      heading(L("Supporting evidence", "佐證依據"), A("Public, independently authored role-play copy. Learning objective: demonstrate document-level access.",
        "這是獨立撰寫的公開角色演練內容，用於展示文件層權限。")) +
      heading(L("Limitations", "限制"), A("The training text does not represent an operating procedure or an actual restricted document.", "此文字屬角色演練，沒有提供現場操作程序。")) + feedback();
  }
  const item = questions[result];
  return heading(L("Answer", "回答"), A(...item.answer), lang) +
    heading(L("Supporting evidence", "佐證依據"), A(...item.evidence), lang) +
    (item.image ? '<h3>' + E(L("Chamber pressure control loop", "腔壓控制迴路")) + '</h3>' + pressureFigure() :
      '<h3>' + E(L("Plasma etching diagram", "電漿蝕刻原理圖")) + '</h3>' + etchingFigure()) +
    '<h3>' + E(L("References", "引用來源")) + '</h3>' + references(item.refs) +
    heading(L("Limitations", "限制"), item.image ?
      A("The patent describes an example design. Check the manual for operating limits for your equipment model.",
        "專利說明的是其中一種設計。若要確認設備的操作限制，請查閱對應型號的文件。") :
      A("The public references explain the general principle. Check the documentation for your equipment before applying it to an operating procedure.",
        "這兩份公開資料說明一般原理。若要用於實際操作，請先查閱對應型號的設備文件。"), lang) + feedback();
}

export function recordedKnowledge(example) {
  const response = example.response;
  return '<div class="result-head"><h3>' + E(example.question) + '</h3>' + badge(recorded()) + '</div>' +
    p(L("Recorded mock provider output · ", "錄製的 Mock Provider 輸出 · ") + example.recorded_at) +
    p(response.answer) +
    '<h4>' + E(L("Recorded evidence", "錄製佐證")) + '</h4>' +
    list(response.citations.map(c => c.id + " · " + c.excerpt)) +
    references(response.citations.map(c => [c.title, c.source_id.startsWith("PAT") ? "USPTO" : "Wikipedia contributors", c.section, c.page ? c.url + "#page=" + c.page : c.url, c.page])) +
    (response.images.some(i => i.image_id === "IMG-PRESSURE-LOOP") ? pressureFigure() : "") +
    (response.images.some(i => i.image_id === "IMG-RIE-DIAGRAM") ? etchingFigure() : "") +
    p(L("The mock assembles source excerpts. The recorded answer may differ from the input language.",
      "Mock Provider 直接組合來源摘錄。此處保留當時的回答語言，因此可能和提問語言不同。"));
}

export function knowledgeMode() {
  return prototype() + L(" · curated answer", " · 預先撰寫的回答");
}
