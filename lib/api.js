// 화면이 부르는 계산들(예전 /api/* 라우트). 브라우저(GitHub Pages)와 로컬 서버가 같은 코드를 쓴다.
// q는 URL 쿼리처럼 문자열 값만 받는다 → 아래 str/int/bool로 정리 (신뢰 경계)
import { statDetail, statDetailOptions, statNames, baseTables } from './stat-detail.js';
import { statOverall, statOverallOptions } from './stat-overall.js';
import { factorChances, officialFactorTables, factorOptions } from './factor.js';
import { mountSpeed, mountKibos, mountRanking } from './mount.js';
import { housingScore, housingKibos, housingRanking } from './housing.js';
import { load } from './data.js';
import { kiboNames, kiboInfo } from './kibo.js';
import { factorDictionary } from './factor-dex.js';
import { simulateKibo, EXTRA_STATS } from './simulator.js';
import { eggNames, eggInfo, eggsForKibo } from './eggs.js';
import { withExact } from './buffs.js';

// 브라우저가 시작할 때 받아 둘 데이터(preload 목록)
export const DATA_FILES = [['stat-detail'], ['stat-overall'], ['factor'], ['factor-official'], ['housing'], ['mount'], ['manifest'], ['unlisted-factors', 'manual'], ['mount-skills', 'manual'], ['kibo-dex', 'manual'], ['kibo-special', 'manual'], ['wonmaek', 'manual'], ['kibo-skills', 'manual'], ['skill-exact', 'manual'], ['enemies', 'manual'], ['eggs', 'manual']];

// 문자열은 길이 제한, 숫자는 Number, 불리언은 'true'만 참
const str = v => (typeof v === 'string' && v.length <= 100 ? v : undefined);
const int = v => (v === undefined || v === '' ? undefined : Number(v));
const bool = v => v === 'true';
const eggCount = v => Math.min(10000, Math.max(1, Math.floor(int(v)) || 10));
const riding = q => bool(q.ride1) + bool(q.ride2); // 승마술 훈련 I·II 켠 개수

// 시뮬레이터 입력(문자열) → simulateKibo 인자
function simArgs(q) {
  const g = (str(q.grades) ?? '').split(',');
  const grades = Object.fromEntries(statNames().slice(0, 6).map((s, i) => [s, g[i]]));
  if (typeof q.factors === 'string' && q.factors.length > 300) return { error: '인자 목록이 너무 깁니다.' };
  const factors = (q.factors ?? '').split('|').filter(Boolean);
  // extra: EXTRA_STATS 순서대로 쉼표 구분(원맥·키보 보너스·친밀도 합)
  const e = (str(q.extra) ?? '').split(',');
  const extra = Object.fromEntries(EXTRA_STATS.map((s, i) => [s, e[i] ? Number(e[i]) : 0]).filter(([, x]) => x !== 0));
  return { kibo: str(q.kibo), level: int(q.level), grades, factors, extra };
}

let meta;
const mountRank = new Map();
const housingRank = new Map(); // 월드 레벨별 캐시(1~7, 오류는 캐시하지 않음)

export const handlers = {
  meta: () => (meta ??= {
    detail: statDetailOptions(),
    overall: statOverallOptions(),
    factor: factorOptions(),
    mount: mountKibos().map(k => ({ name: k.name, modes: Object.keys(k.speed), fixed: k.fixed })),
    housing: (({ egg, capture }) => ({ egg, capture }))(housingKibos()),
    kibos: kiboNames(),
    eggs: eggNames(),
    wonmaek: load('wonmaek', 'manual'),
    enemies: load('enemies', 'manual'),
    skills: withExact(load('kibo-skills', 'manual').kibos, load('skill-exact', 'manual').kibos), // 도감번호 → 스킬(중국 버전 번역, 수치는 원본 설정값으로 보정)
    special: load('kibo-special', 'manual'), // 넥슨 자료에 없는 키보(특수 개체 등)
    dex: load('kibo-dex', 'manual').numbers, // 이름 → 도감번호(중국 서버 기준)
    manifest: load('manifest'),
  }),
  'base-tables': () => baseTables(),
  'stat-detail': q => statDetail({ route: str(q.route), category: str(q.category), kibo: str(q.kibo), level: int(q.level), stat: str(q.stat), shiny: bool(q.shiny) }),
  'stat-overall': q => statOverall({ route: str(q.route), category: str(q.category), egg: str(q.egg), kibo: str(q.kibo), level: int(q.level), shiny: bool(q.shiny) }),
  factor: q => {
    const args = { route: str(q.route), category: str(q.category), level: int(q.level), egg: str(q.egg), kibo: str(q.kibo), shiny: bool(q.shiny), slot: str(q.slot), includeUnlisted: bool(q.includeUnlisted) };
    const r = factorChances(args);
    return r.error ? r : { ...r, official: officialFactorTables(args) };
  },
  mount: q => mountSpeed({ kibo: str(q.kibo), mode: str(q.mode), atLeast: int(q.atLeast), riding: riding(q), skill: bool(q.skill) }),
  kibo: q => kiboInfo(str(q.name)),
  // n: 부화 횟수 1~10000
  egg: q => eggInfo({ egg: str(q.egg), cond: str(q.cond) ?? '', n: eggCount(q.n) }),
  'egg-kibo': q => eggsForKibo({ kibo: str(q.kibo), cond: str(q.cond) ?? '', n: eggCount(q.n) }),
  factors: () => factorDictionary(),
  // grades: 능력치 순서(공격력,방어력,HP,초월 강도,강인성 파괴치,치명타율)대로 쉼표 구분, factors: | 구분
  simulate: q => { const a = simArgs(q); return a.error ? a : simulateKibo(a); },
  'mount-ranking': q => { const n = riding(q), sk = bool(q.skill), key = `${n}${sk}`; if (!mountRank.has(key)) mountRank.set(key, mountRanking(n, sk)); return mountRank.get(key); },
  'housing-ranking': q => {
    const w = int(q.worldLevel);
    if (!housingRank.has(w)) { const r = housingRanking({ worldLevel: w }); if (r.error) return r; housingRank.set(w, r); }
    return housingRank.get(w);
  },
  housing: q => housingScore({ route: str(q.route), kibo: str(q.kibo), worldLevel: int(q.worldLevel) }),
};
