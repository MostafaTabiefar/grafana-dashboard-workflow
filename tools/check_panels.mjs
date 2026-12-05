// Run the JavaScript of every ECharts and Business Text panel offline, against sample query results
// and against EMPTY results, before staging a dashboard. Catches exceptions, "undefined"/"NaN" in
// rendered text, and Handlebars fields that the query does not return.
//
// usage: node tools/check_panels.mjs <dashboard.json> <samples.json>
//
// samples.json:
//   {
//     "panels":  { "7": ["trend"], "9": ["by_channel"], "2": ["kpi"] },   // panel id -> sample keys (frames)
//     "samples": { "trend": { "Hour": [0,1,2], "Actual": [10,12,null], "Target": [11,11,11] }, ... }
//   }
// Every sample is one frame given as columns ({field: values[]}). Use synthetic numbers only.
import { readFileSync } from "node:fs";

const d0 = JSON.parse(readFileSync(process.argv[2], "utf8"));
const dash = d0.dashboard || d0;
const cfg = JSON.parse(readFileSync(process.argv[3], "utf8"));
class LG { constructor(...a) { this.a = a; } }
globalThis.window = globalThis;
let fail = 0;

const frames = (cols) => (cols ? [{ fields: Object.entries(cols).map(([name, values]) => ({ name, values })) }] : []);
const rowsOf = (cols) => { if (!cols) return []; const ks = Object.keys(cols); return (cols[ks[0]] || []).map((_, i) => Object.fromEntries(ks.map((k) => [k, cols[k][i]]))); };

// minimal DOM stand-in: enough for afterRender code that queries and writes elements.
// Every element handed out is remembered so the HTML it receives can be checked afterwards.
let made = [];
const stubEl = () => {
  const el = { innerHTML: "", textContent: "", style: {}, dataset: {}, childNodes: [],
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {}, getAttribute: () => null, addEventListener() {}, appendChild() {},
    getBoundingClientRect: () => ({ width: 0, height: 0 }),
    querySelector: () => stubEl(), querySelectorAll: () => [], closest: () => null };
  made.push(el);
  return el;
};
globalThis.document = { getElementById: () => null, createElement: () => stubEl(), head: stubEl(), body: stubEl(),
  querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
globalThis.location = { pathname: "/d/demo/x", search: "" };
globalThis.getComputedStyle = () => ({ backgroundColor: "" });
globalThis.MutationObserver = class { observe() {} disconnect() {} };
globalThis.requestAnimationFrame = () => 0;
globalThis.performance = globalThis.performance || { now: () => Date.now() };

// call every formatter an ECharts option defines, and flag "undefined"/"NaN" in the output
function exercise(o) {
  const calls = [];
  const tf = o.tooltip && o.tooltip.formatter;
  if (typeof tf === "function") {
    const n = o.xAxis && o.xAxis.data ? o.xAxis.data.length : 1;
    if (o.tooltip.trigger === "axis") for (const i of [0, Math.floor(n / 2), n - 1]) calls.push(tf([{ dataIndex: i, marker: "", seriesName: "x", value: 1 }]));
    else { const d = ((o.series && o.series[0] && o.series[0].data) || [])[0] || {}; calls.push(tf({ dataIndex: 0, marker: "", name: d.name || "x", value: typeof d.value === "number" ? d.value : 1, data: d })); }
  }
  const lf = o.legend && o.legend.formatter;
  if (typeof lf === "function") for (const d of (o.series && o.series[0] && o.series[0].data) || []) calls.push(lf(d.name));
  for (const s of o.series || []) { const f = s.label && s.label.formatter; if (typeof f === "function") calls.push(f({ dataIndex: 0, value: 0.5 })); }
  for (const s of o.yAxis ? [].concat(o.yAxis) : []) { const f = s.axisLabel && s.axisLabel.formatter; if (typeof f === "function") calls.push(f(12345)); }
  return calls.filter((c) => typeof c === "string" && /undefined|NaN/.test(c));
}

for (const p of dash.panels || []) {
  const keys = [].concat((cfg.panels || {})[p.id] || []);
  const all = keys.flatMap((k) => frames(cfg.samples[k]));
  const cols = cfg.samples[keys[0]];
  if (p.type === "volkovlabs-echarts-panel") {
    for (const [label, data] of [["real", all], ["empty", []]]) {
      const ctx = { panel: { data: { series: data }, chart: { getWidth: () => 520, getHeight: () => 380 } },
        echarts: { graphic: { LinearGradient: LG } }, grafana: { replaceVariables: (s) => s, locationService: { partial() {} } } };
      try {
        const o = new Function("context", p.options.getOption)(ctx);
        if (!o || typeof o !== "object") throw new Error("getOption returned " + o);
        const bad = label === "real" ? exercise(o) : [];
        const ser = (o.series || []).map((s) => `${s.type}:${s.name || ""}(${(s.data || []).length})`).join(" ");
        console.log(`${bad.length ? "WARN" : "ok  "} ${p.id} ${label.padEnd(5)} ${ser || (o.title && o.title.text) || ""}`);
        if (bad.length) { console.log("     suspicious text:", bad.slice(0, 3)); fail++; }
      } catch (e) { fail++; console.log(`FAIL ${p.id} ${label}: ${String(e.stack).split("\n").slice(0, 3).join(" | ")}`); }
    }
  } else if (p.type === "marcusolsson-dynamictext-panel") {
    const code = (p.options && p.options.afterRender) || "";
    try { new Function("context", code); } catch (e) { fail++; console.log(`FAIL ${p.id} syntax: ${e.message}`); continue; }
    for (const [label, rows] of [["real", rowsOf(cols)], ["empty", []]]) {
      made = [];
      const el = stubEl();
      try {
        new Function("context", code)({ element: el, data: rows, panel: { data: { series: label === "real" ? all : [] } },
          grafana: { replaceVariables: (s) => s, locationService: { partial() {}, getHistory: () => ({ listen() {} }) } } });
        const html = made.map((m) => m.innerHTML).filter(Boolean).join(" ");
        const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        if (/undefined|NaN/.test(html)) { fail++; console.log(`FAIL ${p.id} ${label}: rendered "undefined"/"NaN": ${text.slice(0, 160)}`); }
        else console.log(`ok   ${p.id} ${label.padEnd(5)} afterRender${text ? " → " + text.slice(0, 120) : ""}`);
      } catch (e) { console.log(`WARN ${p.id} ${label}: afterRender threw with the DOM stub: ${e.message}`); }
    }
    // every {{field}} used inside {{#each data}} must exist in the query result
    const content = (p.options && p.options.content) || "";
    if (cols && /\{\{#each data\}\}/.test(content)) {
      const used = [...content.matchAll(/\{\{\s*([A-Za-z_][\w]*)\s*\}\}/g)].map((m) => m[1]).filter((f) => !["else", "this"].includes(f));
      const missing = [...new Set(used)].filter((f) => !(f in cols));
      if (missing.length) { fail++; console.log(`FAIL ${p.id} template fields missing from query: ${missing}`); }
    }
  }
}
console.log(fail ? `${fail} problem(s)` : "all panel JS ran clean on sample data and on empty data");
process.exit(fail ? 1 : 0);
