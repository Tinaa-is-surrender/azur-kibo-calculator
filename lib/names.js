// 넥슨 표의 키보 이름 칸 파싱: "가두 ( 일반 획득 ), 몽실딩\n가두 ( 여정 임무 ) [ 고정 ]" → 이름 목록
export const normName = s => String(s).replace(/\s*\(\s*/g, ' (').replace(/\s*\)/g, ')').replace(/\s+/g, ' ').trim();
export function parseNames(cell) {
  return String(cell ?? '').split(/,|\n/).map(s => s.trim()).filter(Boolean).map(s => {
    const fixed = /\[\s*고정\s*\]/.test(s);
    const name = normName(s.replace(/\[\s*고정\s*\]/, ''));
    return { name, base: name.replace(/\s*\(.*$/, '').replace(/^별빛\s+/, ''), fixed }; // 별빛 개체도 같은 키보로 묶음
  });
}
// 정확한 이름(한정어 포함)이 있으면 그것만, 없으면 기본 이름이 같은 변형 전부
export function matchName(entries, query) {
  const q = normName(query);
  const exact = entries.filter(e => e.name === q);
  return exact.length ? exact : entries.filter(e => e.base === q);
}
