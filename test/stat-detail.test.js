import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statDetail, statNames, probabilityOf, probabilityAtLeast } from '../lib/stat-detail.js';
import { load } from '../lib/data.js';

test('엑셀 캐시값과 완전히 일치 (가돌리·일반 키보·Lv1·공격력)', () => {
  const wb = load('stat-detail');
  const r = statDetail({ route: '키보 포획', category: '일반 키보', kibo: '가돌리', level: 1, stat: '공격력' });
  const excelDist = wb['계산'].rows.slice(1).filter(x => x?.[6] != null).map(x => [x[6], x[7]]); // 계산!G:H
  assert.deepEqual(r.dist, excelDist);
  const excelBuckets = wb['상세 능력치 확률'].rows.slice(10, 30).map(x => [x[4], x[5], x[6]]);  // E11:G30
  assert.deepEqual(r.buckets, excelBuckets);
  assert.equal(probabilityOf(r, 7), r.dist[0][1]);
  assert.ok(Math.abs(probabilityAtLeast(r, 0) - 1) < 1e-12);
});

test('모든 획득 조건 × 키보 × 능력치 × 반짝에서 확률 합이 1', () => {
  const acq = load('stat-detail')['획득 조건'].rows;
  const members = {};
  for (const r of acq.slice(1, 747)) if (r?.[7]) (members[r[7]] ??= []).push(r[8]);
  let n = 0;
  for (const [route, category] of acq.slice(1, 91).map(r => [r[0], r[1]])) {
    for (const kibo of members[category] ?? []) for (const level of route === '키보 포획' ? [1, 31, 76, 100] : [1]) for (const stat of statNames()) for (const shiny of [false, true]) {
      const r = statDetail({ route, category, kibo, level, stat, shiny });
      if (r.error) { assert.match(r.error, /반짝 개체/); continue; }
      const s = r.dist.reduce((a, [, p]) => a + p, 0);
      assert.ok(Math.abs(s - 1) < 1e-9, `${route}/${category}/${kibo}/${level}/${stat}/${shiny}: ${s}`);
      n++;
    }
  }
  assert.ok(n > 20000);
});

test('공식 직접 계산: 최솟값 = 1등급 배율 × 가장 낮은 인자 보정', () => {
  // 가돌리 Lv1 공격력: 20 × 4659/10000 × 0.8 = 7.4544, 인자 -1.5% → 7.34 → 7
  const r = statDetail({ route: '키보 포획', category: '일반 키보', kibo: '가돌리', level: 1, stat: '공격력' });
  assert.equal(r.dist[0][0], 7);
  assert.equal(r.percent, false);
  assert.equal(statDetail({ route: '키보 포획', category: '일반 키보', kibo: '가돌리', level: 1, stat: '치명타율' }).percent, true);
});

test('고정 보정 인자 유무로 나눈 분포의 합 = 전체 분포', () => {
  const r = statDetail({ route: '키보 포획', category: '일반 키보', kibo: '가돌리', level: 1, stat: '공격력' });
  const total = new Map(r.dist);
  const merged = new Map();
  for (const [v, p] of [...r.split.none, ...r.split.flat]) merged.set(v, (merged.get(v) ?? 0) + p);
  for (const [v, p] of total) assert.ok(Math.abs(merged.get(v) - p) < 1e-15, String(v));
  assert.ok(r.split.none.at(-1)[0] < 20 && r.split.flat.length > 0); // 고정 보정이 없으면 7~14 근처에만
});

test('입력 오류는 error로 돌려준다', () => {
  assert.ok(statDetail({ route: '알 부화', category: '일반 키보', kibo: '가돌리', level: 1, stat: '공격력' }).error);
  assert.ok(statDetail({ route: '키보 포획', category: '일반 키보', kibo: '없는키보', level: 1, stat: '공격력' }).error);
  assert.ok(statDetail({ route: '키보 포획', category: '일반 키보', kibo: '가돌리', level: 0, stat: '공격력' }).error);
  assert.deepEqual(statDetail({ route: '서장 키보', kibo: '프롤로그 싹이닭', stat: '공격력' }).dist, [[24, 1]]);
});
