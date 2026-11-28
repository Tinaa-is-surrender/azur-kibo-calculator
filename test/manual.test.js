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
