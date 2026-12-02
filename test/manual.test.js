import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../lib/data.js';

const m = JSON.parse(readFileSync(new URL('../manual/unlisted-factors.json', import.meta.url), 'utf8'));

test('넥슨 자료에 없는 인자: 변이 해금 단계가 유효하고 넥슨 인자 목록과 이름이 겹치지 않는다', () => {
  const tierNames = m.tiers.map(t => t.name);
  const official = new Set(load('factor')['인자 데이터'].rows.slice(5).map(r => r?.[2]).filter(Boolean));
  for (const f of m.factors) {
    assert.ok(tierNames.includes(f.mutationUnlockTier), f.name);
    assert.ok(!official.has(f.name), `${f.name}이(가) 넥슨 데이터에 생김 — 수동 항목 정리 필요`);
  }
});

test('원맥 강화: 20칸, 초월형 키보 이름이 실제 키보이고 인게임 확인(3-2까지 초월 강도 +96)과 맞는다', async () => {
  const { kiboNames } = await import('../lib/kibo.js');
  const w = load('wonmaek', 'manual'), names = new Set(kiboNames());
  assert.equal(w.steps.length, 20);
  for (const k of [...w.overKibos, ...w.costVaries]) assert.ok(names.has(k), k);
  for (const k of ['파이어킹', '블레이즈칠라']) assert.ok(w.overKibos.includes(k), k);
  const sum = s => w.steps.slice(0, 7).reduce((t, x) => t + (x.over[s] ?? 0), 0);
  assert.deepEqual(['공격력', 'HP', '방어력', '초월 강도', '강인성 파괴치'].map(sum), [150, 4800, 126, 96, 6]);
});

test('키보 그림: 도감의 모든 번호에 파일이 있다', async () => {
  const { existsSync } = await import('node:fs');
  for (const no of [...Object.values(load('kibo-dex', 'manual').numbers), ...load('kibo-special', 'manual').kibos.map(k => k.no)])
    assert.ok(existsSync(new URL(`../public/sprites/${no}.webp`, import.meta.url)), no);
});

test('스킬: 도감 번호와 맞고, 빈자리 {n}이 모든 레벨 값으로 채워지며, 중국어가 남아 있지 않다', () => {
  const skills = load('kibo-skills', 'manual').kibos;
  const nos = [...Object.values(load('kibo-dex', 'manual').numbers), ...load('kibo-special', 'manual').kibos.map(k => k.no)];
  assert.deepEqual(Object.keys(skills).sort(), nos.sort());
  let n = 0;
  for (const [no, k] of Object.entries(skills)) for (const s of k.skills) {
    const holes = new Set([...s.text.matchAll(/\{(\d+)\}/g)].map(x => Number(x[1])));
    assert.ok(!/[\u4e00-\u9fff]|#|@/.test(s.text + (s.name ?? '')), `${no} ${s.text}`);
    for (const row of s.v ?? []) { assert.equal(row.length, holes.size, no); assert.ok(row.every(Number.isFinite)); }
    assert.ok(holes.size === 0 || s.v, no);
    for (const c of s.scales ?? []) assert.ok(['초월 강도', '공격력', '방어력', 'HP', '치명타율'].includes(c.stat) && c.reach > 0 && c.cap.every((x, i) => x > c.base[i]), no);
    if (s.kind !== '고유 패시브') assert.ok(s.cd > 0, no);
    n++;
  }
  assert.ok(n > 900);
  // 상한에 닿는 능력치(전투 설정 식과 대조)
  const REACH = { '초월 강도': 1500, 공격력: 2600, 방어력: 800, HP: 35000, 치명타율: 70 };
  for (const k of Object.values(skills)) for (const s of k.skills) for (const c of s.scales ?? []) assert.equal(c.reach, REACH[c.stat]);
  // 팬텀플라이 특수 스킬 Lv5: 기본 2.7%, 최대 27%, 초월 강도 1500에서 도달(사용자 확인), 쿨타임 24초
  const f = skills['171'].skills[0], c = f.scales[0];
  assert.deepEqual([c.stat, c.reach, c.base[4], c.cap[4], f.cd], ['초월 강도', 1500, 2.7, 27, 24]);
});

test('속성 그림: 모든 속성에 파일이 있다', async () => {
  const { existsSync } = await import('node:fs');
  const { elementNames, kiboNames, kiboInfo } = await import('../lib/kibo.js');
  const files = Object.fromEntries([...readFileSync(new URL('../public/app.js', import.meta.url), 'utf8').match(/ELEMENT_FILES = \{(.+?)\}/)[1].matchAll(/([가-힣]+): '(\w+)'/g)].map(x => [x[1], x[2]]));
  const all = new Set([...Object.values(elementNames()).slice(1), ...load('kibo-special', 'manual').kibos.flatMap(k => k.elements)]);
  for (const n of kiboNames()) assert.ok(kiboInfo(n).elements.length, `${n} 속성 없음`);
  for (const e of all) assert.ok(files[e] && existsSync(new URL(`../public/elements/${files[e]}.webp`, import.meta.url)), e);
});

test('시뮬레이터 기본값: 원맥 강화는 마지막 칸, 레벨 80', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, new RegExp(`name="wonmaek" value="${load('wonmaek', 'manual').steps.length}"`));
  assert.match(html, /<label>레벨 <input name="level" type="number" min="1" max="100" value="80">/);
});
