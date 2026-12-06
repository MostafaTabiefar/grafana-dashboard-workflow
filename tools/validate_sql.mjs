import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Client, readJson, model, panels } from './common.mjs';

// Case values are EXACT rendered fragments, keyed by expression (including formatter).
// Do not guess Grafana interpolation semantics or execute unresolved queries.
export function substitute(sql, variables = {}) {
  return sql.replace(/\$\{([^}]+)\}|\$([A-Za-z_]\w*)/g, (token, braced, bare) => {
    const key = braced || bare;
    if (!Object.hasOwn(variables, key)) {
      // Preserve known backend macros; Grafana's datasource expands these.
      if (!braced && /^__(time|unixEpoch)/.test(key)) return token;
      throw new Error(`Missing rendered fragment for ${token}`);
    }
    if (typeof variables[key] !== 'string' && typeof variables[key] !== 'number') throw new Error(`Fragment ${key} must be a string or number.`);
    return String(variables[key]);
  });
}
export async function validate(d, cfg, client = new Client(), log = console.log) {
  model(d);
  if (!cfg.cases || !Object.keys(cfg.cases).length) throw new Error('At least one SQL case is required.');
  let failures = 0, runs = 0;
  for (const p of panels(d)) for (const t of p.targets || []) {
    if (!t.rawSql) continue;
    for (const [label, c] of Object.entries(cfg.cases)) {
      runs++;
      const prefix = `panel ${p.id} ${t.refId || '?'} [${label}]`;
      try {
        const key = String(t.datasource?.uid || p.datasource?.uid || '');
        const ds = c.datasources?.[key] || cfg.datasources?.[key] || t.datasource || p.datasource;
        if (!ds?.uid || !ds.type || String(ds.uid).includes('$')) throw new Error('Unresolved datasource; map its original UID in cases.datasources.');
        const sql = substitute(t.rawSql, c.variables);
        const query = { ...t, refId: t.refId || 'A', datasource: ds, rawSql: sql };
        const start = performance.now();
        const res = await client.api('POST', '/api/ds/query', {
          from: c.from || cfg.from || 'now-1h', to: c.to || cfg.to || 'now', queries: [query] });
        const r = res.results?.[query.refId];
        if (!r || r.error || (r.status && r.status >= 400)) throw new Error('Datasource reported a query error; inspect Query Inspector locally.');
        const frames = r.frames || [];
        const rows = frames.reduce((n, f) => n + (f.data?.values?.[0]?.length || 0), 0);
        const seconds = (performance.now() - start) / 1000;
        log(`ok ${prefix}: ${seconds.toFixed(2)}s, ${rows} row(s), ${frames.length} frame(s)${seconds > 10 ? ' [slow: review query]' : ''}`);
      } catch (e) { failures++; log(`FAIL ${prefix}: ${e.message}`); }
    }
  }
  log(`${runs} SQL run(s), ${failures} failure(s). Non-SQL targets and variable queries are outside this checker.`);
  return { runs, failures };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 4) throw new Error('Usage: node tools/validate_sql.mjs <dashboard.json> <cases.json>');
    process.exitCode = (await validate(model(readJson(process.argv[2])), readJson(process.argv[3]))).failures ? 1 : 0;
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
