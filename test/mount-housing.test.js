import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mountSpeed, mountKibos, multiplierDistribution } from '../lib/mount.js';
import { housingScore, housingKibos } from '../lib/housing.js';

const close = (a, b, eps) => Math.abs(a - b) < eps;

test('탈것: 보정값 분포 1801개 점, 합 1, 경계값은 두 구간 합산', () => {
  const d = multiplierDistribution();
  assert.equal(d.length, 30 * 60 + 1);
  assert.ok(close(d.reduce((s, [, p]) => s + p, 0), 1, 1e-5));
  const at = m => d.find(([x]) => x === m)[1];
  assert.ok(close(at(9260), 0.00079422 / 61 + 0.00166786 / 61, 1e-12));
});

test('탈것: 이름 파싱(줄바꿈·고정·한정어)과 속도 계산', () => {
  const names = mountKibos().map(k => k.name);
  assert.ok(names.includes('둥실딩') && names.includes('가두 (여정 임무)'));
  const g = mountSpeed({ kibo: '가두' });
  assert.equal(g.variants.length, 3);                       // 일반 획득 / 여정 임무 / 별빛
  assert.equal(g.variants.filter(v => v.fixed).length, 2);
  const w = mountSpeed({ kibo: '프로스트 울프', atLeast: 800 }).variants[0];
  assert.deepEqual(w.bands[0].speed, [736, 740]);           // 800 × 0.920~0.926
  assert.ok(w.probabilityAtLeast > 0 && w.probabilityAtLeast < 1);
  const pf = mountSpeed({ kibo: '팬텀플라이' }).variants[0];   // 넥슨 700 → 실측 기반 750 보정
  assert.ok(pf.base === 750 && pf.note.includes('700'));
  // 중국 데이터 보정: 같은 이름의 서장 개체는 넥슨 값 그대로, 이동 방식이 둘이면 해당 방식만
  const bd = n => mountKibos().find(k => k.name === n).speed.비행;
  assert.deepEqual([bd('배추닭'), bd('배추닭 (서장)')], [450, 400]);
  assert.deepEqual(mountKibos().find(k => k.name === '엘리뇽').speed, { 달리기: 850, 비행: 850 });
  assert.deepEqual(mountKibos().find(k => k.name === '로일레').speed, { 달리기: 850, 비행: 850 });
  assert.deepEqual(mountKibos().find(k => k.name === '스타 만타').speed, { 비행: 600, 수영: 799.98 });
  const w2 = mountSpeed({ kibo: '프로스트 울프', riding: 2 }).variants[0];
  assert.deepEqual(w2.bands.at(-1).speed, [ Math.floor(800 * 1.094 * 1.1), 968 ]); // 승마술 2개 = 1.10배 합연산
  assert.equal(mountSpeed({ kibo: '스타 만타', mode: '수영' }).variants[0].bands[0].speed[0], Math.floor(799.98 * 0.92));
});

test('하우징: 모든 부화·포획 키보 × 월드 레벨에서 작업별 분포 합이 1', () => {
  const { egg, capture } = housingKibos();
  let n = 0;
  for (const [route, list] of [['알 부화', egg], ['키보 포획', capture]]) for (const kibo of list) for (let wl = 1; wl <= 7; wl++) {
    const r = housingScore({ route, kibo, worldLevel: wl });
    assert.ok(!r.error, `${route} ${kibo} ${wl}: ${r.error}`);
    for (const w of r.works) {
      assert.ok(close(w.dist.reduce((s, [, p]) => s + p, 0), 1, 1e-5), `${route} ${kibo} ${wl} ${w.work}`);
      if (kibo !== '프레이자드') assert.ok(w.dist.every(([s]) => s >= w.range[0] && s <= w.range[1]), `범위 ${kibo}`);
    }
    n++;
  }
  assert.ok(n > 500);
});

test('하우징: 표 값 그대로', () => {
  const g = housingScore({ route: '알 부화', kibo: '가돌리', worldLevel: 5 });
  assert.deepEqual(g.works.map(w => [w.work, w.range]), [['벌목', [30, 48]], ['채굴', [30, 48]]]);
  const b = housingScore({ route: '키보 포획', kibo: '블루미', worldLevel: 1 });
  assert.deepEqual(b.works[0].range, [5, 20]);
  assert.deepEqual(housingScore({ route: '알 부화', kibo: '야로다', worldLevel: 1 }).fixedVariants[0].scores, [25, 25, 25]);
});

test('순위: 탈것은 이동 방식별 속도 범위·평균, 하우징은 월드 레벨별 작업 점수', async () => {
  const { mountRanking } = await import('../lib/mount.js');
  const { housingRanking } = await import('../lib/housing.js');
  const m = mountRanking();
  assert.ok(m.every(k => k.min <= k.mean && k.mean <= k.max));
  const fly = m.filter(k => k.mode === '비행').sort((a, b) => b.mean - a.mean);
  assert.equal(fly[0].name, '로일레'); // 비행 기본 850 중 속도 고정 개체가 평균 보정값(1 미만) 개체보다 위
  const h = housingRanking({ worldLevel: 1 });
  assert.ok(h.length > 0 && h.every(r => r.min <= r.mean && r.mean <= r.max));
  assert.ok(housingRanking({ worldLevel: 0 }).error);
});

test('탈것: 없는 이동 방식·숫자 아닌 속도는 오류', () => {
  assert.ok(mountSpeed({ kibo: '엘리뇽', mode: '수영' }).error);
  assert.ok(mountSpeed({ kibo: '엘리뇽', atLeast: NaN }).error);
});

test('탈것: 탈것 스킬(합연산, 수영 전용 증가 포함)', () => {
  assert.equal(mountSpeed({ kibo: '팬텀플라이', riding: 1 }).variants[0].bands.at(-1).speed[1], 866);
  assert.deepEqual(mountSpeed({ kibo: '팬텀플라이', riding: 2, skill: true }).variants[0].bands.at(-1).speed[1], 1031);
  assert.equal(mountSpeed({ kibo: '비버 마스터', mode: '수영' }).variants[0].skill.pct, 20);
  assert.equal(mountSpeed({ kibo: '비버 마스터' }).variants[0].skill.pct, 10);
  assert.equal(mountSpeed({ kibo: '우르' }).variants[0].skill.pct, 0); // 속도 스킬 없음
});
