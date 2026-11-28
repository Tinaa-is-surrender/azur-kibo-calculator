import { test } from 'node:test';
import assert from 'node:assert/strict';
import { factorDictionary } from '../lib/factor-dex.js';

test('인자 사전: 선천 37종 이름, 추가 104종, 미포함 18종', () => {
  const d = factorDictionary();
  assert.equal(new Set(d.filter(f => f.type === '선천').map(f => f.name.split('·')[0])).size, 37);
  assert.equal(d.filter(f => f.code).length, 104);
  assert.equal(d.filter(f => f.unlisted).length, 18);
});

test('역검색: 속성 전용 인자는 그 속성 키보만, 선천 인자는 후보로 가진 키보만', () => {
  const d = factorDictionary();
  const earth = d.find(f => f.name === '침착·일반');            // 땅 속성 피해
  assert.equal(earth.element, '땅');
  assert.ok(earth.kibos.includes('가돌리'));
  assert.ok(d.find(f => f.name === '분위기 메이커·일반').kibos.includes('가돌리'));
  assert.equal(d.find(f => f.name === '민첩·일반').kibos, null); // 공통 = 모든 키보
});
