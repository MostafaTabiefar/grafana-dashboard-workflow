import { existsSync, mkdirSync, openSync, closeSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { ROOT, Client, config, readJson, writeJson, model, panels, hash, summary } from './common.mjs';

export class Workflow {
  constructor({ root = ROOT, client = new Client(), log = console.log } = {}) {
    this.root = root; this.client = client; this.log = log;
    this.path = resolve(root, 'work/candidate.json');
  }
  load() { if (!existsSync(this.path)) throw new Error('No candidate. Run prepare first.'); return readJson(this.path); }
  save(c) { writeJson(this.path, c); }
  async fetch(uid) {
    if (!uid) throw new Error('Supply a live UID.');
    const full = await this.client.get(uid); model(full);
    full._workflow_source = await this.client.identity();
    writeJson(resolve(this.root, 'work/base.json'), full);
    this.log('Saved work/base.json; copy it to work/edited.json and edit the copy.');
  }
  prepare(basePath, editedPath, note = '') {
    if (existsSync(this.path) && this.load().preview && !this.load().closed) throw new Error('An active preview exists; review or discard it before preparing another candidate.');
    const full = readJson(basePath), base = model(full), dash = model(readJson(editedPath));
    if (dash.uid !== base.uid) throw new Error('Keep the live UID unchanged in the edited model.');
    const c = { base, dashboard: dash, folderUid: full.meta?.folderUid ?? null,
      source: full._workflow_source || null, note, createdAt: new Date().toISOString(), candidateHash: hash(dash) };
    this.save(c);
    this.log(`Prepared ${c.candidateHash}; local files only.`);
    summary(base, dash).forEach(line => this.log(line));
    return c;
  }
  async check(samplesPath, casesPath, offline = false) {
    const c = this.load();
    if (c.closed) throw new Error('Candidate is closed; prepare a new one.');
    // Revalidation is allowed after manual JSON edits, but a published preview must be recreated.
    if (c.preview && hash(c.dashboard) !== c.candidateHash) throw new Error('Candidate changed after staging; discard the preview and prepare again.');
    model(c.dashboard);
    const run = (script, args) => {
      const r = spawnSync(process.execPath, [resolve(this.root, 'tools', script), ...args], { encoding: 'utf8', timeout: 300000, windowsHide: true });
      if (r.stdout) this.log(r.stdout.trimEnd()); if (r.stderr) this.log(r.stderr.trimEnd());
      return r.status === 0 && !r.error;
    };
    const checkedHash = hash(c.dashboard);
    const jsOk = run('check_panels.mjs', [this.path, samplesPath]);
    const hasSQL = [...panels(c.dashboard)].some(p => (p.targets || []).some(t => t.rawSql));
    let sql = hasSQL ? 'pending' : 'not-applicable';
    let sqlSource = null;
    if (hasSQL && !offline && casesPath) {
      sqlSource = await this.client.identity();
      sql = run('validate_sql.mjs', [this.path, casesPath]) ? 'passed' : 'failed';
    }
    if (hash(this.load().dashboard) !== checkedHash) throw new Error('Candidate changed during validation. Rerun checks on immutable content.');
    c.candidateHash = hash(c.dashboard);
    c.validation = { hash: c.candidateHash, panelJS: jsOk ? 'passed' : 'failed', sql, sqlSource, at: new Date().toISOString() };
    this.save(c);
    this.log(`Validation: panelJS=${c.validation.panelJS}; SQL=${sql}`);
    if (!jsOk || sql === 'failed') throw new Error('Validation failed. Fix candidate or fixtures and rerun check.');
    return c.validation;
  }
  valid(c) {
    if (c.closed) throw new Error('Candidate is closed; prepare a new one.');
    if (hash(c.dashboard) !== c.candidateHash || c.validation?.hash !== c.candidateHash || c.validation?.panelJS !== 'passed'
      || !['passed', 'not-applicable'].includes(c.validation?.sql)) throw new Error('Run check for this exact candidate, including live SQL checks when applicable.');
  }
  async binding(c) {
    if (!c.base.uid || !Number.isInteger(c.base.version)) throw new Error('Online use requires a live UID and base version. Fetch a fresh base.');
    const identity = await this.client.identity();
    if (c.validation?.sql === 'passed' && hash(c.validation.sqlSource) !== hash(identity)) throw new Error('SQL checks ran on a different instance/organization. Revalidate on this destination.');
    if (c.source && hash(c.source) !== hash(identity)) throw new Error('Grafana instance or organization changed. Fetch and prepare again.');
    const full = await this.client.get(c.base.uid);
    if (hash(full.dashboard) !== hash(c.base) || (c.folderUid !== null && (full.meta.folderUid ?? '') !== c.folderUid)) {
      throw new Error('Live dashboard or folder changed from the base. Fetch, reapply edits and revalidate.');
    }
    return { full, identity };
  }
  async stage(folderOverride) {
    const c = this.load(); this.valid(c);
    if (c.preview) throw new Error('Preview already exists; use status.');
    const { full, identity } = await this.binding(c);
    const uid = `${c.base.uid.slice(0, 20)}-pv-${randomBytes(6).toString('hex')}`;
    if (!uid || uid === c.base.uid) throw new Error('Preview UID must differ from live.');
    const pv = structuredClone(c.dashboard);
    delete pv.id; delete pv.version; pv.uid = uid; pv.title = '[PREVIEW] ' + pv.title + ' (' + uid.slice(-6) + ')';
    const folderUid = folderOverride ?? full.meta.folderUid ?? '';
    // Persist identity before the request so a failed/ambiguous request remains recoverable.
    c.source = identity; c.folderUid = full.meta.folderUid ?? '';
    c.preview = { uid, folderUid, pending: true, expectedHash: hash(pv) }; this.save(c);
    await this.client.api('POST', '/api/dashboards/db', { dashboard: pv, folderUid, overwrite: false, message: 'preview for review' });
    const stored = await this.client.get(uid);
    const withoutServerFields = value => { const x = structuredClone(value); delete x.id; delete x.version; return x; };
    if (hash(withoutServerFields(stored.dashboard)) !== hash(withoutServerFields(pv))) throw new Error('Stored preview differs from the submitted model. Inspect the pending preview before recovery.');
    c.preview = { uid, folderUid, hash: hash(stored.dashboard), version: stored.dashboard.version,
      url: this.client.base + stored.meta.url };
    this.save(c);
    summary(c.base, c.dashboard).forEach(line => this.log(line));
    this.log(`Candidate: ${c.candidateHash}\nPREVIEW: ${c.preview.url}\nReview this preview before authorizing promote --approved.`);
    return c;
  }
  async preview(c) {
    if (!c.preview || c.preview.uid === c.base.uid || !c.preview.hash) throw new Error('No verified preview. If staging failed, inspect the recorded preview UID locally before recovery.');
    if (hash(await this.client.identity()) !== hash(c.source)) throw new Error('Grafana instance or organization changed.');
    const full = await this.client.get(c.preview.uid);
    if (hash(full.dashboard) !== c.preview.hash || (full.meta.folderUid ?? '') !== c.preview.folderUid) throw new Error('Preview changed externally; review and reconcile it before continuing.');
    return full;
  }
  async promote(approved = false) {
    if (!approved) throw new Error('Review the preview and obtain user authorization, then use promote --approved.');
    const c = this.load(); this.valid(c);
    if (c.promotionPending) throw new Error('A promotion response is unresolved. Inspect live state before reconciling or retrying.');
    await this.preview(c);
    const { full } = await this.binding(c);
    const backup = resolve(this.root, 'backups', `${c.base.uid}-v${full.dashboard.version}-${Date.now()}.json`);
    // UID is a server identifier, not a filesystem path.
    if (!/^[\w-]+$/.test(c.base.uid)) throw new Error('UID contains unsupported characters.');
    writeJson(backup, full);
    const dash = { ...structuredClone(c.dashboard), uid: c.base.uid, id: full.dashboard.id, version: full.dashboard.version };
    c.promotionPending = { at: new Date().toISOString(), expectedBaseVersion: full.dashboard.version }; this.save(c);
    const res = await this.client.api('POST', '/api/dashboards/db', { dashboard: dash, folderUid: full.meta.folderUid ?? '', overwrite: false, message: (c.note || 'promoted after review').slice(0, 480) });
    if (!Number.isInteger(res.version)) throw new Error('Unexpected save response. Check live status before retrying.');
    c.closed = 'promoted'; c.promotionPending = null; c.promotedVersion = res.version; this.save(c);
    this.log(`Saved live v${res.version}. Backup: ${backup}`);
    // Preview cleanup is separate: its failure must never trigger a second live save.
    try { await this.preview(c); await this.client.api('DELETE', `/api/dashboards/uid/${encodeURIComponent(c.preview.uid)}`); c.previewDeleted = true; this.save(c); }
    catch { this.log('Live save succeeded. Preview cleanup needs local inspection; do not promote again.'); }
    return c;
  }
  async discard() {
    const c = this.load();
    if (c.closed) throw new Error('Candidate is closed.');
    if (c.promotionPending) throw new Error('Resolve the pending promotion by inspecting live state before discarding.');
    if (c.preview) { await this.preview(c); await this.client.api('DELETE', `/api/dashboards/uid/${encodeURIComponent(c.preview.uid)}`); }
    c.closed = 'discarded'; this.save(c); this.log('Candidate discarded; live dashboard unchanged.');
  }
  status() {
    const c = this.load();
    this.log(JSON.stringify({ uid: c.base.uid, baseVersion: c.base.version, hash: c.candidateHash, validation: c.validation || null,
      preview: c.preview || null, promotionPending: c.promotionPending || null, closed: c.closed || null }, null, 2));
    summary(c.base, c.dashboard).forEach(line => this.log(line));
  }
}

const HELP = `Run from this folder; file arguments resolve from the current directory.
node tools/workflow.mjs inspect <dashboard.json>
node tools/workflow.mjs fetch <live-uid>                 # read-only network -> work/base.json
node tools/workflow.mjs prepare <base.json> <edited.json> [note]
node tools/workflow.mjs check <samples.json> [--cases <cases.json>] [--offline]
node tools/workflow.mjs stage                            # creates a separate remote preview
node tools/workflow.mjs status                           # local manifest and diff
node tools/workflow.mjs promote --approved               # only after review authorization
node tools/workflow.mjs discard                          # deletes this recorded preview
node --test tests/*.test.mjs                             # synthetic tests, no live server`;
export async function main(args = process.argv.slice(2)) {
  const [cmd, ...rest] = args;
  const wf = new Workflow();
  if (!cmd || ['--help', 'help'].includes(cmd)) { console.log(HELP); return; }
  if (cmd === 'inspect' && rest.length === 1) {
    const d = model(readJson(rest[0]));
    console.log(JSON.stringify({ uid: d.uid, title: d.title, version: d.version, panels: [...panels(d)].map(p => ({ id: p.id, title: p.title, type: p.type, targets: (p.targets || []).map(t => t.refId) })) }, null, 2)); return;
  }
  if (cmd === 'fetch' && rest.length === 1) return wf.fetch(rest[0]);
  if (cmd === 'prepare' && [2, 3].includes(rest.length)) return wf.prepare(...rest);
  if (cmd === 'check') {
    const sample = rest.shift(); let cases; let offline = false;
    while (rest.length) { const flag = rest.shift(); if (flag === '--offline') offline = true;
      else if (flag === '--cases' && rest.length) cases = rest.shift(); else throw new Error('Unknown or incomplete check argument: ' + flag); }
    if (!sample) throw new Error('Supply samples.json.');
    return wf.check(sample, cases, offline);
  }
  if (cmd === 'stage' && !rest.length) return wf.stage(config().PREVIEW_FOLDER_UID);
  if (cmd === 'status' && !rest.length) return wf.status();
  if (cmd === 'promote' && rest.length === 1 && rest[0] === '--approved') return wf.promote(true);
  if (cmd === 'discard' && !rest.length) return wf.discard();
  throw new Error('Unknown command or arguments.\n' + HELP);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let lock;
  const lockPath = resolve(ROOT, 'work/workflow.lock');
  try {
    if (['fetch','prepare','check','stage','promote','discard'].includes(process.argv[2])) {
      mkdirSync(resolve(ROOT, 'work'), { recursive: true });
      lock = openSync(lockPath, 'wx');
    }
    await main();
  } catch (e) {
    console.error(e.code === 'EEXIST' ? 'Another workflow command holds work/workflow.lock. Inspect the active process before recovering a stale lock.' : e.message);
    process.exitCode = 1;
  } finally { if (lock !== undefined) { closeSync(lock); unlinkSync(lockPath); } }
}
