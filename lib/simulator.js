// 키보 시뮬레이터: 키보·레벨·능력치별 잠재력 등급·인자를 넣으면 보관 상태 능력치를 계산한다.
// 공식은 상세 능력치(lib/stat-detail.js)와 같고, 인자 보정은 효과 문구에서 '항상 적용되는 자기 능력치 효과'만 읽어 합산한다.
import { load, excelRound } from './data.js';
import { statNames } from './stat-detail.js';
import { factorDictionary } from './factor-dex.js';

export const GRADES = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS']; // 잠재력 1~9등급
const PERCENT_STATS = new Set(['치명타율', '치명타 피해', '치료 보너스', '받는 치료 보너스']); // 1/10000 단위
const ALIAS = { '부여하는 치료 효과': '치료 보너스' };
// 넥슨 상세 능력치 표(인자 분포·반짝 계산)에 반영되지 않는 효과. 표에 맞춰 보관 수치에서 뺀다(인게임 확인 필요).
// null = 모든 능력치 효과 제외. test/simulator.test.js가 이 목록이 표와 맞는지 확인한다.
export const NEXON_EXCLUDED = { 용맹: null, 호전: ['치명타 피해'] };

// "키보 자신의 공격력 +3.6%, 방어력 +2.5%" → { stats: {공격력:{ratio:360,flat:0}, ...}, other: [...] }
// 조건부 효과(…시, …경우, …후, 아군 전원 등)는 null — 보관 상태 수치에 들어가지 않는다.
export function parseEffect(effect) {
  if (!effect) return null;
  const segs = String(effect).replace(/\s*\([^)]*\)/g, '').trim().split(/,\s*/);
  const names = statNames(), stats = {}, other = [];
  let conditional = null; // '공격력 +11%, 자신이 … 시전 시 …'처럼 뒤에 붙은 조건부 효과: 앞부분은 항상 적용(넥슨 반짝 표의 공격력 11%로 확인)
  for (let i = 0; i < segs.length; i++) {
    let s = segs[i];
    if (i === 0) { const m = s.match(/^키보 자신(?:의|이) (.+)$/); if (!m) return null; s = m[1]; }
    if (i > 0 && /^자신이 .+ 시전 시 /.test(s)) { conditional = segs.slice(i).join(', '); break; }
    s = s.replace(/^입히는 /, '');
    const m = s.match(/^(.+?) ([+-]\d+(?:\.\d+)?)(%|pt)$/);
    if (!m || /경우|시전|시 |때|후 |동안|면 /.test(m[1])) return null;
    const name = ALIAS[m[1]] ?? m[1], v = Number(m[2]);
    if (!names.includes(name)) { other.push(segs[i].replace(/^키보 자신(?:의|이) /, '')); continue; }
    const e = (stats[name] ??= { ratio: 0, flat: 0 });
    if (PERCENT_STATS.has(name)) e.flat += Math.round(v * 100);
    else if (m[3] === '%') e.ratio += Math.round(v * 100);
    else e.flat += v;
  }
  return conditional ? { stats, other, conditional } : { stats, other };
}

// grades: { 공격력: 'C', ... } (6개 능력치), factors: 인자 이름 배열(선천 최대 1 + 추가)
// extra: 원맥 강화·키보 보너스 { 공격력: 166, ... } — 넥슨 자료 밖. 배율 없이 보관 수치에 그대로 더해 final로 준다
// (불티새 Lv5·8, 파이어킹 Lv35, 블레이즈칠라 Lv60 원맥 3-2: 6개 능력치 인게임 '+'와 일치).
export const EXTRA_STATS = ['공격력', '방어력', 'HP', '초월 강도', '강인성 파괴치', '치명타율']; // 치명타율은 1/10000 단위
// 항상 적용되는 능력치 외 효과 합계: ["방어 관통 +21%", ...] → [{ name, unit, value }] (같은 이름·단위끼리 더함)
export function sumOthers(list) {
  const sum = new Map();
  for (const t of list) {
    const m = t.match(/^(.+?) ([+-]\d+(?:\.\d+)?)(%|pt)$/);
    if (!m) continue;
    const k = m[1] + m[3], e = sum.get(k) ?? sum.set(k, { name: m[1], unit: m[3], value: 0 }).get(k);
    e.value = Math.round((e.value + Number(m[2])) * 100) / 100;
  }
  return [...sum.values()];
}

export function simulateKibo({ kibo, level, grades = {}, factors = [], extra = {} }) {
  const wb = load('stat-detail');
  const sp = wb['키보 기준'].rows.slice(1, 200).find(r => r?.[0] === kibo);
  if (!sp) return { error: '키보를 선택해 주세요.' };
  if (!Number.isInteger(level) || level < 1 || level > 100) return { error: '레벨을 1~100 사이 정수로 입력해 주세요.' };
  const names = statNames(), base = wb['능력치 기준'].rows;
  const gradeIdx = {};
  for (const s of names.slice(0, 6)) {
    const g = GRADES.indexOf(grades[s]) + 1;
    if (!g) return { error: `${s} 잠재력 등급을 선택해 주세요.` };
    gradeIdx[s] = g;
  }
  // 인자 확인: 사전에 있고, 이 키보가 가질 수 있고, 중복 없고, 선천은 1개까지
  if (factors.length > 8) return { error: '인자는 최대 8개입니다.' };
  if (new Set(factors).size !== factors.length) return { error: '같은 인자를 두 번 넣을 수 없습니다.' };
  const dict = factorDictionary();
  const picked = [];
  for (const name of factors) {
    const f = dict.find(d => d.name === name);
    if (!f) return { error: `알 수 없는 인자: ${name}` };
    if (f.kibos !== null && !f.kibos.includes(kibo)) return { error: `${kibo}은(는) ${name} 인자를 가질 수 없습니다.` };
    picked.push(f);
  }
  if (picked.filter(f => f.type === '선천').length > 1) return { error: '선천 인자는 1개만 넣을 수 있습니다.' };
  if (picked.filter(f => f.type === '반짝').length > 1) return { error: '반짝 인자는 1개만 넣을 수 있습니다.' };
  for (const [s, x] of Object.entries(extra)) {
    if (!EXTRA_STATS.includes(s) || !Number.isFinite(x) || x < 0 || x > 1e6) return { error: `추가 보너스 값이 올바르지 않습니다: ${s}` };
  }

  const bonus = Object.fromEntries(names.map(s => [s, { ratio: 0, flat: 0 }]));
  const effects = picked.map(f => {
    const p = parseEffect(f.effect);
    const ex = NEXON_EXCLUDED[f.name.split('·')[0]];
    const excluded = [];
    if (p) for (const [s, e] of Object.entries(p.stats)) {
      if (ex !== undefined && (ex === null || ex.includes(s))) { excluded.push(s); delete p.stats[s]; continue; }
      bonus[s].ratio += e.ratio; bonus[s].flat += e.flat;
    }
    return { name: f.name, type: f.type, grade: f.grade, effect: f.effect, applied: p ? p.stats : null, other: p ? p.other : null, conditional: p?.conditional ?? null, excluded };
  });

  const stats = names.map((s, i) => {
    const b = bonus[s];
    if (i >= 6) return { stat: s, value: base[1][27 + i] + b.flat, percent: true, ...b };
    const lb = base[level][1 + i], species = sp[2 + i], talent = base[gradeIdx[s]][9 + i];
    const pre = i === 5 ? lb * species + talent : lb * species / 10000 * talent;
    const raw = pre * (1 + b.ratio / 10000) + b.flat;
    const value = raw < 0 ? 0 : excelRound(excelRound(raw, 8), 0), ex = extra[s] ?? 0;
    // levelBase·species·talent: 계산 과정을 화면에 보여주기 위한 넥슨 원본값(종족값은 10000 = 1배, 치명타율의 talent는 더하는 값)
    return { stat: s, value, ...(ex ? { final: value + ex, extra: ex } : {}), percent: i === 5, grade: GRADES[gradeIdx[s] - 1], levelBase: lb, species, talent, ...b };
  });
  return { kibo, level, stats, effects, others: sumOthers(effects.flatMap(e => e.other ?? [])) };
}
