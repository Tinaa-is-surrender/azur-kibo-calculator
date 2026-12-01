// 키보 인자 부여 확률 — 키보인자부여확률.xlsx '키보 인자 부여 확률' 시트(L:Q 열) + 넥슨 확률 공개 페이지(인자획득확률) 표.
// 획득 시 인자 = 선천 1개 + 추가 0~4개(공식 표의 5~8개 열은 전부 0%). 반짝 키보는 추가 인자 중 1개가 반짝 확정 슬롯.
import { load } from './data.js';

// 넥슨 자료에 없는 인자(인게임 확인, manual/unlisted-factors.json). 적용 속성 미확인 → 파일의 attr 값(기본 0=공통)을 쓴다.
let unlisted;
export const unlistedFactors = () => (unlisted ??= load('unlisted-factors', 'manual')
  .factors.map(f => ({ code: null, name: f.name + '·' + f.grade.replace(/\(.*$/, ''), grade: f.grade, effect: f.effect, attr: f.attr, unlisted: true, unsure: f.unsure })));

const GRADE_COLS = ['회색 1', '회색 2', '일반(파랑)', '우수(보라)', '희귀(금색)', '반짝']; // '획득 조건 데이터'!F:K
export const SLOTS = ['반짝 확정 슬롯', '나머지 추가 슬롯'];

function sheets() {
  const wb = load('factor');
  return {
    factors: wb['인자 데이터'].rows.slice(5, 109).map(r => ({ code: r[1], name: r[2], grade: r[3], effect: r[4], attr: r[5] })),
    acq: wb['획득 조건 데이터'].rows, shiny: wb['반짝 계산'].rows, innate: wb['선천 계산'].rows,
  };
}

export const factorList = () => sheets().factors;

export function factorOptions() {
  const S = sheets();
  const captureMembers = {}, eggMembers = {};
  for (const m of S.acq.slice(1, 5)) if (m?.[20]) captureMembers[m[20]] = S.acq.slice(m[21] - 1, m[21] - 1 + m[22]).map(r => r[24]);
  for (const e of S.shiny.slice(1, 93)) if (e?.[51]) eggMembers[e[51]] = S.shiny.slice(e[54] - 1, e[54] - 1 + e[55]).map(r => r[56]);
  return { categories: Object.keys(captureMembers), captureMembers, eggs: Object.keys(eggMembers), eggMembers, slots: SLOTS };
}

// route: '키보 포획' | '알 부화'; category·level(포획) 또는 egg(부화); shiny + slot은 반짝 개체일 때
// includeUnlisted: 넥슨 목록에 없는 인자도 같은 등급 후보에 넣어 균등 분배(추정). 기본값 false = 넥슨 엑셀과 동일.
export function factorChances({ route, category, level, egg, kibo, shiny = false, slot = '반짝 확정 슬롯', includeUnlisted = false }) {
  const S = sheets();
  const capture = route === '키보 포획';
  if (!capture && route !== '알 부화') return { error: '획득 경로를 선택해 주세요.' };

  // ---- 조건 행 L3, 대상 목록 L8/L9 ----
  let L3, members;
  if (capture) {
    if (!Number.isInteger(level) || level < 1 || level > 100) return { error: '포획 레벨을 1~100 사이 정수로 입력해 주세요.' };
    L3 = S.acq.slice(1, 29).find(r => r?.[26] === category && r[27] <= level && r[28] >= level)?.[29] ?? 0; // AA:AD
    const m = S.acq.slice(1, 14).find(r => r?.[20] === category);                                          // U:W
    members = m ? S.acq.slice(m[21] - 1, m[21] - 1 + m[22]).map(r => r[24]) : [];                          // Y
  } else {
    const e = S.shiny.slice(1, 93).find(r => r?.[51] === egg);                                             // AZ:BE
    if (!e) return { error: '알 종류를 선택해 주세요.' };
    const key = '알 부화--' + e[53];                                                                       // BB 적용 설정
    const hit = S.acq.slice(5, 38).findIndex(r => r?.[12] === key);                                        // M6:M38
    L3 = hit + 1;
    members = S.shiny.slice(e[54] - 1, e[54] - 1 + e[55]).map(r => r[56]);                                 // BE
  }
  if (!L3) return { error: '조건에 맞는 포획 분류·레벨을 확인해 주세요.' };
  const kr = S.shiny.find((r, i) => i >= 1 && i <= 199 && r?.[8] === kibo);                                // L10: I열
  if (!kr || !members.includes(kibo)) return { error: '획득 조건에 맞는 대상 키보를 선택해 주세요.' };
  if (shiny && kr[capture ? 10 : 11] !== 1) return { error: '선택한 조건에서 반짝 개체를 확인할 수 없습니다.' };

  // ---- 선천 인자 (선천 계산 시트, 넥슨 사전 계산) ----
  const innKey = (capture ? L3 : egg) + '|' + kibo;
  const ir = S.innate.find(r => r?.[0] === innKey);
  const innate = ir ? [0, 1, 2, 3, 4, 5].map(i => ({ name: ir[1 + i * 3], effect: ir[2 + i * 3], probability: ir[3 + i * 3], grade: ir[19 + i] }))
    .filter(f => f.name) : [];

  // ---- 추가 인자 (P17:P120) ----
  const gradeRow = S.acq[L3 + 4];                                       // F:K
  const pool = includeUnlisted ? [...S.factors, ...unlistedFactors()] : S.factors;
  const eligible = pool.map(f => f.attr === 0 || String(kr[23]).includes('|' + f.attr + '|')); // Q: 속성 후보
  const confirmed = shiny && slot === '반짝 확정 슬롯';
  const extra = pool.map((f, i) => {
    let p;
    if (confirmed) p = f.grade === '반짝' && !f.unlisted ? kr[13 + (i - 94)] ?? 0 : 0;  // 반짝 계산 N:W (반짝 인자 10종)
    else if (!eligible[i] || (shiny && f.grade === '반짝')) p = 0;
    else {
      const n = pool.reduce((c, g, j) => (g.grade === f.grade && eligible[j] ? c + 1 : c), 0);
      p = gradeRow[5 + GRADE_COLS.indexOf(f.grade)] / n;
    }
    return { ...f, probability: p };
  });
  return { innate, extra, conditionCode: gradeRow[1] };
}

// ---- 넥슨 공식 표 (인자획득확률.html): 선천 등급 / 추가 인자 개수 / 추가 등급 ----
const norm = s => String(s ?? '').replace(/\s+/g, '');
const pct = s => Number(String(s).replace(/[%\s]/g, '')) / 100;
function rangeOf(cond) {
  const m = norm(cond).match(/(\d+)(?:~(\d+)|이상)/);
  return m ? [+m[1], m[2] ? +m[2] : Infinity] : null;
}
export function officialFactorTables({ route, category, level, egg }) {
  const page = load('factor-official');
  const pick = title => {
    const sec = page.sections.find(s => s.title === title);
    const [head, ...rows] = sec.rows;
    const row = rows.find(r => {
      if (r[0] !== route) return false;
      if (route === '알 부화') return norm(r[1]) === norm(egg);
      const rg = rangeOf(r[2]);
      return norm(r[1]) === norm(category) && rg && level >= rg[0] && level <= rg[1];
    });
    return row && Object.fromEntries(head.slice(3).map((h, i) => [h.replace(/\s+/g, ' ').replace(/\s*([()])\s*/g, '$1').trim(), pct(row[3 + i])]));
  };
  const out = { innateGrade: pick('선천 인자 등급 확률'), extraCount: pick('추가 인자 개수 확률'), extraGrade: pick('추가 인자 등급 확률') };
  return out.innateGrade ? out : { error: '공식 표에서 조건을 찾지 못했습니다.' };
}
