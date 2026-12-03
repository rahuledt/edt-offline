// Runs before every build: loads each serverless function so a syntax or
// import error fails the deploy (the last good version stays live) instead
// of breaking every store screen.
import { readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve('api');
let bad = 0;
for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
  try { await import(pathToFileURL(path.join(dir, f)).href); } catch (e) { bad++; console.error(`✗ api/${f}: ${e.message}`); }
}
if (bad) { console.error(`${bad} API file(s) failed to load — stopping the build.`); process.exit(1); }
console.log('✓ API files load');
