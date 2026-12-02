// 스킬의 능력치 비례 효과(manual/kibo-skills.json의 scales·heals). lv: 스킬 레벨, stats: 능력치 이름 → simulateKibo의 stats 항목
export const perLevel = (list, lv) => list[Math.min(lv, list.length) - 1]; // 패시브처럼 레벨이 하나뿐인 것도 있다
const have = s => s.final ?? s.value;

// 설명 단위: 치명타율은 10%당, 나머지는 100pt당. step = 그 단위당 증가량(%) — 보정 파일 값이 있으면 그것, 없으면 상한·도달치로 계산
export const stepUnit = c => (c.stat === '치명타율' ? 10 : 100);
export const stepOf = (c, lv) => (c.step ? perLevel(c.step, lv) : (perLevel(c.cap, lv) - perLevel(c.base, lv)) * stepUnit(c) / c.reach);
// 상한에 닿는 능력치(치명타율은 %)
export const reachOf = (c, lv) => (c.step ? (perLevel(c.cap, lv) - perLevel(c.base, lv)) * stepUnit(c) / stepOf(c, lv) : c.reach);

// 기본 base%에서 시작해 능력치가 need일 때 cap%. left > 0이면 상한까지 모자란 양, < 0이면 넘친 양. 치명타율은 1/10000 단위
export function scaleNow(c, lv, stats) {
  const base = perLevel(c.base, lv), cap = perLevel(c.cap, lv), need = reachOf(c, lv) * (c.stat === '치명타율' ? 100 : 1), x = have(stats[c.stat]);
  return { value: Math.min(cap, base + x / need * (cap - base)), cap, need, have: x, left: need - x };
}

// 회복·보호막 1회 양(치료 보너스 적용 전)
export const healNow = (h, lv, stats) => Math.round(have(stats[h.stat]) * perLevel(h.pct, lv) / 100);

// manual/skill-exact.json(원본 설정값과 다른 것만)을 스킬 자료에 덮어쓴 사본. 원본 파일은 그대로 둔다
export function withExact(kibos, exact) {
  const out = { ...kibos };
  for (const [dex, bySkill] of Object.entries(exact)) {
    if (!out[dex]) continue;
    const skills = out[dex].skills.map((s, si) => {
      const fix = bySkill[si];
      if (!fix) return s;
      return {
        ...s,
        ...(fix.scales && { scales: s.scales.map((c, ci) => ({ ...c, ...fix.scales[ci] })) }),
        ...(fix.heals && { heals: s.heals.map((h, hi) => ({ ...h, ...fix.heals[hi] })) }),
      };
    });
    out[dex] = { ...out[dex], skills };
  }
  return out;
}
