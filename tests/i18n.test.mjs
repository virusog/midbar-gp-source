import test from 'node:test'; import assert from 'node:assert/strict';
import { keys } from '../tools/i18n-keys.mjs'; import { DICTS, translate, lapsText, lang } from '../src/i18n.js';

const K = await keys(), RU = /[А-Яа-яЁё]/, HE = /[\u0590-\u05FF]/, marks = (s) => (s.match(/\{\d\}/g) || []).sort().join(), tags = (s) => (s.match(/<\/?[a-z]+>/g) || []).sort().join();
const said = (v, k) => (typeof v === 'function' ? v(...(k.match(/\{\d\}/g) || []).map((_, i) => i + 2)) : v);

test('outside a browser the game speaks its source language', () => { assert.equal(lang, 'ru'); assert.ok(K.size > 300, 'the texts of the game are found'); });

for (const [code, d] of Object.entries(DICTS)) {
  test(`${code}: every text of the game is translated, and nothing is left over`, () => {
    const missing = [...K.keys()].filter((k) => !Object.hasOwn(d, k)), extra = Object.keys(d).filter((k) => !K.has(k));
    assert.deepEqual(missing, [], 'texts with no translation'); assert.deepEqual(extra, [], 'translations nobody asks for');
  });
  test(`${code}: translations keep the places for numbers and the markup, and carry no Russian`, () => {
    for (const [k, v] of Object.entries(d)) {
      const s = said(v, k); assert.equal(typeof s, 'string', k); assert.ok(s.trim(), `empty: ${k}`); assert.ok(!RU.test(s), `Russian left in: ${s}`); assert.equal(tags(s), tags(k), `markup of: ${k}`);
      if (typeof v === 'string') assert.equal(marks(v), marks(k), `places of: ${k}`); else assert.ok(!/\{\d\}|undefined|NaN/.test(s), `unfilled: ${s}`);
      if (code === 'en') assert.ok(!HE.test(s), `Hebrew in English: ${s}`);
      if (k.length > 25 || /[!?:]$/.test(k)) assert.equal(/[.!?:]$/.test(s), /[.!?:]$/.test(k), `end punctuation of: ${k}`); // short ones may end in an abbreviation
    }
  });
}

test('en: places and lap counts read as English', () => {
  const t = (s, ...a) => translate(DICTS.en, s, a);
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map((n) => t('{0}-е место', n)), ['1st place', '2nd place', '3rd place', '4th place', '11th place', '12th place', '13th place', '21st place', '22nd place', '23rd place', '101st place', '111th place']);
  assert.equal(t('В рейтинге: {0}-е место из {1}', 3, 40), 'Leaderboard: 3rd of 40'); assert.equal(t('из {0} кр.', 1), 'of 1 lap'); assert.equal(t('из {0} кр.', 5), 'of 5 laps');
  assert.equal(lapsText(1, 'en'), '1 lap'); assert.equal(lapsText(3, 'en'), '3 laps'); assert.equal(t('До рекорда {0} с', '0.512'), '0.512 s off your best');
});

test('he: one lap, two laps and many are three different forms', () => {
  assert.equal(lapsText(1, 'he'), 'הקפה אחת'); assert.equal(lapsText(2, 'he'), 'שתי הקפות'); assert.equal(lapsText(5, 'he'), '5 הקפות');
  assert.equal(translate(DICTS.he, 'из {0} кр.', [1]), 'מתוך הקפה אחת'); assert.match(translate(DICTS.he, 'из {0} кр.', [3]), /^מתוך \u20663\u2069 הקפות$/);
});

test('ru: the source text passes through, with its own plural forms', () => {
  assert.equal(translate(undefined, 'До рекорда {0} с', ['0,512']), 'До рекорда 0,512 с'); assert.deepEqual([1, 2, 5, 11, 21, 22, 25].map((n) => lapsText(n, 'ru')), ['1 круг', '2 круга', '5 кругов', '11 кругов', '21 круг', '22 круга', '25 кругов']);
});
