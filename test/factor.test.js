import { test } from 'node:test';
import assert from 'node:assert/strict';
import { factorChances, officialFactorTables } from '../lib/factor.js';
import { load } from '../lib/data.js';

const wb = load('factor');
const sum = (xs, f = x => x.probability) => xs.reduce((a, x) => a + f(x), 0);
const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// 모든 조건 목록: 포획(분류 × 레벨 구간 경계) + 부화(알 × 대상)
function* conditions() {
  const acq = wb['획득 조건 데이터'].rows, sh = wb['반짝 계산'].rows;
  for (const r of acq.slice(1, 5)) {
    const members = acq.slice(r[21] - 1, r[21] - 1 + r[22]).map(x => x[24]);
    for (const level of [1, 10, 11, 30, 31, 50, 51, 60, 61, 70, 71, 80, 81, 85, 86, 90, 91, 95, 96, 100])
      for (const kibo of members) yield { route: '키보 포획', category: r[20], level, kibo };
  }
  for (const e of sh.slice(1, 93).filter(r => r?.[51]))
    for (const x of sh.slice(e[54] - 1, e[54] - 1 + e[55])) yield { route: '알 부화', egg: e[51], kibo: x[56] };
}

test('엑셀 캐시값과 완전히 일치 (게일 울프·일반 키보·Lv1)', () => {
  const main = wb['키보 인자 부여 확률'].rows;
  const r = factorChances({ route: '키보 포획', category: '일반 키보', level: 1, kibo: '게일 울프' });
  assert.deepEqual(r.extra.map(f => f.probability), main.slice(16, 120).map(x => x[15]));          // P17:P120
  assert.deepEqual(r.innate.map(f => [f.name, f.probability]), main.slice(5, 11).map(x => [x[4], x[7]])); // E6:H11
});

test('모든 조건에서 선천·추가·반짝 확정 슬롯 확률 합이 1', () => {
  let n = 0;
  for (const c of conditions()) {
    const r = factorChances(c);
    assert.ok(!r.error, JSON.stringify(c) + r.error);
    assert.ok(close(sum(r.innate), 1), 'innate ' + JSON.stringify(c));
    assert.ok(close(sum(r.extra), 1), 'extra ' + JSON.stringify(c));
    const s = factorChances({ ...c, shiny: true });
    if (!s.error) assert.ok(close(sum(s.extra), 1), 'shiny ' + JSON.stringify(c));
    n++;
  }
  assert.ok(n > 2000);
});

test('공식 html과 엑셀이 일치: 추가 인자 등급 확률, 선천 인자 등급 합', () => {
  let checked = 0;
  for (const c of conditions()) {
    const off = officialFactorTables(c);
    if (off.error) continue; // 공식 표의 일부 알은 이름 표기가 다를 수 있음
    const r = factorChances(c);
    const byGrade = g => sum(r.extra.filter(f => f.grade === g));
    for (const g of ['회색 1', '회색 2', '일반(파랑)', '우수(보라)', '희귀(금색)'])
      if (byGrade(g) > 0) assert.ok(close(byGrade(g), off.extraGrade[g], 1e-8), `추가 ${g} ${JSON.stringify(c)}`);
    const forced = r.innate.length === 1 && r.innate[0].probability === 1; // 지정 금색 선천 인자(예외·부화 확정)
    if (!forced) for (const g of ['일반(파랑)', '우수(보라)', '희귀(금색)'])
      assert.ok(close(sum(r.innate.filter(f => f.grade === g)), off.innateGrade[g], 1e-8), `선천 ${g} ${JSON.stringify(c)}`);
    checked++;
  }
  assert.ok(checked > 1500, 'checked ' + checked);
});

test('넥슨 자료에 없는 인자 포함 시: 등급 확률은 그대로, 등급 내 후보만 6개씩 늘어난다', () => {
  const base = { route: '키보 포획', category: '일반 키보', level: 1, kibo: '게일 울프' };
  const a = factorChances(base), b = factorChances({ ...base, includeUnlisted: true });
  const grades = ['일반(파랑)', '우수(보라)', '희귀(금색)'];
  for (const g of grades) {
    const pa = a.extra.filter(f => f.grade === g && f.probability > 0), pb = b.extra.filter(f => f.grade === g && f.probability > 0);
    assert.equal(pb.length, pa.length + 6, g);
    assert.ok(close(sum(pa), sum(pb)), g);
  }
  assert.equal(b.extra.filter(f => f.unlisted).length, 18);
  assert.ok(close(sum(b.extra), 1));
  assert.ok(close(sum(factorChances({ ...base, includeUnlisted: true, shiny: false }).extra), 1));
});

test('획득 시 추가 인자는 최대 4개 (공식 표의 5~8개 열은 모두 0%)', () => {
  const sec = load('factor-official').sections.find(s => s.title === '추가 인자 개수 확률');
  assert.ok(sec.rows.slice(1).every(r => parseFloat(r[8]) === 0));
});

test('포획 레벨은 1~100', () => {
  assert.match(factorChances({ route: '키보 포획', category: '일반 키보', level: 101, kibo: '게일 울프' }).error, /1~100/);
});
