// 알 부화 확률(manual/eggs.json, 중국 서버 클라이언트 설정값): 알별 키보 확률 × 개체 종류(일반·이색·반짝·이색 반짝)
import { load } from './data.js';
import { kiboInfo } from './kibo.js';

const data = () => load('eggs', 'manual');
export const eggNames = () => Object.keys(data().eggs);

// 개체 종류 확률. 별빛 알은 별빛 개체가 확정이라 이색 자리가 없다고 보고 일반+이색 → 별빛, 반짝+이색 반짝 → 별빛 반짝으로 묶는다(추정)
// 부화 반짝이 안 되는 키보·알은 반짝 몫을 일반·이색으로 돌린다(추정)
export function variantsOf(egg, kibo) {
  const v = data().variants, e = data().eggs[egg];
  const shinyOk = !e?.noShiny && kiboInfo(kibo).shiny?.hatch !== false;
  let w = shinyOk ? { ...v } : { 일반: v.일반 + v.반짝, 이색: v.이색 + v['이색 반짝'] };
  if (e?.starlight) w = shinyOk ? { 별빛: v.일반 + v.이색, '별빛 반짝': v.반짝 + v['이색 반짝'] } : { 별빛: v.일반 + v.이색 + v.반짝 + v['이색 반짝'] };
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  return Object.fromEntries(Object.entries(w).map(([k, x]) => [k, x / total]));
}

// 조건: '' = 개체 종류 무관, '반짝 계열' = 반짝·이색 반짝·별빛 반짝, 그 밖에는 개체 종류 이름
export const CONDITIONS = ['', '일반', '이색', '반짝', '이색 반짝', '반짝 계열', '별빛', '별빛 반짝'];
function conditionChance(variants, cond) {
  if (!cond) return 1;
  if (cond === '반짝 계열') return Object.entries(variants).filter(([k]) => k.endsWith('반짝')).reduce((t, [, x]) => t + x, 0);
  return variants[cond] ?? 0;
}

// n번 부화해서 한 번 이상 나올 확률. 천장(6번 안에 확정)은 개체 종류를 따지지 않을 때만 적용
const atLeastOnce = (p, n, pity) => (pity && n >= pity ? 1 : 1 - (1 - p) ** n);
// 확률 q에 도달하는 데 필요한 알 개수(천장이 있으면 그 안으로 줄어든다)
const eggsFor = (p, q, pity) => { if (p <= 0) return null; const n = p >= 1 ? 1 : Math.ceil(Math.log(1 - q) / Math.log(1 - p)); return pity ? Math.min(n, pity) : n; };

function row(egg, kibo, cond, n) {
  const e = data().eggs[egg], base = e.kibos[kibo] / 100, variants = variantsOf(egg, kibo);
  const p = base * conditionChance(variants, cond);
  const pity = !cond && e.pity?.kibo === kibo ? e.pity.within : null;
  return { egg, kibo, base, p, variants, pity, once: atLeastOnce(p, n, pity), half: eggsFor(p, 0.5, pity), most: eggsFor(p, 0.9, pity) };
}

export function eggInfo({ egg, cond = '', n = 10 }) {
  const e = data().eggs[egg];
  if (!e) return { error: '알을 찾을 수 없습니다.' };
  if (!CONDITIONS.includes(cond)) return { error: '조건을 확인해 주세요.' };
  const rows = Object.keys(e.kibos).map(k => row(egg, k, cond, n)).sort((a, b) => b.p - a.p || a.kibo.localeCompare(b.kibo, 'ko'));
  return { egg, hours: data().hours, pity: e.pity ?? null, starlight: !!e.starlight, noShiny: !!e.noShiny, cn: e.cn, rows };
}

// 목표 키보가 나오는 알을 확률순으로
export function eggsForKibo({ kibo, cond = '', n = 10 }) {
  if (!CONDITIONS.includes(cond)) return { error: '조건을 확인해 주세요.' };
  const rows = eggNames().filter(g => data().eggs[g].kibos[kibo] !== undefined).map(g => row(g, kibo, cond, n)).sort((a, b) => b.p - a.p || a.egg.localeCompare(b.egg, 'ko'));
  return rows.length ? { kibo, rows } : { error: '이 키보가 나오는 알이 없습니다.' };
}
