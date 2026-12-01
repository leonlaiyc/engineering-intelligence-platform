import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

if (!process.env.EIP_CHROMIUM) throw new Error("Set EIP_CHROMIUM to a Chromium executable");
const base = process.env.EIP_PREVIEW_URL ?? "http://127.0.0.1:4173/engineering-intelligence-platform/";
const runtime = resolve("var", "demo-browser-" + Date.now());
const images = resolve("docs", "demo-screenshots");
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
      if (entry.source === "network" && entry.url?.startsWith("https:")) offsiteErrors.push(entry.url);
      else faults.push(entry.text);
    }
    if (m.method === "Network.responseReceived" && m.params.response.status >= 400) {
      const { url, status } = m.params.response;
      if (url.startsWith(base)) localErrors.push({ url, status });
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
    await click("#submit");
    await check("document.querySelector('#result').getAttribute('aria-busy') === 'true'", "loading state");
    await shown("#result", expected);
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
  await ask(null, "電漿活化");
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
  await set("#tool", "A");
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
  await click('#result a[href="#recorded"]');
  await shown("main", "Recorded mock provider output");
  await check("!!document.querySelector('[data-export]')", "recorded export as Analyst");
  await set("#recorded-role", "viewer");
  await check("!document.querySelector('[data-export]')", "recorded export hidden as Viewer");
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

  const pages = [["overview", "Investigate equipment"], ["demo", "Live Demo"], ["equipment", "Live Demo"],
    ["case-study", "Tool C productivity investigation"], ["architecture", "System architecture"],
    ["evaluation", "Evaluation"], ["improvement", "Continuous improvement"], ["references", "References"],
    ["dictionary", "References"], ["methodology", "Tool C productivity investigation"], ["recorded", "Recorded Examples"]];
  for (const [width, height] of [[1440,1000],[1280,900],[768,1024],[390,844],[360,800]]) {
    await viewport(width, height);
    for (const [page, heading] of pages) {
      await navigate(page, heading);
      await measure(width);
      if (page === "case-study") {
        await check("document.querySelectorAll('.steps details').length === 6 && document.querySelectorAll('.problem-tree li').length === 8", "six steps and four branches");
        await js("[...document.querySelectorAll('main details')].forEach(d=>d.open=true)");
        await measure(width);
        if (width === 1440) await shot("desktop-case-study");
      }
      if (width === 390 && page === "overview") await shot("mobile-overview");
    }
    await navigate("equipment", "Live Demo");
    await set("#scenario", "normal");
    await set("#role", "analyst");
    if (Number(await js("document.querySelector('#quota').innerText.split(' ')[0]")) < 2) {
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
    if (width <= 390) {
      await set("#ui-lang", "zh-Hant");
      await measure(width);
      await set("#ui-lang", "en");
    }
    console.log(width + "×" + height + " · routes and expanded results · no page overflow");
  }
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
  await writeFile(resolve(runtime, "links.json"), JSON.stringify({ external, local, offsiteErrors }, null, 2));
  assert.deepEqual(localErrors, [], "local HTTP failures");
  assert.deepEqual(faults, [], "browser console errors");
  console.log("PASS · A–H, CSV, " + local.length + " local links, " + external.length +
    " external targets collected, " + offsiteErrors.length + " external network console issues");
  console.log("Evidence: " + runtime);
} finally {
  ws?.close();
  chromium.kill();
}
