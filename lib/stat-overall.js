// 키보 종합 능력치(평가 등급 F~SSS) 확률 — 키보종합능력치확률.xlsx '종합 능력치 확률' 시트 J:AJ 열 수식을 옮긴 것.
// 점수 = 잠재력 반영값 × 점수 계수×100 × (80000 + 480×레벨 + 20×인자 반영값) / 96000  (반올림하지 않음)
import { load } from './data.js';

export const GRADES = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];

function sheets() {
  const wb = load('stat-overall');
  return {
    kibo: wb['키보 데이터'].rows, acq: wb['획득 조건 데이터'].rows, pot: wb['잠재력 분포 데이터'].rows,
    factor: wb['인자 분포 데이터'].rows, shiny: wb['반짝 계산'].rows,
  };
}
// 1부터 시작하는 MATCH(값, 열 r0:r1)
function match(rows, c, r0, r1, value) {
  for (let r = r0; r <= r1; r++) if (rows[r - 1]?.[c] === value) return r - r0 + 1;
  return 0;
}

export function statOverallOptions() {
  const S = sheets();
  const capturable = new Set(S.kibo.slice(4, 202).map(r => r?.[15]).filter(Boolean));
  const captureMembers = {};
  for (const r of S.kibo.slice(4, 203)) if (r && capturable.has(r[1]))
    for (const c of r.slice(18, 18 + (r[21] ?? 0))) (captureMembers[c] ??= []).push(r[1]);
  const eggMembers = {};
  for (const r of S.acq.slice(4, 511)) if (r?.[15]) (eggMembers[r[15]] ??= []).push(r[16]);
  const eggs = S.acq.slice(4, 96).map(r => r?.[12]).filter(Boolean);
  return { categories: ['일반 키보', '정예 키보', 'BOSS', '신수 BOSS'], captureMembers, eggs, eggMembers };
}

// route: '키보 포획' | '알 부화', category: 포획 분류(일반 키보/정예 키보/BOSS/신수 BOSS), egg: 알 이름
export function statOverall({ route, category, egg, kibo, level, shiny = false }) {
  const S = sheets();
  const capture = route === '키보 포획';
  if (!capture && route !== '알 부화') return { error: '획득 경로를 먼저 선택해 주세요.' };

  // ---- 입력 확인 (K19~K22, K5, K11, K228) ----
  const K19 = capture ? 0 : match(S.acq, 12, 5, 96, egg);             // 알 행 (M열)
  if (!capture && !K19) return { error: '알 종류를 먼저 선택해 주세요.' };
  if (!kibo) return { error: '키보를 선택해 주세요.' };
  const pickable = capture
    ? S.kibo.slice(4, 202).some(r => r?.[15] === kibo)                // '키보 데이터'!P5:P202
    : S.acq.slice(4, 511).some(r => r?.[15] === egg && r[16] === kibo); // '획득 조건 데이터'!P:Q
  const K5 = pickable ? match(S.kibo, 1, 5, 203, kibo) : 0;
  if (!K5) return { error: capture ? '포획 대상 목록에서 키보를 선택해 주세요.' : '선택한 알에서 부화하는 키보를 다시 선택해 주세요.' };
  const kr = S.kibo[K5 + 3];
  if (capture) {
    const cats = kr.slice(18, 18 + (kr[21] ?? 0));                    // 포획 분류 S:U, 개수 V
    if (!cats.length) return { error: '포획 분류가 확인되지 않아 확률을 표시할 수 없습니다.' };
    if (!category) return { error: '이 키보의 포획 분류를 선택해 주세요.' };
    if (!cats.includes(category)) return { error: '선택한 키보에 맞는 포획 분류를 다시 선택해 주세요.' };
  }
  if (!Number.isInteger(level) || level < 1 || level > 100) return { error: '키보 레벨은 1~100 사이의 정수로 입력해 주세요.' };

  // ---- 조건 행 (K9, K12) ----
  const K12 = capture ? null : '부화-' + S.acq[K19 + 3][13];          // 적용 알 설정 (N열)
  let K9;
  if (capture) {
    const b = S.acq.slice(4, 32).find(r => r?.[18] === category && r[19] <= level && r[20] >= level); // S:V
    K9 = b?.[21] ?? 0;
    if (!K9) return { error: '목록에서 키보 분류를 선택해 주세요.' };
  } else K9 = match(S.acq, 9, 5, 31, K12);                             // 조회 기준 J열
  const cond = S.acq[K9 + 3];                                          // B:K 열 (조건 코드, ..., 잠재력 시작, 개수, 조회 기준, 계산 가능)

  // ---- 상태 (K6) ----
  if (shiny) {
    const r = S.shiny.findIndex((row, i) => i >= 1 && i <= 199 && row?.[8] === kibo);
    if (!(r >= 0 && S.shiny[r][capture ? 10 : 11])) return { error: '선택한 조건에서 반짝 개체를 확인할 수 없습니다.' };
  }
  if (!cond?.[10]) return { error: cond?.[6] || '이 조건은 계산할 수 없습니다.' };

  // ---- 분포 위치 (K7~K18) ----
  const K7 = Math.round(kr[3] * 100);                                  // 점수 계수 × 100
  const K8 = kr[4];                                                    // 추천 능력치 수 (1|2)
  const K10 = capture && category === '신수 BOSS' ? K9 - 14 : 1;
  const K13 = cond[7], K14 = cond[8];                                  // 잠재력 분포 시작, 개수
  const K226 = capture && (category === '일반 키보' || category === '정예 키보') && !!kr[17];
  const K229 = !capture && !!kr[22];
  const gold = K226 || (K229 && ['부화-알 등급 2', '부화-알 등급 3', '부화-높은 잠재력 보정'].includes(K12));
  const facKey = (gold ? '금색-' : '') + (capture ? (category === '신수 BOSS' ? 15 : K9) : cond[1]) + '-' + K10;
  const K15 = match(S.factor, 5, 5, 83, facKey);                       // '인자 분포 데이터'!F5:F83
  if (!K15) return { error: '인자 분포를 찾을 수 없습니다: ' + facKey };
  // 반짝은 같은 순번으로 '반짝 계산' 목록을 읽는다(엑셀과 동일)
  const [K16, K17] = shiny ? [S.shiny[K15][1], S.shiny[K15][2]] : [S.factor[K15 + 3][3], S.factor[K15 + 3][4]];
  const K18 = 80000 + 480 * level;

  const factors = [];                                                  // M:N
  for (let i = 0; i < K17; i++) {
    const row = shiny ? S.shiny[K16 + i] : S.factor[K16 + i + 3];
    factors.push(shiny ? [row[4], row[5]] : [row[8], row[9]]);
  }
  const thresholds = kr.slice(5, 14);                                  // F:N 등급별 점수 이상
  const probs = Array(9).fill(0);
  for (let i = 0; i < K14; i++) {
    const prow = S.pot[K13 + i + 3];
    const P = prow[2], Q = prow[2 + K8];                               // 잠재력 반영값, 확률(D: 추천 1개, E: 2개)
    if (!Q) continue;
    const R = P * K7;
    // 등급별 최소 인자 반영값 (S:Z): -INT(-x) = 올림
    const minF = thresholds.slice(1).map(t => -Math.floor(-(t * 96000 - K18 * R) / (20 * R)));
    for (let g = 0; g < 9; g++) {
      const lo = g === 0 ? -Infinity : minF[g - 1], hi = g === 8 ? Infinity : minF[g];
      probs[g] += Q * factors.reduce((s, [m, n]) => (m >= lo && m < hi ? s + n : s), 0);
    }
  }
  return {
    grades: GRADES.map((grade, g) => ({ grade, min: thresholds[g], max: thresholds[g + 1] ?? null, probability: probs[g] })),
    goldFactor: gold,
  };
}
