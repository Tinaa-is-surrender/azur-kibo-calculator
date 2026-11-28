// data/*.json (npm run convert 결과)을 한 번만 읽어 둔다.
// Node(테스트·로컬 서버)는 파일을 바로 읽고, 브라우저(GitHub Pages)는 시작할 때 preload()로 받아 둔다.
const fs = typeof process !== 'undefined' && process.versions?.node ? await import('node:fs') : null;

const cache = new Map();
const url = (key, dir) => new URL(`../${dir}/${key}.json`, import.meta.url);
export function load(key, dir = 'data') {
  const id = `${dir}/${key}`;
  if (!cache.has(id)) {
    if (!fs) throw new Error(`${id}.json 을 아직 받지 않았습니다(preload 필요).`);
    let text;
    try { text = fs.readFileSync(url(key, dir), 'utf8'); }
    catch (e) { throw new Error(`${id}.json 이 없습니다. 먼저 npm run build (= npm run convert) 를 실행하세요.`, { cause: e }); }
    cache.set(id, JSON.parse(text));
  }
  return cache.get(id);
}
// 브라우저 전용: [key, dir] 목록을 한꺼번에 받아 캐시에 넣는다
export async function preload(list) {
  await Promise.all(list.map(async ([key, dir = 'data']) => {
    const res = await fetch(url(key, dir));
    if (!res.ok) throw new Error(`${dir}/${key}.json 을 받지 못했습니다 (${res.status})`);
    cache.set(`${dir}/${key}`, await res.json());
  }));
}

// 엑셀 좌표 그대로 읽기: cell(rows, 'B', 2)
export function col(letters) {
  let n = 0;
  for (const ch of letters) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}
export const cell = (rows, letters, row) => rows[row - 1]?.[col(letters)] ?? null;

// 엑셀 ROUND (0에서 먼 쪽으로 반올림)
export function excelRound(x, digits = 0) {
  const f = 10 ** digits;
  return Math.sign(x) * Math.round(Math.abs(x) * f) / f;
}
