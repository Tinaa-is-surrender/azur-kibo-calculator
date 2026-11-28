import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statOverall } from '../lib/stat-overall.js';
import { load } from '../lib/data.js';

const wb = load('stat-overall');
const sum = r => r.grades.reduce((a, g) => a + g.probability, 0);

test('엑셀 캐시값과 완전히 일치 (가돌리·일반 키보·Lv1)', () => {
  const excel = wb['종합 능력치 확률'].rows.slice(7, 16).map(r => r[35]); // AJ8:AJ16
  const r = statOverall({ route: '키보 포획', category: '일반 키보', kibo: '가돌리', level: 1 });
  assert.deepEqual(r.grades.map(g => g.probability), excel);
  assert.deepEqual(r.grades.slice(0, 2).map(g => [g.grade, g.min, g.max]), [['F', 0, 3552], ['E', 3552, 3920]]);
});

test('반짝 분포는 인자 분포와 같은 순번 목록을 쓴다 (엑셀 전제 확인)', () => {
  const fk = wb['인자 분포 데이터'].rows.slice(4, 83).map(x => x?.[5]);
  const sk = wb['반짝 계산'].rows.slice(1, 80).map(x => x?.[0]);
  assert.deepEqual(fk, sk);
});

test('모든 포획 분류·레벨·알 × 키보에서 등급 확률 합이 1', () => {
  const kibo = wb['키보 데이터'].rows.slice(4, 203).filter(Boolean);
  const capturable = new Set(kibo.map(r => r[15]).filter(Boolean));
  let n = 0;
  for (const r of kibo) {
    if (!capturable.has(r[1])) continue;
    for (const category of r.slice(18, 18 + (r[21] ?? 0))) for (const level of [1, 31, 51, 61, 71, 81, 86, 91, 96, 100]) for (const shiny of [false, true]) {
      const res = statOverall({ route: '키보 포획', category, kibo: r[1], level, shiny });
      if (res.error) { assert.match(res.error, /반짝 개체/); continue; }
      assert.ok(Math.abs(sum(res) - 1) < 1e-9, `${r[1]}/${category}/${level}/${shiny}`);
      n++;
    }
  }
  for (const r of wb['획득 조건 데이터'].rows.slice(4, 511)) {
    if (!r?.[15]) continue;
    for (const shiny of [false, true]) {
      const res = statOverall({ route: '알 부화', egg: r[15], kibo: r[16], level: 1, shiny });
      if (res.error) { assert.match(res.error, /반짝 개체/); continue; }
      assert.ok(Math.abs(sum(res) - 1) < 1e-9, `${r[15]}/${r[16]}/${shiny}`);
      n++;
    }
  }
  assert.ok(n > 3000);
});

test('입력 오류', () => {
  assert.match(statOverall({ route: '키보 포획', category: '신수 BOSS', kibo: '가돌리', level: 1 }).error, /포획 분류/);
  assert.match(statOverall({ route: '알 부화', egg: '없는 알', kibo: '가돌리', level: 1 }).error, /알 종류/);
  assert.match(statOverall({ route: '키보 포획', category: '일반 키보', kibo: '가돌리', level: 101 }).error, /레벨/);
});
