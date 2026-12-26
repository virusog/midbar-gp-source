import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { CARS } from '../src/core/specs.js'; import { sponsorOf } from '../src/render/sponsors.js';
test('every car starts in the blue of the title partner', () => {
  const blue = fs.readFileSync(new URL('../src/render/brand.js', import.meta.url), 'utf8').match(/BLUE = '(#\w+)'/)[1];
  assert.equal(Object.keys(CARS).length, 8);
  for (const c of Object.values(CARS)) { assert.equal(c.color, blue, c.id); assert.equal(sponsorOf(c.color), -1, c.id); }
});
