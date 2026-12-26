// test helper: same data, read from disk
import fs from 'node:fs';
const root = new URL('../../public/tracks/', import.meta.url);
const bin = (f) => { const b = fs.readFileSync(new URL(f, root)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
export function loadNode(id) { const data = JSON.parse(fs.readFileSync(new URL(id + '.json', root))); return { data, bufs: { near: bin(data.near.file), cover: data.near.cover && bin(data.near.cover) } }; }
