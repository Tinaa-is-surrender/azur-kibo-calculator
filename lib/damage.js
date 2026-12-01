// 고급 기능: 인자끼리 비교하는 피해 지수. 중국 공개 빌드 계산기(promilia.wiki)의 피해 공식에서 인자로 바뀌지 않는 항(스킬 배율·저항·상성)은 뺐다.
// 초월 강도는 일반 피해에 넣지 않는다(키보에 적용되는지 확인 안 됨). 초월 피해를 주는 키보만 그 초월 피해에 반영한다.
// shortcut: 조건부 효과·파티 버프·각인·쿨타임은 반영하지 않음 — 켜고 끌 수 있게 되면 추가

// 방어율 = 적 방어력 / (500 + 5 × 내 레벨 + 적 방어력)
// 적 방어력 = 내림(계수 × (500 + 5 × 적 레벨)). 부동소수 오차로 정수가 하나 내려가지 않게 조금 더한다
export const enemyDefense = (coef, level) => Math.floor(coef * (500 + 5 * level) + 1e-9);
export const defenseRateOf = (def, level) => def / (500 + 5 * level + def);

const CONDITION = /시전|진입|등장|획득|적중|받을 때|줄 때|때 |마다|동안|초 |초간|확률|중첩|아머가|상태|우두머리|대상|「|HP가|경우/;
// 항상 적용되는 고유 패시브 중 자신의 속성 피해·치명타율·치명타 피해·방어 관통: [{ name, value }]
export function alwaysOn(skills) {
  return skills.filter(s => s.kind === '고유 패시브').flatMap(s => s.text.split('. ')).filter(t => t.startsWith('자신 ') && !CONDITION.test(t))
    .flatMap(t => t.split(', ').map(c => c.replace(/^자신 /, '').match(/^(모든 속성 피해|[가-힣]+ 속성 피해|치명타율|치명타 피해|방어 관통) ([+-][\d.]+)%$/)).filter(Boolean).map(m => ({ name: m[1], value: Number(m[2]) })));
}

// 초월 피해를 주는 키보면 그 속성, 아니면 null
export const overElement = skills => skills.map(s => s.text.match(/([가-힣]+) 각인 \d+개 소비 가능, 초월 피해 \d+회/)?.[1]).find(Boolean) ?? null;

// r: simulateKibo 결과, element: 일반 피해 속성, defense: 적 방어율(0~1), passive: alwaysOn 결과, overCrit: 원맥의 초월 치명타율(%), over: 초월 피해 속성(없으면 null)
export function damageIndex(r, { element, defense = 0, passive = [], overCrit = 0, over = null }) {
  const val = n => { const s = r.stats.find(x => x.stat === n); return s.final ?? s.value; };
  const all = [...r.others.filter(o => o.unit === '%').map(o => ({ name: o.name.replace(/^입히는 (?=.+속성 피해)/, ''), value: o.value })), ...passive];
  const sum = (...names) => all.filter(o => names.includes(o.name)).reduce((t, o) => t + o.value, 0) / 100;
  const elem = e => Math.max(0, 1 + sum(`${e} 속성 피해`, '모든 속성 피해'));
  const pierce = Math.min(1, sum('방어 관통'));
  const common = val('공격력') * Math.max(0, 1 + sum('입히는 피해')) * (1 - defense) / (1 - defense * pierce);
  const crit = Math.min(1, Math.max(0, val('치명타율') / 10000 + sum('치명타율'))), critDamage = Math.max(1, val('치명타 피해') / 10000 + sum('치명타 피해'));
  return {
    normal: common * elem(element) * (1 + crit * (critDamage - 1)),
    over: over && common * elem(over) * (1 + val('초월 강도') / 100) * (1 + Math.min(1, Math.max(0, sum('초월 치명타율') + overCrit / 100))), // 초월 치명타는 2배
  };
}
