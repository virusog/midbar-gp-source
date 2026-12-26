// Writes dist/sw.js with the full precache list: after the first visit the game runs without a network.
// The trailer is left to the browser: Safari asks for a film in ranges, which this cache cannot give.
// The soundtrack is left out: src/music.js keeps every tune in a cache of its own once it has been played.
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
const D = new URL('../dist/', import.meta.url).pathname, files = []; const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (f.name !== 'sw.js' && !f.name.startsWith('.')) files.push(path.relative(D, p)); } }; walk(D); files.sort();
const h = createHash('sha256'); for (const f of files) h.update(f).update(fs.readFileSync(D + f)); const v = h.digest('hex').slice(0, 12), skip = /(greek|latin-ext|cyrillic-ext|italic|^music\/|^trailer\/)/, list = files.filter((f) => !skip.test(f)), size = list.reduce((a, f) => a + fs.statSync(D + f).size, 0);
fs.writeFileSync(D + 'sw.js', `const C='midbar-gp-${v}',F=${JSON.stringify(['./', ...list.map((f) => './' + f)])};
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>Promise.all(F.map(u=>fetch(u+'?v='+C,{cache:'reload'}).then(r=>{if(!r.ok)throw new Error(u);return c.put(u,r)})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('midbar-gp-')&&n!==C).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin||/\\/trailer\\//.test(r.url))return;
  if(r.mode==='navigate'&&!/\\/(privacy|support)\\.html$/.test(new URL(r.url).pathname)){e.respondWith(caches.match('./index.html',{ignoreVary:true}).then(m=>m||fetch(r)));return;}
  e.respondWith(caches.match(r,{ignoreSearch:true,ignoreVary:true}).then(m=>m||fetch(r)));});
`); console.log(`sw.js: ${list.length} files, ${(size / 1e6).toFixed(1)} MB, version ${v}`);
