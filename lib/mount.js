// 탈것 키보 속도 — 넥슨 확률 공개 페이지(탈것) 표.
// 구간이 먼저 선택되고, 구간 안에서 0.0001배 간격 61개 값이 같은 확률. 인접 구간의 경계값은 두 구간 확률을 합산.
// 게임 화면 속도 = floor(기본 속도 × 보정값 × 승마술 배율).
// shortcut: 승마술 훈련 I·II(각 +5%)는 합연산(1.10배)·마지막에 한 번 버림으로 가정 — 실측으로 곱연산이면 RIDE 계산만 바꾼다.
import { load } from './data.js';
import { parseNames, matchName } from './names.js';

const MODES = ['달리기', '비행', '수영'];
const RIDE = n => 100 + 5 * n; // 승마술 n개 → 퍼센트 배율
// 넥슨 표와 인게임이 다른 기본 속도(제보·실측). 팬텀플라이: 표 700이면 최대 770인데 실측 775 확인(2026-11-28), 750 제보.
const OVERRIDES = {
  팬텀플라이: { 비행: 750 }, 나이트폴: { 비행: 750 },
};
const NOTE = (m, official) => `넥슨 공식 안내(${m} 기본 속도 ${official})와 실측치에 차이가 있어, 제보된 기본 속도로 계산합니다. (공식 기준 최대 ${Math.floor(official * 1.1)}이지만 인게임에서 그 이상 확인됨)`;

function page() {
  const p = load('mount');
  const bands = p.sections[0].rows.filter(r => /^\d\.\d+~/.test(r[0])).map(r => {
    const [lo, hi] = r[0].match(/[\d.]+/g).map(x => Math.round(Number(x) * 10000)); // 0.0001 단위 정수
    return { lo, hi, probability: Number(r[1].replace('%', '')) / 100 };
  });
  const kibos = p.sections[1].rows.slice(1).flatMap(r => parseNames(r[0]).map(n => {
    const speed = Object.fromEntries(MODES.map((m, i) => [m, r[2 + i] === '' ? null : Number(r[2 + i])]).filter(([, v]) => v !== null));
    const fix = Object.entries(OVERRIDES[n.base] ?? {}).filter(([m]) => m in speed);
    const k = { ...n, modes: r[1].split(/\s*,\s*/).map(s => s.trim()), speed: { ...speed, ...Object.fromEntries(fix) } };
    if (fix.length) k.note = fix.map(([m]) => NOTE(m, speed[m])).join(' ');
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
export function mountSpeed({ kibo, mode, atLeast, riding = 0 }) {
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
      if (k.fixed) return { ...k, mode: m, base, fixed: true, displayed: Math.floor((b100 * RIDE(riding)) / 1e4) };
      const shown = mult => Math.floor((b100 * mult * RIDE(riding)) / 1e8);
      return {
        ...k, mode: m, base,
        bands: page().bands.map(b => ({ multiplier: [b.lo / 10000, b.hi / 10000], speed: [shown(b.lo), shown(b.hi)], probability: b.probability })),
        probabilityAtLeast: atLeast == null ? undefined : dist.reduce((s, [mult, p]) => (shown(mult) >= atLeast ? s + p : s), 0),
      };
    }),
  };
}

// 속도 순위용: 키보·이동 방식마다 화면 속도 최저~최고와 기대값(보정값 분포 평균). 속도 고정 개체는 기본 속도 그대로
export function mountRanking(riding = 0) {
  const dist = multiplierDistribution(), { bands, kibos } = page();
  return kibos.flatMap(k => Object.entries(k.speed).map(([mode, base]) => {
    const b100 = Math.round(base * 100);
    if (k.fixed) { const v = Math.floor((b100 * RIDE(riding)) / 1e4); return { name: k.name, mode, base, note: k.note, fixed: true, min: v, max: v, mean: v }; }
    const shown = mult => Math.floor((b100 * mult * RIDE(riding)) / 1e8);
    return { name: k.name, mode, base, note: k.note, fixed: false, min: shown(bands[0].lo), max: shown(bands.at(-1).hi), mean: dist.reduce((s, [m, p]) => s + shown(m) * p, 0) };
  }));
}
