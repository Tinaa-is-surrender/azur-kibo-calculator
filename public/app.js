// 화면: 탭별 폼 → 계산(lib, 브라우저에서 실행) → 결과 렌더링. 외부 라이브러리 없음. GitHub Pages 같은 정적 호스팅용.
import { handlers, DATA_FILES } from './lib/api.js';
import { preload } from './lib/data.js';
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
try { await preload(DATA_FILES); }
catch (e) { $('#loading').textContent = '데이터를 불러오지 못했습니다. 새로고침해 주세요.'; throw e; }
$('#loading').remove();
// 계산 호출: 값은 URL 쿼리처럼 문자열로 넘긴다(lib/api.js가 같은 규칙으로 정리)
const api = (path, params = {}) => handlers[path](Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, String(v)])));
const meta = api('meta');
$('#asof').textContent = Object.values(meta.manifest.sources).filter(s => s.file.endsWith('.xlsx')).map(s => s.file.match(/\d{6}/)?.[0]).filter(Boolean)[0] ?? '';

// ---- 형식 ----
function pct(p) {
  if (!p) return '0%';
  const v = p * 100;
  if (v >= 0.01) return v.toFixed(v >= 10 ? 2 : 4).replace(/\.?0+$/, '') + '%';
  return v.toPrecision(4) + '%';
}
const statVal = (v, percent) => (percent ? (v / 100).toFixed(2) + '%' : v.toLocaleString('ko-KR'));
const GRADE_COLORS = { '회색 1': '#9c9c9c', '회색 2': '#7a7a7a', '일반(파랑)': '#257de0', '우수(보라)': '#6a4ce2', '희귀(금색)': '#f2a600', '반짝': '#ee7fac' };
const chip = g => `<span class="chip" style="--g:${GRADE_COLORS[g] ?? '#999'}">${esc(g)}</span>`;

// ---- 툴팁 ----
const tip = $('#tip');
document.addEventListener('mousemove', e => {
  const t = e.target.closest('[data-tip]');
  if (!t) { tip.hidden = true; return; }
  tip.textContent = t.dataset.tip; tip.hidden = false;
  const x = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8);
  tip.style.left = x + 'px'; tip.style.top = (e.clientY + 14) + 'px';
});

// ---- 차트 (단일 계열: 범례 없음, 툴팁 + 표 보기) ----
function columns(items, { axis = [] } = {}) {
  const max = Math.max(...items.map(i => i.value)) || 1;
  return `<div class="cols">${items.map(i => `<div class="slot" data-tip="${esc(i.tip)}"><div class="bar" style="height:${(i.value / max) * 100}%"></div></div>`).join('')}</div>
    <div class="axis">${axis.map(a => `<span>${esc(a)}</span>`).join('')}</div>`;
}
function hbars(items) {
  const max = Math.max(...items.map(i => i.value)) || 1;
  return `<div class="hbar">${items.map(i => `<div class="row" data-tip="${esc(i.tip)}"><span>${i.label}</span><div class="track"><div class="bar" style="width:${(i.value / max) * 100}%"></div></div><span class="val">${pct(i.value)}</span></div>`).join('')}</div>`;
}
// 동그라미 i 안내: 마우스를 올리면 설명이 뜬다
const info = t => t ? `<span class="info" role="img" aria-label="${esc(t)}" data-note="${esc(t)}">i</span>` : '';
const table = (head, rows, open = false) => `<details${open ? ' open' : ''}><summary>표로 보기</summary><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${i ? 'num' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;

// 양 끝 0.05%씩(합 0.1%)의 드문 꼬리를 뺀 범위를 최대 40칸으로 묶는다 — 차트 전용, 표는 넥슨 구간 그대로
function trimmedBins(dist, maxBins = 40) {
  const edge = (list) => { let c = 0; for (const [x, p] of list) if ((c += p) >= 0.0005) return x; return list.at(-1)[0]; };
  const lo = edge(dist), hi = edge([...dist].reverse());
  const step = Math.max(1, Math.ceil((hi - lo + 1) / maxBins));
  const bins = [];
  for (let a = lo; a <= hi; a += step) {
    const b = Math.min(a + step - 1, hi);
    bins.push([a, b, dist.reduce((s, [x, p]) => (x >= a && x <= b ? s + p : s), 0)]);
  }
  return bins;
}

// ---- 폼 도우미 ----
function fill(select, options, keep = true) {
  const prev = select.value;
  select.innerHTML = options.map(o => `<option>${esc(o)}</option>`).join('');
  if (keep && options.includes(prev)) select.value = prev;
}
const values = form => Object.fromEntries([...new FormData(form)].concat([...form.querySelectorAll('input[type=checkbox]')].map(c => [c.name, c.checked])));
async function call(path, params, out) {
  let data;
  try { data = api(path, params); }
  catch (e) { console.error(path, e); data = { error: '계산 중 오류가 발생했습니다.' }; }
  if (data.error) { out.innerHTML = `<div class="card error">${esc(data.error)}</div>`; return null; }
  return data;
}
function showRoute(form) {
  const route = form.route?.value;
  form.querySelectorAll('[data-for]').forEach(l => (l.hidden = l.dataset.for !== route));
}
function setup(id, { sync, run }) {
  const form = $(`#${id} form`), out = $(`#${id} .out`);
  let timer;
  const go = () => { clearTimeout(timer); timer = setTimeout(() => run(values(form), out), 150); };
  form.addEventListener('change', e => { sync(form, e.target.name); go(); });
  form.addEventListener('input', e => { if (e.target.list) sync(form, e.target.name); if (e.target.type === 'number' || e.target.list) go(); });
  form.addEventListener('submit', e => e.preventDefault());
  sync(form, null); go();
}

// 도감번호(중국 서버 기준) 순서. '12A' 같은 변형은 원래 번호 바로 뒤, 번호 없는 이름은 맨 뒤 가나다순
// 넥슨 자료에 없는 키보(특수 개체 등)도 도감에는 번호와 함께 올린다
const special = Object.fromEntries(meta.special.kibos.map(k => [k.name, k]));
const DEX = { ...meta.dex, ...Object.fromEntries(meta.special.kibos.map(k => [k.name, k.no])) };
const dexKey = n => (DEX[n] ? parseInt(DEX[n]) + (/\D$/.test(DEX[n]) ? 0.5 : 0) : Infinity);
const byDex = (a, b) => dexKey(a) - dexKey(b) || a.localeCompare(b, 'ko');
const byNo = Object.fromEntries(Object.entries(DEX).map(([n, no]) => [no, n]));

// 검색창 자동완성 목록(#find-id)을 채우고, 중복 없이 도감번호순 이름 목록을 돌려준다
function kiboList(id, names) {
  const all = [...new Set(names)].sort(byDex);
  $(`#find-${id}`).innerHTML = all.map(n => `<option value="${esc(n)}">`).join('');
  return all;
}
// 브라우저 자동완성은 목록 순서대로 보여준다 → 입력한 글자로 시작하는 이름을 앞으로 옮긴다(모든 검색창 공통)
document.addEventListener('input', e => {
  const dl = e.target.list, q = e.target.value.trim();
  if (!dl) return;
  const rank = o => (o.value.startsWith(q) || DEX[o.value]?.startsWith(q.toUpperCase()) ? 0 : 1);
  dl.replaceChildren(...[...dl.options].sort((a, b) => rank(a) - rank(b) || byDex(a.value, b.value)));
});

// ---- 키보 먼저 고르기: 입력한 키보를 얻을 수 있는 경로·분류(알)만 선택지로 남긴다 ----
// groupsByRoute: [{ route, field: 'category'|'egg', groups: { 분류나 알 이름: [키보...] } }]
function kiboPicker(id, groupsByRoute) {
  const all = kiboList(id, groupsByRoute.flatMap(g => Object.values(g.groups).flat()));
  let scoped = false; // 분류(알)를 직접 고른 뒤에는 검색 목록을 그 분류의 키보로 좁힌다
  return {
    all,
    // 키보가 바뀌면 경로 목록부터, 경로가 바뀌면 분류(알) 목록만 다시 채운다. 알 수 없는 키보면 false
    sync(f, changed) {
      if (groupsByRoute.some(x => x.field === changed)) scoped = true;
      else if (changed === 'route') scoped = false;
      const kibo = f.kibo.value.trim();
      const has = ks => !kibo || ks.includes(kibo); // 검색창을 비우면 전체 선택지로 되돌린다
      const routes = groupsByRoute.filter(g => Object.values(g.groups).some(has));
      if (!routes.length) return false;
      if (changed !== 'route') fill(f.route, routes.map(g => g.route));
      const g = routes.find(x => x.route === f.route.value) ?? routes[0];
      f.route.value = g.route;
      if (changed !== g.field) fill(f[g.field], Object.entries(g.groups).filter(([, ks]) => has(ks)).map(([n]) => n));
      kiboList(id, scoped ? g.groups[f[g.field].value] ?? all : all);
      return true;
    },
  };
}
const kiboHint = out => (out.innerHTML = '<div class="card muted">키보 이름을 입력하고 목록에서 골라 주세요.</div>');

// ---- 키보 도감 ----
const dl = $('#kibo-list');
dl.innerHTML = Object.keys(DEX).sort(byDex).map(n => `<option value="${esc(n)}" label="No.${esc(DEX[n])}${special[n]?.gloss ? ` ${esc(special[n].gloss)}` : ''}">`).join('');
// 넥슨 자료에 없는 키보: 중국 서버 데이터로 아는 것만, 없는 건 없다고 적는다
function specialCard(s) {
  const row = (k, v) => `<tr><td>${k}</td><td class="wrap">${v}</td></tr>`;
  const habitat = s.habitat.length ? s.habitat.map(h => `${esc(h.map)} (출현 지점 ${h.spots}곳)`).join(', ')
    : s.catchable ? '<span class="muted">포획 가능으로 표시돼 있지만 출현 지점 데이터가 없습니다.</span>' : '<span class="muted">야생 포획 불가 — 서식지 데이터가 없습니다.</span>';
  return `<div class="card"><h2 style="font-size:20px">${esc(s.name)} <span class="muted">No.${esc(s.no)}</span></h2>
      <div>${s.elements.map(e => `<span class="chip">${esc(e)}</span>`).join(' ')}${s.special ? ' <span class="chip">특수 개체</span>' : ''}
        ${s.koName ? '' : ` <span class="chip">중국 버전 이름</span> <span class="muted">뜻: ${esc(s.gloss)} · 한국 서버 이름은 미확인</span>`}</div>
      <p class="muted">넥슨 확률 공개 자료에 없는 키보라 종족값·인자·종합 평가·하우징 점수 자료가 없습니다. 아래는 중국 서버 데이터를 옮긴 것입니다.</p></div>
    <div class="card"><h2>정보 <span class="chip">중국 버전 번역</span></h2><table><tbody>
      ${row('서식지', habitat)}${row('성장 단계', esc(s.stage))}${row('전투 역할', esc(s.role.join(', ')))}${row('하우징 작업', esc(s.works.join(', ')))}
      ${row('탑승', s.ride.length ? esc(s.ride.join(', ')) : '탈 수 없음')}${row('설명', esc(s.desc))}</tbody></table>
      ${meta.mount.some(m => m.name === s.name) ? '<p class="muted">넥슨 탈것 자료에 있는 키보입니다. 속도는 탈것 속도 탭에서 볼 수 있습니다.</p>' : ''}</div>`;
}
const WL = ['1', '2', '3', '4~7'];
setup('dex', {
  sync() {},
  async run(v, out) {
    const q = v.name.trim(), no = q.replace(/^no\.?\s*/i, '').toUpperCase(), name = Object.hasOwn(DEX, q) ? q : byNo[no]; // 이름 또는 도감번호(1, No.1, 12A)
    if (!name && meta.special.missing.includes(no)) { out.innerHTML = `<div class="card"><h2 style="font-size:20px">No.${esc(no)}</h2><p class="muted">이 번호의 키보는 넥슨 자료에도 중국 서버 데이터에도 없습니다(번호만 비어 있음).</p></div>`; return; }
    if (special[name]) { out.innerHTML = specialCard(special[name]); return; }
    if (!name) { out.innerHTML = q ? '<div class="card muted">목록에서 키보를 고르거나 도감번호를 입력해 주세요.</div>' : ''; return; }
    const k = await call('kibo', { name }, out);
    if (!k) return;
    const list = xs => (xs.length ? xs.map(esc).join(', ') : '<span class="muted">없음</span>');
    const housingRows = Object.entries(k.housing).flatMap(([route, h]) => h.works.map(w => [`${route}${h.region ? ` <span class="muted">(${esc(h.region)} · ${esc(h.group)})</span>` : ''}`, esc(w.work), ...w.ranges.map(r => `${r[0]}~${r[1]}`)]));
    out.innerHTML = `<div class="card"><h2 style="font-size:20px">${esc(k.name)} <span class="muted">${DEX[k.name] ? `No.${esc(DEX[k.name])}` : ''}</span></h2>
        <div>${k.elements.map(e => `<span class="chip">${esc(e)}</span>`).join(' ')}
        ${k.shiny ? `<span class="muted"> · 반짝 개체: 포획 ${k.shiny.capture ? '가능' : '없음'}, 부화 ${k.shiny.hatch ? '가능' : '없음'}</span>` : ''}</div></div>
      <div class="grid2">
        <div class="card"><h2>종족값</h2><table><tbody>${Object.entries(k.species).map(([s, x]) => `<tr><td>${s}</td><td class="num">${x.toLocaleString()}</td></tr>`).join('')}</tbody></table>
          <p class="muted">넥슨 표 원값입니다. 실제 수치는 레벨·잠재력·인자에 따라 달라집니다(상세 능력치 탭).</p></div>
        <div class="card"><h2>종합 평가 기준</h2>${k.overall ? `<p class="muted">점수 계수 ${k.overall.scoreFactor} · 추천 능력치 ${k.overall.recommendedStats}개</p>
          <table><tbody>${k.overall.thresholds.map(t => `<tr><td>${t.grade}</td><td class="num">${t.min.toLocaleString()}점 이상</td></tr>`).join('')}</tbody></table>` : '<p class="muted">자료 없음</p>'}</div>
      </div>
      <div class="card"><h2>획득 경로</h2><table><tbody>
        <tr><td>포획</td><td>${list(k.captureCategories.length ? k.captureCategories : k.sources.capture)}</td></tr>
        <tr><td>알 부화</td><td>${list(k.sources.egg)}</td></tr></tbody></table></div>
      <div class="card"><h2>선천 인자 후보</h2>
        ${k.fixedInnate.capture ? `<p class="muted">일반·정예 포획 시 금색 「${esc(k.fixedInnate.capture)}」 확정</p>` : ''}
        ${k.fixedInnate.hatch ? `<p class="muted">부화 시 금색 「${esc(k.fixedInnate.hatch)}」 확정 (알 종류에 따라)</p>` : ''}
        <table><thead><tr><th>인자</th><th>등급</th><th>효과</th></tr></thead><tbody>${k.innate.map(x => `<tr><td>${esc(x.name)}</td><td>${chip(x.grade)}</td><td>${esc(x.effect)}</td></tr>`).join('')}</tbody></table>
        <p class="muted">추가 인자는 ${k.elements.map(esc).join('·')} 속성과 공통 후보에서 나옵니다(인자 탭).</p></div>
      ${k.mount ? `<div class="card"><h2>탈것</h2><table><thead><tr><th>개체</th><th>이동 방식</th><th>기본 속도</th><th>보정</th></tr></thead><tbody>
        ${k.mount.map(m => `<tr><td>${esc(m.name)}</td><td>${esc(m.modes.join(', '))}</td><td>${Object.entries(m.speed).map(([a, b]) => `${a} ${b}`).join(' · ')}${info(m.note)}</td><td>${m.fixed ? '고정 (1.00배)' : '0.92~1.10배'}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${housingRows.length || k.fixedHousing.length ? `<div class="card"><h2>하우징 작업</h2>
        ${housingRows.length ? `<table><thead><tr><th>경로</th><th>작업</th>${WL.map(w => `<th>월드 ${w}</th>`).join('')}</tr></thead><tbody>${housingRows.map(r => `<tr>${r.map((c, i) => `<td class="${i > 1 ? 'num' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}
        ${k.fixedHousing.length ? `<p class="muted">점수 고정 개체: ${k.fixedHousing.map(x => `${esc(x.condition)} — ${esc(x.works.join('·'))} ${esc(x.scores.join('/'))}점`).join(' / ')}</p>` : ''}</div>` : ''}`;
  },
});

// ---- 인자 사전 ----
const factorDict = api('factors');
setup('fdex', {
  sync() {},
  async run(v, out) {
    const q = v.q.trim().replace(/\s+/g, '');
    const kiboOk = f => !v.kibo || !meta.kibos.includes(v.kibo) || f.kibos === null || f.kibos.includes(v.kibo);
    const rows = factorDict.filter(f => (!v.type || f.type === v.type) && (!v.grade || f.grade === v.grade) && kiboOk(f)
      && (!q || (f.name + (f.effect ?? '')).replace(/\s+/g, '').includes(q)));
    const who = f => f.kibos === null ? '<span class="muted">모든 키보</span>'
      : `<details><summary>${f.kibos.length}종</summary>${f.kibos.map(k => `<button type="button" class="link" data-kibo="${esc(k)}">${esc(k)}</button>`).join(' ')}</details>`;
    out.innerHTML = `<div class="card"><p class="muted">${rows.length}개 · 선천 인자는 키보마다 정해진 후보에서, 추가 인자는 키보 속성에 맞는 후보와 공통 후보에서 나옵니다.</p>
      <table><thead><tr><th>인자</th><th>종류</th><th>등급</th><th>속성</th><th>효과</th><th>가질 수 있는 키보</th></tr></thead><tbody>
      ${rows.map(f => `<tr><td>${esc(f.name)}${f.unlisted && !f.effect ? ' <span class="chip">넥슨 자료 미포함</span>' : ''}</td><td>${f.type}</td><td>${chip(f.grade)}</td><td>${esc(f.element ?? '')}</td>
        <td class="wrap">${f.effect ? esc(f.effect) : '<span class="muted">효과 미확인</span>'}</td><td class="wrap">${who(f)}</td></tr>`).join('')}</tbody></table></div>`;
  },
});
// 키보 이름을 누르면 도감으로
document.addEventListener('click', e => {
  const b = e.target.closest('[data-kibo]');
  if (!b) return;
  const f = $('#dex form');
  f.name.value = b.dataset.kibo;
  f.dispatchEvent(new Event('change'));
  history.replaceState(null, '', '#dex');
  openTab('dex');
});

// ---- 원본 시트 보기(? 설명 안): 처음 펼칠 때만 불러온다 ----
document.querySelectorAll('details.sheet').forEach(d => d.addEventListener('toggle', async () => {
  const box = d.querySelector('.scroll');
  if (!d.open || box.dataset.loaded) return;
  box.dataset.loaded = '1';
  const t = api('base-tables');
  const [head, rows] = d.dataset.sheet === 'levels' ? [['레벨', ...t.stats], t.levels] : [['키보', ...t.stats], t.species];
  box.innerHTML = `<table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${i ? 'num' : ''}">${esc(typeof c === 'number' ? c.toLocaleString() : c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}));

// ---- 시뮬레이터 ----
const SIM_ORDER = ['HP', '공격력', '방어력', '강인성 파괴치', '치명타율', '초월 강도']; // 화면 표시 순서
const POT = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];
// 키보별 도감 레벨 보상 중 그 키보 자신의 능력치만 올리는 것(키보마다 활성 여부가 다름). 속성 보너스(스텔라 싱크 1)는 속성마다 달라 직접 입력
// 인게임 '+' 쪽 보너스(넥슨 자료 밖, 배율 없이 그대로 더함): 키보 보너스 = 도감 속성 공통 + 그 키보의 스텔라 보상(도감에서 키보 보너스를 누르면 보임),
// 친밀도 계승 = 착용자 능력치의 일정 %(친밀도 5 = 13%, 키보 능력치 화면에서 확인)
const BONUS = [['키보 보너스', 'kb', ['HP', '공격력', '방어력']], ['친밀도 계승', 'aff', ['HP', '공격력', '방어력']]];
// 원맥 강화(진화 단계): 진행 순서대로 누적(모든 키보 공통, 인게임 확인은 3-2까지). 초월 치명타율은 시뮬 능력치에 없어 안내만
const W1 = { 공격력: 25, HP: 800, 방어력: 21 }, W2 = { 공격력: 50, HP: 1600, 방어력: 42 }, WX = { '초월 강도': 48, '강인성 파괴치': 3, '초월 치명타율': 5 };
const wmText = b => Object.entries(b).map(([s, x]) => `${s} +${x}${s === '초월 치명타율' ? '%' : ''}`).join(', ') || '스킬 Lv2';
// shortcut: 3단계는 3/3까지 있다고 가정(2단계와 같은 구성) — 3단계 3/3 수치 확인되면 추가
const WONMAEK = [['1단계 1/2', W1], ['1단계 2/2', W1], ['2단계 1/3', W2], ['2단계 2/3', WX], ['2단계 3/3', {}], ['3단계 1/3', W2], ['3단계 2/3', WX]];
{
  const f = $('#sim form');
  // 잠재력 옆에 배율 표시(넥슨 '능력치 기준' 시트). 치명타율만 배율이 아니라 더하는 값
  const MULT = [0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.65], CRIT = [0, 0.5, 1, 2, 4, 8, 12, 14, 18.2];
  f.querySelector('.grades').innerHTML = SIM_ORDER.map(s => `<label>${s} <select name="grade-${s}">${POT.map((g, i) => `<option value="${g}"${g === 'C' ? ' selected' : ''}>${g} ${s === '치명타율' ? `+${CRIT[i]}%p` : `×${MULT[i]}`}</option>`).join('')}</select></label>`).join('');
  f.querySelector('.factors').innerHTML = ['선천', '추가 1', '추가 2', '추가 3', '추가 4', '추가 5'].map((t, i) => `<label>${t} <select name="factor${i}"></select></label>`).join('');
  f.querySelector('.bonus').innerHTML = BONUS.map(([t, k, ss]) => ss.map(s => `<label>${t} ${s} <input name="${k}-${s}" type="number" min="0" placeholder="0"></label>`).join('')).join('<div class="break"></div>')
    + '<div class="break"></div>' +`<label>원맥 강화 <select name="wonmaek"><option value="0">(안 함)</option>${WONMAEK.map(([n, b], i) => `<option value="${i + 1}">${n} (${wmText(b)})까지</option>`).join('')}</select></label>`
    + '<div class="break"></div><button type="button" class="btn" id="sim-save">이 키보 저장</button>';
}
const factorLabel = d => `${d.name}${d.unlisted && !d.effect ? ' (넥슨 자료 미포함)' : ''}`;
function fillFactors(select, list) {
  const prev = select.value;
  select.innerHTML = '<option value="">(없음)</option>' + list.map(d => `<option value="${esc(d.name)}">${esc(factorLabel(d))}</option>`).join('');
  if (list.some(d => d.name === prev)) select.value = prev;
}
setup('sim', {
  sync(f, changed) {
    if (changed && changed !== 'kibo') return;
    const kibo = f.kibo.value.trim();
    if (!meta.kibos.includes(kibo)) return;
    const can = d => d.kibos === null || d.kibos.includes(kibo);
    fillFactors(f.factor0, factorDict.filter(d => d.type === '선천' && can(d)));
    const extra = factorDict.filter(d => d.type !== '선천' && can(d));
    for (let i = 1; i <= 5; i++) fillFactors(f['factor' + i], extra);
  },
  async run(v, out) {
    if (!meta.kibos.includes(v.kibo)) return kiboHint(out);
    const grades = meta.detail.stats.slice(0, 6).map(s => v['grade-' + s]).join(',');
    const factors = [0, 1, 2, 3, 4, 5].map(i => v['factor' + i]).filter(Boolean).join('|');
    const wm = WONMAEK.slice(0, Number(v.wonmaek) || 0);
    const dexAdd = s => BONUS.reduce((t, [, k]) => t + (Number(v[`${k}-${s}`]) || 0), 0) + wm.reduce((t, [, b]) => t + (b[s] ?? 0), 0);
    const extra = ['공격력', '방어력', 'HP', '초월 강도', '강인성 파괴치'].map(dexAdd).join(','); // 서버 EXTRA_STATS 순서
    const r = await call('simulate', { kibo: v.kibo, level: v.level, grades, factors, extra }, out);
    if (!r) return;
    const by = Object.fromEntries(r.stats.map(s => [s.stat, s]));
    const fmt = s => (s.percent ? (s.value / 100).toFixed(2) + '%' : s.value.toLocaleString());
    const bonusText = s => [s.ratio ? `${s.ratio > 0 ? '+' : ''}${s.ratio / 100}%` : '', s.flat ? `${s.flat > 0 ? '+' : ''}${s.percent ? s.flat / 100 + '%p' : s.flat + 'pt'}` : ''].filter(Boolean).join(', ');
    const order = [...SIM_ORDER, ...meta.detail.stats.slice(6)];
    const anyDex = r.stats.some(s => s.extra), wmCrit = dexAdd('초월 치명타율');
    out.innerHTML = `<div class="card"><h2>${esc(r.kibo)} · Lv.${r.level} 보관 상태 능력치</h2>
      <table><thead><tr><th>능력치</th><th>레벨 기본값</th><th>종족값</th><th>잠재력</th><th>수치</th><th>인자 보정</th>${anyDex ? '<th>보너스</th><th>최종</th>' : ''}</tr></thead><tbody>
      ${order.map(n => by[n]).map(s => `<tr><td>${s.stat}</td><td class="num">${s.levelBase?.toLocaleString() ?? ''}</td>
        <td class="num">${s.species === undefined ? '' : s.percent ? (s.species / 100).toFixed(2) + '%' : '×' + +(s.species / 10000).toFixed(4)}</td>
        <td class="num">${s.grade ? `${s.grade} ${s.percent ? '+' + (s.talent / 100).toFixed(2) + '%p' : '×' + s.talent}` : ''}</td><td class="num"><b>${fmt(s)}</b></td><td class="num">${bonusText(s) || '<span class="muted">-</span>'}</td>
        ${anyDex ? (s.extra ? `<td class="num">+${s.extra}pt</td><td class="num"><b>${s.final.toLocaleString()}</b></td>` : '<td class="num muted">-</td><td class="num">' + fmt(s) + '</td>') : ''}</tr>`).join('')}</tbody></table>
      <p class="muted">넥슨 공식: 레벨 기본값 × 종족값 × 잠재력 배율 × (1 + 인자 % 보정) + 인자 pt 보정, 반올림. 치명타율·치명타 피해·치료 보너스는 인자의 %가 그대로 더해집니다.
      ${anyDex ? '<br>키보 보너스·친밀도 계승·원맥 강화는 넥슨 자료에 없는 인게임 확인값으로, 잠재력 배율 없이 그대로 더합니다.' : ''}${wmCrit ? `<br>원맥 강화 초월 치명타율 +${wmCrit}%는 표에 없는 능력치라 따로 적습니다.` : ''}</p></div>
      ${r.effects.length ? `<div class="card"><h2>인자 효과 반영</h2><table><thead><tr><th>인자</th><th>등급</th><th>효과</th><th>보관 수치 반영</th></tr></thead><tbody>
      ${r.effects.map(e => `<tr><td>${esc(e.name)}</td><td>${chip(e.grade)}</td><td class="wrap">${e.effect ? esc(e.effect) : '<span class="muted">효과 미확인</span>'}</td>
        <td>${!e.effect ? '<span class="muted">알 수 없음</span>' : e.applied === null ? '<span class="muted">조건부 효과 — 미반영</span>' : [Object.keys(e.applied).length ? '반영' : '', e.excluded.length ? `<span class="muted">넥슨 표 기준 미반영: ${e.excluded.join(', ')}</span>` : '', !Object.keys(e.applied).length && !e.excluded.length ? '<span class="muted">능력치 외 효과</span>' : ''].filter(Boolean).join('<br>')}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  },
});

// ---- 상세 능력치 ----
const pickDetail = kiboPicker('detail', meta.detail.routes.map(r => ({ route: r, field: 'category', groups: Object.fromEntries((meta.detail.categories[r] ?? []).map(c => [c, meta.detail.members[c] ?? []])) })));
setup('detail', {
  sync(f, changed) {
    if (!changed) fill(f.stat, meta.detail.stats);
    pickDetail.sync(f, changed);
    f.level.disabled = f.route.value === '서장 키보';
  },
  async run(v, out) {
    if (!pickDetail.all.includes(v.kibo)) return kiboHint(out);
    const r = await call('stat-detail', { ...v, value: undefined }, out);
    if (!r) return;
    const fmt = x => statVal(x, r.percent);
    let hit = '';
    if (v.value !== '') {
      const target = r.percent ? Math.round(Number(v.value) * 100) : Number(v.value);
      const exact = r.dist.filter(([x]) => x === target).reduce((s, [, p]) => s + p, 0);
      const atLeast = r.dist.filter(([x]) => x >= target).reduce((s, [, p]) => s + p, 0);
      hit = `<div class="card"><div class="muted">${esc(v.stat)} ${fmt(target)}</div><div class="hero">${pct(exact)}</div>
        <div class="muted">${fmt(target)} 이상: <b>${pct(atLeast)}</b>${atLeast > 0 ? ` · 평균 ${Math.ceil(1 / atLeast).toLocaleString()}마리에 1번` : ''}</div></div>`;
    }
    const lo = r.dist[0][0], hi = r.dist.at(-1)[0];
    const binLabel = ([a, b]) => (a === b ? fmt(a) : `${fmt(a)} ~ ${fmt(b)}`);
    const chart = dist => { const bins = trimmedBins(dist); return columns(bins.map(([a, b, p]) => ({ value: p, tip: `${binLabel([a, b])}\n${pct(p)}` })), { axis: [fmt(bins[0][0]), fmt(bins.at(-1)[1])] }); };
    const mass = d => d.reduce((s, [, p]) => s + p, 0);
    // 고정 보정(pt) 인자가 붙은 개체는 수치가 크게 떨어져 있어 차트에서는 빼고 표에만 둔다
    const split = r.split && r.split.flat.length && r.split.none.length && mass(r.split.flat) > 0.001;
    const charts = split
      ? chart(r.split.none) + `<p class="muted">"능력치 +100pt" 같은 고정 보정 인자가 붙은 개체(${pct(mass(r.split.flat))})는 수치가 크게 높아 차트에서 뺐습니다. 아래 표에는 포함됩니다.</p>`
      : chart(r.dist);
    out.innerHTML = hit + `<div class="card"><h2>${esc(v.kibo)} · ${esc(v.stat)} 수치별 확률</h2>
      <div class="muted">획득 직후 보관 상태 기준 · 전체 범위 ${fmt(lo)} ~ ${fmt(hi)} · 차트는 양 끝의 드문 0.1%를 뺀 범위</div>
      ${charts}
      ${table(['구간 (넥슨 표 기준)', '확률'], r.buckets.map(([a, b, p]) => [`${fmt(a)} ~ ${fmt(b)}`, pct(p)]))}
      <details><summary>수치별 전체 (${r.dist.length}개)</summary><table><tbody>${r.dist.map(([x, p]) => `<tr><td>${fmt(x)}</td><td class="num">${pct(p)}</td></tr>`).join('')}</tbody></table></details></div>`;
  },
});

// ---- 종합 등급 ----
const pick_overall = kiboPicker('overall', [{ route: '키보 포획', field: 'category', groups: meta.overall.captureMembers }, { route: '알 부화', field: 'egg', groups: meta.overall.eggMembers }]);
setup('overall', {
  sync(f, changed) {
    if (!changed) { }
    pick_overall.sync(f, changed);
    showRoute(f);
  },
  async run(v, out) {
    if (!pick_overall.all.includes(v.kibo)) return kiboHint(out);
    const r = await call('stat-overall', v, out);
    if (!r) return;
    out.innerHTML = `<div class="card"><h2>${esc(v.kibo)} 평가 등급 확률</h2>
      ${hbars(r.grades.map(g => ({ label: `<b>${g.grade}</b> <span class="muted">${g.min.toLocaleString()}${g.max ? '~' + g.max.toLocaleString() : ' 이상'}</span>`, value: g.probability, tip: `${g.grade} (${g.min.toLocaleString()}${g.max ? ' 이상 ~ ' + g.max.toLocaleString() + ' 미만' : ' 이상'})\n${pct(g.probability)}` })))}
      ${r.goldFactor ? '<p class="muted">지정된 금색 선천 인자 1종을 적용했습니다.</p>' : ''}
      ${table(['등급', '점수', '확률'], r.grades.map(g => [g.grade, g.min.toLocaleString() + (g.max ? ' ~ ' + g.max.toLocaleString() : ' 이상'), pct(g.probability)]))}</div>`;
  },
});

// ---- 인자 ----
const pick_factor = kiboPicker('factor', [{ route: '키보 포획', field: 'category', groups: meta.factor.captureMembers }, { route: '알 부화', field: 'egg', groups: meta.factor.eggMembers }]);
setup('factor', {
  sync(f, changed) {
    if (!changed) { fill(f.slot, meta.factor.slots); }
    pick_factor.sync(f, changed);
    showRoute(f);
    f.slot.disabled = !f.shiny.checked;
  },
  async run(v, out) {
    if (!pick_factor.all.includes(v.kibo)) return kiboHint(out);
    const r = await call('factor', { ...v, includeUnlisted: true }, out); // 넥슨 자료에 없는 18종은 인게임 확인됨 → 항상 포함
    if (!r) return;
    const extra = r.extra.filter(x => x.probability > 0).sort((a, b) => b.probability - a.probability);
    const off = r.official?.error ? null : r.official;
    out.innerHTML = `<div class="grid2">
      <div class="card"><h2>선천 인자 (1개)</h2><table><thead><tr><th>인자</th><th>등급</th><th>효과</th><th>확률</th></tr></thead><tbody>
        ${r.innate.map(x => `<tr><td>${esc(x.name)}</td><td>${chip(x.grade)}</td><td>${esc(x.effect)}</td><td class="num">${pct(x.probability)}</td></tr>`).join('')}</tbody></table></div>
      ${off ? `<div class="card"><h2>추가 인자 개수</h2><p class="muted">선천 인자 1개를 제외한 개수. 획득 시 추가 인자는 최대 3개(선천 포함 최대 4개)입니다.${off.extraCount['4 개'] ? ' 이 알은 추가 인자 4개가 확정입니다.' : ''}</p>
        ${hbars(Object.entries(off.extraCount).filter(([k, p]) => !k.startsWith('5') && (p || !k.startsWith('4'))).map(([k, p]) => ({ label: esc(k), value: p, tip: `${k}: ${pct(p)}` })))}</div>` : `<div class="card"><h2>추가 인자 개수</h2><p class="muted">넥슨 공식 표에 이 조건이 없어 추가 인자 개수 확률을 표시할 수 없습니다.</p></div>`}
    </div>
    <div class="card"><h2>추가 인자 — ${v.shiny ? esc(v.slot) : '슬롯 1개'}의 인자별 확률</h2>
      <p class="muted">등급 확률은 넥슨 공식값입니다. 인자별 확률은 같은 등급 후보끼리 균등 분배한 값입니다.${v.shiny && v.slot === '반짝 확정 슬롯' ? '' : ' 이미 가진 인자는 실제 추첨에서 제외됩니다(표시값은 첫 추첨 1회 기준).'}
      <br>넥슨 자료에 없는 인자(인게임 확인)는 모든 속성 공통 후보라고 가정해 포함했습니다. <b>넥슨 자료 미포함</b> 표시는 그중 효과 수치가 아직 없는 인자입니다.</p>
      <table><thead><tr><th>인자</th><th>등급</th><th>효과</th><th>확률</th></tr></thead><tbody>
      ${extra.map(x => `<tr><td>${esc(x.name)}${x.unlisted && !x.effect ? ' <span class="chip">넥슨 자료 미포함</span>' : ''}</td><td>${chip(x.grade)}</td><td>${x.effect ? esc(x.effect) : '<span class="muted">효과 미확인</span>'}</td><td class="num">${pct(x.probability)}</td></tr>`).join('')}</tbody></table></div>`;
  },
});

// ---- 탈것 ----
const mountNames = kiboList('mount', meta.mount.map(k => k.name));
setup('mount', {
  sync(f, changed) {
    if (!changed || changed === 'kibo') fill(f.mode, meta.mount.find(k => k.name === f.kibo.value.trim())?.modes ?? []);
    if (changed === 'ride2' && f.ride2.checked) f.ride1.checked = true; // II는 I을 배운 뒤에만
    if (changed === 'ride1' && !f.ride1.checked) f.ride2.checked = false;
  },
  async run(v, out) {
    if (!mountNames.includes(v.kibo)) return kiboHint(out);
    const r = await call('mount', v, out);
    if (!r) return;
    const k = r.variants.find(x => x.name === v.kibo) ?? r.variants[0];
    if (k.error) { out.innerHTML = `<div class="card error">${esc(k.error)}</div>`; return; }
    // 위에서 켠 승마술·탈것 스킬만 반영한 현재 범위 → 탈것 스킬 → 원하는 속도 확률 → 구간별 확률 순
    const bonus = 5 * (v.ride1 + v.ride2) + (v.skill ? k.skill?.pct ?? 0 : 0);
    const applied = [v.ride2 ? '승마술 I·II' : v.ride1 ? '승마술 I' : '', v.skill && k.skill?.pct ? '탈것 스킬' : ''].filter(Boolean).join(' + ');
    const formula = `기본 속도 ${k.base}${info(k.note)}${k.fixed ? ' (속도 고정 개체)' : ' × 보정 0.92~1.10배'}${bonus ? ` × ${(100 + bonus) / 100}배(${applied}, 합연산 가정)` : ''} · 소수점 버림`;
    const skill = k.skill ? `<h2 style="margin-top:18px">탈것 스킬 · ${esc(k.skill.skill)} <span class="chip">중국 버전 번역</span></h2><p>${esc(k.skill.desc)}</p><p class="muted">중국 버전(${esc(k.skill.cn)}) 데이터를 번역한 내용입니다. 스킬 이름은 중국어 원문이며, 한국 서버에서는 이름·설명·수치가 다를 수 있습니다.${k.skill.pct ? ` '탈것 스킬'을 켜면 최대 효과 +${k.skill.pct}%를 계산에 넣습니다.` : ''}</p>` : '<p class="muted">이 키보의 탈것 스킬 자료가 없습니다.</p>';
    const range = k.fixed ? `${k.displayed}` : `${k.bands[0].speed[0]} ~ ${k.bands.at(-1).speed[1]}`;
    const top = `<div class="card"><h2>${esc(k.name)} · ${esc(k.mode)} 속도 범위</h2><div class="hero">${range}</div><div class="muted">${formula}</div>${skill}</div>`;
    if (k.fixed) { out.innerHTML = top; return; }
    const at = v.atLeast !== '' && k.probabilityAtLeast !== undefined
      ? `<div class="card"><div class="muted">${esc(k.mode)} 속도 ${esc(v.atLeast)} 이상</div><div class="hero">${pct(k.probabilityAtLeast)}</div>${k.probabilityAtLeast > 0 ? `<div class="muted">평균 ${Math.ceil(1 / k.probabilityAtLeast).toLocaleString()}마리에 1번</div>` : ''}</div>` : '';
    out.innerHTML = top + at + `<div class="card"><h2>속도 구간별 확률</h2>
      ${columns(k.bands.map(b => ({ value: b.probability, tip: `${b.speed[0]} ~ ${b.speed[1]} (×${b.multiplier[0].toFixed(3)}~${b.multiplier[1].toFixed(3)})\n${pct(b.probability)}` })), { axis: [k.bands[0].speed[0], k.bands.at(-1).speed[1]] })}
      ${table(['속도', '보정 배율', '확률'], k.bands.map(b => [`${b.speed[0]} ~ ${b.speed[1]}`, `${b.multiplier[0].toFixed(3)} ~ ${b.multiplier[1].toFixed(3)}`, pct(b.probability)]))}</div>`;
  },
});

// ---- 하우징 ----
const housingRoutes = [['알 부화', meta.housing.egg], ['키보 포획', meta.housing.capture]];
const housingNames = kiboList('housing', housingRoutes.flatMap(([, ks]) => ks));
setup('housing', {
  sync(f, changed) {
    if (changed && changed !== 'kibo') return;
    const kibo = f.kibo.value.trim();
    const routes = housingRoutes.filter(([, ks]) => !kibo || ks.includes(kibo)).map(([r]) => r);
    if (routes.length) fill(f.route, routes); // 이 키보를 얻을 수 있는 경로만, 비우면 전체
  },
  async run(v, out) {
    if (!housingNames.includes(v.kibo)) return kiboHint(out);
    const r = await call('housing', v, out);
    if (!r) return;
    const fixed = r.fixedVariants?.length ? `<div class="card"><h2>점수 고정 개체</h2><table><thead><tr><th>획득 조건</th><th>작업</th><th>고정 점수</th></tr></thead><tbody>
      ${r.fixedVariants.map(x => `<tr><td>${esc(x.condition)}</td><td>${esc(x.works.join(', '))}</td><td>${esc(x.scores.join(', '))}</td></tr>`).join('')}</tbody></table></div>` : '';
    out.innerHTML = (r.region ? `<p class="muted">${esc(r.region)} · ${esc(r.group)} 점수 그룹</p>` : '') + `<div class="grid2">${r.works.map(w => `<div class="card">
      <h2>${esc(w.work)} <span class="muted">${w.range[0]}~${w.range[1]}점</span></h2>
      ${columns(w.dist.map(([s, p]) => ({ value: p, tip: `${s}점\n${pct(p)}` })), { axis: [w.dist[0][0] + '점', w.dist.at(-1)[0] + '점'] })}
      ${table(['점수', '확률'], w.dist.map(([s, p]) => [s + '점', pct(p)]))}</div>`).join('')}</div>` + fixed;
  },
});

// ---- 탭 (주소의 #탭이름으로 바로 열기) ----
function openTab(id) {
  if (!document.getElementById(id)) return;
  document.querySelectorAll('nav [role=tab]').forEach(x => x.setAttribute('aria-selected', x.dataset.tab === id));
  document.querySelectorAll('[role=tabpanel]').forEach(p => (p.hidden = p.id !== id));
}
document.querySelectorAll('nav [role=tab]').forEach(b => b.addEventListener('click', () => { history.replaceState(null, '', '#' + b.dataset.tab); openTab(b.dataset.tab); }));
openTab(location.hash.slice(1));

// ---- 순위(탈것 속도·하우징 작업 점수): 이름을 누르면 같은 탭 위쪽 폼에 넣어 자세히 보여준다 ----
function rankTable(card, head, rows, tabId) {
  card.querySelector('.scroll').innerHTML = `<table><thead><tr><th>순위</th>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(([kibo, route, ...cells], i) => `<tr><td class="num">${i + 1}</td><td><button type="button" class="link" data-pick="${esc(kibo)}" data-route="${esc(route ?? '')}">${esc(kibo)}</button></td>${cells.map(c => `<td class="num">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  card.onclick = e => {
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    const f = $(`#${tabId} form`);
    f.kibo.value = b.dataset.pick;
    f.kibo.dispatchEvent(new Event('change', { bubbles: true }));
    const sub = f.route ?? f.mode; // 하우징은 획득 경로, 탈것은 이동 방식까지 맞춘다
    if (b.dataset.route && sub) { sub.value = b.dataset.route; sub.dispatchEvent(new Event('change', { bubbles: true })); }
    f.scrollIntoView({ behavior: 'smooth' });
  };
}
{
  const card = $('#mount-rank'), sel = card.querySelector('[name=mode]'), f = $('#mount form');
  const draw = async () => {
    const all = api('mount-ranking', { ride1: f.ride1.checked, ride2: f.ride2.checked, skill: f.skill.checked });
    const rows = all.filter(k => k.mode === sel.value).sort((a, b) => b.mean - a.mean || b.max - a.max);
    rankTable(card, ['키보', '기본 속도', '화면 속도 범위', '평균'], rows.map(k => [k.name, k.mode, k.base + info(k.note), k.fixed ? `${k.min} (고정)` : `${k.min} ~ ${k.max}`, k.mean.toFixed(1)]), 'mount');
  };
  sel.addEventListener('change', draw);
  f.addEventListener('change', e => { if (['ride1', 'ride2', 'skill'].includes(e.target.name)) draw(); }); // setup의 sync(I·II 연동) 다음에 실행
  draw();
}
{
  const card = $('#housing-rank'), work = card.querySelector('[name=work]'), wl = card.querySelector('[name=worldLevel]'), cache = new Map();
  const draw = async () => {
    if (!cache.has(wl.value)) cache.set(wl.value, api('housing-ranking', { worldLevel: wl.value }));
    const all = cache.get(wl.value);
    if (!work.options.length) fill(work, [...new Set(all.map(r => r.work))]);
    const rows = all.filter(r => r.work === work.value).sort((a, b) => b.mean - a.mean || b.max - a.max);
    rankTable(card, ['키보', '획득 경로', '점수 범위', '평균'], rows.map(r => [r.kibo, r.route, r.route, `${r.min} ~ ${r.max}`, r.mean.toFixed(1)]), 'housing');
  };
  work.addEventListener('change', draw);
  wl.addEventListener('change', draw);
  draw();
}

// 표 머리줄: 첫 행에서 숫자 열(td.num)인 칸의 머리를 오른쪽 정렬 — 표가 새로 그려질 때마다
new MutationObserver(() => document.querySelectorAll('table').forEach(t => {
  const first = t.tBodies[0]?.rows[0];
  if (first) [...(t.tHead?.rows[0]?.cells ?? [])].forEach((th, i) => th.classList.toggle('num', !!first.cells[i]?.classList.contains('num')));
})).observe(document.querySelector('main'), { childList: true, subtree: true });

// 다크 모드 토글(기본 라이트, 선택은 이 기기에 저장)
{
  const b = $('#theme'), root = document.documentElement;
  const sync = () => { const dark = root.dataset.theme === 'dark'; b.setAttribute('aria-pressed', dark); b.title = dark ? '라이트 모드' : '다크 모드'; b.setAttribute('aria-label', b.title); };
  b.addEventListener('click', () => {
    if (root.dataset.theme === 'dark') delete root.dataset.theme; else root.dataset.theme = 'dark';
    localStorage.setItem('theme', root.dataset.theme ?? 'light');
    sync();
  });
  sync();
}

// ---- 시뮬레이터 저장: 입력값 전체를 이 기기(localStorage)에 저장, 오른쪽 플로트 탭에서 불러오기·삭제 ----
{
  const KEY = 'savedKibos', MAX = 50;
  const box = $('#saved'), list = box.querySelector('.list'), tabBtn = box.querySelector('.tab'), f = $('#sim form');
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? []; } catch { return []; } };
  const store = items => localStorage.setItem(KEY, JSON.stringify(items));
  const grades = v => SIM_ORDER.map(s => v['grade-' + s]).join('·');
  const draw = () => {
    const items = load();
    box.hidden = !items.length;
    box.querySelector('.count').textContent = items.length;
    list.innerHTML = items.map((it, i) => `<li><button type="button" class="pick" data-i="${i}"><b>${esc(it.v.kibo)}</b> <span class="muted">Lv.${esc(it.v.level)} · ${esc(grades(it.v))}</span></button>
      <button type="button" class="del" data-i="${i}" aria-label="${esc(it.v.kibo)} 삭제">×</button></li>`).join('');
  };
  $('#sim-save').addEventListener('click', () => {
    const v = Object.fromEntries(new FormData(f));
    if (!meta.kibos.includes(v.kibo)) return kiboHint($('#sim .out'));
    store([{ v, at: Date.now() }, ...load()].slice(0, MAX));
    draw();
    box.classList.add('open'); tabBtn.setAttribute('aria-expanded', 'true');
  });
  tabBtn.addEventListener('click', () => tabBtn.setAttribute('aria-expanded', box.classList.toggle('open')));
  list.addEventListener('click', e => {
    const b = e.target.closest('button'), items = load();
    if (!b) return;
    const it = items[b.dataset.i];
    if (b.classList.contains('del')) { items.splice(b.dataset.i, 1); store(items); return draw(); }
    // 불러오기: 키보를 먼저 넣어 인자 목록을 채운 뒤 나머지 값을 넣는다
    history.replaceState(null, '', '#sim'); openTab('sim');
    f.kibo.value = it.v.kibo;
    f.kibo.dispatchEvent(new Event('change', { bubbles: true }));
    for (const [k, x] of Object.entries(it.v)) if (k !== 'kibo' && f.elements[k]) f.elements[k].value = x;
    f.level.dispatchEvent(new Event('change', { bubbles: true }));
  });
  draw();
}
