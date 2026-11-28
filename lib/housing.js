// 하우징 작업 점수 — 넥슨 확률 공개 페이지(하우징작업능력치확률) 표.
// 작업마다 점수가 따로 정해지며, 범위는 획득 경로·구역·작업 수·획득 당시 해제한 최고 월드 레벨에 따라 다르다.
import { load } from './data.js';
import { parseNames, matchName, normName } from './names.js';

const WL_COL = wl => (wl >= 4 ? 3 : wl - 1);           // 1, 2, 3, 4~7
const range = s => String(s).match(/(\d+)~(\d+)/)?.slice(1).map(Number);
const pct = s => (s === '' || s == null ? null : Number(String(s).replace('%', '')) / 100);
const splitWorks = s => String(s).split(/[,\n]|\s+/).map(x => x.trim()).filter(Boolean);

function page() {
  const p = load('housing');
  const [eggSec, capSec, freySec, fixedSec, wide1070Sec, distSec] = p.sections;

  // 알 부화: 키보 → 작업 종류, 월드 레벨별 범위
  const eggs = eggSec.rows.slice(2).map(r => ({ name: normName(r[0]), works: splitWorks(r[2]), ranges: r.slice(5, 9) }));

  // 포획: (구역, 그룹, 월드 레벨) → 작업 수별 범위 칸
  const capRanges = capSec.rows.slice(2).map(r => ({ region: r[0], group: r[1], wl: r[2], cells: [r[3], r[5], r[7]] }));

  // 프레이자드 전용 분포 + (원본에서 이어 붙은) 구역별 대상 키보 목록
  const split = freySec.rows.findIndex(r => r[0] === '최초 포획 가능 구역');
  const frey = [0, 1, 2, 3].map(w => freySec.rows.slice(2, split)
    .map(r => [Number(r[w === 0 ? 0 : 1 + w * 2]), pct(r[w === 0 ? 1 : 2 + w * 2])]).filter(([s, q]) => s && q != null));
  const capKibos = freySec.rows.slice(split + 1).flatMap(r => parseNames(r[6]).map(n => ({
    ...n, region: r[0], group: r[2], count: parseInt(r[3]), works: splitWorks(r[4]),
  })));

  const fixed = fixedSec.rows.slice(1).map(r => ({ ...parseNames(r[0])[0], condition: r[2], works: splitWorks(r[5]), scores: String(r[7]).match(/\d+/g).map(Number) }));

  // 범위 → 점수별 확률. 헤더 행('작업 점수')마다 열 구성이 바뀐다.
  const dists = new Map();
  let labels = [];
  for (const r of distSec.rows) {
    if (r[0] === '작업 점수') { labels = r.slice(1).map(x => range(x)?.join('~')); continue; }
    labels.forEach((l, i) => { const q = pct(r[1 + i]); if (l && q != null) (dists.get(l) ?? dists.set(l, []).get(l)).push([Number(r[0]), q]); });
  }
  // 월드 레벨 1 기본 범위가 10~70점인 부화 키보 전용 분포 (월드 레벨별 열)
  const wide = [0, 1, 2, 3].map(w => wide1070Sec.rows.slice(1).map(r => [Number(r[0]), pct(r[1 + w * 2])]).filter(([, q]) => q != null));

  const special3 = p.notes.join(' ').match(/별도 범위가 적용되는 키보는 (.+?)입니다/)?.[1].split('·').map(normName) ?? [];
  return { eggs, capRanges, frey, capKibos, fixed, dists, wide, special3 };
}

function distOf(P, label) {
  const d = P.dists.get(label);
  if (!d) throw new Error('점수 분포 없음: ' + label);
  return d;
}

// route: '알 부화' | '키보 포획', worldLevel: 획득 당시 해제한 최고 월드 레벨(1~7)
export function housingScore({ route, kibo, worldLevel }) {
  if (!Number.isInteger(worldLevel) || worldLevel < 1 || worldLevel > 7) return { error: '월드 레벨을 1~7 사이 정수로 입력해 주세요.' };
  const P = page(), w = WL_COL(worldLevel);
  const fixedVariants = matchName(P.fixed, kibo);
  let works;
  if (route === '알 부화') {
    const e = P.eggs.find(x => x.name === normName(kibo));
    if (!e) return { error: '알 부화 표에 없는 키보입니다.', fixedVariants };
    const wide = range(e.ranges[0])?.join('~') === '10~70';
    works = e.works.map(work => ({ work, range: range(e.ranges[w]), dist: wide ? P.wide[w] : distOf(P, range(e.ranges[w]).join('~')) }));
  } else if (route === '키보 포획') {
    const c = matchName(P.capKibos, kibo)[0];
    if (!c) return { error: '포획 구역 표에 없는 키보입니다.', fixedVariants };
    const wlLabel = ['1', '2', '3', '4~7'][w];
    const row = P.capRanges.find(r => r.region === c.region && r.group === c.group && r.wl === wlLabel);
    if (!row) return { error: '포획 점수 범위를 찾지 못했습니다.', fixedVariants };
    let cell = row.cells[c.count - 1];
    if (cell.includes('\n')) { // 예: "블루미 5~20 점\n별도 적용 3 종 20~45 점"
      const lines = cell.split('\n');
      cell = lines.find(l => l.startsWith(c.base)) ?? (P.special3.includes(c.base) ? lines.find(l => l.startsWith('별도')) : null);
      if (!cell) return { error: '이 키보에 적용되는 별도 범위를 확인할 수 없습니다.', fixedVariants };
    }
    const rg = range(cell);
    works = c.works.map(work => ({ work, range: rg, dist: c.base === '프레이자드' ? P.frey[w] : distOf(P, rg.join('~')) }));
    return { route, region: c.region, group: c.group, works, fixedVariants };
  } else return { error: '획득 경로를 선택해 주세요.' };
  return { route, works, fixedVariants };
}

export const housingKibos = () => { const P = page(); return { egg: P.eggs.map(e => e.name), capture: P.capKibos.map(c => c.name), fixed: P.fixed }; };

// 작업 점수 순위용: 월드 레벨 하나에 대해 키보·획득 경로·작업마다 점수 범위와 기대값. 점수 고정 개체는 제외(조건부)
export function housingRanking({ worldLevel }) {
  if (!Number.isInteger(worldLevel) || worldLevel < 1 || worldLevel > 7) return { error: '월드 레벨을 1~7 사이 정수로 입력해 주세요.' };
  const { egg, capture } = housingKibos(), rows = [];
  for (const [route, names] of [['알 부화', egg], ['키보 포획', capture]]) {
    for (const kibo of new Set(names)) {
      const r = housingScore({ route, kibo, worldLevel });
      if (r.error) continue;
      for (const w of r.works) rows.push({ kibo, route, work: w.work, min: w.range[0], max: w.range[1], mean: w.dist.reduce((s, [x, p]) => s + x * p, 0) });
    }
  }
  return rows;
}
