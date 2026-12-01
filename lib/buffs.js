// 스킬의 능력치 비례 효과(manual/kibo-skills.json의 scales·heals). lv: 스킬 레벨, stats: 능력치 이름 → simulateKibo의 stats 항목
export const perLevel = (list, lv) => list[Math.min(lv, list.length) - 1]; // 패시브처럼 레벨이 하나뿐인 것도 있다
const have = s => s.final ?? s.value;

// 기본 base%에서 시작해 능력치가 need일 때 cap%. left > 0이면 상한까지 모자란 양, < 0이면 넘친 양. 치명타율은 1/10000 단위
export function scaleNow(c, lv, stats) {
  const base = perLevel(c.base, lv), cap = perLevel(c.cap, lv), need = c.reach * (c.stat === '치명타율' ? 100 : 1), x = have(stats[c.stat]);
  return { value: Math.min(cap, base + x / need * (cap - base)), cap, need, have: x, left: need - x };
}

// 회복·보호막 1회 양(치료 보너스 적용 전)
export const healNow = (h, lv, stats) => Math.round(have(stats[h.stat]) * perLevel(h.pct, lv) / 100);
