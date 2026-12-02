// 탈것 키보 속도 — 넥슨 확률 공개 페이지(탈것) 표.
// 구간이 먼저 선택되고, 구간 안에서 0.0001배 간격 61개 값이 같은 확률. 인접 구간의 경계값은 두 구간 확률을 합산.
// 게임 화면 속도 = floor(기본 속도 × 보정값 × (100% + 증가율 합)).
// shortcut: 승마술 훈련 I·II(각 +5%)와 탈것 스킬 이동 속도 증가는 모두 합연산·마지막에 한 번 버림으로 가정 — 실측으로 곱연산이면 rate()만 바꾼다.
import { load } from './data.js';
import { parseNames, matchName } from './names.js';

const MODES = ['달리기', '비행', '수영'];
// 탈것 스킬(중국 서버 데이터, manual/mount-skills.json). 이동 속도 증가 최대치: speed(%) + 수영이면 swim(%)
const skillOf = k => load('mount-skills', 'manual').kibos[k.name] ?? load('mount-skills', 'manual').kibos[k.base];
const skillPct = (k, m) => { const s = skillOf(k); return (s?.speed ?? 0) + (m === '수영' ? s?.swim ?? 0 : 0); };
const rate = (k, m, riding, skill) => 100 + 5 * riding + (skill ? skillPct(k, m) : 0); // 퍼센트
// 넥슨 표와 다른 기본 속도 — 중국 공개 빌드 데이터(promilia.wiki petEcology.mount.displaySpeed.baseAttribute) 기준. 키 = 전체 이름(서장 개체는 넥슨과 같아 제외).
// 중국 게임은 탈것 속도가 키보마다 하나(L_MountManager.getMountSpeed, 이동 방식 구분 없음)이고 비행 전용 속성도 없어, 달리기·비행에 같은 값을 쓴다.
// 수영은 따로 속성(PER_SPEED_SWIM)이 있어 넥슨 수영 속도 유지(스타 만타 600은 비행). 팬텀플라이 750은 실측(809)으로도 확인됨.
const OVERRIDES = {
  팬텀플라이: { 비행: 750 }, 나이트폴: { 비행: 750 }, 엘리뇽: { 달리기: 850, 비행: 850 },
  윙그리폰: { 비행: 800 }, 로일레: { 비행: 850 }, 활화룡: { 비행: 850 },
  화염매: { 비행: 650 }, '스톰 호크': { 비행: 650 }, 파모라: { 비행: 650 }, '스타 만타': { 비행: 600 },
  쿠쿠르케: { 비행: 700 }, 편지새: { 비행: 550 }, 스마일뱃: { 비행: 600 }, 싹이닭: { 비행: 450 }, 배추닭: { 비행: 450 },
};
const NOTE = (m, official, v) => `넥슨 공식 안내는 ${m} 기본 속도 ${official}이지만, 중국 서버 게임 데이터 값(${v})으로 계산합니다.`;

function page() {
  const p = load('mount');
  const bands = p.sections[0].rows.filter(r => /^\d\.\d+~/.test(r[0])).map(r => {
    const [lo, hi] = r[0].match(/[\d.]+/g).map(x => Math.round(Number(x) * 10000)); // 0.0001 단위 정수
    return { lo, hi, probability: Number(r[1].replace('%', '')) / 100 };
  });
  const kibos = p.sections[1].rows.slice(1).flatMap(r => parseNames(r[0]).map(n => {
    const speed = Object.fromEntries(MODES.map((m, i) => [m, r[2 + i] === '' ? null : Number(r[2 + i])]).filter(([, v]) => v !== null));
    const fix = Object.entries(OVERRIDES[n.name] ?? {}).filter(([m]) => m in speed);
    const k = { ...n, modes: r[1].split(/\s*,\s*/).map(s => s.trim()), speed: { ...speed, ...Object.fromEntries(fix) } };
    if (fix.length) k.note = fix.map(([m]) => NOTE(m, speed[m], OVERRIDES[n.name][m])).join(' ');
    return k;
  }));
  return { bands, kibos };
}

// 보정값(0.0001 단위 정수) → 확률
export function multiplierDistribution() {
  const dist = new Map();
  for (const b of page().bands) {
    const each = b.probability / (b.hi - b.lo + 1);
    for (let m = b.lo; m <= b.hi; m++) dist.set(m, (dist.get(m) ?? 0) + each);
  }
  return [...dist].sort((a, b) => a[0] - b[0]);
}

export const mountKibos = () => page().kibos;

// 키보 이름으로 기본 속도·고정 여부와 속도 구간표, 원하는 속도 이상이 나올 확률
export function mountSpeed({ kibo, mode, atLeast, riding = 0, skill = false }) {
  const hits = matchName(page().kibos, kibo);
  if (!hits.length) return { error: '탈것 키보 목록에 없습니다.' };
  if (mode && !hits.some(k => mode in k.speed)) return { error: `${mode} 속도가 없는 키보입니다.` };
  if (atLeast != null && !Number.isFinite(atLeast)) return { error: '원하는 속도를 숫자로 입력해 주세요.' };
  const dist = multiplierDistribution();
  return {
    variants: hits.map(k => {
      const m = mode ?? Object.keys(k.speed)[0];
      const base = k.speed[m];
      if (base === undefined) return { ...k, error: `${m} 속도가 없는 키보입니다.` };
      const b100 = Math.round(base * 100); // 799.98 같은 소수 기본 속도도 정수로 계산
      const at = (mult, pct) => Math.floor((b100 * mult * pct) / 1e8);
      const s = skillOf(k), sp = skillPct(k, m);
      const extra = { skill: s && { ...s, pct: sp } };
      if (k.fixed) return { ...k, ...extra, mode: m, base, fixed: true, displayed: at(10000, rate(k, m, riding, skill)) };
      const shown = mult => at(mult, rate(k, m, riding, skill));
      return {
        ...k, ...extra, mode: m, base,
        bands: page().bands.map(b => ({ multiplier: [b.lo / 10000, b.hi / 10000], speed: [shown(b.lo), shown(b.hi)], probability: b.probability })),
        probabilityAtLeast: atLeast == null ? undefined : dist.reduce((s, [mult, p]) => (shown(mult) >= atLeast ? s + p : s), 0),
      };
    }),
  };
}

// 속도 순위용: 키보·이동 방식마다 화면 속도 최저~최고와 기대값(보정값 분포 평균). 속도 고정 개체는 기본 속도 그대로
export function mountRanking(riding = 0, skill = false) {
  const dist = multiplierDistribution(), { bands, kibos } = page();
  return kibos.flatMap(k => Object.entries(k.speed).map(([mode, base]) => {
    const b100 = Math.round(base * 100);
    const pct = rate(k, mode, riding, skill);
    if (k.fixed) { const v = Math.floor((b100 * pct) / 1e4); return { name: k.name, mode, base, note: k.note, fixed: true, min: v, max: v, mean: v }; }
    const shown = mult => Math.floor((b100 * mult * pct) / 1e8);
    return { name: k.name, mode, base, note: k.note, fixed: false, min: shown(bands[0].lo), max: shown(bands.at(-1).hi), mean: dist.reduce((s, [m, p]) => s + shown(m) * p, 0) };
  }));
}
