import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { unpack, pack } from '../tools/split.mjs';
import { writeJson, readJson } from '../tools/common.mjs';

const SQL = 'SELECT region,\n  COUNT(*) AS orders\nFROM dbo.fact_order\nGROUP BY region';
const VAR = 'SELECT DISTINCT region\nFROM dbo.dim_region';
const dash = () => ({ uid: 'split-test', title: 'Split', version: 3,
  templating: { list: [{ name: 'region', type: 'query', query: VAR, definition: VAR }] },
  panels: [{ id: 10, type: 'row', title: 'Row', panels: [{ id: 2, title: 'Orders by region', type: 'volkovlabs-echarts-panel',
    targets: [{ refId: 'A', rawSql: SQL }], options: { getOption: 'const d = 1;\nreturn {};' } }] }] });
function setup(t) {
  const dir = mkdtempSync(resolve(tmpdir(), 'split-test-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const json = resolve(dir, 'dashboard.json'), src = resolve(dir, 'src'); writeJson(json, dash());
  return { dir, json, src, n: unpack(json, src) };
}
test('unpack writes nested panel code and variable queries as files', t => {
  const { src, n } = setup(t);
  assert.equal(n, 3);
  assert.equal(readFileSync(resolve(src, 'panels/02-orders-by-region/query-A.sql'), 'utf8'), SQL + '\n');
  assert(existsSync(resolve(src, 'panels/02-orders-by-region/getOption.js')));
  assert(existsSync(resolve(src, 'variables/region.sql')));
});
test('pack applies file edits, keeps definition in step and leaves the rest alone', t => {
  const { json, src } = setup(t);
  writeFileSync(resolve(src, 'panels/02-orders-by-region/query-A.sql'), SQL.replace('COUNT(*)', 'COUNT_BIG(*)') + '\n');
  writeFileSync(resolve(src, 'variables/region.sql'), VAR + '\nORDER BY region\n');
  const r = pack(src, json); assert.equal(r.changed.length, 2);
  const d = readJson(json);
  assert.match(d.panels[0].panels[0].targets[0].rawSql, /COUNT_BIG/);
  assert.equal(d.templating.list[0].definition, d.templating.list[0].query);
  assert.equal(d.panels[0].panels[0].options.getOption, 'const d = 1;\nreturn {};');
  assert.equal(pack(src, json).changed.length, 0);
});
test('a file and its JSON both changed is a conflict; a JSON-only change refreshes the file', t => {
  const { json, src } = setup(t); const d = readJson(json);
  d.panels[0].panels[0].options.getOption = 'return { changed: true };\n'; writeJson(json, d);
  assert.deepEqual(pack(src, json).refreshed, ['panels/02-orders-by-region/getOption.js']);
  d.panels[0].panels[0].targets[0].rawSql = 'SELECT 1\nAS other'; writeJson(json, d);
  writeFileSync(resolve(src, 'panels/02-orders-by-region/query-A.sql'), 'SELECT 2\nAS mine\n');
  assert.throws(() => pack(src, json), /Both the file and the dashboard JSON changed/);
});
