// Edit a dashboard's code as plain files: every long string (SQL, panel JavaScript, Handlebars, CSS) becomes one file,
// and pack puts the edited files back. Works on any classic dashboard JSON, including a work/edited.json copy.
//
//   node tools/split.mjs unpack <dashboard.json> <src-dir>          write <src-dir>/panels/NN-title/query-A.sql, getOption.js, ...
//   node tools/split.mjs pack   <src-dir> <dashboard.json> [out]    put edited files back (into out, default: the same file)
//
// <src-dir>/_map.json records where each file belongs and a hash of what was written. pack refuses when a file AND its
// place in the JSON both changed since unpack (keep one), refreshes files whose JSON changed, and never touches anything else.
// A variable's `definition` that mirrors its query is kept in step with it.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { resolve, dirname, extname, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { readJson, writeJson, model, panels } from './common.mjs';

const EXT = { rawSql: '.sql', query: '.sql', definition: '.sql', getOption: '.js', afterRender: '.js', helpers: '.js',
  styles: '.css', content: '.html', defaultContent: '.html' };
const MAP = '_map.json';
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const lf = (s) => s.replace(/\r\n/g, '\n');
const slug = (s, n = 40) => String(s || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, n).replace(/-+$/, '');
const isCode = (v) => typeof v === 'string' && (v.includes('\n') || v.length > 200);

function* codeStrings(obj, path = []) {
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      const v = obj[i]; yield* codeStrings(v, [...path, v && typeof v === 'object' && v.refId ? { refId: v.refId } : i]);
    }
  } else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) { if (!path.length && k === 'panels') continue; yield* codeStrings(v, [...path, k]); }
  } else if (isCode(obj)) yield [path, obj];
}
function fileName(path) {
  if (path.length === 3 && path[0] === 'targets' && path[1]?.refId && ['rawSql', 'query'].includes(path[2])) return `query-${path[1].refId}.sql`;
  const parts = path.filter((x) => x !== 'options').map((x) => (typeof x === 'object' ? x.refId : String(x)));
  const last = [...path].reverse().find((x) => typeof x === 'string') || '';
  return parts.join('.') + (EXT[last] || '.txt');
}
function locate(d, loc) {
  let obj = loc.panel !== undefined ? [...panels(d)].find((p) => p.id === loc.panel) : (d.templating?.list || []).find((v) => v.name === loc.var);
  if (!obj) throw new Error(`Its place is gone: ${JSON.stringify(loc)}. Run unpack again.`);
  for (const el of loc.path.slice(0, -1)) {
    obj = typeof el === 'object' ? (obj || []).find((x) => x && x.refId === el.refId) : obj?.[el];
    if (obj === undefined || obj === null) throw new Error(`Its place is gone: ${JSON.stringify(loc)}. Run unpack again.`);
  }
  return [obj, loc.path.at(-1)];
}
export function explode(d) {
  const out = [], used = new Set();
  const add = (file, loc, value, mirror) => {
    const ext = extname(file), base = file.slice(0, file.length - ext.length); let f = file;
    for (let n = 2; used.has(f.toLowerCase()); n++) f = `${base}-${n}${ext}`;
    used.add(f.toLowerCase()); out.push({ file: f, loc, value, ...(mirror ? { mirror } : {}) });
  };
  for (const v of d.templating?.list || []) {
    const name = slug(v.name, 60) || 'var';
    const q = v.query && typeof v.query === 'object' ? (v.query.rawSql || v.query.query) : v.query;
    for (const [path, val] of codeStrings(v)) {
      if (path.length === 1 && path[0] === 'definition' && val === q) continue;               // written back from the query
      const isQuery = path[0] === 'query' && (path.length === 1 || ['rawSql', 'query'].includes(path[1]));
      add(`variables/${isQuery ? name + '.sql' : name + '.' + fileName(path)}`, { var: v.name, path }, val,
        isQuery && v.definition === val ? [['definition']] : undefined);
    }
  }
  [...panels(d)].forEach((p, i) => {
    const folder = `panels/${String(i + 1).padStart(2, '0')}-${slug(p.title) || slug(String(p.type || '').split('-').pop()) || 'panel'}`;
    for (const [path, val] of codeStrings(p)) add(`${folder}/${fileName(path)}`, { panel: p.id, path }, val);
  });
  return out;
}
export function unpack(dashPath, srcDir) {
  const d = model(readJson(dashPath));
  if (existsSync(resolve(srcDir, MAP))) rmSync(srcDir, { recursive: true, force: true });
  const entries = explode(d).map((x) => {
    const path = resolve(srcDir, x.file); mkdirSync(dirname(path), { recursive: true });
    const eol = !x.value.endsWith('\n'); writeFileSync(path, x.value + (eol ? '\n' : ''), 'utf8');
    return { file: x.file, loc: x.loc, sha: sha(lf(x.value)), eol, ...(x.mirror ? { mirror: x.mirror } : {}) };
  });
  mkdirSync(srcDir, { recursive: true });
  writeFileSync(resolve(srcDir, MAP), JSON.stringify({ note: 'written by tools/split.mjs unpack; do not edit', version: d.version ?? null, entries }, null, 1) + '\n');
  return entries.length;
}
export function pack(srcDir, dashPath, outPath = dashPath) {
  const full = readJson(dashPath), d = model(full), map = readJson(resolve(srcDir, MAP));
  const changed = [], refreshed = [], conflicts = [];
  for (const e of map.entries) {
    const fp = resolve(srcDir, e.file);
    if (!existsSync(fp)) throw new Error(`${e.file} is missing. Restore it or unpack again.`);
    let text = lf(readFileSync(fp, 'utf8')); if (e.eol && text.endsWith('\n')) text = text.slice(0, -1);
    const [obj, key] = locate(d, e.loc), cur = lf(String(obj[key] ?? ''));
    const fileChanged = sha(text) !== e.sha, jsonChanged = sha(cur) !== e.sha;
    if (fileChanged && jsonChanged && text !== cur) conflicts.push(e.file);
    else if (fileChanged && text !== cur) {
      obj[key] = text; for (const m of e.mirror || []) { const [o, k] = locate(d, { ...e.loc, path: m }); o[k] = text; }
      e.sha = sha(text); changed.push(e.file);
    } else if (jsonChanged && !fileChanged) {
      writeFileSync(fp, cur + (e.eol ? '\n' : ''), 'utf8'); e.sha = sha(cur); refreshed.push(e.file);
    }
  }
  if (conflicts.length) throw new Error('Both the file and the dashboard JSON changed for:\n  ' + conflicts.join('\n  ') + '\nKeep one: revert the file, or unpack again.');
  if (changed.length || outPath !== dashPath) writeJson(outPath, full);
  writeFileSync(resolve(srcDir, MAP), JSON.stringify(map, null, 1) + '\n');
  return { changed, refreshed };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [cmd, a, b, c] = process.argv.slice(2);
    if (cmd === 'unpack' && a && b && !c) console.log(`Wrote ${unpack(a, b)} files to ${b}.`);
    else if (cmd === 'pack' && a && b) {
      const r = pack(a, b, c || b);
      r.changed.forEach((f) => console.log('  packed', f)); r.refreshed.forEach((f) => console.log('  refreshed from JSON', f));
      if (!r.changed.length && !r.refreshed.length) console.log('  nothing to pack');
    } else throw new Error('Usage: node tools/split.mjs unpack <dashboard.json> <src-dir> | pack <src-dir> <dashboard.json> [out.json]');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
