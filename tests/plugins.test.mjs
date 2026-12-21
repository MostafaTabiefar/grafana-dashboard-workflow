import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { Workflow } from '../tools/workflow.mjs';
import { Client, ROOT, hash, writeJson } from '../tools/common.mjs';

const id = 'volkovlabs-echarts-panel';
const dashboard = () => ({ uid: 'test', title: 'Test', version: 1,
  panels: [{ id: 1, type: 'row', collapsed: true, panels: [{ id: 2, type: id }] }] });
const response = () => ({ id, type: 'panel', enabled: false, info: { version: 'test' } });

test('nested ECharts dependency uses per-plugin settings; panel enabled:false is valid', async () => {
  const calls = [];
  const wf = new Workflow({ client: { async api(...args) { calls.push(args); return response(); } }, log() {} });
  assert.equal(await wf.plugins(dashboard()), 'installed');
  assert.deepEqual(calls, [['GET', `/api/plugins/${id}/settings`]]);
});

test('offline and dashboards without ECharts do not contact a server', async () => {
  const logs = [];
  const wf = new Workflow({ client: { api() { assert.fail('unexpected network call'); } }, log: s => logs.push(s) });
  assert.equal(await wf.plugins(dashboard(), true), 'pending');
  assert.match(logs.join('\n'), /grafana cli plugins install/);
  assert.match(logs.join('\n'), /pending/);
  assert.equal(await wf.plugins({ title: 'Native', panels: [{ id: 1, type: 'stat' }] }), 'not-applicable');
});

test('absence, permission, network and malformed responses give setup guidance without leaking errors', async () => {
  for (const status of [404, 401, 403, 500, undefined]) {
    const wf = new Workflow({ client: { async api() { throw Object.assign(new Error('PRIVATE'), { status }); } }, log() {} });
    await assert.rejects(wf.plugins(dashboard()), error => {
      assert.match(error.message, status === 404 ? /missing or endpoint unavailable/ : /unverified/);
      assert.match(error.message, /docs\/plugin-setup.md/);
      assert(!error.message.includes('PRIVATE'));
      return true;
    });
  }
  for (const value of [null, {}, { id: 'other', type: 'panel' }, { id, type: 'app' }]) {
    const wf = new Workflow({ client: { async api() { return value; } }, log() {} });
    await assert.rejects(wf.plugins(dashboard()), /unexpected settings/);
  }
});

test('stage blocks absent plugins before writes; promotion rechecks after successful stage', async t => {
  const root = mkdtempSync(resolve(tmpdir(), 'grafana-plugins-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const base = { dashboard: dashboard(), meta: { folderUid: '' } };
  writeJson(resolve(root, 'base.json'), base);
  writeJson(resolve(root, 'edited.json'), base);
  let installed = false, writes = 0, preview;
  const client = {
    base: 'https://example.invalid',
    async identity() { return { base: this.base, orgId: 1 }; },
    async get(uid) { return structuredClone(uid === 'test' ? base : preview); },
    async api(method, path, body) {
      if (method === 'GET') {
        if (!installed) throw Object.assign(new Error('missing'), { status: 404 });
        return response();
      }
      writes++;
      preview = { dashboard: { ...body.dashboard, id: 5, version: 1 }, meta: { folderUid: '', url: '/d/preview' } };
      return { version: 1 };
    },
  };
  const wf = new Workflow({ root, client, log() {} });
  wf.prepare(resolve(root, 'base.json'), resolve(root, 'edited.json'));
  const c = wf.load(); c.validation = { hash: hash(c.dashboard), panelJS: 'passed', sql: 'not-applicable' }; wf.save(c);
  await assert.rejects(wf.stage(), /ECharts plugin/);
  assert.equal(writes, 0); assert.equal(wf.load().preview, undefined);
  installed = true;
  await wf.stage(); assert.equal(writes, 1);
  installed = false;
  await assert.rejects(wf.promote(true), /ECharts plugin/);
  assert.equal(writes, 1); assert.equal(wf.load().promotionPending, undefined);
});

test('Client HTTP errors expose status without response bodies', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response('PRIVATE', { status: 403 });
  try {
    await assert.rejects(new Client({ GRAFANA_URL: 'https://example.invalid', GRAFANA_TOKEN: 'synthetic' }).api('GET', '/api/plugins/test/settings'), error => {
      assert.equal(error.status, 403); assert(!error.message.includes('PRIVATE')); return true;
    });
  } finally { globalThis.fetch = original; }
});

test('check records offline dependency as pending; connected check refuses an unavailable plugin', async t => {
  const root = mkdtempSync(resolve(tmpdir(), 'grafana-plugin-check-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(resolve(ROOT, 'tools'), resolve(root, 'tools'), { recursive: true });
  const dash = dashboard();
  dash.panels[0].panels[0].options = { getOption: 'return { series: [] };' };
  writeJson(resolve(root, 'base.json'), dash);
  writeJson(resolve(root, 'edited.json'), dash);
  const samples = resolve(root, 'samples.json');
  writeJson(samples, { panels: { 2: ['rows'] }, samples: { rows: { value: [1] } } });
  let calls = 0;
  const wf = new Workflow({ root, client: { async api() { calls++; throw Object.assign(new Error('missing'), { status: 404 }); } }, log() {} });
  wf.prepare(resolve(root, 'base.json'), resolve(root, 'edited.json'));
  const result = await wf.check(samples, undefined, true);
  assert.equal(result.panelJS, 'passed'); assert.equal(result.echarts, 'pending'); assert.equal(calls, 0);
  await assert.rejects(wf.check(samples), /ECharts plugin/);
  assert.equal(calls, 1);
});
