import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kiboNames, kiboInfo, elementNames } from '../lib/kibo.js';

test('속성 번호 → 이름은 1:1 (효과 문구에서 추출)', () => {
  assert.deepEqual(Object.values(elementNames()).slice(1).sort(), ['나무', '물', '바람', '번개', '불', '빛', '어둠', '얼음', '땅'].sort());
});

test('모든 키보의 도감 정보가 오류 없이 만들어진다', () => {
  const names = kiboNames();
  assert.ok(names.length >= 190);
  for (const n of names) {
    const k = kiboInfo(n);
    assert.ok(!k.error, n);
    assert.equal(Object.keys(k.species).length, 6);
  }
});

test('가돌리: 종족값·속성·획득 경로·하우징', () => {
  const k = kiboInfo('가돌리');
  assert.equal(k.species['공격력'], 4659);
  assert.deepEqual(k.elements, ['땅']);
  assert.ok(k.sources.capture.includes('일반 키보') && k.sources.egg.includes('가돌리 알'));
  assert.deepEqual(k.housing['알 부화'].works.map(w => w.work), ['벌목', '채굴']);
  assert.ok(k.innate.length >= 6);
});

test('도감번호: 모든 키보에 겹치지 않는 번호, 1번은 새싹 여우', async () => {
  const { load } = await import('../lib/data.js');
  const dex = load('kibo-dex', 'manual').numbers;
  assert.deepEqual(Object.keys(dex).sort(), [...kiboNames()].sort());
  assert.equal(new Set(Object.values(dex)).size, Object.keys(dex).length);
  assert.equal(dex['새싹 여우'], '1');
});

test('도감: 넥슨 자료에 없는 키보와 빈 번호까지 합쳐 번호가 겹치지 않는다', async () => {
  const { load } = await import('../lib/data.js');
  const dex = load('kibo-dex', 'manual').numbers, sp = load('kibo-special', 'manual');
  const all = [...Object.values(dex), ...sp.kibos.map(k => k.no), ...sp.missing];
  assert.equal(new Set(all).size, all.length);
  assert.ok(sp.kibos.every(k => !(k.name in dex)));
  assert.equal(sp.kibos.find(k => k.no === '54A').name, '파모라');
});
