// Merges shard outputs of analyse-cop-labels.ts into scripts/data/cop-analysis.json.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
const MAIN = 'scripts/data/cop-analysis.json';
const out = existsSync(MAIN) ? JSON.parse(readFileSync(MAIN, 'utf8')) : {};
for (const f of readdirSync('scripts/data').filter(f => /^cop-analysis\.\d+\.json$/.test(f))) Object.assign(out, JSON.parse(readFileSync(`scripts/data/${f}`, 'utf8')));
writeFileSync(MAIN, JSON.stringify(out));
console.log(`${Object.keys(out).length} positions`);
