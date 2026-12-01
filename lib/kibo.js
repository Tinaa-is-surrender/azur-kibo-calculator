// 키보 도감: 한 키보의 정보를 세 엑셀·세 html에서 모아 돌려준다.
import { load } from './data.js';
import { factorList } from './factor.js';
import { mountSpeed } from './mount.js';
import { housingScore } from './housing.js';

const STATS = ['공격력', '방어력', 'HP', '초월 강도', '강인성 파괴치', '치명타율'];

// 인자 데이터의 '적용 속성' 번호 → 속성 이름. 속성 전용 인자의 효과 문구("땅 속성 피해")에서 자동으로 뽑는다.
let elements;
export function elementNames() {
  if (elements) return elements;
  elements = { 0: '공통' };
  for (const f of factorList()) {
    const m = f.attr && String(f.effect).match(/(\S+) 속성 피해/);
    if (m) elements[f.attr] = m[1];
  }
  return elements;
}

// 넥슨 자료에 속성이 비어 있는 키보: 중국 서버 기준(promilia.wiki)
const CN_ELEMENTS = { '프롤로그 싹이닭': ['나무'], '프롤로그 배추닭': ['나무'] };

let index;
function build() {
  if (index) return index;
  const det = load('stat-detail'), ov = load('stat-overall'), fa = load('factor');
  const species = det['키보 기준'].rows.slice(1, 200).filter(r => r?.[0]);
  const overall = new Map(ov['키보 데이터'].rows.slice(4, 203).filter(r => r?.[1]).map(r => [r[1], r]));
  const shiny = new Map(fa['반짝 계산'].rows.slice(1, 200).filter(r => r?.[8]).map(r => [r[8], r]));
  // 획득 경로: 상세 능력치 '획득 조건' H(분류·알)/I(키보), A열로 경로 구분
  const routeOf = new Map(det['획득 조건'].rows.slice(1, 91).filter(r => r?.[1]).map(r => [r[1], r[0]]));
  const sources = new Map();
  for (const r of det['획득 조건'].rows.slice(1, 747)) if (r?.[7]) {
    const s = sources.get(r[8]) ?? sources.set(r[8], { capture: [], egg: [] }).get(r[8]);
    (routeOf.get(r[7]) === '알 부화' ? s.egg : s.capture).push(r[7]);
  }
  // 선천 인자 후보: '선천 계산' 행(조건|키보)마다 같은 후보가 반복되므로 이름 기준으로 모은다
  const innate = new Map();
  for (const r of fa['선천 계산'].rows) {
    if (!r?.[0]) continue;
    const kibo = String(r[0]).split('|').slice(1).join('|');
    const m = innate.get(kibo) ?? innate.set(kibo, new Map()).get(kibo);
    for (let i = 0; i < 6; i++) if (r[1 + i * 3]) m.set(r[1 + i * 3], { name: r[1 + i * 3], grade: r[19 + i], effect: r[2 + i * 3] });
  }
  index = { species, overall, shiny, sources, innate };
  return index;
}

export const kiboNames = () => build().species.map(r => r[0]);

export function kiboInfo(name) {
  const I = build();
  const sp = I.species.find(r => r[0] === name);
  if (!sp) return { error: '키보를 찾을 수 없습니다.' };
  const ov = I.overall.get(name), sh = I.shiny.get(name), el = elementNames();
  const attrs = String(sh?.[23] ?? '').split('|').filter(Boolean).map(Number);
  const housing = {};
  for (const route of ['알 부화', '키보 포획']) {
    const byWl = [1, 2, 3, 4].map(wl => housingScore({ route, kibo: name, worldLevel: wl }));
    if (!byWl[0].error) housing[route] = { works: byWl[0].works.map((w, i) => ({ work: w.work, ranges: byWl.map(r => r.works[i].range) })), region: byWl[0].region, group: byWl[0].group };
  }
  const fixedHousing = housingScore({ route: '알 부화', kibo: name, worldLevel: 1 }).fixedVariants ?? [];
  const mount = mountSpeed({ kibo: name });
  return {
    name,
    code: ov?.[2] ?? null,
    elements: attrs.length ? attrs.map(a => el[a] ?? String(a)) : CN_ELEMENTS[name] ?? [],
    species: Object.fromEntries(STATS.map((s, i) => [s, sp[2 + i]])),
    overall: ov && { scoreFactor: ov[3], recommendedStats: ov[4], thresholds: ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'].map((g, i) => ({ grade: g, min: ov[5 + i] })) },
    captureCategories: ov ? ov.slice(18, 18 + (ov[21] ?? 0)) : [],
    sources: I.sources.get(name) ?? { capture: [], egg: [] },
    shiny: sh ? { capture: sh[10] === 1, hatch: sh[11] === 1 } : null,
    innate: [...(I.innate.get(name)?.values() ?? [])],
    fixedInnate: { capture: sp[9] || null, hatch: sp[10] || null }, // 일반·정예 포획 시 / 부화 시 지정 금색 선천 인자
    mount: mount.error ? null : mount.variants,
    housing,
    fixedHousing,
  };
}
