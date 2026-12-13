// Screenshot a Grafana dashboard with local headless Chrome over the DevTools protocol. No npm packages (Node 22+).
// usage: node tools/screenshot.mjs <dashboard-uid> <out.png> [width] [theme]
//
// env:
//   GRAFANA_URL, GRAFANA_TOKEN, GRAFANA_ORG_ID   (or a .env file in the repo root)
//   SHOT_QS       extra query string, e.g. "from=now%2Fd&to=now&var-region=$__all"
//   SHOT_WAIT     ms to wait for queries before capturing (default 60000)
//   SHOT_H        viewport height (default 1450)
//   CHROME_PATH   Chrome/Edge executable (default: common Windows/macOS/Linux locations)
//   SHOT_DEBUG=1  log HTTP errors, JS exceptions, console errors and slow requests
//   SHOT_RELOAD   ms: after the first load, reload the page and capture this many ms later (what a viewer sees while
//                 the queries run again; use it to check panels that keep their last result while loading)
//   SHOT_EVAL     JS expression evaluated in the page before the capture (result is printed)
//
// Screenshots show whatever data the dashboard shows: save them under work/ and only publish shots taken on demo data.
import { spawn } from "node:child_process";
import { existsSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { config } from "./common.mjs";

Object.assign(process.env, Object.fromEntries(Object.entries(config()).filter(([k]) => process.env[k] === undefined)));
const { GRAFANA_URL, GRAFANA_TOKEN, GRAFANA_ORG_ID } = process.env;
if (!GRAFANA_URL || !GRAFANA_TOKEN) { console.error("Set GRAFANA_URL and GRAFANA_TOKEN"); process.exit(1); }
const [uid, out = "shot.png", width = "1920", theme = "dark"] = process.argv.slice(2);
if (!uid) { console.error("usage: node tools/screenshot.mjs <uid> <out.png> [width] [theme]"); process.exit(1); }
const qs = process.env.SHOT_QS ? process.env.SHOT_QS + "&" : "";
const url = `${GRAFANA_URL.replace(/\/$/, "")}/d/${uid}/x?${qs}kiosk&theme=${theme}`;

const CANDIDATES = [process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const CHROME = CANDIDATES.find((p) => p && existsSync(p));
if (!CHROME) { console.error("Chrome not found; set CHROME_PATH"); process.exit(1); }

const WAIT = +(process.env.SHOT_WAIT || 60000), H = +(process.env.SHOT_H || 1450);
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, "--hide-scrollbars",
  `--user-data-dir=${mkdtempSync(join(tmpdir(), "gshot-"))}`, `--window-size=${width},${H}`, "about:blank"], { stdio: "ignore" });
const RELOAD = +(process.env.SHOT_RELOAD || 0);
setTimeout(() => { console.log("hard timeout"); try { chrome.kill(); } catch {} process.exit(2); }, WAIT + RELOAD + 60000).unref?.();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    await sleep(200);
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch {}
  }
  if (!target) throw new Error("Chrome did not start");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map(); const reqs = new Map(); const slow = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); return; }
    if (!process.env.SHOT_DEBUG) return;
    const p = d.params || {};
    if (d.method === "Network.requestWillBeSent") reqs.set(p.requestId, { url: p.request.url, t: p.timestamp });
    if (d.method === "Network.responseReceived" && p.response.status >= 400) console.log("HTTP", p.response.status, p.response.url.slice(0, 160));
    if (d.method === "Network.loadingFinished" && reqs.has(p.requestId)) { const r = reqs.get(p.requestId); if (p.timestamp - r.t > 3) slow.push((p.timestamp - r.t).toFixed(1) + "s " + r.url.slice(0, 140)); reqs.delete(p.requestId); }
    if (d.method === "Runtime.exceptionThrown") console.log("EXC", p.exceptionDetails?.exception?.description?.slice(0, 200));
    if (d.method === "Runtime.consoleAPICalled" && p.type === "error") console.log("CONSOLE", JSON.stringify(p.args.map((a) => a.value ?? a.description)).slice(0, 300));
  };
  const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });

  await send("Network.enable");
  await send("Network.setBypassServiceWorker", { bypass: true });
  await send("Network.setExtraHTTPHeaders", { headers: { Authorization: `Bearer ${GRAFANA_TOKEN}`, ...(GRAFANA_ORG_ID ? { "X-Grafana-Org-Id": GRAFANA_ORG_ID } : {}) } });
  await send("Emulation.setDeviceMetricsOverride", { width: +width, height: H, deviceScaleFactor: 1, mobile: false });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Page.navigate", { url });
  await sleep(WAIT);
  if (RELOAD) { reqs.clear(); await send("Page.reload", { ignoreCache: false }); await sleep(RELOAD); }
  if (process.env.SHOT_EVAL) { const e = await send("Runtime.evaluate", { expression: process.env.SHOT_EVAL, returnByValue: true }); console.log("EVAL", JSON.stringify(e.result.result.value ?? e.result)); }
  const shot = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(out, Buffer.from(shot.result.data, "base64"));
  console.log("saved", out, `${width}x${H}`);
  if (process.env.SHOT_DEBUG) { console.log("slow:", slow.join(" | ")); console.log("still pending:", [...reqs.values()].map((r) => r.url.slice(0, 140)).join(" | ")); }
  ws.close(); chrome.kill(); process.exit(0);
} finally {
  chrome.kill();
}
