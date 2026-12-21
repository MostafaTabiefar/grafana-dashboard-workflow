import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const readJson = (path) => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${randomUUID()}.tmp`;
  writeFileSync(temp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  renameSync(temp, path);
}
const canonical = (v) => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;
export const hash = (value) => createHash('sha256').update(JSON.stringify(canonical(value)) ?? 'undefined').digest('hex');
export function model(value) {
  const d = value.dashboard || value;
  if (!d || !Array.isArray(d.panels) || typeof d.title !== 'string') {
    throw new Error('Expected classic dashboard JSON with title and panels (or a {dashboard, meta} response). Schema v2 is unsupported.');
  }
  const ids = new Set();
  for (const p of panels(d)) {
    if (!Number.isInteger(p.id) || ids.has(p.id)) throw new Error(`Missing or duplicate panel id: ${p.id}`);
    ids.add(p.id);
  }
  return d;
}
export function* panels(d) {
  for (const p of d.panels || []) { yield p; yield* panels(p); }
}
export function config(root = ROOT) {
  const env = { ...process.env };
  const path = resolve(root, '.env');
  if (existsSync(path)) for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return env;
}
export class Client {
  constructor(env = config()) {
    this.base = (env.GRAFANA_URL || '').replace(/\/+$/, '');
    this.token = env.GRAFANA_TOKEN || '';
    this.org = env.GRAFANA_ORG_ID || '';
  }
  async api(method, path, body) {
    if (!this.base || !this.token) throw new Error('Set GRAFANA_URL and GRAFANA_TOKEN in local .env or environment.');
    const url = new URL(this.base);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw new Error('GRAFANA_URL must be an HTTP(S) base URL without credentials, query or fragment.');
    }
    const res = await fetch(this.base + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(120000),
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json',
        ...(this.org ? { 'X-Grafana-Org-Id': this.org } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    // Do not echo response bodies: query errors may contain private SQL or data.
    if (!res.ok) {
      const error = new Error(`Grafana ${method} ${path}: HTTP ${res.status}; inspect details locally.`);
      error.status = res.status;
      throw error;
    }
    const raw = await res.text();
    return raw ? JSON.parse(raw) : {};
  }
  get(uid) { return this.api('GET', `/api/dashboards/uid/${encodeURIComponent(uid)}`); }
  async identity() {
    const org = await this.api('GET', '/api/org');
    if (!Number.isInteger(org.id) || org.id < 1) throw new Error('Grafana organization identity could not be verified.');
    return { base: this.base, orgId: org.id };
  }
}
export function summary(old, next) {
  const a = new Map([...panels(old)].map(p => [p.id, p]));
  const b = new Map([...panels(next)].map(p => [p.id, p]));
  const lines = [];
  for (const [id, p] of a) if (!b.has(id)) lines.push(`- panel ${id}: ${p.title || ''}`);
  for (const [id, p] of b) {
    if (!a.has(id)) lines.push(`+ panel ${id}: ${p.title || ''}`);
    else if (hash(a.get(id)) !== hash(p)) {
      const before = a.get(id);
      const keys = [...new Set([...Object.keys(before), ...Object.keys(p)])].filter(k => hash(before[k]) !== hash(p[k]));
      lines.push(`~ panel ${id}: ${p.title || ''} [${keys.join(', ')}]`);
    }
  }
  for (const key of [...new Set([...Object.keys(old), ...Object.keys(next)])]) {
    if (!['panels', 'version', 'id'].includes(key) && hash(old[key]) !== hash(next[key])) lines.push(`~ dashboard.${key}`);
  }
  return lines.length ? lines : ['(no changes)'];
}
