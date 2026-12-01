// 시뮬레이터 인자 칸 규칙: 0번은 선천, 1~7번은 추가. 반짝은 1개만, 항상 1번(추가 1).
// slots: 이름 8개(빈 칸은 ''), kind(name): '선천' | '추가' | '반짝'. 넣을 칸이 없으면 null
export function putFactor(slots, name, at, kind) {
  const s = [...slots], k = kind(name);
  const free = () => s.findIndex((x, i) => i >= 1 && !x);
  if (k === '선천') { s[0] = name; return s; }
  if (k === '반짝') {
    const old = s.findIndex(x => x && kind(x) === '반짝');
    if (old >= 1) s[old] = '';
    if (s[1]) { // 추가 1에 있던 인자는 가장 가까운 빈 칸으로 밀려난다
      const i = free();
      if (i < 0) return null;
      s[i] = s[1];
    }
    s[1] = name;
    return s;
  }
  const i = at >= 1 && !(s[at] && kind(s[at]) === '반짝') ? at : free();
  if (i < 0) return null;
  s[i] = name;
  return s;
}

// 칸끼리 자리 바꾸기. 선천 칸과 반짝은 움직이지 않는다
export function swapFactor(slots, a, b, kind) {
  if (a < 1 || b < 1 || a === b || [a, b].some(i => slots[i] && kind(slots[i]) === '반짝')) return null;
  const s = [...slots];
  [s[a], s[b]] = [s[b], s[a]];
  return s;
}

// 예전 저장분 정리: 반짝이 여럿이면 첫 번째만 남겨 추가 1에 둔다
export function tidyFactors(slots, kind) {
  const shiny = slots.find(x => x && kind(x) === '반짝');
  const s = slots.map(x => (x && kind(x) === '반짝' ? '' : x));
  return shiny ? putFactor(s, shiny, undefined, kind) : s;
}
