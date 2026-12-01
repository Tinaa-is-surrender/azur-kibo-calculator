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
