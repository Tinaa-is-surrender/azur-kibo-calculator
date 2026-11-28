// 변환 결과(data/*.json)가 원본과 맞는지 확인. 먼저 npm run convert 실행.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const load = k => JSON.parse(readFileSync(new URL(`../data/${k}.json`, import.meta.url), 'utf8'));
const pct = s => Number(String(s).replace(/[%\s]/g, ''));

test('xlsx: 셀 위치가 엑셀 좌표와 일치 (rows[r-1][c-1])', () => {
  const d = load('stat-detail');
  assert.deepEqual(d['키보 기준'].rows[1].slice(0, 8), ['가돌리', 1, 4659, 14452, 11215, 3849, 10000, 1076]); // A2:H2
  assert.equal(d['능력치 기준'].rows[1][1], 20);           // B2 레벨1 공격력 기본값
  assert.equal(d['능력치 기준'].rows[9][9], 1.65);         // J10 잠재력 9등급 배율
  assert.equal(d['키보 기준'].hidden, true);
  assert.equal(d['인자 분포'].rows.length, 47413);
});

test('xlsx: 엑셀이 저장한 계산 결과(캐시값)도 함께 들어온다', () => {
  const d = load('stat-detail');
  const dist = d['상세 능력치 확률'].rows.slice(10, 30).map(r => r[6]); // G11:G30 구간별 확률
  assert.ok(Math.abs(dist.reduce((a, b) => a + b, 0) - 1) < 1e-9);
});

test('html: 병합 셀이 펼쳐지고 구획으로 나뉜다', () => {
  const m = load('mount');
  assert.equal(m.title, '탈것 키보 속도 확률');
  const [speed, base] = m.sections;
  assert.equal(speed.title, '속도 보정 구간별 확률');
  const bands = speed.rows.filter(r => /^\d\.\d+~/.test(r[0]));
  assert.equal(bands.length, 30);
  assert.ok(Math.abs(bands.reduce((a, r) => a + pct(r[1]), 0) - 100) < 1e-4);
  assert.equal(base.title, '키보별 기본 속도');

  const h = load('housing');
  assert.ok(h.sections.every(s => s.rows.length > 0), '빈 구획 없음');
  assert.ok(h.sections.some(s => s.subtitle));
  const egg = h.sections[0].rows.find(r => r[0] === '가돌리');
  assert.deepEqual(egg.slice(2, 9), ['벌목 , 채굴', '벌목 , 채굴', '2 개', '15~30 점', '17~33 점', '24~41 점', '30~48 점']);
});
