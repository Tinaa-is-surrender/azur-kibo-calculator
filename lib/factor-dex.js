// 인자 사전: 선천 인자(37종×등급) + 추가 인자(넥슨 104종) + 넥슨 자료에 없는 인자(manual) — 각 인자를 가질 수 있는 키보 역검색 포함.
import { load } from './data.js';
import { factorList, unlistedFactors } from './factor.js';
import { elementNames } from './kibo.js';

let cache;
export function factorDictionary() {
  if (cache) return cache;
  const fa = load('factor'), el = elementNames();
  const shinyRows = fa['반짝 계산'].rows.slice(1, 200).filter(r => r?.[8]);
  const kiboAttrs = shinyRows.map(r => ({ kibo: r[8], attrs: String(r[23] ?? '').split('|').filter(Boolean).map(Number), row: r }));

  const official = factorList().map((f, i) => {
    let kibos = null; // null = 모든 키보
    if (f.grade === '반짝') kibos = kiboAttrs.filter(k => (k.row[13 + (i - 94)] ?? 0) > 0).map(k => k.kibo);
    else if (f.attr) kibos = kiboAttrs.filter(k => k.attrs.includes(f.attr)).map(k => k.kibo);
    return { name: f.name, code: f.code, type: f.grade === '반짝' ? '반짝' : '추가', grade: f.grade, effect: f.effect, element: el[f.attr], kibos };
  });
  const unlisted = unlistedFactors().map(f => ({ name: f.name, code: null, type: '추가', grade: f.grade, effect: f.effect, element: el[f.attr], kibos: null, unlisted: true, unsure: f.unsure }));

  const innate = new Map();
  for (const r of fa['선천 계산'].rows) {
    if (!r?.[0]) continue;
    const kibo = String(r[0]).split('|').slice(1).join('|');
    for (let i = 0; i < 6; i++) {
      const name = r[1 + i * 3];
      if (!name) continue;
      const e = innate.get(name) ?? innate.set(name, { name, code: null, type: '선천', grade: r[19 + i], effect: r[2 + i * 3], element: null, kibos: new Set() }).get(name);
      e.kibos.add(kibo);
    }
  }
  return (cache = [...innate.values()].map(e => ({ ...e, kibos: [...e.kibos] })).concat(official, unlisted));
}
