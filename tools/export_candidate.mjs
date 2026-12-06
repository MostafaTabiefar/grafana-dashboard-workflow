import { readJson, model, writeJson } from './common.mjs';
if (process.argv.length !== 4) { console.error('Usage: node tools/export_candidate.mjs <candidate.json> <output.json>'); process.exitCode = 1; }
else { try { writeJson(process.argv[3], model(readJson(process.argv[2]))); console.log('Exported dashboard model.'); } catch(e) { console.error(e.message); process.exitCode = 1; } }
