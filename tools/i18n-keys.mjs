// Every text the game asks the translator for: the literals inside tr('…') in the code, and the names that come from data.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), RU = /[А-Яа-яЁё]/;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

/** Map of key → where it is used */
export async function keys() {
  const out = new Map(), add = (k, w) => { if (k && RU.test(k) && !out.has(k)) out.set(k, w); };
  for (const f of walk(path.join(ROOT, 'src'))) {
    if (f.includes(`${path.sep}lang${path.sep}`)) continue; const s = fs.readFileSync(f, 'utf8'), w = path.relative(ROOT, f);
    for (const m of s.matchAll(/\btr\(\s*'((?:[^'\\]|\\.)*)'/g)) add(m[1].replace(/\\'/g, "'"), w);
    for (const m of s.matchAll(/\btr\([^'`)][^,)]* \? '((?:[^'\\]|\\.)*)' : '((?:[^'\\]|\\.)*)'/g)) { add(m[1], w); add(m[2], w); }
  }
  const { CARS } = await import('../src/core/specs.js'); for (const c of Object.values(CARS)) { add(c.cls, 'car class'); add(c.blurb, 'car description'); }
  const { DIFF } = await import('../src/core/session.js'); for (const d of Object.values(DIFF)) add(d.name, 'opponent level');
  for (const m of read('src/core/session.js').match(/const NAMES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)) add(m[1], 'opponent name'); add('Ты', 'the player in tables');
  for (const [f, w] of [['src/render/cameras.js', 'camera'], ['src/render/quality.js', 'graphics level'], ['src/render/sky.js', 'time of day']]) for (const m of read(f).matchAll(/name: '([^']+)'/g)) add(m[1], w);
  for (const f of fs.readdirSync(path.join(ROOT, 'public/tracks')).filter((x) => x.endsWith('.json'))) {
    const d = JSON.parse(read(`public/tracks/${f}`)), id = f.replace(/(-info)?\.json$/, ''); add(d.place, `place of ${id}`); if (!/^\d/.test(d.opened || '')) add(d.opened, `note on ${id}`);
    for (const L of Array.isArray(d.layouts) ? d.layouts : Object.values(d.layouts || {})) { add(L.name, `layout of ${id}`); for (const n of L.names || []) add(n[1], `street in ${id}`); }
  }
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) for (const [k, w] of await keys()) console.log(`${w}\t${k}`);
