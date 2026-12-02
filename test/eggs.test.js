import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eggNames, eggInfo, eggsForKibo, variantsOf } from '../lib/eggs.js';
import { kiboNames, kiboInfo } from '../lib/kibo.js';

test('알 자료: 넥슨 알 86종 전부, 키보 구성이 넥슨과 같고 확률 합 100%', () => {
  const nexon = {};
  for (const n of kiboNames()) for (const e of kiboInfo(n).sources.egg) (nexon[e] ??= new Set()).add(n);
  assert.deepEqual(new Set(eggNames()), new Set(Object.keys(nexon)));
  for (const g of eggNames()) {
    const r = eggInfo({ egg: g });
    assert.deepEqual(new Set(r.rows.map(x => x.kibo)), nexon[g], g);
    assert.ok(Math.abs(r.rows.reduce((t, x) => t + x.base, 0) - 1) < 1e-6, g);
  }
});

test('개체 종류: 일반 알은 99.19/0.31/0.45/0.05%, 반짝 불가·별빛 알은 묶음', () => {
  assert.deepEqual(variantsOf('평범한 키보 알·불 (새싹 골짜기)', '파이링'), { 일반: 0.9919, 이색: 0.0031, 반짝: 0.0045, '이색 반짝': 0.0005 });
  assert.deepEqual(variantsOf('영롱한 황금 이삭의 알', '크리샤'), { 일반: 0.9964, 이색: 0.0036 });
  const s = variantsOf('별빛 엔잔 키보 알 (일반)', '가돌리');
  assert.ok(Math.abs(s.별빛 - 0.995) < 1e-12 && Math.abs(s['별빛 반짝'] - 0.005) < 1e-12);
});

test('확률 계산: n번 안에 한 번 이상, 천장, 목표 키보로 알 찾기', () => {
  const r = eggInfo({ egg: '평범한 키보 알·불 (새싹 골짜기)', cond: '반짝', n: 100 }).rows.find(x => x.kibo === '파이링');
  assert.ok(Math.abs(r.p - 0.08827284 * 0.0045) < 1e-12);
  assert.ok(Math.abs(r.once - (1 - (1 - r.p) ** 100)) < 1e-12);
  const pity = eggInfo({ egg: '빛나는 키보 알·불', n: 6 }).rows.find(x => x.kibo === '이슬 여우');
  assert.equal(pity.base, 0.16); assert.equal(pity.once, 1); assert.equal(pity.most, 6);
  assert.equal(eggInfo({ egg: '빛나는 키보 알·불', cond: '반짝', n: 6 }).rows.find(x => x.kibo === '이슬 여우').pity, null);
  const list = eggsForKibo({ kibo: '이슬 여우' }).rows;
  assert.equal(list[0].egg, '영롱한 이슬 여우 알'); assert.equal(list[0].p, 1);
  assert.equal(eggInfo({ egg: '영롱한 황금 이삭의 알', cond: '반짝' }).rows[0].p, 0);
  assert.ok(eggInfo({ egg: '없는 알' }).error && eggInfo({ egg: '가돌리 알', cond: '무지개' }).error);
});
