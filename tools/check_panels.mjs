// Trusted local panel code only: this is a test harness, NOT a security sandbox.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readJson, model, panels } from './common.mjs';

function makeFrame(cols) {
  const entries = Object.entries(cols);
  if (!entries.length || entries.some(([, v]) => !Array.isArray(v) || v.length !== entries[0][1].length)) throw new Error('Sample columns must be nonempty arrays of equal length.');
  return { fields: entries.map(([name, values]) => ({ name, values })) };
}
function badText(value) { return typeof value === 'string' && /\b(?:undefined|NaN)\b/.test(value); }
function inspect(value, path = 'option', seen = new Set()) {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`${path}: nonfinite number`);
  if (badText(value)) throw new Error(`${path}: suspicious text ${value.slice(0, 100)}`);
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  for (const [key, child] of Object.entries(value)) inspect(child, `${path}.${key}`, seen);
}
function dom() {
  const made = [];
  const element = () => {
    const el = { innerHTML: '', textContent: '', style: {}, dataset: {}, childNodes: [],
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      setAttribute() {}, getAttribute: () => null, addEventListener() {}, appendChild() {},
      getBoundingClientRect: () => ({ width: 520, height: 380 }),
      querySelector: () => element(), querySelectorAll: () => [], closest: () => null };
    made.push(el); return el;
  };
  const root = element();
  globalThis.window = globalThis;
  globalThis.document = { createElement: element, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], head: element(), body: element(), addEventListener() {} };
  globalThis.location = { pathname: '/d/demo/x', search: '' };
  globalThis.getComputedStyle = () => ({ backgroundColor: '' });
  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  globalThis.requestAnimationFrame = () => 0;
  return { root, made };
}
function exercise(o) {
  for (const legend of [].concat(o.legend || [])) {
    if (typeof legend.formatter === 'function') {
      const names = legend.data || [].concat(o.series || []).flatMap(s => (s.data || []).map(v => v?.name).filter(Boolean));
      for (const item of names) inspect(legend.formatter(typeof item === 'string' ? item : item.name), 'legend.formatter');
    }
  }
  const tooltip = o.tooltip;
  if (typeof tooltip?.formatter === 'function') {
    const x = [].concat(o.xAxis || [])[0];
    const n = Math.max(1, x?.data?.length || 0);
    for (const i of new Set([0, Math.floor(n / 2), n - 1])) {
      const item = { dataIndex: i, marker: '', name: 'sample', seriesName: 'sample', value: 1, data: { name: 'sample', value: 1 } };
      inspect(tooltip.formatter(tooltip.trigger === 'axis' ? [item] : item), 'tooltip.formatter');
    }
  }
  for (const s of [].concat(o.series || [])) {
    if (typeof s.label?.formatter === 'function') inspect(s.label.formatter({ dataIndex: 0, name: 'sample', value: 1, data: s.data?.[0] }), 'label.formatter');
  }
  for (const axis of [].concat(o.xAxis || [], o.yAxis || [])) {
    if (typeof axis.axisLabel?.formatter === 'function') inspect(axis.axisLabel.formatter(12345, 0), 'axisLabel.formatter');
  }
}
export async function check(d, cfg, log = console.log) {
  model(d); let failures = 0, count = 0;
  for (const p of panels(d)) {
    if (!['volkovlabs-echarts-panel', 'marcusolsson-dynamictext-panel'].includes(p.type)) continue;
    count++;
    try {
      const keys = cfg.panels?.[p.id];
      if (!Array.isArray(keys) || !keys.length) throw new Error('Missing explicit panel sample mapping.');
      const sample = keys.map(k => { if (!cfg.samples?.[k]) throw new Error(`Unknown sample key: ${k}`); return makeFrame(cfg.samples[k]); });
      const empty = sample.map(f => ({ fields: f.fields.map(x => ({ ...x, values: [] })) }));
      for (const [label, data] of [['sample', sample], ['zero-rows', empty], ['no-frames', []]]) {
        try {
          const { root, made } = dom();
          const fields = data[0]?.fields || [];
          const rows = (fields[0]?.values || []).map((_, i) => Object.fromEntries(fields.map(f => [f.name, f.values[i]])));
          const context = { element: root, data: rows,
            panel: { data: { series: data }, chart: { getWidth: () => 520, getHeight: () => 380 } },
            echarts: { graphic: { LinearGradient: class { constructor(...args) { this.args = args; } } } },
            grafana: { replaceVariables: s => s, locationService: { partial() {}, getHistory: () => ({ listen() {} }) } } };
          if (p.type === 'volkovlabs-echarts-panel') {
            if (typeof p.options?.getOption !== 'string') throw new Error('Missing supported options.getOption code.');
            const option = await new Function('context', p.options.getOption)(context);
            if (!option || typeof option !== 'object') throw new Error('getOption must return an option object.');
            inspect(option); exercise(option);
          } else {
            await new Function('context', p.options?.afterRender || '')(context);
            for (const el of made) { inspect(el.innerHTML, 'innerHTML'); inspect(el.textContent, 'textContent'); }
          }
          log(`ok panel ${p.id} ${label}`);
        } catch (e) { failures++; log(`FAIL panel ${p.id} ${label}: ${e.message}`); }
      }
      if (p.type === 'marcusolsson-dynamictext-panel' && /\{\{#(?:each data|with data\.\[0\])\}\}/.test(p.options?.content || '')) {
        const fields = new Set(sample[0].fields.map(f => f.name));
        for (const [, name] of (p.options.content.matchAll(/\{\{\s*([A-Za-z_]\w*)\s*\}\}/g))) {
          if (!['else', 'this'].includes(name) && !fields.has(name)) throw new Error(`Template field missing from first frame: ${name}`);
        }
      }
    } catch (e) { failures++; log(`FAIL panel ${p.id}: ${e.message}`); }
  }
  log(`${count} supported custom panel(s), ${failures} failure(s). Built-in and other plugin panels require visual inspection.`);
  return failures;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 4) throw new Error('Usage: node tools/check_panels.mjs <dashboard.json> <samples.json>');
    process.exitCode = await check(model(readJson(process.argv[2])), readJson(process.argv[3])) ? 1 : 0;
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
