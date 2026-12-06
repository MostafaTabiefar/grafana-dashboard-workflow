import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { Workflow } from '../tools/workflow.mjs';
import { model, panels, hash, summary, writeJson } from '../tools/common.mjs';
import { check } from '../tools/check_panels.mjs';
import { validate, substitute } from '../tools/validate_sql.mjs';

const clone = structuredClone;
const base = () => ({ dashboard: { id: 1, uid: 'unit-test', version: 7, title: 'Orders', panels: [{ id: 2, title: 'Orders', type: 'stat', targets: [] }] }, meta: { folderUid: 'folder' } });
class Fake {
  constructor() { this.base = 'https://example.invalid/grafana'; this.orgId = 1; this.docs = new Map([['unit-test', base()]]); this.calls = []; }
  async identity() { return { base: this.base, orgId: this.orgId }; }
  async get(uid) { if (!this.docs.has(uid)) throw new Error('404'); return clone(this.docs.get(uid)); }
  async api(method, path, body) {
    this.calls.push({ method, path, body: clone(body) });
    if (method === 'DELETE') { this.docs.delete(decodeURIComponent(path.split('/').pop())); return {}; }
    assert.equal(path, '/api/dashboards/db');
    assert.equal(body.overwrite, false);
    const d = clone(body.dashboard), prev = this.docs.get(d.uid);
    if (prev && d.version !== prev.dashboard.version) throw new Error('HTTP 412');
    d.id = d.id || 200; d.version = (prev?.dashboard.version || 0) + 1;
    this.docs.set(d.uid, { dashboard: d, meta: { folderUid: body.folderUid, url: '/d/' + d.uid + '/x' } });
    return { version: d.version, url: '/d/' + d.uid + '/x' };
  }
}
function setup(t) {
  const root = mkdtempSync(resolve(tmpdir(), 'grafana-workflow-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const live = base(), edited = base(); edited.dashboard.panels[0].title = 'Orders changed';
  writeJson(resolve(root, 'base.json'), live); writeJson(resolve(root, 'edited.json'), edited);
  const client = new Fake(), wf = new Workflow({ root, client, log() {} });
  wf.prepare(resolve(root, 'base.json'), resolve(root, 'edited.json'), 'test edit');
  const c = wf.load(); c.validation = { hash: c.candidateHash, panelJS: 'passed', sql: 'not-applicable' }; wf.save(c);
  return { wf, client, root };
}
test('stage isolates UID/id/version; promotion backs up and preserves folder', async t => {
  const { wf, client, root } = setup(t); const c = await wf.stage();
  assert.notEqual(c.preview.uid, 'unit-test');
  const sent = client.calls[0].body.dashboard;
  assert.equal(sent.id, undefined); assert.equal(sent.version, undefined);
  assert.equal(client.docs.get('unit-test').dashboard.version, 7);
  await wf.promote(true);
  assert.equal(client.docs.get('unit-test').dashboard.version, 8);
  assert.equal(client.docs.get('unit-test').meta.folderUid, 'folder');
  assert.equal(wf.load().closed, 'promoted');
  assert.equal(client.docs.has(c.preview.uid), false);
  assert.equal(readdirSync(resolve(root, 'backups')).length, 1);
  await assert.rejects(wf.promote(true), /closed/);
});
test('missing authorization blocks promotion without mutation', async t => {
  const { wf, client } = setup(t); await wf.stage(); const n = client.calls.length;
  await assert.rejects(wf.promote(), /authorization/); assert.equal(client.calls.length, n);
});
test('stale live content blocks stage and stale version blocks promotion', async t => {
  const { wf, client } = setup(t);
  client.docs.get('unit-test').dashboard.title = 'Other edit';
  await assert.rejects(wf.stage(), /changed/); assert.equal(client.calls.length, 0);
  client.docs.set('unit-test', base()); await wf.stage();
  client.docs.get('unit-test').dashboard.version++;
  await assert.rejects(wf.promote(true), /changed/);
  assert.equal(client.docs.get('unit-test').dashboard.panels[0].title, 'Orders');
});
test('instance/org change and preview edit block mutation', async t => {
  const { wf, client } = setup(t); const c = await wf.stage();
  client.orgId = 2; await assert.rejects(wf.promote(true), /organization/);
  client.orgId = 1; client.docs.get(c.preview.uid).dashboard.title = 'Edited externally';
  await assert.rejects(wf.discard(), /externally/);
  assert(client.docs.has(c.preview.uid));
});
test('candidate hash and pending SQL cannot pass staging', async t => {
  const { wf } = setup(t); let c = wf.load(); c.dashboard.title = 'Tampered'; wf.save(c);
  await assert.rejects(wf.stage(), /exact candidate/);
  c.candidateHash = hash(c.dashboard); c.validation = { hash: c.candidateHash, panelJS: 'passed', sql: 'pending' }; wf.save(c);
  await assert.rejects(wf.stage(), /exact candidate/);
});
test('discard cannot target live UID and preserves live after valid discard', async t => {
  const { wf, client } = setup(t); const c = await wf.stage();
  c.preview.uid = 'unit-test'; wf.save(c); await assert.rejects(wf.discard(), /verified preview/);
  c.preview.uid = [...client.docs.keys()].find(k => k !== 'unit-test'); wf.save(c);
  await wf.discard(); assert.equal(wf.load().closed, 'discarded'); assert.equal(client.docs.size, 1);
});
test('failed stage retains attempted UID and does not mutate live', async t => {
  const { wf, client } = setup(t); client.api = async () => { throw new Error('network failed'); };
  await assert.rejects(wf.stage(), /network failed/);
  assert.equal(wf.load().preview.pending, true);
  assert.notEqual(wf.load().preview.uid, 'unit-test');
  assert.equal(client.docs.get('unit-test').dashboard.version, 7);
});
test('cleanup failure leaves promoted state closed against a second save', async t => {
  const { wf, client } = setup(t); await wf.stage(); const original = client.api.bind(client);
  client.api = (method, ...args) => { if (method === 'DELETE') throw new Error('delete denied'); return original(method, ...args); };
  await wf.promote(true); assert.equal(wf.load().closed, 'promoted');
  await assert.rejects(wf.promote(true), /closed/);
  assert.equal(client.docs.get('unit-test').dashboard.version, 8);
});
test('recursive panel model and diff include nested changes and title', () => {
  const a = base().dashboard; a.panels = [{ id: 10, type: 'row', panels: a.panels }];
  const b = clone(a); b.panels[0].panels[0].title = 'Nested edit'; b.title = 'Renamed';
  assert.equal([...panels(model(a))].length, 2);
  assert(summary(a, b).some(s => s.includes('panel 2')));
  assert(summary(a, b).includes('~ dashboard.title'));
  b.panels.push({ id: 2 }); assert.throws(() => model(b), /duplicate/);
  assert.throws(() => model({ spec: { elements: {} } }), /classic/);
});
test('SQL fragments are format-specific and missing fragments fail', () => {
  const sql = 'SELECT $n, ${n:raw}, ${n:sqlstring} WHERE $__timeFilter(t)';
  assert.equal(substitute(sql, { n: 1, 'n:raw': 2, 'n:sqlstring': "'a'" }), "SELECT 1, 2, 'a' WHERE $__timeFilter(t)");
  assert.throws(() => substitute(sql, { n: 1 }), /n:raw/);
});
test('nested SQL targets resolve explicit datasources; output omits row values', async () => {
  const d = base().dashboard;
  d.panels = [{ id: 10, panels: [{ id: 2, datasource: { uid: '${ds}' }, targets: [{ refId: 'B', rawSql: 'SELECT ${x:raw}', format: 'time_series' }] }] }];
  const output = [], requests = [];
  const client = { async api(...args) { requests.push(args); return { results: { B: { frames: [{ data: { values: [['PRIVATE-ROW']] } }] } } }; } };
  const cfg = { datasources: { '${ds}': { uid: 'real', type: 'mssql' } }, cases: { narrow: { variables: { 'x:raw': '1' }, from: 'past', to: 'then' } } };
  assert.deepEqual(await validate(d, cfg, client, s => output.push(s)), { runs: 1, failures: 0 });
  assert.equal(requests[0][2].queries[0].format, 'time_series'); assert.equal(requests[0][2].from, 'past');
  assert(!output.join().includes('PRIVATE-ROW'));
  delete cfg.datasources; assert.equal((await validate(d, cfg, client, () => {})).failures, 1);
});
const ec = code => ({ id: 3, type: 'volkovlabs-echarts-panel', options: { getOption: code } });
const fixtures = { panels: { 3: ['rows'] }, samples: { rows: { Value: [0, null, -1, '2'] } } };
test('panel harness exercises nested rows, zero rows and no frames', async () => {
  const d = base().dashboard; d.panels = [{ id: 10, panels: [ec('return { series: [{type:"line",data:context.panel.data.series[0]?.fields[0].values || []}] };')] }];
  const output = []; assert.equal(await check(d, fixtures, s => output.push(s)), 0);
  assert(output.some(s => s.includes('zero-rows'))); assert(output.some(s => s.includes('no-frames')));
});
test('missing/malformed fixtures, nonfinite options and JS exceptions fail', async () => {
  const d = base().dashboard; d.panels = [ec('return { series: [] };')];
  assert(await check(d, { panels: {}, samples: {} }, () => {}) > 0);
  assert(await check(d, { panels: {3:['missing']}, samples: {} }, () => {}) > 0);
  assert(await check(d, { panels: {3:['rows']}, samples: { rows: {a:[1],b:[]} } }, () => {}) > 0);
  d.panels = [ec('return { x: NaN };')]; assert(await check(d, fixtures, () => {}) > 0);
  d.panels = [ec('throw new Error("broken")')]; assert(await check(d, fixtures, () => {}) > 0);
});
test('Business Text runtime rejection and bad textContent both fail', async () => {
  const d = base().dashboard;
  d.panels = [{id:3,type:'marcusolsson-dynamictext-panel', options:{afterRender:'return Promise.reject(new Error("broken"))'}}];
  assert(await check(d, fixtures, () => {}) > 0);
  d.panels[0].options.afterRender = 'context.element.textContent = "NaN"';
  assert(await check(d, fixtures, () => {}) > 0);
});
test('SQL evidence from another instance or organization cannot stage', async t => {
  const { wf } = setup(t); const c = wf.load();
  c.validation.sql = 'passed'; c.validation.sqlSource = {base:'https://other.invalid',orgId:1}; wf.save(c);
  await assert.rejects(wf.stage(), /different instance/);
});
test('uncertain live write is recorded and cannot be retried or discarded blindly', async t => {
  const { wf, client } = setup(t); await wf.stage();
  client.api = async () => { throw new Error('response lost'); };
  await assert.rejects(wf.promote(true), /response lost/);
  assert(wf.load().promotionPending);
  await assert.rejects(wf.promote(true), /unresolved/);
  await assert.rejects(wf.discard(), /pending promotion/);
});
test('unexpected stored preview content remains pending rather than approved', async t => {
  const { wf, client } = setup(t); const original = client.api.bind(client);
  client.api = async (...args) => { const r = await original(...args); const pv = [...client.docs.keys()].find(k => k !== 'unit-test'); if (pv) client.docs.get(pv).dashboard.title = 'Unexpected rewrite'; return r; };
  await assert.rejects(wf.stage(), /differs/); assert.equal(wf.load().preview.pending, true);
});
