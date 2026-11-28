// 키보 상세 능력치 확률 — 키보상세능력치확률.xlsx '계산' 시트 수식을 그대로 옮긴 것.
// 수치 단위: 공격력·방어력·HP·초월 강도·강인성 파괴치는 정수, 치명타율 이후(백분율 능력치)는 1/10000 단위(5320 = 53.20%).
import { load, cell, excelRound } from './data.js';

export const ROUTES = ['키보 포획', '알 부화', '서장 키보'];
const LEVEL_BREAKS = [30, 50, 60, 70, 80, 90];

function sheets() {
  const wb = load('stat-detail');
  return {
    acq: wb['획득 조건'].rows, kibo: wb['키보 기준'].rows, base: wb['능력치 기준'].rows,
    factor: wb['인자 분포'].rows, shiny: wb['반짝 계산'].rows,
  };
}

// '능력치 기준'!AB1:AJ1
export function statNames() {
  return sheets().base[0].slice(27, 36);
}

// 엑셀 XMATCH(값, 열 r0:r1) → 1부터 시작하는 위치, 없으면 0
function xmatch(rows, c, r0, r1, value) {
  for (let r = r0; r <= r1; r++) if (rows[r - 1]?.[c] === value) return r - r0 + 1;
  return 0;
}

export function statDetail({ route, category, kibo, level, stat, shiny = false }) {
  const S = sheets();
  const B3 = xmatch(S.kibo, 0, 2, 200, kibo);
  const B4 = statNames().indexOf(stat) + 1;
  if (!B4) return { error: '능력치를 선택해 주세요.' };
  const percent = B4 >= 6;

  if (route === '서장 키보') return storyKibo(S, kibo, B3, B4, percent);

  // ---- 입력 검증 (계산!B13) ----
  const B2 = xmatch(S.acq, 1, 2, 91, category);
  if (!B2) return { error: '획득 경로에 맞는 포획 분류 또는 알을 선택해 주세요.' };
  if (route !== cell(S.acq, 'A', B2 + 1)) return { error: '획득 경로에 맞는 포획 분류 또는 알을 다시 선택해 주세요.' };
  const isMember = S.acq.some((r, i) => i >= 1 && i <= 746 && r?.[7] === category && r?.[8] === kibo);
  if (!B3 || !isMember) return { error: '선택한 분류 또는 알에서 획득할 수 있는 키보를 선택해 주세요.' };
  if (!Number.isInteger(level) || level < 1 || level > 100) return { error: '획득 시 레벨을 1~100 사이 정수로 입력해 주세요.' };
  if (shiny) {
    const r = S.shiny.findIndex((row, i) => i >= 1 && i <= 199 && row?.[8] === kibo);
    const ok = r >= 0 && S.shiny[r][route === '키보 포획' ? 10 : 11];
    if (!ok) return { error: '선택한 조건에서 반짝 개체를 확인할 수 없습니다.' };
  }

  // ---- 조건 → 잠재력 설정 / 인자 분포 번호 ----
  const capture = route === '키보 포획';
  const inBracket = r => r?.[15] === category && r[16] <= level && r[17] >= level; // '획득 조건'!P:R
  const bracket = S.acq.slice(1, 29).find(inBracket);                            // P2:T29
  const B5 = capture ? (bracket?.[19] ?? 0) : cell(S.acq, 'C', B2 + 1);          // 잠재력 설정
  const B16 = bracket?.[18] ?? 0;                                                 // 인자 설정
  const kiboRow = S.kibo[B3];
  const B14 = capture && (category === '일반 키보' || category === '정예 키보') && !!kiboRow[9]; // 포획 예외 선천 인자
  const B15 = !capture && !!kiboRow[10];                                          // 부화 시 지정 선천 인자
  const D = cell(S.acq, 'D', B2 + 1);
  let B6;
  if (capture) B6 = B14 ? 29 + B16 : B16;
  else if (B15) B6 = { 42: 37, 43: 38, 49: 39 }[B5] ?? D;
  else {
    const n = LEVEL_BREAKS.filter(b => level > b).length;
    B6 = { 10: 1 + n, 20: 8 + n, 30: 15 + n }[cell(S.acq, 'C', B2 + 1)] ?? D;
  }

  // ---- 분포 위치 (계산!B7:B9) ----
  const table = shiny ? S.shiny : S.factor;
  const key = (kiboRow[1] * 100 + B6) * 10 + B4;
  const B7 = xmatch(table, 0, 2, 7507, key);
  const B8 = B7 ? table[B7][2] : 0;   // 결과 수
  const B9 = B7 ? table[B7][1] : 0;   // 시작 행(시트 행 번호)
  const B10 = B4 <= 6 ? cell(S.base, String.fromCharCode(65 + B4), level + 1) : 0; // 레벨 기본값 B:G
  const B11 = B4 <= 6 ? kiboRow[1 + B4] : 0;                                       // 종족값 C:H
  const B12 = xmatch(S.base, 16, 2, 32, B5);                                       // 잠재력 행 Q
  if (!B8 || (B4 <= 6 && !B12)) return { error: '이 조건은 선천 인자 후보 또는 잠재력 설정을 확인할 수 없어 조회를 보류합니다.' };

  // ---- 분포 (계산!D2) ----
  const pairs = [];
  if (B4 > 6) {
    const baseVal = S.base[1][27 + B4 - 1]; // AB2:AJ2
    for (let k = 0; k < B8; k++) {
      const row = table[B9 - 1 + k];
      pairs.push([row[5] + baseVal, row[6]]);
    }
  } else {
    for (let grade = 1; grade <= 9; grade++) {
      const talent = S.base[grade][9 + B4 - 1];       // J2:O10 잠재력 등급 배율(치명타율은 가산값)
      const gradeProb = S.base[B12][17 + grade - 1];  // R:Z
      for (let k = 0; k < B8; k++) {
        const row = table[B9 - 1 + k];                // E 비율 보정, F 고정 보정, G 확률
        const pre = B4 === 6 ? B10 * B11 + talent : B10 * B11 / 10000 * talent;
        const raw = pre * (1 + row[4] / 10000) + row[5];
        const weight = gradeProb * row[6];
        if (weight > 0) pairs.push([raw < 0 ? 0 : excelRound(excelRound(raw, 8), 0), weight, row[5] !== 0]);
      }
    }
  }
  const res = result(pairs, percent);
  if (B4 <= 6) res.split = { none: aggregate(pairs.filter(p => !p[2])), flat: aggregate(pairs.filter(p => p[2])) }; // 고정 보정(pt) 인자 없음/있음
  return res;
}

// 서장 스토리 지급 싹이닭: 1레벨, 잠재력·인자 고정 (계산!D2 첫 분기)
function storyKibo(S, kibo, B3, B4, percent) {
  if (kibo === '프롤로그 배추닭') return { error: '프롤로그 싹이닭이 30레벨에 진화하는 키보입니다. 별도 지급 시의 능력치 확률은 제공하지 않습니다.' };
  if (kibo !== '프롤로그 싹이닭' || !B3) return { error: '서장 키보를 선택해 주세요.' };
  let v;
  if (B4 > 6) v = S.base[1][27 + B4 - 1];
  else {
    const lv1 = S.base[1][B4], sp = S.kibo[B3][1 + B4];
    const talent = S.base[S.base[1][37 + B4 - 1]][9 + B4 - 1]; // AL2:AQ2 = 지급 잠재력 등급
    const pre = B4 === 6 ? lv1 * sp + talent : lv1 * sp / 10000 * talent;
    v = Math.max(0, excelRound(excelRound(pre * (1 + S.base[2][37 + B4 - 1]), 8), 0)); // AL3:AQ3 추가 인자 보정
  }
  return result([[v, 1]], percent);
}

// 같은 수치끼리 합산(계산!G2) + 20개 이하 구간표(상세 능력치 확률!E11)
function aggregate(pairs) {
  const map = new Map();
  for (const [v, p] of pairs) map.set(v, (map.get(v) ?? 0) + p);
  return [...map].sort((a, b) => a[0] - b[0]);
}
function result(pairs, percent) {
  const dist = aggregate(pairs);
  const lo = dist[0][0], hi = dist.at(-1)[0];
  const step = Math.max(1, Math.ceil((hi - lo + 1) / 20));
  const buckets = [];
  for (let a = lo; a <= hi; a += step) {
    const b = Math.min(a + step - 1, hi);
    buckets.push([a, b, dist.reduce((s, [v, p]) => (v >= a && v <= b ? s + p : s), 0)]);
  }
  return { percent, dist, buckets };
}

// 화면 선택지: 경로 → 분류/알 → 키보
export function statDetailOptions() {
  const S = sheets();
  const categories = {}, members = {};
  for (const r of S.acq.slice(1, 91)) if (r?.[1]) (categories[r[0]] ??= []).push(r[1]);
  for (const r of S.acq.slice(1, 747)) if (r?.[7]) (members[r[7]] ??= []).push(r[8]);
  categories['서장 키보'] = ['서장 키보'];
  members['서장 키보'] = S.kibo.slice(198, 200).map(r => r?.[0]).filter(Boolean);
  return { routes: ROUTES, categories, members, stats: statNames() };
}

// 특정 수치(또는 이상)의 확률
export const probabilityOf = (res, value) => res.dist.reduce((s, [v, p]) => (v === value ? s + p : s), 0);
export const probabilityAtLeast = (res, value) => res.dist.reduce((s, [v, p]) => (v >= value ? s + p : s), 0);

// 원본 시트 보기용: '능력치 기준' 레벨 1~100 기본값, '키보 기준' 199종 종족값(능력치 6개만)
export function baseTables() {
  const { base, kibo } = sheets();
  return {
    stats: base[0].slice(1, 7),
    levels: base.slice(1, 101).map(r => r.slice(0, 7)),
    species: kibo.slice(1, 200).filter(r => r?.[0]).map(r => [r[0], ...r.slice(2, 8)]),
  };
}
