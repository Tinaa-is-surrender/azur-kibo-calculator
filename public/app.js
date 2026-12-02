// 화면: 탭별 폼 → 계산(lib, 브라우저에서 실행) → 결과 렌더링. 외부 라이브러리 없음. GitHub Pages 같은 정적 호스팅용.
import { handlers, DATA_FILES } from './lib/api.js';
import { preload } from './lib/data.js';
import { perLevel, scaleNow, healNow, stepOf, stepUnit, reachOf } from './lib/buffs.js';
import { damageIndex, defenseRateOf, enemyDefense, alwaysOn, overElement } from './lib/damage.js';
import { putFactor, swapFactor, tidyFactors } from './lib/factor-slots.js';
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
function showTip(t, x, y) {
  tip.textContent = t.dataset.tip; tip.hidden = false;
  tip.style.left = Math.max(8, Math.min(x + 12, innerWidth - tip.offsetWidth - 8)) + 'px';
  tip.style.top = Math.max(8, Math.min(y + 14, innerHeight - tip.offsetHeight - 8)) + 'px';
}
document.addEventListener('mousemove', e => {
  const t = e.target.closest?.('[data-tip]');
  if (t) showTip(t, e.clientX, e.clientY); else tip.hidden = true;
});
document.addEventListener('focusin', e => { if (e.target.matches('.info')) { const r = e.target.getBoundingClientRect(); showTip(e.target, r.left, r.top); } });
document.addEventListener('focusout', e => { if (e.target.matches('.info')) tip.hidden = true; });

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
// 동그라미 i 안내: 올리거나 누르거나 초점이 가면 설명이 뜬다
const info = t => t ? `<span class="info" tabindex="0" role="img" aria-label="${esc(t)}" data-tip="${esc(t)}">i</span>` : '';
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
  return go;
}

// 도감번호(중국 서버 기준) 순서. '12A' 같은 변형은 원래 번호 바로 뒤, 번호 없는 이름은 맨 뒤 가나다순
// 넥슨 자료에 없는 키보(특수 개체 등)도 도감에는 번호와 함께 올린다
const special = Object.fromEntries(meta.special.kibos.map(k => [k.name, k]));
const DEX = { ...meta.dex, ...Object.fromEntries(meta.special.kibos.map(k => [k.name, k.no])) };
const dexKey = n => (DEX[n] ? parseInt(DEX[n]) + (/\D$/.test(DEX[n]) ? 0.5 : 0) : Infinity);
const byDex = (a, b) => dexKey(a) - dexKey(b) || a.localeCompare(b, 'ko');
const byNo = Object.fromEntries(Object.entries(DEX).map(([n, no]) => [no, n]));

// 키보 그림(public/sprites/도감번호.webp). 개체 구분이 붙은 이름(가두 (일반 획득), 별빛 구름이 …)은 본래 키보 그림을 쓴다
const spriteNo = n => DEX[n] ?? DEX[{ '싹이닭 (서장)': '프롤로그 싹이닭', '배추닭 (서장)': '프롤로그 배추닭' }[n] ?? String(n).replace(/ \(.*\)$/, '').replace(/^별빛 /, '')];
const sprite = (n, size) => (spriteNo(n) ? `<img class="sprite" src="sprites/${spriteNo(n)}.webp" alt="" width="${size}" height="${size}" loading="lazy">` : '');

// 속성 그림(public/elements): 주 속성(첫 번째)은 크게, 보조 속성은 작게 오른쪽 아래에 걸친다
const ELEMENT_FILES = { 불: 'fire', 물: 'water', 나무: 'wood', 바람: 'wind', 땅: 'earth', 번개: 'thunder', 얼음: 'ice', 빛: 'light', 어둠: 'dark' };
const elements = list => (list.length ? `<span class="elements" role="img" aria-label="${esc(list.join('·'))} 속성" data-tip="${esc(list.join(' · '))}">${list.map(e => `<img src="elements/${ELEMENT_FILES[e]}.webp" alt="">`).join('')}</span>` : '');

// 키보 그림 오른쪽 위에 속성을 얹는다
const portrait = (name, list) => `<span class="portrait-art">${sprite(name, 96)}${elements(list)}</span>`;

// 검색창 자동완성 목록(#find-id)을 채우고, 중복 없이 도감번호순 이름 목록을 돌려준다
function kiboList(id, names) {
  const all = [...new Set(names)].sort(byDex);
  $(`#find-${id}`).innerHTML = all.map(n => `<option value="${esc(n)}">`).join('');
  return all;
}
// 브라우저 자동완성은 목록 순서대로 보여준다 → 입력한 글자로 시작하는 이름을 앞으로 옮긴다(모든 검색창 공통)
function sortList(input) {
  const q = input.value.trim(), dl = input.list;
  const rank = o => (o.value.startsWith(q) || DEX[o.value]?.startsWith(q.toUpperCase()) ? 0 : 1);
  dl.replaceChildren(...[...dl.options].sort((a, b) => rank(a) - rank(b) || byDex(a.value, b.value)));
}
document.addEventListener('input', e => { if (e.target.list) { e.target.dataset.typed = '1'; sortList(e.target); } });
// 키보 검색칸을 누르면 비운다. 아무것도 입력하지 않고 나가면 원래 이름으로 되돌린다
document.addEventListener('focusin', e => {
  const t = e.target;
  if (!t.list) return;
  t.dataset.prev = t.value; delete t.dataset.typed;
  t.value = '';
  sortList(t);
});
document.addEventListener('focusout', e => {
  const t = e.target;
  if (!t.list) return;
  if (t.form?.matches('#sim form')) t.value = curKibo ?? t.value; // 시뮬레이터는 지금 계산 중인 키보를 보여준다
  else if (!t.value && !t.dataset.typed) t.value = t.dataset.prev ?? '';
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

// ---- 스킬(도감·시뮬레이터 공통) ----
const SKILL_MAX = 5;
// 설명의 "100pt당 +1.6%, 최대 3.8%"는 반올림된 값 → 원본 설정값(stepOf, 보정된 cap)으로 바꿔 쓴다
const exactStep = (s, lv) => (m, stat, unit, sign, shown, capShown) => {
  const c = s.scales?.find(c => stat.endsWith(c.stat));
  if (!c) return m;
  const step = +(stepOf(c, lv) * unit / stepUnit(c)).toFixed(4), cap = perLevel(c.cap, lv);
  return `기본 ${stat} ${m.match(/\d+(?:pt|%)당/)[0]} 추가 ${sign}<b>${step}</b>%${capShown === undefined ? '' : `, 최대 <b>${cap}</b>%`}`;
};
const skillText = (s, lv) => esc(s.text).replace(/\{(\d+)\}/g, (_, i) => `<b>${perLevel(s.v, lv)[i]}</b>`)
  .replace(/기본 ([^,<]*?) (\d+)(?:pt|%)당 추가 ([+-])(?:<b>)?([\d.]+)(?:<\/b>)?%(?:, 최대 (?:<b>)?([\d.]+)(?:<\/b>)?%)?/g, exactStep(s, lv)).replace(/\. /g, '.<br>');
const statText = (stat, x) => (stat === '치명타율' ? `${+(x / 100).toFixed(2)}%` : Math.round(x).toLocaleString());
// 도감: 비례 효과가 최대가 되는 능력치
const scaleText = (c, lv) => `<div class="scale">최대 ${perLevel(c.cap, lv)}% · ${c.stat} ${statText(c.stat, reachOf(c, lv) * (c.stat === '치명타율' ? 100 : 1))}에서 도달</div>`;
// 시뮬레이터: 지금 능력치로 주는 버프와 회복·보호막
function buffCard(name, lv, stats) {
  const rows = (meta.skills[DEX[name]]?.skills ?? []).flatMap(s => {
    const tag = `<span class="chip plain">${s.kind}</span>${s.cd ? ` <span class="chip plain">쿨타임 ${s.cd}초</span>` : ''}`;
    return [
      ...(s.scales ?? []).map(c => {
        const n = scaleNow(c, lv, stats);
        return `<div class="buff"><div>${esc(c.what)} <b>${c.sign}${+n.value.toFixed(1)}%</b> <span class="muted">(최대 ${n.cap}%${c.stack ? ` · ${c.stack}중첩까지` : ''}${c.dur ? ` · ${c.dur}초` : ''})</span> ${tag}</div>
          <div class="scale">${c.stat} ${statText(c.stat, n.have)} · ${n.left > 0 ? `상한까지 ${statText(c.stat, n.left)} 부족` : n.left < 0 ? `<span class="error">${statText(c.stat, -n.left)} 초과 — 초과분은 이 효과에 적용되지 않습니다.</span>` : '상한'}</div></div>`;
      }),
      ...(s.heals ?? []).map(h => `<div class="buff"><div>${esc([h.who, h.what].filter(Boolean).join(' '))} <b>${healNow(h, lv, stats).toLocaleString()}</b> <span class="muted">(${h.stat}의 ${perLevel(h.pct, lv)}%)</span> ${tag}</div></div>`),
    ];
  });
  return rows.length ? `<div class="card"><h2>버프 수치 · 스킬 Lv.${lv}${info('전투 중 버프를 뺀 능력치(인자·원맥 강화 포함)로 계산합니다. 공격력·방어력·HP 기준은 인자·원맥 포함이 추정입니다.\n회복·보호막은 1회 양이며 치료 보너스와 받는 치료 효과는 적용하지 않았습니다.')}</h2>${rows.join('')}</div>` : '';
}
function skillCard(name, lv, { pickable } = {}) {
  const list = meta.skills[DEX[name]]?.skills ?? [];
  const head = `<h2>스킬 ${pickable ? '' : `Lv.${lv} `}<span class="chip">중국 버전 번역</span>${info('한국 서버와 문구·수치가 다를 수 있습니다. 특수 스킬 이름은 한국 이름입니다.\n기본 능력치는 전투 중 버프를 뺀 값으로, 인자와 원맥 강화를 포함해 계산합니다(공격력·방어력·HP는 추정).')}</h2>`;
  if (!list.length) return `<div class="card skills">${head}<p>스킬 데이터 없음</p></div>`;
  const levels = pickable && list.some(s => s.v?.length > 1) ? `<div class="pills" role="group" aria-label="스킬 레벨">${Array.from({ length: SKILL_MAX }, (_, i) => `<button type="button" data-sklv="${i + 1}" aria-pressed="${i + 1 === lv}">Lv.${i + 1}</button>`).join('')}</div>` : '';
  return `<div class="card skills" data-name="${esc(name)}">${head}${levels}
    ${list.map(s => `<div class="skill"><div><span class="chip plain">${s.kind}</span>${s.cd ? ` <span class="chip plain">쿨타임 ${s.cd}초</span>` : ''}${s.name ? ` <b>${esc(s.name)}</b>` : ''}</div><div>${skillText(s, lv)}</div>${(s.scales ?? []).map(c => scaleText(c, lv)).join('')}</div>`).join('')}</div>`;
}
// 도감: 기본은 만렙(5), 버튼으로 낮춰 본다
let dexSkillLv = SKILL_MAX;
document.addEventListener('click', e => {
  const b = e.target.closest('[data-sklv]');
  if (!b) return;
  dexSkillLv = Number(b.dataset.sklv);
  const card = b.closest('.skills'), parent = card.parentElement;
  card.outerHTML = skillCard(card.dataset.name, dexSkillLv, { pickable: true });
  parent.querySelector(`[data-sklv="${dexSkillLv}"]`)?.focus();
});

// ---- 키보 도감 ----
const kiboOptions = names => names.sort(byDex).map(n => `<option value="${esc(n)}" label="No.${esc(DEX[n])}${special[n]?.gloss ? ` ${esc(special[n].gloss)}` : ''}">`).join('');
$('#kibo-list').innerHTML = kiboOptions([...meta.kibos]); // 시뮬레이터·인자 사전: 넥슨 자료가 있는 키보만
$('#dex-list').innerHTML = kiboOptions(Object.keys(DEX));
// 넥슨 자료에 없는 키보: 중국 서버 데이터로 아는 것만, 없는 건 없다고 적는다
function specialCard(s) {
  const row = (k, v) => `<tr><td>${k}</td><td class="wrap">${v}</td></tr>`;
  const habitat = s.habitat.length ? s.habitat.map(h => `${esc(h.map)} (출현 지점 ${h.spots}곳)`).join(', ')
    : s.catchable ? '포획 가능, 출현 지점 데이터 없음' : '야생 포획 불가, 서식지 데이터 없음';
  return `<div class="card"><h2 style="font-size:20px">${portrait(s.name, s.elements)} ${esc(s.name)} <span class="muted">No.${esc(s.no)}</span></h2>
      <div>${s.special ? ' <span class="chip">특수 개체</span>' : ''}
        ${s.koName ? '' : ` <span class="chip">중국 버전 이름</span>${info(`뜻: ${s.gloss} · 한국 서버 이름은 미확인`)}`}</div></div>
    <div class="card"><h2>정보 <span class="chip">중국 버전 번역</span>${info('종족값·인자·종합 평가·하우징 점수 자료는 없습니다.')}</h2><table><tbody>
      ${row('서식지', habitat)}${row('성장 단계', esc(s.stage))}${row('전투 역할', esc(s.role.join(', ')))}${row('하우징 작업', esc(s.works.join(', ')))}
      ${row('탑승', s.ride.length ? esc(s.ride.join(', ')) : '탈 수 없음')}${row('설명', esc(s.desc))}</tbody></table></div>` + skillCard(s.name, dexSkillLv, { pickable: true });
}
const WL = ['1', '2', '3', '4~7'];
// 키보가 나오는 알: 확률 높은 순, 누르면 알 부화 탭으로
const eggLinks = kibo => api('egg-kibo', { kibo }).rows.map(r => `<button type="button" class="link" data-egg="${esc(r.egg)}">${esc(r.egg)}</button> <span class="muted">${pct(r.base)}</span>`).join(', ');
document.addEventListener('click', e => {
  const b = e.target.closest('[data-egg], [data-dex]');
  if (!b) return;
  const [tab, field, value] = b.dataset.egg ? ['egg', 'egg', b.dataset.egg] : ['dex', 'name', b.dataset.dex];
  const f = $(`#${tab} form`);
  f.elements[field].value = value;
  f.elements[field].dispatchEvent(new Event('change', { bubbles: true }));
  history.replaceState(null, '', '#' + tab); openTab(tab); scrollTo(0, 0);
});

setup('dex', {
  sync() {},
  async run(v, out) {
    const q = v.name.trim(), no = q.replace(/^no\.?\s*/i, '').toUpperCase(), name = Object.hasOwn(DEX, q) ? q : byNo[no]; // 이름 또는 도감번호(1, No.1, 12A)
    if (!name && meta.special.missing.includes(no)) { out.innerHTML = `<div class="card"><h2 style="font-size:20px">No.${esc(no)}</h2><p>데이터 없음</p></div>`; return; }
    if (special[name]) { out.innerHTML = specialCard(special[name]); return; }
    if (!name) { out.innerHTML = q ? '<div class="card muted">목록에서 키보를 고르거나 도감번호를 입력해 주세요.</div>' : ''; return; }
    const k = await call('kibo', { name }, out);
    if (!k) return;
    const list = xs => (xs.length ? xs.map(esc).join(', ') : '<span class="muted">없음</span>');
    const housingRows = Object.entries(k.housing).flatMap(([route, h]) => h.works.map(w => [`${route}${h.region ? ` <span class="muted">(${esc(h.region)} · ${esc(h.group)})</span>` : ''}`, esc(w.work), ...w.ranges.map(r => `${r[0]}~${r[1]}`)]));
    out.innerHTML = `<div class="card"><h2 style="font-size:20px">${portrait(k.name, k.elements)} ${esc(k.name)} <span class="muted">${DEX[k.name] ? `No.${esc(DEX[k.name])}` : ''}</span></h2>
        <div>
        ${k.shiny ? `<span>반짝 개체: 포획 ${k.shiny.capture ? '가능' : '없음'}, 부화 ${k.shiny.hatch ? '가능' : '없음'}</span>` : ''}</div></div>
      <div class="grid2">
        <div class="card"><h2>종족값${info('레벨·잠재력·인자를 적용하기 전의 값입니다.')}</h2><table><tbody>${Object.entries(k.species).map(([s, x]) => `<tr><td>${s}</td><td class="num">${x.toLocaleString()}</td></tr>`).join('')}</tbody></table></div>
        <div class="card"><h2>종합 평가 기준${k.overall ? info(`점수 계수 ${k.overall.scoreFactor} · 추천 능력치 ${k.overall.recommendedStats}개`) : ''}</h2>${k.overall ? `
          <table><tbody>${k.overall.thresholds.map(t => `<tr><td>${t.grade}</td><td class="num">${t.min.toLocaleString()}점 이상</td></tr>`).join('')}</tbody></table>` : '<p class="muted">자료 없음</p>'}</div>
      </div>
      ${skillCard(k.name, dexSkillLv, { pickable: true })}
      <div class="card"><h2>획득 경로</h2><table><tbody>
        <tr><td>포획</td><td>${list(k.captureCategories.length ? k.captureCategories : k.sources.capture)}</td></tr>
        <tr><td>알 부화</td><td>${k.sources.egg.length ? eggLinks(k.name) : list([])}</td></tr></tbody></table></div>
      <div class="card"><h2>선천 인자 후보</h2>
        ${k.fixedInnate.capture ? `<p>일반·정예 포획 시 금색 「${esc(k.fixedInnate.capture)}」 확정</p>` : ''}
        ${k.fixedInnate.hatch ? `<p>부화 시 금색 「${esc(k.fixedInnate.hatch)}」 확정 (알 종류에 따라)</p>` : ''}
        <table><thead><tr><th>인자</th><th>등급</th><th>효과</th></tr></thead><tbody>${k.innate.map(x => `<tr><td>${esc(x.name)}</td><td>${chip(x.grade)}</td><td>${esc(x.effect)}</td></tr>`).join('')}</tbody></table></div>
      ${k.mount ? `<div class="card"><h2>탈것</h2><table><thead><tr><th>개체</th><th>이동 방식</th><th>기본 속도</th><th>보정</th></tr></thead><tbody>
        ${k.mount.map(m => `<tr><td>${esc(m.name)}</td><td>${esc(m.modes.join(', '))}</td><td>${Object.entries(m.speed).map(([a, b]) => `${a} ${b}`).join(' · ')}${info(m.note)}</td><td>${m.fixed ? '고정 (1.00배)' : '0.92~1.10배'}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${housingRows.length || k.fixedHousing.length ? `<div class="card"><h2>하우징 작업</h2>
        ${housingRows.length ? `<table><thead><tr><th>경로</th><th>작업</th>${WL.map(w => `<th>월드 ${w}</th>`).join('')}</tr></thead><tbody>${housingRows.map(r => `<tr>${r.map((c, i) => `<td class="${i > 1 ? 'num' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}
        ${k.fixedHousing.length ? `<p>점수 고정 개체: ${k.fixedHousing.map(x => `${esc(x.condition)} — ${esc(x.works.join('·'))} ${esc(x.scores.join('/'))}점`).join(' / ')}</p>` : ''}</div>` : ''}`;
  },
});

// ---- 알 부화 (중국 서버 클라이언트 설정값) ----
$('#find-egg').innerHTML = [...meta.eggs].sort((a, b) => a.localeCompare(b, 'ko')).map(n => `<option value="${esc(n)}">`).join('');
kiboList('eggkibo', meta.kibos.filter(n => api('egg-kibo', { kibo: n }).rows));
const EGG_NOTE = '중국 서버 클라이언트 설정값(promilia.wiki, 2026-12-02 기준)입니다. 알 속 키보 구성은 넥슨 알 86종 모두 중국 자료와 같습니다.\n천장·알 특성·서버 보정은 반영되지 않은 기본 확률이며 실측값이 아닙니다.\n별빛 알의 별빛 반짝 비율, 부화 반짝이 안 되는 키보의 확률 재분배는 추정입니다.';
const eggCols = n => ['1번에', `${n}번 안에 한 번 이상`, '50%까지', '90%까지'];
const eggCells = r => [pct(r.p), pct(r.once), r.half ? `${r.half.toLocaleString()}개` : '-', r.most ? `${r.most.toLocaleString()}개` : '-'];
setup('egg', {
  sync() {},
  async run(v, out) {
    const egg = meta.eggs.includes(v.egg.trim()) ? v.egg.trim() : '', kibo = v.kibo.trim(), n = Math.min(10000, Math.max(1, Math.floor(Number(v.n)) || 10));
    const parts = [];
    if (kibo) {
      const r = api('egg-kibo', { kibo, cond: v.cond, n });
      parts.push(r.error ? `<div class="card muted">${esc(r.error)}</div>` : `<div class="card"><h2>${esc(kibo)}${v.cond ? ` · ${esc(v.cond === '반짝 계열' ? '반짝 전부' : v.cond)}` : ''} 나오는 알${info(EGG_NOTE)}</h2>
        <table><thead><tr><th>알</th>${eggCols(n).map(c => `<th class="num">${c}</th>`).join('')}</tr></thead><tbody>
        ${r.rows.map(x => `<tr${x.egg === egg ? ' class="on"' : ''}><td><button type="button" class="link" data-egg="${esc(x.egg)}">${esc(x.egg)}</button>${x.pity ? ` <span class="chip">${x.pity}번 안에 확정</span>` : ''}</td>${eggCells(x).map(c => `<td class="num">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    }
    if (egg) {
      const r = api('egg', { egg, cond: v.cond, n });
      const common = r.rows.find(x => x.variants.일반 === undefined || Object.keys(x.variants).length > 2) ?? r.rows[0];
      const chips = [`부화 ${r.hours}시간`, r.starlight && '별빛 개체 확정', r.noShiny && '반짝 없음', r.pity && `${r.pity.kibo} ${r.pity.within}번 안에 확정${r.pity.bothTypes ? ' (천장 적용형)' : ''}`].filter(Boolean);
      parts.push(`<div class="card"><h2>${esc(egg)}${info(EGG_NOTE)}</h2><div class="pills">${chips.map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>
        <p class="muted">개체 종류: ${Object.entries(common.variants).map(([k, p]) => `${esc(k)} ${pct(p)}`).join(' · ')}</p>
        <table><thead><tr><th>키보</th>${eggCols(n).map(c => `<th class="num">${c}</th>`).join('')}</tr></thead><tbody>
        ${r.rows.map(x => `<tr${x.kibo === kibo ? ' class="on"' : ''}><td><button type="button" class="link" data-dex="${esc(x.kibo)}">${sprite(x.kibo, 32)} ${esc(x.kibo)}</button>${x.variants.반짝 === undefined && !x.variants['별빛 반짝'] && !r.noShiny ? ' <span class="chip">부화 반짝 없음</span>' : ''}</td>${eggCells(x).map(c => `<td class="num">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    }
    out.innerHTML = parts.join('') || '<div class="card muted">알을 고르면 나오는 키보와 확률을, 목표 키보를 고르면 그 키보가 나오는 알을 확률순으로 보여 줍니다.</div>';
  },
});

// ---- 인자 사전 ----
const factorDict = api('factors');
const factorBy = new Map(factorDict.map(d => [d.name, d]));
const families = new Map(); // '추가|민첩' → 등급별 인자. 같은 인자도 등급이 다르면 함께 넣을 수 있다
for (const d of factorDict) { const k = `${d.type}|${d.name.split('·')[0]}`; families.set(k, [...(families.get(k) ?? []), d]); }
const gradeName = d => d.grade.replace(/\(.*$/, '');
const shortEffect = d => (d.effect ? d.effect.replace(/^키보 자신(?:의|이) /, '') : '효과 미확인');
const isGray = d => d.grade.startsWith('회색');
const kindOf = name => factorBy.get(name)?.type;
const TYPE_FILTERS = { 선천: d => d.type === '선천', 추가: d => d.type === '추가' && !isGray(d), 반짝: d => d.type === '반짝', 회색: isGray };
// 오르는 능력치(문구에 + 로 적힌 것)
const EFFECT_FILTERS = { HP: /HP \+/, 공격력: /공격력(?: 및 [^+,]+)? \+/, 방어력: /방어력 \+/, 치명타율: /(?<!초월 )치명타율(?: 및 [^+,]+)? \+/, '치명타 피해': /치명타 피해 \+/, '초월 강도': /초월 강도(?: 및 [^+,]+)? \+/, '초월 치명타율': /초월 치명타율 \+/, '초월 피해': /초월 피해 \+/,
  '아머 파괴': /아머 [^,]*\+/, '속성 피해': /속성 피해 \+/, '방어 관통': /방어 관통 \+/, '피해 감소': /받는 [^,+]*피해 -/, 에너지: /에너지[^,]*(?:\+|회복|획득)/, 쿨타임: /쿨타임/, 치료: /치료 [^,+]*\+|HP 회복/ };
// 분류 버튼 줄과 걸러낸 인자(등급은 하나만 골라 보여준다): 인자 사전·시뮬레이터 공통. st = { type, effect, q, grade: Map }
const pill = (key, t, on) => `<button type="button" data-${key}="${t}" aria-pressed="${on}"${t === '반짝' ? ' class="shiny"' : ''}>${t}</button>`;
const pillRows = (st, ds) => ({
  all: pill('type', '전체', !st.type && !st.effect),
  types: Object.keys(TYPE_FILTERS).map(t => pill('type', t, st.type === t)).join(''),
  effects: Object.keys(EFFECT_FILTERS).filter(t => t === st.effect || ds.some(d => EFFECT_FILTERS[t].test(d.effect ?? ''))).map(t => pill('effect', t, st.effect === t)).join(''),
});
// 분류 버튼을 눌렀으면 상태를 바꾸고 다시 초점을 줄 선택자를 돌려준다
function clickPill(st, b) {
  const { type: t, effect: f, grade: g } = b?.dataset ?? {};
  if (t) { if (t === '전체') st.type = st.effect = ''; else st.type = st.type === t ? '' : t; return `[data-type="${t}"]`; }
  if (f) { st.effect = st.effect === f ? '' : f; return `[data-effect="${f}"]`; }
  if (g) { st.grade.set(b.dataset.key, g); return `[data-grade="${CSS.escape(g)}"]`; }
  return null;
}
function pickFamilies(st, can) {
  const q = st.q.replace(/\s+/g, '');
  return [...families].map(([key, all]) => {
    const ds = all.filter(d => can(d) && (!st.type || TYPE_FILTERS[st.type](d)));
    return { key, ds, d: ds.find(x => x.name === st.grade.get(key)) ?? ds.at(-1) }; // 처음에는 가장 높은 등급
  }).filter(({ d }) => d && (!st.effect || EFFECT_FILTERS[st.effect].test(d.effect ?? '')) && (!q || (d.name + (d.effect ?? '')).replace(/\s+/g, '').includes(q)));
}
const gradePills = ({ key, ds, d }, has = () => false) => (ds.length > 1
  ? `<span class="fgrades">${ds.map(x => `<button type="button" data-key="${esc(key)}" data-grade="${esc(x.name)}" aria-pressed="${x === d}" style="--g:${GRADE_COLORS[x.grade]}">${gradeName(x)}${has(x.name) ? ' ✓' : ''}</button>`).join('')}</span>` : chip(d.grade));
// 누를 수 없는 표시(종류·속성): 등급 버튼과 구분되게 테두리만, 색은 저마다 다르게
const TAG_COLORS = { 선천: '#14a05a', 추가: '#0d8fa8', 불: '#ef5b5b', 물: '#4ea8ff', 나무: '#86c93a', 바람: '#ff9436', 땅: '#b97a56', 번개: '#7684ff', 얼음: '#4fcfc6', 빛: '#d8c02c', 어둠: '#8a5fd0' };
const tag = t => `<span class="chip plain" style="--g:${TAG_COLORS[t] ?? '#8e8e93'}">${esc(t)}</span>`;
const unsureInfo = d => (d.unsure ? info('중국 테스트 시기 값이라 다를 수 있습니다.') : '');
{
  const st = { type: '', effect: '', q: '', grade: new Map() }, root = $('#fdex'), form = $('form', root), list = $('.flist', root);
  const opened = new Set(); // 등급을 바꿔 다시 그려도 펼친 목록은 그대로
  const draw = () => {
    const kibo = meta.kibos.includes(form.kibo.value.trim()) ? form.kibo.value.trim() : null;
    const can = d => !kibo || d.kibos === null || d.kibos.includes(kibo);
    const rows = pillRows(st, factorDict.filter(can));
    for (const c of ['all', 'types', 'effects']) $('.' + c, root).innerHTML = rows[c];
    const fams = pickFamilies(st, can);
    list.innerHTML = fams.map(f => { const { key, d } = f; return `<div class="fcard" style="--g:${GRADE_COLORS[d.grade]}">
      <div class="ftop"><b>${esc(d.name.split('·')[0])}</b>${isGray(d) || d.type === '반짝' ? '' : tag(d.type)}${d.element && d.element !== '공통' ? tag(d.element) : ''}${gradePills(f)}</div>
      <div class="feff">${esc(shortEffect(d))}${unsureInfo(d)}</div>
      ${d.kibos === null ? '<div>모든 키보</div>' : `<details data-fam="${esc(key)}"${opened.has(key) ? ' open' : ''}><summary>키보 ${d.kibos.length}종</summary>${d.kibos.map(n => `<button type="button" class="link" data-kibo="${esc(n)}">${esc(n)}</button>`).join(' ')}</details>`}</div>`; }).join('')
      || '<p>조건에 맞는 인자가 없습니다.</p>';
  };
  form.addEventListener('submit', e => e.preventDefault());
  for (const t of ['input', 'change']) form.addEventListener(t, () => { st.q = form.q.value; draw(); });
  root.addEventListener('click', e => { const sel = clickPill(st, e.target.closest('button')); if (sel) { draw(); $(sel, root)?.focus(); } });
  root.addEventListener('toggle', e => { const k = e.target.dataset?.fam; if (k) opened[e.target.open ? 'add' : 'delete'](k); }, true);
  draw();
}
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
// 원맥 강화 20칸(manual/wonmaek.json): 키보마다 치명타형/초월형
const WM = meta.wonmaek.steps;
const wmType = kibo => (meta.wonmaek.overKibos.includes(kibo) ? 'over' : 'crit');
const addAll = list => list.reduce((t, o) => { for (const [k, x] of Object.entries(o)) t[k] = Math.round(((t[k] ?? 0) + x) * 100) / 100; return t; }, {});
const wmSum = (kibo, n) => addAll(WM.slice(0, n).map(w => w[wmType(kibo)]));
const wmText = b => Object.entries(b).map(([s, x]) => `${s} +${x.toLocaleString()}${s.endsWith('치명타율') ? '%' : ''}`).join(', ');
const FACTOR_SLOTS = ['선천', ...[1, 2, 3, 4, 5, 6, 7].map(n => `추가 ${n}`)];
{
  const f = $('#sim form');
  // 잠재력 옆에 배율 표시(넥슨 '능력치 기준' 시트). 치명타율만 배율이 아니라 더하는 값
  const MULT = [0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.65], CRIT = [0, 0.5, 1, 2, 4, 8, 12, 14, 18.2];
  // 육각형(인게임과 같은 순서: 위부터 시계 방향). 꼭짓점 쪽일수록 높은 등급
  f.querySelector('.grades').innerHTML = `<svg viewBox="-112 -112 224 224" aria-hidden="true"></svg>` + SIM_ORDER.map((s, k) => `<label class="hv hv${k}"><span>${s} <b class="val" data-stat="${s}"></b></span>
    <select name="grade-${s}">${POT.map((g, i) => `<option value="${g}"${g === 'C' ? ' selected' : ''}>${g} ${s === '치명타율' ? `+${CRIT[i]}%p` : `×${MULT[i]}`}</option>`).join('')}</select></label>`).join('');
  f.querySelector('.hidden-factors').innerHTML = FACTOR_SLOTS.map((_, i) => `<input type="hidden" name="factor${i}">`).join('');
  f.querySelector('.bonus').innerHTML = BONUS.map(([t, k, ss]) => ss.map(s => `<label>${t} ${s} <input name="${k}-${s}" type="number" min="0" placeholder="0"></label>`).join('')).join('<div class="break"></div>');
}

const simForm = $('#sim form'), palette = $('#sim .palette'), adv = $('#sim .adv');
let curKibo = null; // 지금 계산 중인 키보(검색칸은 누르면 비워지므로 따로 둔다)
let dirty = false;  // 이 키보를 고른 뒤 값을 바꿨는지 → 다른 키보로 넘어갈 때 최근 칸에 남긴다
let pushRecent = () => {};

// ---- 잠재력 육각형: 누르거나(터치) 끌어서(마우스) 등급 선택. 옆의 선택칸과 같은 값 ----
const hexPt = (k, level) => { const a = (k * 60 - 90) * Math.PI / 180, r = level / POT.length * 100; return [Math.cos(a) * r, Math.sin(a) * r]; };
const gradeSel = k => simForm.elements['grade-' + SIM_ORDER[k]];
function drawHex() {
  const poly = levels => levels.map((l, k) => hexPt(k, l).map(x => x.toFixed(1)).join(',')).join(' ');
  const now = SIM_ORDER.map((_, k) => POT.indexOf(gradeSel(k).value) + 1);
  $('#sim .grades svg').innerHTML = POT.map((_, i) => `<polygon class="ring" points="${poly(Array(6).fill(i + 1))}"/>`).join('')
    + SIM_ORDER.map((_, k) => `<line class="ring" x2="${hexPt(k, 9)[0]}" y2="${hexPt(k, 9)[1]}"/>` + POT.map((_, i) => `<circle class="dot" cx="${hexPt(k, i + 1)[0]}" cy="${hexPt(k, i + 1)[1]}" r="2"/>`).join('')).join('')
    + `<polygon class="area" points="${poly(now)}"/>` + now.map((l, k) => { const [x, y] = hexPt(k, l); return `<circle class="knob" cx="${x}" cy="${y}" r="9"/><text x="${x}" y="${y}">${POT[l - 1]}</text>`; }).join('');
}
{
  const svg = $('#sim .grades svg');
  let axis = null; // 끌기 시작한 축
  const at = (e, k) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    k ??= ((Math.round((Math.atan2(p.y, p.x) * 180 / Math.PI + 90) / 60) % 6) + 6) % 6;
    const [ux, uy] = hexPt(k, 9).map(x => x / 100), g = POT[Math.min(9, Math.max(1, Math.round((p.x * ux + p.y * uy) / 100 * 9))) - 1];
    const sel = gradeSel(k);
    if (sel.value !== g) { sel.value = g; drawHex(); sel.dispatchEvent(new Event('change', { bubbles: true })); }
    return k;
  };
  svg.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' || e.button) return; svg.setPointerCapture(e.pointerId); axis = at(e); });
  svg.addEventListener('pointermove', e => { if (axis !== null) at(e, axis); });
  for (const t of ['pointerup', 'pointercancel']) svg.addEventListener(t, () => { axis = null; });
  svg.addEventListener('click', e => { if (e.pointerType === 'touch') at(e); }); // 터치는 스크롤과 겹치지 않게 탭만
}

// ---- 인자 목록(오른쪽) → 인자 칸(왼쪽): 끌어 놓기, 누르기 둘 다 ----
const pick = { type: '', effect: '', q: '', grade: new Map(), sort: false };
const slotInput = i => simForm.elements['factor' + i];
const slotNames = () => FACTOR_SLOTS.map((_, i) => slotInput(i).value);
const simKibo = () => curKibo;
const canHave = d => d.kibos === null || d.kibos.includes(simKibo());
const say = t => { palette.querySelector('.say').textContent = t; };
// 바뀐 칸만 모아 쓰고 한 번만 다시 계산한다
function setSlots(changes) {
  say('');
  for (const [i, name] of Object.entries(changes)) slotInput(i).value = name;
  drawFactors();
  slotInput(0).dispatchEvent(new Event('change', { bubbles: true }));
}
function placeFactor(name, at) {
  const d = factorBy.get(name), now = slotNames();
  if (!d || !simKibo() || !canHave(d) || now.includes(name)) return;
  const next = putFactor(now, name, at, kindOf);
  if (!next) return say('이미 모든 칸이 차 있습니다.');
  setSlots({ ...next });
}
const removeFactor = name => { const i = slotNames().indexOf(name); if (i >= 0) setSlots({ [i]: '' }); };
// 지금 입력값으로 인자만 바꿔 계산
function simParams(factors) {
  const v = values(simForm), wm = wmSum(curKibo, Number(v.wonmaek) || 0);
  const add = s => BONUS.reduce((t, [, k]) => t + (Number(v[`${k}-${s}`]) || 0), 0) + (wm[s] ?? 0);
  const extra = ['공격력', '방어력', 'HP', '초월 강도', '강인성 파괴치'].map(add).concat(Math.round((wm.치명타율 ?? 0) * 100)).join(','); // lib/simulator.js EXTRA_STATS 순서
  return { kibo: curKibo, level: v.level, grades: meta.detail.stats.slice(0, 6).map(s => v['grade-' + s]).join(','), factors: factors.filter(Boolean).join('|'), extra };
}
const simCall = factors => api('simulate', simParams(factors));
const simSkillLv = () => 1 + WM.slice(0, Number(simForm.elements.wonmaek.value) || 0).reduce((t, w) => t + w.skill, 0); // 원맥 강화로 오른 스킬 레벨
// ---- 고급 기능(기본 꺼짐): 적 방어율, 인자별 피해 증가, 효율순 ----
let advanced = localStorage.getItem('advanced') === '1';
// 적(이름·레벨)을 고르면 키보 레벨로 방어율을 계산하고, 방어율을 직접 넣으면(enemy = null) 그 값을 쓴다. 100%면 피해가 0이라 비교할 수 없으므로 99까지
const ENEMY_MAX = 110;
let enemy = { ...meta.enemies.list[0] };
const field = n => adv.querySelector(`[name=${n}]`);
const okLevel = x => Number.isInteger(x) && x >= 1 && x <= ENEMY_MAX;
const rateFor = e => defenseRateOf(enemyDefense(meta.enemies.monsters[e.monster].coef, e.level), Math.min(100, Math.max(1, Number(simForm.elements.level.value) || 1)));
const okRate = x => x.value !== '' && Number(x.value) >= 0 && Number(x.value) <= 99;
const baseRate = () => (enemy ? rateFor(enemy) : okRate(field('defense')) ? Number(field('defense').value) / 100 : rateFor(meta.enemies.list[0]));
// 방어력 감소(여러 개는 합산, 최대 100%)는 방어력에 곱해진다 → 방어율로는 R(1-c) / (1-Rc)
const cutTotal = () => Math.min(1, [...adv.querySelectorAll('[name=cut]')].reduce((t, x) => t + Math.max(0, Number(x.value) || 0), 0) / 100);
const defenseRate = () => { const R = baseRate(), c = cutTotal(); return R * (1 - c) / (1 - R * c); };
// 목록에는 나오는 곳을 괄호로 붙인다: '라자킹 (보스 1.15) (필드, 던전)'
const enemyLabel = n => `${n} (${meta.enemies.monsters[n].at})`;
const enemyByLabel = Object.fromEntries(Object.keys(meta.enemies.monsters).flatMap(n => [[n, n], [enemyLabel(n), n]]));
$('#enemy-list').innerHTML = Object.keys(meta.enemies.monsters).map(n => `<option value="${esc(enemyLabel(n))}">`).join('');
// 고급 기능의 피해 지수(일반·초월)
function damageOf(r) {
  const skills = meta.skills[DEX[curKibo]]?.skills ?? [];
  return damageIndex(r, { element: meta.skills[DEX[curKibo]].element, defense: defenseRate(), passive: alwaysOn(skills), overCrit: wmSum(curKibo, Number(simForm.elements.wonmaek.value) || 0)['초월 치명타율'] ?? 0, over: overElement(skills) });
}
// 지금 조합에 그 인자를 더했을 때(칸이 없거나 이미 있으면 null): 버프 증가(%p)와, 고급 기능이면 피해 증가. 같은 상태에서는 한 번만 계산한다
let gainKey = '', gainCache = new Map();
function factorGain(name) {
  const now = slotNames(), key = JSON.stringify([curKibo, advanced && defenseRate(), [...new FormData(simForm)]]);
  const skills = meta.skills[DEX[curKibo]]?.skills ?? [], lv = simSkillLv();
  const measure = factors => {
    const r = simCall(factors);
    if (r.error) return null;
    const by = Object.fromEntries(r.stats.map(s => [s.stat, s])), scales = skills.flatMap(s => s.scales ?? []);
    return { buff: scales.length ? scaleNow(scales[0], lv, by).value : null,
      dmg: advanced && damageOf(r) };
  };
  if (key !== gainKey) { gainKey = key; gainCache = new Map([['', measure(now)]]); }
  if (!gainCache.has(name)) {
    // 이미 넣은 인자는 빼 보고 그 몫을 잰다(효율순에서 제자리를 지키게, 카드에는 표시하지 않음)
    const used = now.includes(name), next = used ? now.map(x => (x === name ? '' : x)) : putFactor(now, name, undefined, kindOf);
    const cur = gainCache.get(''), alt = next && measure(next), [a, b] = used ? [alt, cur] : [cur, alt];
    gainCache.set(name, a && b ? { used, buff: a.buff === null ? 0 : b.buff - a.buff, normal: a.dmg ? b.dmg.normal / a.dmg.normal - 1 : null, over: a.dmg?.over ? b.dmg.over / a.dmg.over - 1 : null } : null);
  }
  return gainCache.get(name);
}
function gainText(g) {
  if (!g || g.used) return '';
  const one = (label, x, unit, min) => (x !== null && Math.abs(x) >= min ? `<span class="gain${x < 0 ? ' down' : ''}">${label} ${x > 0 ? '+' : ''}${x.toFixed(1)}${unit}</span>` : '');
  return [one('버프', g.buff, '%p', 0.05), one('피해', g.normal === null ? null : g.normal * 100, '%', 0.05), one('초월 피해', g.over === null ? null : g.over * 100, '%', 0.05)].filter(Boolean).join(' ');
}
function drawAdvanced() {
  palette.querySelector('[name=advanced]').checked = advanced;
  adv.hidden = !advanced;
  if (!advanced) return;
  // 입력 중인 칸은 건드리지 않는다
  const put = (n, v) => { const x = field(n); if (x !== document.activeElement) x.value = v; };
  if (enemy) put('defense', (baseRate() * 100).toFixed(1));
  const cr = adv.querySelector('.cut-rate');
  cr.hidden = !cutTotal();
  cr.textContent = `방어력 감소 ${+(cutTotal() * 100).toFixed(1)}% 적용 → 방어율 ${(defenseRate() * 100).toFixed(1)}%`;
  put('enemy', enemy ? enemyLabel(enemy.monster) : '');
  put('enemyLevel', enemy?.level ?? '');
  adv.querySelector('.presets').innerHTML = `<span class="muted">${esc(meta.enemies.stage)}</span>` + meta.enemies.list.map((e, i) => `<button type="button" data-def="${i}" aria-pressed="${e.monster === enemy?.monster && e.level === enemy?.level}">${esc(e.name)} ${e.level}</button>`).join('');
}
function drawFactors() {
  drawAdvanced(); // 키보 레벨이 바뀌면 방어율도 바뀐다
  const now = slotNames(), kibo = simKibo();
  $('#sim .slots').innerHTML = FACTOR_SLOTS.map((t, i) => {
    const d = factorBy.get(now[i]);
    return d ? `<div class="fslot full" role="button" tabindex="0" data-i="${i}" draggable="true" aria-label="${esc(d.name)} 빼기" style="--g:${GRADE_COLORS[d.grade]}"><span class="muted">${t}</span>
        <b>${esc(d.name)}</b><span class="feff">${esc(shortEffect(d))}</span></div>`
      : `<button type="button" class="fslot" data-i="${i}" aria-label="${t} 칸 비어 있음, 인자 목록으로 가기"><span class="muted">${t}</span></button>`;
  }).join('');
  const rows = pillRows(pick, kibo ? factorDict.filter(canHave) : factorDict); // 이 키보에 해당 인자가 없는 분류는 감춘다
  palette.querySelector('.all').innerHTML = rows.all + (advanced ? `<button type="button" data-sort="1" aria-pressed="${!!pick.sort}">효율순</button>` : '');
  palette.querySelector('.types').innerHTML = rows.types;
  palette.querySelector('.effects').innerHTML = rows.effects;
  const list = palette.querySelector('.flist');
  if (!kibo) { list.innerHTML = '<p class="muted">키보를 먼저 고르면 그 키보가 가질 수 있는 인자가 나옵니다.</p>'; return; }
  const fams = pickFamilies(pick, canHave).map(f => ({ ...f, gain: factorGain(f.d.name) }));
  if (advanced && pick.sort) fams.sort((a, b) => (b.gain?.normal ?? -9) - (a.gain?.normal ?? -9));
  const cards = fams.map(f => {
    const { d, gain } = f, used = now.includes(d.name);
    return `<div class="fcard${used ? ' used' : ''}" draggable="${!used}" data-f="${esc(d.name)}" style="--g:${GRADE_COLORS[d.grade]}">
      <div class="ftop"><b>${esc(d.name.split('·')[0])}</b>${d.type === '선천' ? tag('선천') : ''}${gradePills(f, n => now.includes(n))}
        <button type="button" class="fadd" data-add="${esc(d.name)}" aria-label="${esc(d.name)} ${used ? '빼기' : '넣기'}">${used ? '✓' : '+'}</button></div>
      <div class="feff">${esc(shortEffect(d))}${unsureInfo(d)}</div>${gainText(gain)}</div>`;
  }).join('');
  // 다시 그려도 키보드 초점을 잃지 않게
  const a = document.activeElement, had = list.contains(a) ? a.dataset : null;
  const sel = had?.grade ? `[data-grade="${CSS.escape(had.grade)}"]` : had?.add ? `[data-add="${CSS.escape(had.add)}"]` : '';
  list.innerHTML = cards || '<p class="muted">조건에 맞는 인자가 없습니다.</p>';
  if (sel) list.querySelector(sel)?.focus();
}
for (const el of [palette, adv]) el.addEventListener('input', e => {
  const t = e.target;
  if (t.type === 'search') { pick.q = t.value; palette.scrollTop = 0; }
  if (t.name === 'defense') enemy = null;
  if (t.name === 'enemy' && Object.hasOwn(enemyByLabel, t.value.trim())) enemy = { level: okLevel(Number(field('enemyLevel').value)) ? Number(field('enemyLevel').value) : meta.enemies.list[0].level, monster: enemyByLabel[t.value.trim()] };
  if (t.name === 'enemyLevel' && okLevel(Number(t.value))) enemy = { ...(enemy ?? meta.enemies.list[0]), level: Number(t.value) };
  if (t.name === 'advanced') { advanced = t.checked; try { localStorage.setItem('advanced', advanced ? '1' : '0'); } catch { /* 저장 못 해도 이번에는 켜진다 */ } }
  drawFactors();
  if (t.type !== 'search') rerunSim(); // 결과의 최종 피해 카드
});
// 비우거나 잘못 넣고 나가면 기본 적으로 되돌린다
for (const el of [palette, adv]) el.addEventListener('change', e => {
  const t = e.target;
  if (t.name === 'defense' && !okRate(t)) enemy = { ...meta.enemies.list[0] };
  if (t.name === 'enemy') t.value = enemy ? enemyLabel(enemy.monster) : '';
  if (t.name === 'enemyLevel' && Number(t.value) !== enemy?.level) t.value = enemy?.level ?? '';
  if (['defense', 'enemy', 'enemyLevel'].includes(t.name)) { drawFactors(); rerunSim(); }
});
for (const el of [palette, adv]) el.addEventListener('click', e => {
  const b = e.target.closest('button'), card = e.target.closest('.fcard');
  if (e.target.closest('.info')) return;
  if (b?.classList.contains('add-cut')) {
    const all = adv.querySelectorAll('[name=cut]');
    if (all.length < 6) { const x = all[0].cloneNode(); x.value = ''; x.setAttribute('aria-label', `방어력 감소 ${all.length + 1}`); b.before(x); x.focus(); }
    return;
  }
  if (b?.dataset.def) { enemy = { ...meta.enemies.list[b.dataset.def] }; drawFactors(); rerunSim(); adv.querySelector(`[data-def="${b.dataset.def}"]`).focus(); return; }
  if (b?.dataset.sort) { pick.sort = !pick.sort; drawFactors(); palette.querySelector('[data-sort]').focus(); return; }
  const sel = clickPill(pick, b);
  if (sel) { drawFactors(); palette.querySelector(sel)?.focus(); }
  else if (card) (card.classList.contains('used') ? removeFactor : placeFactor)(card.dataset.f);
});
// 채워진 칸은 어디를 눌러도 빠지고, 빈 칸은 목록으로 간다(좁은 화면에서는 목록이 아래에 있다)
const onSlot = el => { if (el?.classList.contains('full')) setSlots({ [el.dataset.i]: '' }); else if (el) palette.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
$('#sim .slots').addEventListener('click', e => onSlot(e.target.closest('.fslot')));
$('#sim .slots').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.fslot.full')) { e.preventDefault(); onSlot(e.target); } });
{
  const sim = $('#sim .sim'), main = $('#sim .sim-main');
  let drag = null; // { name, from: 칸 번호(목록에서 끌면 null) }
  const clear = () => sim.querySelectorAll('.over').forEach(x => x.classList.remove('over'));
  const target = e => {
    const el = e.target.nodeType === 1 ? e.target : e.target.parentElement; // 파이어폭스는 글자 노드를 준다
    return main.contains(el) ? el.closest('.fslot') ?? $('#sim .slots') : drag.from !== null ? el.closest('.palette') : null;
  };
  sim.addEventListener('dragstart', e => {
    const el = e.target.closest?.('.fcard, .fslot.full');
    if (!el) return;
    const from = el.classList.contains('fslot') ? Number(el.dataset.i) : null;
    drag = { name: from === null ? el.dataset.f : slotNames()[from], from };
    e.dataTransfer.setData('text/plain', drag.name);
  });
  for (const type of ['dragenter', 'dragover']) sim.addEventListener(type, e => { const t = drag && target(e); clear(); if (t) { e.preventDefault(); t.classList.add('over'); } });
  sim.addEventListener('drop', e => {
    const t = drag && target(e);
    if (!t) return;
    e.preventDefault();
    const { name, from } = drag;
    drag = null; clear(); // 다시 그리면 끌던 요소가 사라져 dragend가 안 올 수 있다
    const i = t.dataset.i === undefined ? undefined : Number(t.dataset.i);
    if (from === null) placeFactor(name, i);
    else if (t === palette) setSlots({ [from]: '' });
    else { const next = swapFactor(slotNames(), from, i ?? 0, kindOf); if (next) setSlots({ ...next }); } // 칸끼리 자리 바꾸기
  });
  sim.addEventListener('dragend', () => { drag = null; clear(); });
}

// ---- 원맥 강화 바: 누른 칸까지 적용, 마지막 칸을 다시 누르면 해제 ----
function drawWonmaek() {
  const n = Number(simForm.elements.wonmaek.value) || 0, kibo = simKibo(), type = wmType(kibo);
  $('#wm-toggle').textContent = `원맥 강화: ${n ? `${WM[n - 1].step}까지` : '안 함'}`;
  const stages = Map.groupBy ? [...Map.groupBy(WM.map((w, i) => ({ ...w, i: i + 1 })), w => w.step[0])] : [...new Set(WM.map(w => w.step[0]))].map(g => [g, WM.map((w, i) => ({ ...w, i: i + 1 })).filter(w => w.step[0] === g)]);
  const what = w => [wmText(w[type]), w.skill ? `스킬 레벨 +${w.skill}` : ''].filter(Boolean).join(', ');
  const focus = document.activeElement?.dataset?.wm;
  $('#wm .bar').innerHTML = stages.map(([g, ws]) => `<div class="stage" style="flex:${ws.length}"><span class="muted">${g}단계</span><div class="cells">${ws.map(w => `<button type="button" data-wm="${w.i}" class="${w.i <= n ? 'on' : ''}" aria-pressed="${w.i <= n}" aria-label="${w.step} ${esc(what(w))}" data-tip="${w.step}\n${esc(what(w))}">${w.skill ? '★' : w.step.slice(2)}</button>`).join('')}</div></div>`).join('');
  if (focus) $(`#wm [data-wm="${focus}"]`)?.focus();
  const done = WM.slice(0, n), skill = done.reduce((t, w) => t + w.skill, 0), lv = Math.max(0, ...done.map(w => w.level));
  const cost = Object.entries(addAll(done.map(w => w.cost))).map(([k, x]) => `${k} ${x.toLocaleString()}`).join(' · ');
  $('#wm .sum').innerHTML = !kibo ? '키보를 먼저 골라 주세요.' : !n ? ''
    : `<b>누적 효과</b> ${esc([wmText(wmSum(kibo, n)), skill ? `스킬 레벨 +${skill}` : ''].filter(Boolean).join(', '))}
      <br><b>필요 플레이어 레벨</b> ${lv || '없음'}${meta.wonmaek.costVaries.includes(kibo) ? '' : `<br><b>누적 재료</b> ${esc(cost)}`}`;
}
$('#wm-toggle').addEventListener('click', e => { const w = $('#wm'); w.hidden = !w.hidden; e.currentTarget.setAttribute('aria-expanded', !w.hidden); });
$('#wm .bar').addEventListener('click', e => {
  const b = e.target.closest('[data-wm]'), el = simForm.elements.wonmaek;
  if (!b) return;
  el.value = el.value === b.dataset.wm ? 0 : b.dataset.wm;
  drawWonmaek();
  el.dispatchEvent(new Event('change', { bubbles: true }));
});

let typing = false;
simForm.elements.kibo.addEventListener('input', e => { typing = !!e.inputType && e.inputType !== 'insertReplacementText'; });
simForm.elements.kibo.addEventListener('change', () => { typing = false; });
for (const t of ['change', 'input']) simForm.addEventListener(t, e => { if (e.target.name !== 'kibo') dirty = true; });
const snapshot = () => ({ ...Object.fromEntries(new FormData(simForm)), kibo: curKibo });
// 다른 키보로: 손댄 키보는 최근 칸에 남기고, 인자 칸과 목록 분류를 처음으로 되돌린다
function switchKibo(name) {
  if (curKibo && dirty) pushRecent(snapshot());
  curKibo = name; dirty = false;
  FACTOR_SLOTS.forEach((_, i) => { slotInput(i).value = ''; });
  Object.assign(pick, { type: '', effect: '', q: '', grade: new Map() });
  palette.querySelector('[type=search]').value = '';
  palette.scrollTop = 0;
  say('');
  // 선천 인자 후보가 하나뿐인 키보는 처음부터 넣어 둔다
  const innate = factorDict.filter(d => d.type === '선천' && canHave(d));
  if (innate.length === 1) slotInput(0).value = innate[0].name;
  $('#sim .portrait').innerHTML = portrait(name, api('kibo', { name }).elements);
}
const rerunSim = setup('sim', {
  sync(f, changed) {
    if (changed && changed !== 'kibo') return;
    const q = f.kibo.value.trim();
    // 입력 중일 때는 더 긴 이름(쿠쿠 → 쿠쿠르케)이 없을 때만 바로 넘어간다. 목록에서 고르거나 Enter·칸 밖을 누르면 확정
    const waiting = typing && meta.kibos.some(n => n !== q && n.startsWith(q));
    if (meta.kibos.includes(q) && q !== curKibo && !waiting) switchKibo(q);
    drawHex(); drawFactors(); drawWonmaek();
  },
  async run(v, out) {
    drawHex(); drawFactors(); drawWonmaek();
    if (!curKibo) return kiboHint(out);
    const wm = wmSum(curKibo, Number(v.wonmaek) || 0), r = simCall(slotNames());
    if (r.error) { out.innerHTML = `<div class="card error">${esc(r.error)}</div>`; return; }
    const by = Object.fromEntries(r.stats.map(s => [s.stat, s]));
    const fmt = s => (s.percent ? (s.value / 100).toFixed(2) + '%' : s.value.toLocaleString());
    const bonusText = s => [s.ratio ? `${s.ratio > 0 ? '+' : ''}${s.ratio / 100}%` : '', s.flat ? `${s.flat > 0 ? '+' : ''}${s.percent ? s.flat / 100 + '%p' : s.flat + 'pt'}` : ''].filter(Boolean).join(', ');
    const order = [...SIM_ORDER, ...meta.detail.stats.slice(6)];
    simForm.querySelectorAll('.val').forEach(el => { const s = by[el.dataset.stat]; el.textContent = fmt({ ...s, value: s.final ?? s.value }); });
    const anyDex = r.stats.some(s => s.extra), others = r.others;
    // 원맥의 초월 치명타율은 능력치 표에 없어 능력치 외 효과에 더한다
    if (wm['초월 치명타율']) { const e = others.find(o => o.name === '초월 치명타율'); if (e) e.value = Math.round((e.value + wm['초월 치명타율']) * 100) / 100; else others.push({ name: '초월 치명타율', unit: '%', value: wm['초월 치명타율'] }); }
    const conditional = r.effects.filter(e => e.effect && (e.applied === null || e.conditional)).map(e => ({ name: e.name, effect: e.conditional ?? e.effect }));
    const skillLv = simSkillLv();
    // 고급 기능: 인자가 하나도 없을 때와 비교한 피해 배율
    const dmg = advanced && damageOf(r), bare = dmg && simCall([]), base = bare && !bare.error && damageOf(bare);
    const ratio = (a, b) => (a && b ? `×${(a / b).toFixed(2)}` : null);
    const dmgCard = base ? `<div class="card"><h2>최종 피해${info('인자가 하나도 없을 때와 비교한 피해 배율입니다. 공격력·치명타·속성 피해·방어 관통·지금 고른 적의 방어율처럼 늘 적용되는 것만 계산하고, 조건부 효과·파티 버프·스킬 배율은 빠집니다. 초월 피해는 초월 피해를 주는 키보만 나옵니다.')}</h2>
      <div class="hero">${ratio(dmg.normal, base.normal)}</div><div>인자가 없을 때 대비${dmg.over ? ` · 초월 피해 <b>${ratio(dmg.over, base.over)}</b>` : ''}</div></div>` : '';
    out.innerHTML = `${dmgCard}<div class="card"><h2>${esc(r.kibo)} · Lv.${r.level} 보관 상태 능력치</h2>
      <table><thead><tr><th>능력치</th><th>레벨 기본값</th><th>종족값</th><th>잠재력</th><th>수치</th><th>인자 보정</th>${anyDex ? '<th>보너스</th><th>최종</th>' : ''}</tr></thead><tbody>
      ${order.map(n => by[n]).map(s => `<tr><td>${s.stat}</td><td class="num">${s.levelBase?.toLocaleString() ?? ''}</td>
        <td class="num">${s.species === undefined ? '' : s.percent ? (s.species / 100).toFixed(2) + '%' : '×' + +(s.species / 10000).toFixed(4)}</td>
        <td class="num">${s.grade ? `${s.grade} ${s.percent ? '+' + (s.talent / 100).toFixed(2) + '%p' : '×' + s.talent}` : ''}</td><td class="num"><b>${fmt(s)}</b></td><td class="num">${bonusText(s) || '<span class="muted">-</span>'}</td>
        ${anyDex ? (s.extra ? `<td class="num">+${s.percent ? s.extra / 100 + '%p' : s.extra + 'pt'}</td><td class="num"><b>${fmt({ ...s, value: s.final })}</b></td>` : '<td class="num muted">-</td><td class="num">' + fmt(s) + '</td>') : ''}</tr>`).join('')}</tbody></table>
</div>
      ${others.length || conditional.length ? `<div class="card"><h2>능력치 외 효과${others.length ? info('항상 적용되는 효과를 같은 이름끼리 더한 값입니다.') : ''}</h2>
        ${others.length ? `<table><tbody>${others.map(o => `<tr><td>${esc(o.name)}</td><td class="num"><b>${o.value > 0 ? '+' : ''}${o.value}${o.unit}</b></td></tr>`).join('')}</tbody></table>` : ''}
        ${conditional.length ? `<h2 style="margin-top:14px">조건부·아군 효과</h2><table><tbody>${conditional.map(e => `<tr><td>${esc(e.name)}</td><td class="wrap">${esc(e.effect)}</td></tr>`).join('')}</tbody></table>` : ''}</div>` : ''}
      ${r.effects.length ? `<div class="card"><h2>인자 효과 반영</h2><table><thead><tr><th>인자</th><th>등급</th><th>효과</th><th>보관 수치 반영</th></tr></thead><tbody>
      ${r.effects.map(e => `<tr><td>${esc(e.name)}</td><td>${chip(e.grade)}</td><td class="wrap">${e.effect ? esc(e.effect) : '<span class="muted">효과 미확인</span>'}</td>
        <td>${!e.effect ? '<span class="muted">알 수 없음</span>' : e.applied === null ? '<span class="muted">조건부·아군 효과 — 미반영</span>' : [Object.keys(e.applied).length ? '반영' : '', e.excluded.length ? `<span class="muted">넥슨 표 기준 미반영: ${e.excluded.join(', ')}</span>` : '', !Object.keys(e.applied).length && !e.excluded.length ? '<span class="muted">능력치 외 효과</span>' : ''].filter(Boolean).join('<br>')}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${buffCard(curKibo, skillLv, by)}${skillCard(curKibo, skillLv)}`;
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
      ? chart(r.split.none)
      : chart(r.dist);
    out.innerHTML = hit + `<div class="card"><h2>${esc(v.kibo)} · ${esc(v.stat)} 수치별 확률${info(`획득 직후 보관 상태 기준 · 차트는 양 끝의 드문 0.1%를 뺀 범위${split ? ` · '+100pt' 같은 고정 보정 인자가 붙은 개체(${pct(mass(r.split.flat))})는 차트에서 빼고 표에만 넣음` : ''}`)}</h2>
      <div>전체 범위 ${fmt(lo)} ~ ${fmt(hi)}</div>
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
    out.innerHTML = `<div class="card"><h2>${esc(v.kibo)} 평가 등급 확률${r.goldFactor ? info('지정된 금색 선천 인자 1종을 적용했습니다.') : ''}</h2>
      ${hbars(r.grades.map(g => ({ label: `<b>${g.grade}</b> <span class="muted">${g.min.toLocaleString()}${g.max ? '~' + g.max.toLocaleString() : ' 이상'}</span>`, value: g.probability, tip: `${g.grade} (${g.min.toLocaleString()}${g.max ? ' 이상 ~ ' + g.max.toLocaleString() + ' 미만' : ' 이상'})\n${pct(g.probability)}` })))}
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
      ${off ? `<div class="card"><h2>추가 인자 개수</h2>
        ${hbars(Object.entries(off.extraCount).filter(([k, p]) => !k.startsWith('5') && (p || !k.startsWith('4'))).map(([k, p]) => ({ label: esc(k), value: p, tip: `${k}: ${pct(p)}` })))}</div>` : `<div class="card"><h2>추가 인자 개수</h2><p class="muted">넥슨 공식 표에 이 조건이 없어 추가 인자 개수 확률을 표시할 수 없습니다.</p></div>`}
    </div>
    <div class="card"><h2>추가 인자 — ${v.shiny ? esc(v.slot) : '슬롯 1개'}의 인자별 확률${info(`등급 확률은 넥슨 공식값, 인자별 확률은 같은 등급 후보끼리 균등 분배한 값입니다.${v.shiny && v.slot === '반짝 확정 슬롯' ? '' : ' 첫 추첨 1회 기준이며, 이미 가진 인자는 실제 추첨에서 제외됩니다.'}`)}</h2>
      <table><thead><tr><th>인자</th><th>등급</th><th>효과</th><th>확률</th></tr></thead><tbody>
      ${extra.map(x => `<tr><td>${esc(x.name)}</td><td>${chip(x.grade)}</td><td>${x.effect ? esc(x.effect) : '<span class="muted">효과 미확인</span>'}</td><td class="num">${pct(x.probability)}</td></tr>`).join('')}</tbody></table></div>`;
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
    const formula = `기본 속도 ${k.base}${k.fixed ? ' (속도 고정 개체)' : ' × 보정 0.92~1.10배'}${bonus ? ` × ${(100 + bonus) / 100}배(${applied}, 합연산 가정)` : ''} · 소수점 버림`;
    const skill = k.skill ? `<h2 style="margin-top:18px">탈것 스킬 · ${esc(k.skill.skill)} <span class="chip">중국 버전 번역</span>${info(`스킬 이름은 중국어 원문이며, 한국 서버에서는 이름·설명·수치가 다를 수 있습니다.${k.skill.pct ? ` '탈것 스킬'을 켜면 최대 효과 +${k.skill.pct}%를 계산에 넣습니다.` : ''}`)}</h2><p>${esc(k.skill.desc)}</p>` : '';
    const range = k.fixed ? `${k.displayed}` : `${k.bands[0].speed[0]} ~ ${k.bands.at(-1).speed[1]}`;
    const top = `<div class="card"><h2>${esc(k.name)} · ${esc(k.mode)} 속도 범위${info([formula, k.note].filter(Boolean).join('\n'))}</h2><div class="hero">${range}</div>${skill}</div>`;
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
// 좁은 화면: 왼쪽에서 나오는 메뉴
{
  const nav = $('nav'), btn = $('#menu');
  const set = open => { nav.classList.toggle('open', open); btn.setAttribute('aria-expanded', open); };
  btn.addEventListener('click', e => { e.stopPropagation(); set(!nav.classList.contains('open')); });
  document.addEventListener('click', e => { if (nav.classList.contains('open') && (!nav.contains(e.target) || e.target.closest('[role=tab]'))) set(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { set(false); btn.focus(); } });
}

// ---- 순위(탈것 속도·하우징 작업 점수): 이름을 누르면 같은 탭 위쪽 폼에 넣어 자세히 보여준다 ----
function rankTable(card, head, rows, tabId) {
  card.querySelector('.scroll').innerHTML = `<table><thead><tr><th>순위</th>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(([kibo, route, ...cells], i) => `<tr><td class="num">${i + 1}</td><td>${sprite(kibo, 28)} <button type="button" class="link" data-pick="${esc(kibo)}" data-route="${esc(route ?? '')}">${esc(kibo)}</button></td>${cells.map(c => `<td class="num">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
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
  const SAVED = 'savedKibos', RECENT = 'recentKibos', RECENT_MAX = 10;
  const box = $('#saved'), list = box.querySelector('.list'), tabBtn = box.querySelector('.tab'), f = simForm;
  const load = key => { try { return JSON.parse(localStorage.getItem(key)) ?? []; } catch { return []; } };
  const store = (key, items) => { try { localStorage.setItem(key, JSON.stringify(items)); return true; } catch { return false; } };
  const grades = v => SIM_ORDER.map(s => v['grade-' + s]).join('·');
  const draw = () => {
    const saved = load(SAVED), recent = load(RECENT);
    box.hidden = !saved.length && !recent.length;
    box.querySelector('.count').textContent = saved.length;
    const part = (title, key, items) => (items.length ? `<h3>${title}</h3><ul>${items.map((it, i) => `<li><button type="button" class="pick" data-key="${key}" data-i="${i}">${sprite(it.v.kibo, 28)} <b>${esc(it.v.kibo)}</b> <span class="muted">Lv.${esc(it.v.level)} · ${esc(grades(it.v))}</span></button>
      <button type="button" class="del" data-key="${key}" data-i="${i}" aria-label="${esc(it.v.kibo)} 삭제">×</button></li>`).join('')}</ul>` : '');
    list.innerHTML = part('저장', SAVED, saved) + part('최근', RECENT, recent);
  };
  pushRecent = v => { store(RECENT, [{ v, at: Date.now() }, ...load(RECENT)].slice(0, RECENT_MAX)); draw(); };
  $('#sim-save').addEventListener('click', () => {
    if (!curKibo) return kiboHint($('#sim .out'));
    if (!store(SAVED, [{ v: snapshot(), at: Date.now() }, ...load(SAVED)])) return say('저장 공간이 부족합니다.');
    dirty = false; // 이미 저장했으니 최근 칸에 또 남기지 않는다
    draw();
    box.classList.add('open'); tabBtn.setAttribute('aria-expanded', 'true');
  });
  tabBtn.addEventListener('click', () => tabBtn.setAttribute('aria-expanded', box.classList.toggle('open')));
  list.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const items = load(b.dataset.key), it = items[b.dataset.i];
    if (b.classList.contains('del')) { items.splice(b.dataset.i, 1); store(b.dataset.key, items); return draw(); }
    history.replaceState(null, '', '#sim'); openTab('sim');
    switchKibo(it.v.kibo);
    for (const [k, x] of Object.entries(it.v)) if (f.elements[k]) f.elements[k].value = x;
    tidyFactors(slotNames(), kindOf).forEach((x, i) => { slotInput(i).value = x; });
    f.level.dispatchEvent(new Event('change', { bubbles: true }));
    dirty = false;
    drawHex(); drawFactors(); drawWonmaek();
  });
  draw();
}
