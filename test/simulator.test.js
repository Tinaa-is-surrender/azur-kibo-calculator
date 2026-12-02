import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateKibo, sumOthers, parseEffect, GRADES, NEXON_EXCLUDED } from '../lib/simulator.js';
import { factorList } from '../lib/factor.js';
import { statDetail, statNames } from '../lib/stat-detail.js';
import { factorChances } from '../lib/factor.js';
import { load } from '../lib/data.js';
import { factorDictionary } from '../lib/factor-dex.js';

test('효과 문구 해석: 항상 적용되는 자기 능력치만', () => {
  assert.deepEqual(parseEffect('키보 자신의 공격력 +3.6%, 방어력 +2.5%').stats, { 공격력: { ratio: 360, flat: 0 }, 방어력: { ratio: 250, flat: 0 } });
  assert.deepEqual(parseEffect('키보 자신의 치명타율 +6.7%').stats, { 치명타율: { ratio: 0, flat: 670 } });
  assert.deepEqual(parseEffect('키보 자신이 입히는 치명타 피해 +8%, HP +1.2%').stats, { '치명타 피해': { ratio: 0, flat: 800 }, HP: { ratio: 120, flat: 0 } });
  assert.deepEqual(parseEffect('키보 자신이 부여하는 치료 효과 +10%').stats, { '치료 보너스': { ratio: 0, flat: 1000 } });
  assert.equal(parseEffect('키보 자신의 HP가 최대치인 경우 자신의 치명타율 -1.7%'), null);
  assert.equal(parseEffect('전투 진입 후 키보 자신의 방어력 -45pt (15초 지속)'), null);
  assert.equal(parseEffect('아군 전원의 공격력 +1%, 치명타율 +1%'), null);
  assert.deepEqual(parseEffect('키보 자신이 입히는 땅 속성 피해 +10%'), { stats: {}, other: ['입히는 땅 속성 피해 +10%'] });
});

// 무작위 조합(등급·선천 1개·추가 0~3개)의 계산값이 넥슨 분포(같은 조건)에 실제로 있는 값인지 확인
test('무작위 조합 계산값이 모두 넥슨 상세 능력치 분포 안에 있다', () => {
  let seed = 12345;
  const rnd = n => { // mulberry32 — 32비트 정수 연산이라 정밀도 손실 없음
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296 * n) | 0;
  };
  const gradeProb = load('stat-detail')['능력치 기준'].rows.find(r => r?.[16] === 11).slice(17, 26); // 일반 Lv1~10 설정
  const allowed = GRADES.filter((g, i) => gradeProb[i] > 0);
  let checked = 0, withBonus = 0;
  for (const kibo of ['가돌리', '게일 울프', '구름이', '가두']) {
    const cond = { route: '키보 포획', category: '일반 키보', level: 1, kibo };
    const fc = factorChances(cond);
    if (fc.error) continue;
    const innate = fc.innate.map(f => f.name), extra = fc.extra.filter(f => f.probability > 0).map(f => f.name);
    const dists = Object.fromEntries(statNames().slice(0, 8).map(s => [s, new Set(statDetail({ ...cond, stat: s }).dist.map(d => d[0]))]));
    for (let t = 0; t < 300; t++) {
      const grades = Object.fromEntries(statNames().slice(0, 6).map(s => [s, allowed[rnd(allowed.length)]]));
      const pool = [...extra], factors = [innate[rnd(innate.length)]];
      for (let k = rnd(4); k > 0; k--) factors.push(pool.splice(rnd(pool.length), 1)[0]);
      // 넥슨 표 특이점: 건장·우수 + 고집·우수(공격력 +220pt) 조합만 분포에 없음(다른 2개 조합은 모두 있음) — 시뮬레이터는 효과대로 계산
      if (factors.includes('건장·우수') && factors.includes('고집·우수')) continue;
      const r = simulateKibo({ kibo, level: 1, grades, factors });
      assert.ok(!r.error, r.error);
      if (r.stats.some(st => st.ratio || st.flat)) withBonus++;
      for (const st of r.stats.slice(0, 8)) assert.ok(dists[st.stat].has(st.value), `${kibo} ${st.stat}=${st.value} ${factors.join(',')} ${JSON.stringify(grades)}`);
      checked++;
    }
  }
  assert.ok(checked >= 900);
  assert.ok(withBonus > checked * 0.5, `인자 보정이 실제로 들어간 샘플 ${withBonus}/${checked}`); // 보정 없이 통과하는 착시 방지
});

test('효과 해석 결과가 넥슨 표와 맞는다: 예외 목록 밖은 모두 반영, 예외는 반영 안 됨', () => {
  const names = statNames(), sets = {};
  for (const sheet of ['인자 분포', '반짝 계산']) {
    const fr = load('stat-detail')[sheet].rows;
    for (const r of fr.slice(1)) {
      if (r?.[0] == null) continue;
      const st = (sets[r[0] % 10] ??= { E: new Set(), F: new Set() });
      for (let k = 0; k < r[2]; k++) { const row = fr[r[1] - 1 + k]; st.E.add(row[4]); st.F.add(row[5]); }
    }
  }
  let n = 0;
  for (const f of factorList()) {
    const p = parseEffect(f.effect);
    if (!p) continue;
    const ex = NEXON_EXCLUDED[f.name.split('·')[0]];
    for (const [stat, e] of Object.entries(p.stats)) {
      const st = sets[names.indexOf(stat) + 1];
      const inTable = (!e.ratio || st.E.has(e.ratio)) && (!e.flat || st.F.has(e.flat));
      const excluded = ex !== undefined && (ex === null || ex.includes(stat));
      assert.equal(inTable, !excluded, `${f.name} ${stat}: 표 ${inTable ? '있음' : '없음'}, 예외 ${excluded}`);
      n++;
    }
  }
  assert.ok(n > 70);
});

test('같은 인자의 다른 등급은 함께 가질 수 있다 (넥슨 분포로 확인: 민첩 일반+우수+희귀 = 치명타율 +30.1%p)', () => {
  const g = Object.fromEntries(statNames().slice(0, 6).map(s => [s, 'C']));
  const base = simulateKibo({ kibo: '가돌리', level: 1, grades: g, factors: [] });
  const r = simulateKibo({ kibo: '가돌리', level: 1, grades: g, factors: ['민첩·일반', '민첩·우수', '민첩·희귀'] });
  assert.ok(!r.error, r.error);
  assert.equal(r.stats[5].value - base.stats[5].value, 3010);
  assert.match(simulateKibo({ kibo: '가돌리', level: 1, grades: g, factors: ['민첩·일반', '민첩·일반'] }).error, /두 번/);
});

test('입력 확인', () => {
  const g = Object.fromEntries(statNames().slice(0, 6).map(s => [s, 'C']));
  assert.match(simulateKibo({ kibo: '가돌리', level: 1, grades: g, factors: ['용감·일반'] }).error, /가질 수 없습니다/); // 가돌리 선천 후보 아님
  assert.match(simulateKibo({ kibo: '가돌리', level: 1, grades: g, factors: ['분위기 메이커·일반', '명랑·일반'] }).error, /선천 인자는 1개/);
  assert.match(simulateKibo({ kibo: '가돌리', level: 1, grades: { ...g, HP: 'X' } }).error, /HP/);
  assert.equal(simulateKibo({ kibo: '가돌리', level: 1, grades: g, factors: ['승부욕·일반'] }).stats[0].value, Math.round(20 * 4659 / 10000 * 1.1 + 100));
});

// 인게임 확인값: 불티새 Lv5, 담력·영민(능력치 pt 없음), 키보 보너스 480/64/54 → 818+480, 28+64, 17+54
test('키보 보너스(extra)는 잠재력 배율 없이 그대로 더한다', () => {
  const base = { kibo: '불티새', level: 5, grades: { HP: 'E', 공격력: 'E', 방어력: 'B', '강인성 파괴치': 'A', 치명타율: 'B', '초월 강도': 'A' }, factors: ['담력·일반', '영민·일반'] };
  const by = Object.fromEntries(simulateKibo({ ...base, extra: { HP: 480, 공격력: 64, 방어력: 54 } }).stats.map(s => [s.stat, s]));
  assert.deepEqual([by.HP.value, by.HP.final], [818, 818 + 480]);
  assert.deepEqual([by.공격력.value, by.공격력.final], [28, 28 + 64]);
  assert.deepEqual([by.방어력.value, by.방어력.final], [17, 17 + 54]);
  // 플레임 록 Lv64: 성실 공격력 +3.6%는 기본값에만 곱해진다(인게임 161+91 = 키보 보너스 64 + 친밀도 22 + 5)
  const fr = Object.fromEntries(simulateKibo({ kibo: '플레임 록', level: 64, grades: { HP: 'C', 공격력: 'C', 방어력: 'B', '강인성 파괴치': 'C', 치명타율: 'A', '초월 강도': 'B' },
    factors: ['명랑·일반', '진중·일반', '성실·일반', '진중·우수'], extra: { HP: 608, 공격력: 86, 방어력: 63 } }).stats.map(s => [s.stat, s]));
  assert.equal(fr.공격력.final, 161 + 91); assert.equal(fr.방어력.final, 303 + 188); assert.equal(fr.HP.final, 8139 + 608);
  assert.ok(simulateKibo({ ...base, extra: { HP: NaN } }).error);
  assert.ok(simulateKibo({ ...base, extra: { '치료 보너스': 5 } }).error);
});

test('시뮬레이터: 인자 300자 초과는 오류', async () => {
  const { handlers } = await import('../lib/api.js');
  assert.ok(handlers.simulate({ kibo: '게일 울프', level: '1', factors: 'a'.repeat(301) }).error);
});

test('인자는 8개까지 넣을 수 있고 9개부터 오류', () => {
  const g = Object.fromEntries(statNames().slice(0, 6).map(s => [s, 'C']));
  const names = factorDictionary().filter(d => d.type !== '선천' && d.kibos === null).map(d => d.name);
  assert.ok(!simulateKibo({ kibo: '가돌리', level: 1, grades: g, factors: names.slice(0, 8) }).error);
  assert.match(simulateKibo({ kibo: '가돌리', level: 1, grades: g, factors: names.slice(0, 9) }).error, /최대 8개/);
});

test('능력치 외 효과 합계: 항상 적용되는 것만 같은 이름끼리 더한다', () => {
  assert.deepEqual(sumOthers(['방어 관통 +21%', '초월 치명타율 +2.5%', '초월 치명타율 +3.7%']), [{ name: '방어 관통', unit: '%', value: 21 }, { name: '초월 치명타율', unit: '%', value: 6.2 }]);
  assert.equal(parseEffect('키보 자신이 피해를 입히면 적이 받는 모든 속성 피해 +15% (10초 지속)'), null); // 영리한 두뇌는 조건부
  const g = Object.fromEntries(statNames().slice(0, 6).map(s => [s, 'C']));
  const r = simulateKibo({ kibo: '가돌리', level: 1, grades: g, factors: ['유순·일반', '성실·일반'], extra: { 치명타율: 455 } });
  assert.deepEqual(r.others, [{ name: '초월 치명타율', unit: '%', value: 7.5 }]);
  const crit = r.stats.find(s => s.stat === '치명타율');
  assert.equal(crit.final, crit.value + 455);
});

test('인자 칸 규칙: 반짝은 1개, 추가 1에만. 있던 인자는 가장 가까운 빈 칸으로 밀린다', async () => {
  const { putFactor, swapFactor, tidyFactors } = await import('../lib/factor-slots.js');
  const kind = n => (n[0] === 'i' ? '선천' : n[0] === 's' ? '반짝' : '추가');
  const S = (...x) => [...x, ...Array(8 - x.length).fill('')];
  assert.deepEqual(putFactor(S(), 's1', 5, kind), S('', 's1'));
  assert.deepEqual(putFactor(S('', 'a'), 's1', undefined, kind), S('', 's1', 'a'));
  assert.deepEqual(putFactor(S('', 'a', 'b'), 's1', undefined, kind), S('', 's1', 'b', 'a'));
  assert.deepEqual(putFactor(S('', 's1', 'b'), 's2', undefined, kind), S('', 's2', 'b'));
  const full = ['i', 'a', 'b', 'c', 'd', 'e', 'f', 'g'];
  assert.equal(putFactor(full, 's1', undefined, kind), null);
  assert.equal(putFactor(full, 'h', undefined, kind), null);
  assert.equal(putFactor(full, 'h', 3, kind)[3], 'h');
  assert.equal(putFactor(['i', 's1', 'b', 'c', 'd', 'e', 'f', 'g'], 's2', 4, kind)[1], 's2');
  assert.deepEqual(putFactor(S('', 's1'), 'a', 1, kind), S('', 's1', 'a')); // 반짝 자리는 일반 인자가 뺏지 않는다
  assert.equal(putFactor(full, 'i2', undefined, kind)[0], 'i2');
  assert.equal(swapFactor(S('', 's1', 'a'), 2, 1, kind), null);
  assert.deepEqual(swapFactor(S('', 'a', 'b'), 1, 2, kind), S('', 'b', 'a'));
  assert.deepEqual(tidyFactors(S('', 'a', 's1', 's2'), kind), S('', 's1', 'a'));
  const g = Object.fromEntries(statNames().slice(0, 6).map(s => [s, 'C']));
  const two = factorDictionary().filter(d => d.type === '반짝' && d.kibos.includes('파이어킹')).slice(0, 2).map(d => d.name);
  assert.match(simulateKibo({ kibo: '파이어킹', level: 1, grades: g, factors: two }).error, /반짝 인자는 1개/);
});

test("'기발한 생각'의 공격력 +11%는 항상 적용되고, 뒤의 조건부 효과만 따로 남는다", () => {
  const g = Object.fromEntries(statNames().slice(0, 6).map(s => [s, 'A']));
  const r = simulateKibo({ kibo: '팬텀플라이', level: 100, grades: g, factors: ['기발한 생각'] });
  assert.equal(r.stats.find(s => s.stat === '공격력').ratio, 1100);
  assert.match(r.effects[0].conditional, /쿨타임 즉시 초기화/);
});

test('고급 기능: 초월 강도는 일반 피해에 안 들어가고 초월 피해를 주는 키보의 초월 피해에만 들어간다', async () => {
  const { damageIndex, alwaysOn, overElement, defenseRateOf, enemyDefense } = await import('../lib/damage.js');
  const skills = load('kibo-skills', 'manual').kibos, dex = load('kibo-dex', 'manual').numbers, of = n => skills[dex[n]].skills;
  const g = Object.fromEntries(statNames().slice(0, 6).map(s => [s, 'A']));
  const sim = (kibo, ...factors) => simulateKibo({ kibo, level: 100, grades: g, factors });
  const d = (kibo, o, ...f) => damageIndex(sim(kibo, ...f), { element: skills[dex[kibo]].element, ...o });
  // 초월 피해를 주는 키보는 14종
  const overs = Object.keys(dex).filter(n => overElement(of(n)));
  assert.equal(overs.length, 14);
  assert.equal(overElement(of('팬텀플라이')), null);
  assert.equal(d('팬텀플라이', {}, '집념·희귀').normal, d('팬텀플라이', {}).normal);
  assert.equal(d('팬텀플라이', {}).over, null);
  const o = { over: overElement(of('스타냥')) };
  assert.equal(o.over, '빛');
  assert.ok(d('스타냥', o, '집념·희귀').over > d('스타냥', o).over);
  assert.equal(d('스타냥', o, '민첩·희귀').over, d('스타냥', o).over); // 초월 피해는 일반 치명타를 쓰지 않는다
  assert.ok(Math.abs(d('스타냥', o, '유순·희귀').over / d('스타냥', o).over - 1.1) < 1e-9);
  // 방어 관통·방어율
  assert.ok(Math.abs(d('팬텀플라이', { defense: 0.5 }, '치밀').normal / d('팬텀플라이', { defense: 0.5 }).normal - 2 / 1.79) < 1e-9);
  const { monsters, list } = load('enemies', 'manual');
  assert.ok(list.length && list.every(e => monsters[e.monster].coef > 0 && e.level > 0));
  assert.equal(enemyDefense(monsters['크리샤 (보스)'].coef, 85), 1063);
  assert.equal(enemyDefense(monsters['골든 아루비 (보스)'].coef, 90), 950);
  assert.equal(enemyDefense(monsters['아마르티아 (보스)'].coef, 100), 1250);
  assert.ok(Object.entries(monsters).every(([n, { coef: c, at }]) => at && c > 0.3 && c < 1.5 && / \((보스|정예|일반)/.test(n) && !/[\u4e00-\u9fff]/.test(n)));
  assert.equal((defenseRateOf(1063, 64) * 100).toFixed(1), '56.5');
  // 항상 적용되는 고유 패시브
  assert.deepEqual(alwaysOn(of('어둠 파수꾼')), [{ name: '방어 관통', value: 12 }, ...alwaysOn(of('어둠 파수꾼')).slice(1)]);
  assert.deepEqual(alwaysOn([{ kind: '고유 패시브', text: '자신 치명타율 +5.5%, 아머 파괴 효율 +13%' }]), [{ name: '치명타율', value: 5.5 }]);
  assert.deepEqual(alwaysOn([{ kind: '고유 패시브', text: '전투 진입 후, 방어 관통 +40%, 16초 지속' }, { kind: '고유 패시브', text: '자신 등장 시, 공격력·아머 파괴 효율 +14%, 16초 지속' }]), []);
  const el = [{ name: '모든 속성 피해', value: 14 }];
  assert.ok(Math.abs(d('파이어킹', { passive: el }, '열정·희귀').normal / d('파이어킹', { passive: el }).normal - 1.34 / 1.14) < 1e-9);
  // 입히는 피해 +25%(낙천주의)는 따로 곱한다
  const r = sim('파이어킹');
  assert.ok(Math.abs(damageIndex({ ...r, others: [{ name: '입히는 피해', unit: '%', value: 25 }] }, { element: '불' }).normal / damageIndex(r, { element: '불' }).normal - 1.25) < 1e-9);
});

test('버프 수치: 팬텀플라이 초월 강도 1472 → 26.5%, 1500에서 27%로 멈춘다', async () => {
  const { scaleNow, healNow } = await import('../lib/buffs.js');
  const c = load('kibo-skills', 'manual').kibos['171'].skills[0].scales[0];
  const at = (x, lv = 5) => scaleNow(c, lv, { '초월 강도': { value: x } });
  assert.equal(c.what, '바람 속성 장착 캐릭터 초월 강도');
  assert.equal(at(1472).value.toFixed(1), '26.5');
  assert.deepEqual([at(1500).value, at(2000).value, at(2000).left, at(1472).left], [27, 27, -500, 28]);
  assert.equal(at(1500, 1).value, 13.5);
  assert.equal(scaleNow(c, 5, { '초월 강도': { value: 100, final: 1500 } }).value, 27);
  assert.equal(healNow({ stat: 'HP', pct: [3.4, 6.8] }, 2, { HP: { value: 10000 } }), 680);
});

test('스킬 수치 보정: 원본 설정값이 다른 것만 덮어쓰고 원본 파일은 그대로', async () => {
  const { scaleNow, stepOf, reachOf, withExact } = await import('../lib/buffs.js');
  const raw = load('kibo-skills', 'manual').kibos, fixed = withExact(raw, load('skill-exact', 'manual').kibos);
  const sc = (k, dex) => k[dex].skills.find(s => s.scales).scales[0];
  assert.equal(+stepOf(sc(fixed, '171'), 5).toFixed(4), 1.62); // 설명은 1.6
  assert.equal(stepOf(sc(fixed, '4'), 3), 0.2269); // 상한·도달치로 계산하면 0.22692…
  assert.equal(sc(fixed, '41').cap[2], 3.77); assert.equal(sc(raw, '41').cap[2], 3.8);
  const ice = sc(fixed, '198');
  assert.deepEqual([ice.base[0], stepOf(ice, 1)], [0.5, 0.1467]); assert.equal(sc(raw, '198').base[0], 0);
  assert.equal(+reachOf(ice, 1).toFixed(2), 1499.66);
  assert.equal(scaleNow(ice, 1, { '초월 강도': { value: 0 } }).value, 0.5);
  assert.equal(fixed['12'], raw['12']); // 보정 없는 키보는 같은 객체
});
