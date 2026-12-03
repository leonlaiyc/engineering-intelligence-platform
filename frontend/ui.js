export const $ = (selector) => document.querySelector(selector);
export const E = (value) => String(value ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
export const state = { lang: "en", role: "viewer", output: "auto", requests: 8, scenario: "normal" };
const languagePreference = "eip-ui-language";

function interfaceLanguage(value) {
  if (value === "en") return "en";
  if (value === "zh-TW" || value === "zh-Hant") return "zh-Hant";
  return undefined;
}

export function initialInterfaceLanguage() {
  const requested = interfaceLanguage(new URLSearchParams(location.search).get("lang"));
  if (requested) return requested;
  try {
    return interfaceLanguage(window.localStorage.getItem(languagePreference)) ?? "en";
  } catch {
    return "en";
  }
}

export function rememberInterfaceLanguage(value) {
  const lang = interfaceLanguage(value);
  if (!lang) return;
  const publicLang = lang === "zh-Hant" ? "zh-TW" : "en";
  const url = new URL(location.href);
  url.searchParams.set("lang", publicLang);
  history.replaceState(history.state, "", url);
  try {
    window.localStorage.setItem(languagePreference, publicLang);
  } catch {
    // The URL still carries the preference when browser storage is unavailable.
  }
  return lang;
}

export const L = (en, zh) => state.lang === "en" ? en : zh;
export const copy = (en, zh, lang) => lang === "zh-Hant" ? zh : en;
export const repo = "https://github.com/leonlaiyc/engineering-intelligence-platform";
const evidenceRevision = "70fdf75";
// Specifications follow the portfolio branch. Saved evaluation and notebook evidence stay pinned above.
const specificationRevision = "main";
export const source = (path) => repo + "/blob/" + evidenceRevision + "/" + path;
export function specification(path) {
  const preview = ["127.0.0.1", "localhost"].includes(location.hostname) &&
    location.pathname.startsWith("/engineering-intelligence-platform/");
  if (preview) return "./specifications/" + path.split("#")[0];
  return repo + "/blob/" + specificationRevision + "/docs/" + path;
}
export const title = (name, intro, label = "") => '<div class="page-head">' +
  (label ? '<p class="eyebrow">' + E(label) + '</p>' : '') +
  '<h1>' + E(name) + '</h1>' + (intro ? '<p class="lead">' + E(intro) + '</p>' : '') + '</div>';
export const link = (href, label, className = "") => '<a class="' + E(className) + '" href="' + E(href) + '">' + E(label) + '</a>';
export const badge = (label, warn = false) => '<span class="status' + (warn ? ' warn' : '') + '">' + E(label) + '</span>';
export const section = (name, content) => '<section class="stack space"><h2>' + E(name) + '</h2>' + content + '</section>';
export const p = (value) => '<p>' + E(value) + '</p>';
export const list = (values, ordered = false) => {
  const tag = ordered ? "ol" : "ul";
  return '<' + tag + '>' + values.map(value => '<li>' + E(value) + '</li>').join("") + '</' + tag + '>';
};
export const detail = (label, content, open = false) => '<details' + (open ? ' open' : '') + '><summary>' + E(label) + '</summary>' + content + '</details>';
export const dl = (pairs) => '<dl class="context">' + pairs.map(([k,v]) => '<dt>' + E(k) + '</dt><dd>' + E(v) + '</dd>').join("") + '</dl>';
export const table = (heads, rows, label) => '<div class="table-wrap" role="region" tabindex="-1" aria-label="' + E(label || heads[0]) +
  '"><table>' + (label ? '<caption>' + E(label) + '</caption>' : '') + '<thead><tr>' +
  heads.map(h => '<th scope="col">' + E(h) + '</th>').join("") + '</tr></thead><tbody>' +
  rows.map(row => '<tr>' + row.map((cell, i) => i === 0 ? '<th scope="row">' + E(cell) + '</th>' : '<td>' + E(cell) + '</td>').join("") + '</tr>').join("") +
  '</tbody></table></div>';
export const figure = (src, alt, caption, width, height) => '<figure><img class="figure-img" src="' + E(src) + '" alt="' + E(alt) +
  '"' + (width ? ' width="' + width + '" height="' + height + '"' : '') + '><figcaption>' + E(caption) + '</figcaption></figure>';
export const flow = (steps) => '<ol class="flow">' + steps.map(entry => {
  const [label, note] = Array.isArray(entry) ? entry : [entry];
  return '<li><strong>' + E(label) + '</strong>' + (note ? '<small>' + E(note) + '</small>' : '') + '</li>';
}).join("") + '</ol>';
export const fmt = (value, digits = 1) => value == null ? "—" : Number(value).toLocaleString(state.lang, { maximumFractionDigits: digits });
export const pct = (value) => value == null ? "—" : fmt(value * 100) + "%";
export const delta = (value) => {
  if (value == null) return "—";
  if (Math.abs(value * 100) < 0.05) return "0%";
  return (value > 0 ? "+" : "") + pct(value);
};
export const recorded = () => L("Recorded Example", "Recorded｜預存範例");
export const responseCode = code => '<div class="response-code"><span>' + E(L("Code", "代碼")) +
  ': <code translate="no">' + E(code) + '</code></span><button type="button" data-copy-code>' +
  E(L("Copy code", "複製代碼")) + '</button><small role="status"></small></div>';
export const pressureFigure = () => figure("./assets/pressure-control-loop.svg",
  L("Chamber gauge feeds a controller that adjusts the throttle valve upstream of the vacuum pump.", "腔體壓力計將讀值送至控制器，由控制器調整真空泵上游的節流閥。"),
  L("Engineering Intelligence Platform · MIT · based on US 5,758,680 and Reactive-ion etching.", "EIP 原創示意圖 · MIT · 依據 US 5,758,680 與 Reactive-ion etching。"), 640, 360);
export const etchingFigure = () => figure("./assets/rie-operation.svg",
  L("Two electrodes create an electric field that accelerates ions toward the wafer surface.", "兩個電極形成電場，使離子加速朝向晶圓表面。"),
  L("Public RIE schematic · Dollhous, modified by Adove1018 · Wikimedia Commons · CC BY-SA 3.0",
    "公開的反應離子蝕刻示意圖 · Dollhous 原作、Adove1018 修改 · Wikimedia Commons · CC BY-SA 3.0"), 520, 452) +
  '<div class="actions">' +
  link("https://commons.wikimedia.org/wiki/File:Rieoperation.svg", L("Original image and attribution", "原圖及作者資料") + " ↗") +
  link("https://creativecommons.org/licenses/by-sa/3.0/", L("Image license", "圖片授權") + " ↗") + '</div>';

export async function json(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error("HTTP " + response.status + " · " + path);
  return response.json();
}

// The timeline starts at zero and uses equal spacing for consecutive days.
export function timeline(rows, start, label, compact = false) {
  if (!rows.length) return p(L("No daily rows available.", "沒有每日資料。"));
  const width = 460, left = 37, right = 449, top = 8, bottom = compact ? 112 : 170;
  const max = Math.max(100, Math.ceil(Math.max(...rows.map(r => r.output_wafers)) / 200) * 200);
  const x = i => left + i * (right - left) / Math.max(1, rows.length - 1);
  const y = v => bottom - v * (bottom - top) / max;
  const split = rows.findIndex(row => row.day >= start);
  const shade = split >= 0 ? Math.max(left, x(split) - (x(1) - x(0)) / 2) : right;
  const grid = [0, max / 2, max].map(value =>
    '<line class="grid" x1="' + left + '" x2="' + right + '" y1="' + y(value) + '" y2="' + y(value) + '"/>' +
    '<text x="2" y="' + (y(value) + 4) + '">' + value + '</text>').join("");
  const points = rows.map((r, i) => x(i) + ',' + y(r.output_wafers)).join(" ");
  const marks = [0, ...(split > 5 && split < rows.length - 5 ? [split] : []), rows.length - 1].filter((v, i, a) => a.indexOf(v) === i);
  return '<figure class="chart"><svg viewBox="0 0 ' + width + ' ' + (bottom + 21) + '" role="img" aria-label="' + E(label) + '">' +
    '<rect x="' + shade + '" y="' + top + '" width="' + (right - shade) + '" height="' + (bottom - top) + '" fill="#e1eee3"/>' +
    grid + '<polyline points="' + points + '" fill="none" stroke="#215d4c" stroke-width="2" stroke-linejoin="round"/>' +
    marks.map((i, j) => '<text x="' + x(i) + '" y="' + (bottom + 16) + '" text-anchor="' + (j === 0 ? "start" : i === rows.length - 1 ? "end" : "middle") +
      '">' + E(rows[i].day.slice(5)) + '</text>').join("") + '</svg><figcaption>' + E(label) +
    ' · ' + E(L("Shaded: query window", "陰影為查詢期間")) + '</figcaption></figure>';
}
