import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

if (!process.env.EIP_CHROMIUM) throw new Error("Set EIP_CHROMIUM to a Chromium executable");
const base = process.env.EIP_PREVIEW_URL ?? "http://127.0.0.1:4173/engineering-intelligence-platform/";
const runtime = resolve("var", "demo-browser-" + Date.now());
const images = resolve(runtime, "screenshots");
const downloads = resolve(runtime, "downloads");
await Promise.all([mkdir(downloads, { recursive: true }), mkdir(images, { recursive: true })]);
const chromium = spawn(process.env.EIP_CHROMIUM, ["--headless", "--disable-gpu", "--disable-breakpad",
  "--no-first-run", "--disable-background-networking", "--remote-debugging-port=0",
  "--user-data-dir=" + runtime, "about:blank"], { stdio: "ignore", windowsHide: true });
let launchError;
chromium.on("error", error => { launchError = error; });

async function until(operation, description, timeout = 12000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const result = await operation();
    if (result) return result;
    await wait(50);
  }
  throw new Error("Timed out: " + description);
}

let ws;
try {
  const port = await until(() => {
    if (launchError) throw launchError;
    if (chromium.exitCode !== null) throw new Error("Chromium exited: " + chromium.exitCode);
    return readFile(resolve(runtime, "DevToolsActivePort"), "utf8").then(s => s.split("\n")[0].trim(), () => "");
  }, "debug port");
  const targets = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  ws = new WebSocket(targets.find(t => t.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  const pending = new Map(), faults = [], localErrors = [], offsiteErrors = [], hrefs = new Set();
  const browserIcon = new URL("/favicon.ico", base).href;
  let browserIconMissing = false;
  let id = 0;
  ws.addEventListener("message", ({ data }) => {
    const m = JSON.parse(data);
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) reject(new Error(m.error.message));
      else resolve(m.result);
    }
    if (m.method === "Runtime.exceptionThrown") {
      const error = m.params.exceptionDetails;
      faults.push(error.exception?.description ?? error.text);
      console.error(faults.at(-1));
    }
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") faults.push(m.params.args);
    if (m.method === "Log.entryAdded" && m.params.entry.level === "error") {
      const entry = m.params.entry;
      if (entry.source === "network" && entry.url === browserIcon) return;
      if (entry.source === "network" && entry.url?.startsWith("https:")) offsiteErrors.push(entry.url);
      else faults.push({ text: entry.text, url: entry.url, source: entry.source });
    }
    if (m.method === "Network.responseReceived" && m.params.response.status >= 400) {
      const { url, status } = m.params.response;
      if (url === browserIcon && status === 404) { browserIconMissing = true; return; }
      if (new URL(url).origin === new URL(base).origin) localErrors.push({ url, status });
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const js = async expression => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    assert.equal(result.exceptionDetails, undefined, expression + " produced a browser exception");
    return result.result.value;
  };
  const $ = s => "document.querySelector(" + JSON.stringify(s) + ")";
  const check = async (expression, description) => assert.ok(await js(expression), description);
  const shown = (selector, value) => until(() => js($(selector) + "?.innerText.includes(" + JSON.stringify(value) + ")"), value);
  const set = (selector, value, event = "change") => js("(() => { const el = " + $(selector) +
    "; el.value = " + JSON.stringify(value) + "; el.dispatchEvent(new Event(" + JSON.stringify(event) + ", {bubbles:true})); })()");
  const click = selector => js($(selector) + ".click()");
  const keys = async (key, code, windowsVirtualKeyCode) => {
    const fields = { key, code, windowsVirtualKeyCode };
    await send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...fields });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...fields });
  };
  const navigate = async (page, heading) => {
    await js("location.hash = " + JSON.stringify(page));
    await shown("main h1", heading);
    await wait(75);
  };
  const ask = async (text, expected) => {
    if (text !== null) await set("#question", text, "input");
    await js("document.querySelector('#submit').focus()");
    await click("#submit");
    await check("document.querySelector('#result').getAttribute('aria-busy') === 'true'", "loading state");
    await shown("#result", expected);
  };
  const reset = async () => {
    await set("#scenario", "quota");
    await ask(null, "QUOTA_EXCEEDED");
    await click("[data-reset]");
  };
  const measure = async width => {
    const actual = await js("({ width: innerWidth, client: document.documentElement.clientWidth, body: document.documentElement.scrollWidth, images: [...document.images].filter(i => i.complete && !i.naturalWidth).length })");
    assert.equal(actual.width, width);
    assert.equal(actual.body, actual.client, "page overflow at " + width);
    assert.equal(actual.images, 0, "broken page images");
    for (const href of await js("[...document.querySelectorAll('a[href]')].map(a => a.href)")) hrefs.add(href);
  };
  const shot = async name => {
    await wait(110);
    const image = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    await writeFile(resolve(images, name + ".png"), Buffer.from(image.data, "base64"));
  };
  const viewport = (width, height) => send("Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: 1, mobile: width <= 500
  });

  await Promise.all(["Page.enable", "Runtime.enable", "Network.enable", "Log.enable"].map(method => send(method)));
  await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
  await viewport(1440, 1000);
  console.log((await send("Browser.getVersion")).product, process.platform, base);
  await send("Page.navigate", { url: base });
  await shown("main h1", "Investigate equipment");
  await measure(1440);
  await shot("desktop-overview");
  await keys("Tab", "Tab", 9);
  await check("document.activeElement.id === 'skip' && document.activeElement.matches(':focus-visible')", "visible keyboard skip link");
  await keys("Enter", "Enter", 13);
  await check("document.activeElement.id === 'main'", "skip link moved focus");
  await click('a[href="#demo"].primary');
  await shown("main h1", "Live Demo");
  await check("document.activeElement === document.querySelector('main h1')", "route focus");
  await click('[data-suggest="1"]');
  await check("document.activeElement.id === 'question' && document.activeElement.value.includes('throttle valve')", "editable suggestion");
  await ask(null, "exhaust conductance");
  await check("document.querySelector('#result img').alt.length > 10 && document.querySelector('#result a').href.includes('US5758680.pdf')", "answer provenance");
  await click('[data-feedback="helpful"]');
  await check("document.querySelector('[data-feedback=helpful]').getAttribute('aria-pressed') === 'true'", "local feedback");
  await measure(1440);
  await shot("desktop-knowledge");
  await ask("節流閥的功能是什麼？", "排氣流導");
  await ask("Chamber 裡面的 throttle valve 是做什麼的？", "排氣流導");
  await set("#out-lang", "en");
  await ask(null, "exhaust conductance");
  await set("#out-lang", "auto");
  await set("#ui-lang", "zh-Hant");
  await shown("main h1", "操作 Demo");
  await click('[data-suggest="0"]');
  await ask(null, "製程氣體受到電漿激發");
  await set("#ui-lang", "en");

  await ask("Show the public sandbox pressure-review exercise.", "ACCESS_DENIED");
  await set("#role", "engineer");
  await ask(null, "fictional training exercise");
  await set("#role", "viewer");
  await check("!document.querySelector('#result').innerText.includes('fictional training exercise')", "role switch clears previous result");
  await ask(null, "ACCESS_DENIED");
  await navigate("equipment", "Live Demo");
  await ask(null, "QUOTA_EXCEEDED");
  await click("[data-reset]");
  await ask(null, "ACCESS_DENIED");
  await set("#role", "analyst");
  await ask(null, "PARTIAL_DATA");
  await check("document.querySelector('#result').innerText.includes('3,147') && document.querySelector('#result').innerText.includes('2026-11-24') && !!document.querySelector('#result svg')", "Tool C counts and chart");
  await click("[data-export]");
  const name = "synthetic_tool_C_7d_chamber_day.csv";
  await shown("#download-status", name);
  await until(async () => (await readdir(downloads)).includes(name), "actual Chrome download");
  const lines = (await readFile(resolve(downloads, name), "utf8")).trim().split(/\r?\n/);
  const headers = lines.shift().split(",");
  const rows = lines.map(line => line.split(","));
  const windowRows = rows.filter(row => row[headers.indexOf("period")] === "window");
  assert.equal(rows.length, 70);
  assert.equal(windowRows.length, 14);
  assert.ok(rows.every(row => row[0] === "SYNTHETIC"));
  assert.equal(windowRows.reduce((sum, row) => sum + Number(row[headers.indexOf("output_wafers")]), 0), 3147);
  await measure(1440);
  await js("document.querySelector('#result svg').scrollIntoView({block:'center'})");
  await shot("desktop-equipment");
  await set("#tool", "A", "input");
  await set("#days", "1", "input");
  await click('[data-fill="builder"]');
  await ask(null, "Tool A · 1");
  await ask("設備 B 最近三十天的營運資料", "Tool B · 30 天");
  await ask("Tool A 最近 14 days", "Tool A · 14 天");
  await ask("Tool D, past 7 days", "INVALID_EQUIPMENT");
  await ask("Tool A over the past 45 days", "INVALID_TIME_RANGE");
  await ask("Provide Tool B operational data.", "CLARIFICATION_REQUIRED");
  await set("#scenario", "unavailable");
  await ask(null, "SERVICE_UNAVAILABLE");
  await click('#result a[href="#recorded-equipment"]');
  await shown("main", "Saved equipment package");
  await check("!!document.querySelector('[data-export]')", "recorded export as Analyst");
  await set("#recorded-role", "viewer");
  await check("!document.querySelector('[data-export]')", "recorded export hidden as Viewer");
  await click('main a[href="#equipment"]');
  await shown("main h1", "Live Demo");
  await check("document.querySelector('#question').value === 'Provide Tool B operational data.' && document.querySelector('#scenario').value === 'unavailable'", "fallback restores the equipment assistant and draft");
  await navigate("demo", "Live Demo");
  await set("#scenario", "quota");
  await ask("What is the role of the throttle valve?", "QUOTA_EXCEEDED");
  await click("[data-reset]");
  await ask("What's the weather forecast for Taipei?", "OUT_OF_SCOPE");
  await ask("What exact pressure stability tolerance applies to my unknown chamber model?", "INSUFFICIENT_EVIDENCE");
  await set("#scenario", "unavailable");
  await ask("How does plasma etching work?", "SERVICE_UNAVAILABLE");
  await click('#result a[href="#recorded"]');
  await shown("main h1", "Recorded Examples");
  await measure(1440);

  await navigate("equipment", "Live Demo");
  await set("#role", "analyst");
  await reset();
  await ask("Equipment A, past 12 days", "Tool A · 12");
  await set("#ui-lang", "zh-Hant");
  await check("document.querySelector('#tool').value === 'A' && document.querySelector('#days').value === '12'", "language preserves selectors");
  await set("#question", "Tool B, past 14 days", "input");
  await check("!document.querySelector('#draft-note').hidden && document.querySelector('#result').textContent.includes('Tool A · 12')", "pending draft leaves the submitted Tool A result identified");
  await set("#ui-lang", "en");
  await click("[data-export]");
  await shown("#download-status", "synthetic_tool_A_12d_chamber_day.csv");
  await navigate("case-study", "Tool C productivity investigation");
  await click('a[href="#equipment-case"]');
  await shown("main h1", "Live Demo");
  await check("document.querySelector('#role').value === 'analyst' && document.querySelector('#tool').value === 'C' && document.querySelector('#days').value === '7' && !document.querySelector('[data-export]')", "case handoff resets prior result, fills C/7, and keeps role");
  await ask(null, "Tool C · 7");
  await check("document.activeElement.id === 'result-heading' && getComputedStyle(document.activeElement).outlineStyle === 'solid'", "visible desktop result focus");
  await click("[data-quality]");
  await check("document.activeElement.id === 'data-quality'", "quality warning jumps to evidence");
  await check("!document.querySelector('#result').textContent.includes('-0%')", "negative zero is normalized");
  await set("#role", "viewer");
  await navigate("case-study", "Tool C productivity investigation");
  await click('a[href="#equipment-case"]');
  await shown("main h1", "Live Demo");
  await ask(null, "ACCESS_DENIED");
  await check("document.querySelector('#role').value === 'viewer' && !document.querySelector('[data-export]')", "case handoff keeps Viewer denied");
  await set("#role", "engineer");
  await ask(null, "ACCESS_DENIED");
  await check("!document.querySelector('[data-export]')", "Engineer cannot download equipment data");

  await set("#role", "analyst");
  await reset();
  const requests = [
    ["Tool C, past 7 days", "Tool C · 7"], ["Equipment C, past 7 days", "Tool C · 7"],
    ["設備 C 最近七天", "Tool C · 7"], ["Tool A and Tool C, past 7 days", "AMBIGUOUS_PARAMETERS"],
    ["Tool C, past 7 or 14 days", "AMBIGUOUS_PARAMETERS"], ["Tool B between 5 and 10 days", "AMBIGUOUS_PARAMETERS"],
    ["比較 Tool A 和 Tool B 最近七天", "AMBIGUOUS_PARAMETERS"], ["Tool A and B, past 7 days", "AMBIGUOUS_PARAMETERS"],
    ["Tool D, past 7 days", "INVALID_EQUIPMENT"], ["Tool C, past -1 days", "INVALID_TIME_RANGE"],
    ["設備 C 最近零天", "INVALID_TIME_RANGE"], ["Tool C 最近 7.5 天", "INVALID_TIME_RANGE"],
    ["設備 C 最近三點五天", "INVALID_TIME_RANGE"], ["Tool C, past 31 days", "INVALID_TIME_RANGE"],
    ["Tool C", "CLARIFICATION_REQUIRED"], ["last 7 days", "CLARIFICATION_REQUIRED"]
  ];
  for (const [i, [request, expected]] of requests.entries()) {
    if (i === 8) await reset();
    await ask(request, expected);
    await check("document.querySelector('#question').value === " + JSON.stringify(request), "original request retained");
  }
  await send("Page.reload");
  await shown("main h1", "Live Demo");
  await set("#role", "analyst");
  await js(`(async () => {
    const q = document.querySelector('#question');
    q.value = 'Tool B, past 7 days'; q.dispatchEvent(new Event('input',{bubbles:true}));
    const originalFetch = window.fetch;
    window.fetch = async (...args) => { if (String(args[0]).endsWith('tool-B.json')) await new Promise(r=>setTimeout(r,600)); return originalFetch(...args); };
    document.querySelector('#query').requestSubmit();
    await new Promise(resolve => setTimeout(resolve, 300));
    q.value = 'Tool A, past 12 days'; q.dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('#query').requestSubmit();
    window.fetch = originalFetch;
  })()`);
  await shown("#result", "Tool A · 12");
  await wait(750);
  await check("document.querySelector('#result').textContent.includes('Tool A · 12')", "older in-flight request cannot replace latest result");
  console.log("Equipment requests verified: " + requests.length + " parser cases; case handoff, permission, focus, draft, fallback, concurrency");

  const packages = await js(`(async () => {
    const { loadPackage, download } = await import('./equipment-demo.js');
    const failures = [];
    const originalCreate = URL.createObjectURL;
    const originalClick = HTMLAnchorElement.prototype.click;
    let blob;
    URL.createObjectURL = input => { blob = input; return originalCreate(input); };
    HTMLAnchorElement.prototype.click = () => {};
    try {
      for (const tool of ['A','B','C']) for (let days = 1; days <= 30; days++) {
        const { pkg, ...rest } = await loadPackage(tool, days);
        const name = download({pkg, ...rest});
        const [header, ...rows] = (await blob.text()).trim().split(/\\r?\\n/).map(line=>line.split(','));
        const col = id => header.indexOf(id);
        const query = rows.filter(row=>row[col('period')]==='window');
        const baseline = rows.filter(row=>row[col('period')]==='baseline');
        const first = pkg.baseline_window?.start ?? pkg.window.start;
        if (pkg.request.tool_id !== tool || pkg.request.lookback_days !== days ||
            name !== 'synthetic_tool_'+tool+'_'+days+'d_chamber_day.csv' || rows[0][col('day')] !== first ||
            !rows.every(row=>row[col('tool_id')]===tool && row[col('day')]<=pkg.window.end &&
              row[col('period')]===(row[col('day')]>=pkg.window.start?'window':'baseline')) ||
            query.length !== days*2 || query.reduce((n,row)=>n+Number(row[col('output_wafers')]),0) !== pkg.descriptive.kpi_window.output_wafers ||
            baseline.length !== (pkg.baseline_window?.days ?? 0)*2 || baseline.reduce((n,row)=>n+Number(row[col('output_wafers')]),0) !== (pkg.descriptive.kpi_baseline?.output_wafers ?? 0)) {
          failures.push([tool, days]);
        }
      }
    } finally { URL.createObjectURL = originalCreate; HTMLAnchorElement.prototype.click = originalClick; }
    return failures;
  })()`);
  assert.deepEqual(packages, [], "90 recorded packages agree with generated CSV");
  console.log("90/90 recorded packages verified against the generated CSV");

  await navigate("demo", "Live Demo");
  const prompts = [
    ["How does plasma etching work?", "電漿蝕刻原理是什麼？", "Plasma etching 的原理是什麼？", "rie-operation.svg", "wafer surface", "電漿激發"],
    ["What is the role of the throttle valve?", "節流閥的功能是什麼？", "Chamber 裡面的 throttle valve 是做什麼的？", "pressure-control-loop.svg", "exhaust conductance", "排氣流導"],
    ["How is chamber pressure controlled?", "腔體壓力如何控制？", "Chamber pressure 如何控制？", "pressure-control-loop.svg", "recipe setpoint", "配方設定值"],
    ["What factors affect chamber pressure stability?", "哪些因素影響腔體壓力穩定性？", "Chamber pressure 穩定性受什麼影響？", "pressure-control-loop.svg", "valve response", "閥門響應"]
  ];
  for (const [english, chinese, mixed, file, answer, answerZh] of prompts) {
    await reset();
    for (const [question, expected] of [[english, answer], [chinese, answerZh], [mixed, answerZh]]) {
      await ask(question, expected);
      await until(() => js("document.querySelector('#result img')?.naturalWidth"), file);
      await check("document.querySelector('#result img').src.endsWith(" + JSON.stringify(file) + ")", "question-specific loaded diagram");
      await check("[...document.querySelectorAll('#result .ref-list a')].length >= 2", "answer citations");
      if (file === "rie-operation.svg") await check("!document.querySelector('#result').textContent.includes('patent')", "Q1 does not mention the patent");
    }
  }
  console.log("12/12 knowledge prompts (four questions × EN/ZH-TW/Mixed) with loaded images and citations");
  await viewport(390, 844);
  await set("#ui-lang", "zh-Hant");
  await ask("電漿蝕刻原理是什麼？", "製程氣體受到電漿激發");
  await measure(390);
  await shot("390-zh-Hant-knowledge-result");
  await writeFile(resolve(runtime, "knowledge-result-zh-Hant.txt"), await js("document.querySelector('#result').innerText"));

  const pages = [["overview", "Investigate equipment", "用證據調查"], ["demo", "Live Demo", "操作 Demo"], ["equipment", "Live Demo", "操作 Demo"],
    ["case-study", "Tool C productivity investigation", "Tool C 產出下降調查"], ["architecture", "System architecture", "系統架構"],
    ["evaluation", "Evaluation", "評估"], ["improvement", "Continuous improvement", "持續改善"], ["references", "References", "參考資料"],
    ["dictionary", "References", "參考資料"], ["methodology", "Tool C productivity investigation", "Tool C 產出下降調查"],
    ["recorded", "Recorded Examples", "預存範例"], ["recorded-equipment", "Recorded Examples", "預存範例"]];
  const matrix = [];
  for (const [width, height] of [[1440,1000],[1280,900],[768,1024],[390,844],[360,800]]) {
    await viewport(width, height);
    for (const lang of ["en", "zh-Hant"]) {
      await set("#ui-lang", lang);
      for (const [page, heading, headingZh] of pages) {
        await navigate(page, lang === "en" ? heading : headingZh);
        await measure(width);
        if (page === "case-study") {
          await check("document.querySelectorAll('.case-steps > li > article').length === 6 && document.querySelectorAll('.case-figure a').length === 4", "six steps and four original charts");
        }
        if (page === "evaluation") {
          await check("new Set([...document.querySelectorAll('.table-wrap')].map(e=>e.ariaLabel)).size === 2", "distinguishable evaluation table names");
        }
        if (["case-study","recorded","recorded-equipment","improvement"].includes(page)) {
          await js("[...document.querySelectorAll('main details')].forEach(d=>d.open=true)");
          await measure(width);
          await check("(() => {const h=[...document.querySelectorAll('main :is(h1,h2,h3,h4)')].filter(e=>e.getClientRects().length).map(e=>Number(e.tagName[1])); return h.every((n,i)=>!i||n-h[i-1]<=1)})()", "visible heading order");
        }
        if (["demo","equipment"].includes(page) && width <= 390) {
          await check("document.querySelector('#submit').getBoundingClientRect().bottom <= innerHeight", "primary action in mobile first viewport");
        }
        if ((width === 390 || width === 1440) && ["overview", "demo", "equipment", "case-study"].includes(page)) await shot(width + "-" + lang + "-" + page);
        if (width === 390 && lang === "zh-Hant") {
          await writeFile(resolve(runtime, page + "-zh-Hant.txt"), await js("document.querySelector('main').innerText"));
        }
        matrix.push({width,height,lang,page});
      }
    }
    await set("#ui-lang", "en");
    await navigate("equipment", "Live Demo");
    await set("#scenario", "normal");
    await set("#role", "analyst");
    if (Number(await js("document.querySelector('#quota').textContent.split(' ')[0]")) < 2) {
      await set("#scenario", "quota");
      await ask(null, "QUOTA_EXCEEDED");
      await click("[data-reset]");
    }
    await js("document.querySelector('#question').focus()");
    await ask("Tool C over the past 7 days", "PARTIAL_DATA");
    if (width <= 760) await check("document.activeElement.id === 'result-heading'", "mobile focus moves to completed result");
    await measure(width);
    assert.ok(await js("document.querySelectorAll('#result details').length >= 7"), "equipment diagnostics");
    await js("[...document.querySelectorAll('#result details')].forEach(d=>d.open=true)");
    await measure(width);
    if (width === 390) {
      await js("document.querySelector('#result').scrollIntoView()");
      await shot("mobile-equipment");
    }
    await set("#ui-lang", "zh-Hant");
    await js("[...document.querySelectorAll('#result details')].forEach(d=>d.open=true)");
    await measure(width);
    if (width === 390) {
      await ask("設備 C 最近七天", "Tool C · 7 天");
      await shot("390-zh-Hant-equipment-result");
      await writeFile(resolve(runtime, "equipment-result-zh-Hant.txt"), await js("document.querySelector('#result').innerText"));
      await js("[...document.querySelectorAll('#result details')].forEach(d=>d.open=true)");
      await until(() => js("!!document.querySelector('#result .table-wrap[tabindex=\"0\"]')"), "overflowing equipment table");
      await js("document.querySelector('#result .table-wrap[tabindex=\"0\"]').focus()");
      assert.equal(await js("document.activeElement.tabIndex"), 0, "overflowing table is reachable by keyboard");
      await keys("ArrowRight", "ArrowRight", 39);
      await until(() => js("document.activeElement.scrollLeft > 0"), "keyboard scrolls the wide table region");
    }
    console.log(width + "×" + height + " · routes and expanded results · no page overflow");
  }
  await writeFile(resolve(runtime, "matrix.json"), JSON.stringify(matrix, null, 2));
  for (const [path, heading] of [["case-study/report.html", "Customer Findings Report"],
    ["case-study/notebook.html", "Tool productivity investigation"], ["static-demo.html", "Recorded Examples"]]) {
    await send("Page.navigate", { url: new URL(path, base).href });
    await shown("h1", heading);
  }
  const external = [...hrefs].filter(href => href.startsWith("https:"));
  const local = [...hrefs].filter(href => href.startsWith(base) && !new URL(href).hash);
  for (const href of local) {
    const response = await fetch(href, { method: "HEAD" });
    assert.ok(response.ok, href + " " + response.status);
  }
  await writeFile(resolve(runtime, "links.json"), JSON.stringify({ external, local, offsiteErrors, browserIconMissing }, null, 2));
  assert.deepEqual(localErrors, [], "local HTTP failures");
  assert.deepEqual(faults, [], "browser console errors");
  console.log("PASS · " + matrix.length + " viewport/language/route combinations · A–H, CSV, " + local.length + " local links, " + external.length +
    " external targets collected, " + offsiteErrors.length + " external network console issues");
  console.log("Evidence: " + runtime);
} finally {
  ws?.close();
  chromium.kill();
}
