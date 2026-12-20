'use strict';
/* =========================================================
   Grada · registro de partidos vistos (PWA)
   ========================================================= */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- Utilidades ---------- */
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const nf = new Intl.NumberFormat('es-ES');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const teamKey = (name) => { const n = norm(name); return TEAM_ALIASES[n] || n; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return isoOf(d); };
const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtDate = (iso) => { const d = parseISO(iso); return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`; };
const fmtLong = (iso) => { const d = parseISO(iso); return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`; };
const plural = (n, one, many) => `${nf.format(n)} ${n === 1 ? one : many}`;
const yearOf = (m) => +m.date.slice(0, 4);
const CURRENT_YEAR = new Date().getFullYear();

/* ---------- Almacenamiento (IndexedDB + copia en localStorage) ---------- */
const Store = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('mis-partidos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const get = async (k) => {
    const db = await open();
    return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  };
  const set = async (k, v) => {
    const db = await open();
    return new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
  };
  return { get, set };
})();

let state = { matches: [], teams: {}, settings: { favorite: '', lastBackup: null } };

async function loadState() {
  let data = null;
  try { data = await Store.get('state'); } catch (e) { console.warn('IndexedDB no disponible', e); }
  if (!data) { try { data = JSON.parse(localStorage.getItem('mis-partidos-state') || 'null'); } catch (e) { /* nada */ } }
  if (data && Array.isArray(data.matches)) {
    state = { matches: data.matches, teams: data.teams || {}, settings: Object.assign({ favorite: '', lastBackup: null }, data.settings) };
  }
}
function save() {
  const snapshot = JSON.parse(JSON.stringify(state));
  Store.set('state', snapshot).catch((e) => console.warn(e));
  try { localStorage.setItem('mis-partidos-state', JSON.stringify(snapshot)); } catch (e) { /* lleno: IndexedDB es la principal */ }
}

/* ---------- Equipos y escudos ---------- */
const STOP = new Set(['real', 'rc', 'rcd', 'cf', 'fc', 'cd', 'sd', 'ud', 'ad', 'scd', 'sad', 'club', 'de', 'del', 'la', 'el', 'ca', 'sc', 'afc', 'ac', 'as', 'b', 'c']);
function abbrFrom(name) {
  const words = norm(name).split(' ').filter(Boolean);
  const main = words.filter((w) => !STOP.has(w));
  return ((main[0] || words[0] || '?').slice(0, 3)).toUpperCase();
}
function hashHue(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; }
function hslToHex(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))).toString(16).padStart(2, '0');
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
}
function lum(hex) {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
function teamInfo(name) {
  const key = teamKey(name);
  let preset = TEAM_PRESETS[key];
  let abbr;
  if (!preset && / b$/.test(key) && TEAM_PRESETS[key.slice(0, -2)]) {
    preset = TEAM_PRESETS[key.slice(0, -2)];
    abbr = preset[3].slice(0, 2) + 'B';
  }
  const hue = hashHue(key);
  const base = preset
    ? { c1: preset[1], c2: preset[2], abbr: abbr || preset[3], emoji: preset[4] || '' }
    : { c1: hslToHex(hue, 62, 42), c2: hslToHex((hue + 40) % 360, 70, 22), abbr: abbrFrom(name), emoji: '' };
  return Object.assign({ key }, base, state.teams[key] || {});
}
const SHIELD = 'M20 2L36 6Q38 6.6 38 9V22C38 33 30 40.5 20 44C10 40.5 2 33 2 22V9Q2 6.6 4 6Z';
const HALF = 'M20 2L36 6Q38 6.6 38 9V22C38 33 30 40.5 20 44Z';
/* Escudo del equipo: imagen real si la tiene (TheSportsDB o subida por ti); si no, o si no carga, el generado */
function crest(name, cls = '') {
  const t = teamInfo(name || '?');
  if (!name) {
    return `<svg class="crest ${cls}" viewBox="0 0 40 46" aria-hidden="true"><path d="${SHIELD}" fill="#2c2c2e" stroke="rgba(255,255,255,.15)" stroke-dasharray="3 3"/></svg>`;
  }
  if (!t.img) return genericCrest(t, cls);
  return `<span class="crest crest-img ${cls}"><img src="${esc(t.img)}" alt="" decoding="async" onerror="this.parentNode.classList.add('err')">${genericCrest(t, '')}</span>`;
}
function genericCrest(t, cls) {
  if (t.emoji) {
    return `<svg class="crest ${cls}" viewBox="0 0 40 46" aria-hidden="true"><path d="${SHIELD}" fill="#3a3a3c"/><path d="${SHIELD}" fill="url(#shine)"/><text x="20" y="24.5" text-anchor="middle" dominant-baseline="middle" font-size="19">${esc(t.emoji)}</text></svg>`;
  }
  const light = (lum(t.c1) + lum(t.c2)) / 2 > 0.72;
  const fs = t.abbr.length >= 4 ? 9.5 : t.abbr.length === 3 ? 11.5 : 14;
  return `<svg class="crest ${cls}" viewBox="0 0 40 46" aria-hidden="true">
    <path d="${SHIELD}" fill="${t.c1}"/><path d="${HALF}" fill="${t.c2}"/>
    <path d="${SHIELD}" fill="url(#shine)"/>
    <path d="${SHIELD}" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="1"/>
    <text x="20" y="23" text-anchor="middle" dominant-baseline="middle" font-size="${fs}"
      fill="${light ? '#111' : '#fff'}" stroke="${light ? 'rgba(255,255,255,.75)' : 'rgba(0,0,0,.55)'}" stroke-width="2.6" paint-order="stroke" stroke-linejoin="round">${esc(t.abbr)}</text></svg>`;
}
function injectDefs() {
  const d = document.createElement('div');
  d.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <linearGradient id="shine" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient></defs></svg>`;
  document.body.prepend(d.firstChild);
}

/* Equipos que aparecen en tus partidos: clave → {name, count} (name = forma más usada) */
function teamIndex(list = state.matches) {
  const idx = new Map();
  for (const m of list) {
    for (const n of [m.home, m.away]) {
      const k = teamKey(n);
      let e = idx.get(k);
      if (!e) idx.set(k, (e = { key: k, count: 0, names: {} }));
      e.count++;
      e.names[n] = (e.names[n] || 0) + 1;
    }
  }
  for (const e of idx.values()) e.name = Object.entries(e.names).sort((a, b) => b[1] - a[1])[0][0];
  return idx;
}
const favKey = () => (state.settings.favorite ? teamKey(state.settings.favorite) : '');

/* ---------- Datos derivados ---------- */
const byDateDesc = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.seq || 0) - (a.seq || 0));
function ordinals() {
  const asc = [...state.matches].sort((a, b) => -byDateDesc(a, b));
  const counter = {}, map = {};
  for (const m of asc) { const y = yearOf(m); counter[y] = (counter[y] || 0) + 1; map[m.id] = counter[y]; }
  return map;
}
function yearsAvailable() {
  const s = new Set(state.matches.map(yearOf));
  s.add(CURRENT_YEAR);
  return [...s].sort((a, b) => b - a);
}
const sig = (m) => `${m.date}|${teamKey(m.home)}|${teamKey(m.away)}|${m.hg ?? ''}|${m.ag ?? ''}`;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const hasScore = (m) => isNum(m.hg) && isNum(m.ag);
const hasPens = (m) => hasScore(m) && m.hg === m.ag && isNum(m.hp) && isNum(m.ap);
/* Quién pasa: 'H' local, 'A' visitante, 'D' empate, null sin resultado (cuenta los penaltis) */
function winnerSide(m) {
  if (!hasScore(m)) return null;
  if (m.hg !== m.ag) return m.hg > m.ag ? 'H' : 'A';
  if (hasPens(m) && m.hp !== m.ap) return m.hp > m.ap ? 'H' : 'A';
  return 'D';
}

/* ---------- Estado de la interfaz ---------- */
const ui = {
  view: 'view-matches',
  year: CURRENT_YEAR,
  statsYear: CURRENT_YEAR,
  query: '',
  scroll: {},
  editingId: null,
  form: null,
  activeField: 'home',
};

/* =========================================================
   LISTA DE PARTIDOS
   ========================================================= */
function filteredMatches() {
  const q = norm(ui.query);
  const qKey = teamKey(ui.query);
  return state.matches
    .filter((m) => ui.year === 'all' || yearOf(m) === ui.year)
    .filter((m) => {
      if (!q) return true;
      if (teamKey(m.home) === qKey || teamKey(m.away) === qKey) return true;
      return norm(`${m.home} ${m.away} ${m.comp || ''} ${m.note || ''}`).includes(q);
    })
    .sort(byDateDesc);
}

/* Resultado del partido para un equipo (los penaltis cuentan como empate, como en las estadísticas oficiales) */
function resultFor(m, key) {
  if (!hasScore(m)) return null;
  const isHome = teamKey(m.home) === key;
  const gf = isHome ? m.hg : m.ag, ga = isHome ? m.ag : m.hg;
  return gf > ga ? 'W' : gf < ga ? 'L' : 'D';
}

function matchCard(m, num, fk) {
  const w = winnerSide(m);
  const homeWin = w === 'H', awayWin = w === 'A';
  const isFav = fk && (teamKey(m.home) === fk || teamKey(m.away) === fk);
  const bottom = [];
  const r = isFav ? resultFor(m, fk) : null;
  if (r) bottom.push(`<span class="res ${r}">${{ W: 'G', D: 'E', L: 'P' }[r]}</span>`);
  const score = hasScore(m)
    ? `<div class="m-score"><span class="${awayWin ? 'lose' : ''}">${m.hg}</span><span class="sep">-</span><span class="${homeWin ? 'lose' : ''}">${m.ag}</span></div>${hasPens(m) ? `<div class="m-pens">pen. ${m.hp}-${m.ap}</div>` : ''}`
    : '<div class="m-score"><span class="vs">vs</span></div>';
  if (m.venue) bottom.push(`<span>${{ home: '🏠 En casa', stadium: '🏟️ Estadio', other: '📍 Fuera' }[m.venue]}</span>`);
  if (m.rating) bottom.push(`<span class="m-stars">${'★'.repeat(m.rating)}</span>`);
  if (m.note) bottom.push(`<span class="m-note">${esc(m.note)}</span>`);
  return `<article class="match${isFav ? ' fav' : ''}" data-id="${m.id}">
    <div class="swipe-bg"><button data-del="${m.id}">Borrar</button></div>
    <div class="match-inner">
      <div class="m-top"><span class="m-num">#${num}</span><span class="m-date">${fmtDate(m.date)}</span>${m.comp ? `<span class="m-comp">${esc(m.comp)}</span>` : ''}</div>
      <div class="m-row">
        <div class="m-team${awayWin ? ' loser' : ''}">${crest(m.home)}<span class="tname">${esc(m.home)}</span></div>
        <div class="m-scorebox">${score}</div>
        <div class="m-team${homeWin ? ' loser' : ''}">${crest(m.away)}<span class="tname">${esc(m.away)}</span></div>
      </div>
      <div class="m-bottom">${bottom.join('')}</div>
    </div>
  </article>`;
}

function renderYearChips(el, selected, onPick) {
  const counts = {};
  for (const m of state.matches) counts[yearOf(m)] = (counts[yearOf(m)] || 0) + 1;
  const years = yearsAvailable();
  el.innerHTML = years.map((y) => `<button class="chip${selected === y ? ' active' : ''}" data-year="${y}">${y}<span class="count">${counts[y] || 0}</span></button>`).join('')
    + `<button class="chip${selected === 'all' ? ' active' : ''}" data-year="all">Todos<span class="count">${state.matches.length}</span></button>`;
  el.onclick = (e) => { const b = e.target.closest('[data-year]'); if (!b) return; onPick(b.dataset.year === 'all' ? 'all' : +b.dataset.year); };
}

function renderMatches() {
  const list = filteredMatches();
  const ord = ordinals();
  const fk = favKey();
  const yearLabel = ui.year === 'all' ? 'en total' : `en ${ui.year}`;
  $('#matchesSubtitle').textContent = ui.query ? `${plural(list.length, 'resultado', 'resultados')} ${yearLabel}` : `${plural(list.length, 'partido visto', 'partidos vistos')} ${yearLabel}`;

  renderYearChips($('#yearChips'), ui.year, (y) => { ui.year = y; renderMatches(); });

  // Aviso de copia de seguridad
  const last = state.settings.lastBackup;
  const days = last ? (Date.now() - last) / 864e5 : Infinity;
  $('#backupBanner').innerHTML = state.matches.length >= 10 && days > 30
    ? `<div class="banner"><div><b>Haz una copia de seguridad</b>${last ? `Última: hace ${Math.floor(days)} días` : 'Aún no tienes ninguna'}</div><button class="btn" id="bannerBackup">Exportar</button></div>`
    : '';
  const bb = $('#bannerBackup'); if (bb) bb.onclick = exportJSON;

  // Resumen de equipo si la búsqueda es de un equipo
  $('#teamSummary').innerHTML = ui.query && list.length ? teamSummary(list) : '';

  const el = $('#matchList');
  if (!state.matches.length) {
    el.innerHTML = `<div class="empty"><div class="big">⚽️</div><h3>Aún no hay partidos</h3>
      <p>Añade el primero con el botón ＋ o trae tu lista de Notas.</p>
      <button class="btn" data-action="add">Añadir partido</button><button class="btn secondary" data-action="import">Importar de Notas</button></div>`;
    return;
  }
  if (!list.length) {
    el.innerHTML = `<div class="empty"><div class="big">🔍</div><h3>Sin resultados</h3><p>No hay partidos que coincidan${ui.year !== 'all' ? ` en ${ui.year}` : ''}.</p>
      ${ui.year !== 'all' ? '<button class="btn secondary" data-action="allyears">Buscar en todos los años</button>' : ''}</div>`;
    return;
  }
  const groups = new Map();
  for (const m of list) {
    const k = m.date.slice(0, 7);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(m);
  }
  let html = '';
  for (const [k, ms] of groups) {
    const [y, mo] = k.split('-').map(Number);
    html += `<section class="month"><div class="month-head"><h2>${MONTHS[mo - 1]}${ui.year === 'all' || y !== CURRENT_YEAR ? ` ${y}` : ''}</h2><span>${plural(ms.length, 'partido', 'partidos')}</span></div>`;
    html += ms.map((m) => matchCard(m, ord[m.id], fk)).join('');
    html += '</section>';
  }
  el.innerHTML = html;
}

function teamSummary(list) {
  const qn = norm(ui.query), qk = teamKey(ui.query);
  const idx = teamIndex(list);
  const candidates = [...idx.values()].filter((e) => (e.key === qk || norm(e.name).includes(qn)) && e.count >= list.length);
  if (candidates.length !== 1) return '';
  const t = candidates[0];
  let W = 0, D = 0, L = 0, gf = 0, ga = 0;
  for (const m of list) {
    const r = resultFor(m, t.key); if (!r) continue;
    if (r === 'W') W++; else if (r === 'D') D++; else L++;
    const home = teamKey(m.home) === t.key; gf += home ? m.hg : m.ag; ga += home ? m.ag : m.hg;
  }
  return `<div class="team-card">${crest(t.name, 'lg')}<div><h3>${esc(t.name)}</h3>
    <div class="muted">${plural(list.length, 'partido visto', 'partidos vistos')}</div>
    <div class="rec"><span style="color:var(--accent)">${W} G</span><span>${D} E</span><span style="color:var(--red)">${L} P</span><span>${gf}:${ga} goles</span></div></div></div>`;
}

/* ---------- Deslizar para borrar ---------- */
function setupSwipe() {
  const list = $('#matchList');
  let s = null;
  const closeAll = (except) => $$('.match-inner.swiped', list).forEach((el) => { if (el !== except) { el.classList.remove('swiped'); el.style.transform = ''; } });
  list.addEventListener('touchstart', (e) => {
    const inner = e.target.closest('.match-inner'); if (!inner) return;
    closeAll(inner);
    const t = e.touches[0];
    s = { inner, x: t.clientX, y: t.clientY, lock: null, base: inner.classList.contains('swiped') ? -92 : 0, pos: 0 };
  }, { passive: true });
  list.addEventListener('touchmove', (e) => {
    if (!s) return;
    const t = e.touches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (!s.lock) { if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) s.lock = 'h'; else if (Math.abs(dy) > 8) s.lock = 'v'; }
    if (s.lock !== 'h') return;
    e.preventDefault();
    s.pos = Math.max(-130, Math.min(0, s.base + dx));
    s.inner.style.transition = 'none';
    s.inner.style.transform = `translateX(${s.pos}px)`;
  }, { passive: false });
  list.addEventListener('touchend', () => {
    if (!s) return;
    if (s.lock === 'h') {
      const open = s.pos < -46;
      s.inner.style.transition = '';
      s.inner.style.transform = open ? 'translateX(-92px)' : '';
      s.inner.classList.toggle('swiped', open);
      const swiped = s.inner;
      swiped.dataset.justSwiped = '1';
      setTimeout(() => { delete swiped.dataset.justSwiped; }, 350);
    }
    s = null;
  });
  list.addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if (del) return deleteMatch(del.dataset.del);
    const action = e.target.closest('[data-action]');
    if (action) {
      const a = action.dataset.action;
      if (a === 'add') openMatchForm();
      if (a === 'import') openImport();
      if (a === 'allyears') { ui.year = 'all'; renderMatches(); }
      return;
    }
    const inner = e.target.closest('.match-inner'); if (!inner) return;
    if (inner.dataset.justSwiped) return;
    if (inner.classList.contains('swiped')) { closeAll(); return; }
    const m = state.matches.find((x) => x.id === inner.parentElement.dataset.id);
    if (m) openMatchForm(m);
  });
}

function deleteMatch(id) {
  const i = state.matches.findIndex((m) => m.id === id);
  if (i < 0) return;
  const [removed] = state.matches.splice(i, 1);
  save(); renderAll();
  toast('Partido eliminado', 'Deshacer', () => { state.matches.push(removed); save(); renderAll(); });
}

/* =========================================================
   FORMULARIO AÑADIR / EDITAR
   ========================================================= */
function openMatchForm(m = null) {
  ui.editingId = m ? m.id : null;
  ui.form = m
    ? { home: m.home, away: m.away, hg: isNum(m.hg) ? m.hg : null, ag: isNum(m.ag) ? m.ag : null, date: m.date, comp: m.comp || '', venue: m.venue || '', rating: m.rating || 0, note: m.note || '' }
    : { home: '', away: '', hg: 0, ag: 0, date: todayISO(), comp: lastComp(), venue: '', rating: 0, note: '' };
  $('#inPenH').value = m && hasPens(m) ? m.hp : '';
  $('#inPenA').value = m && hasPens(m) ? m.ap : '';
  ui.activeField = m ? null : 'home';
  $('#sheetMatchTitle').textContent = m ? 'Editar partido' : 'Nuevo partido';
  $('#btnDelete').hidden = !m;
  $('#inHome').value = ui.form.home;
  $('#inAway').value = ui.form.away;
  $('#inDate').value = ui.form.date;
  $('#inComp').value = ui.form.comp;
  $('#inNote').value = ui.form.note;
  $('#moreDetails').open = !!(m && (m.comp || m.venue || m.rating || m.note || hasPens(m)));
  syncForm();
  openSheet($('#sheetMatch'));
}
function lastComp() {
  // Propone la competición del último partido añadido el mismo día (útil al meter varios seguidos)
  const recent = [...state.matches].sort((a, b) => (b.seq || 0) - (a.seq || 0))[0];
  return recent && recent.comp && Date.now() - (recent.seq || 0) < 3 * 3600e3 ? recent.comp : '';
}

function syncForm() {
  const f = ui.form;
  $('#crestHome').innerHTML = crest(f.home.trim(), 'lg');
  $('#crestAway').innerHTML = crest(f.away.trim(), 'lg');
  $('#outHome').textContent = f.hg ?? '–';
  $('#outAway').textContent = f.ag ?? '–';
  $('#penField').hidden = !(f.hg !== null && f.hg === f.ag);
  $$('[data-quickdate]').forEach((b) => b.classList.toggle('active', todayISO(+b.dataset.quickdate) === f.date));
  $$('#venueSeg button').forEach((b) => b.classList.toggle('active', b.dataset.venue === f.venue));
  $('#starsInput').innerHTML = [1, 2, 3, 4, 5].map((n) => `<button data-star="${n}" class="${n <= f.rating ? 'on' : ''}" aria-label="${n} estrellas">★</button>`).join('');
  renderCompChips();
  renderSuggestions();
}

function renderCompChips() {
  const used = {};
  for (const m of state.matches) if (m.comp) used[m.comp] = (used[m.comp] || 0) + 1;
  const usedSorted = Object.keys(used).sort((a, b) => used[b] - used[a]);
  const all = [...new Set([...usedSorted, ...COMPETITIONS])].slice(0, 15);
  const cur = ui.form.comp;
  $('#compChips').innerHTML = all.map((c) => `<button class="chip${c === cur ? ' active' : ''}" data-comp="${esc(c)}">${esc(c)}</button>`).join('');
}

function renderSuggestions() {
  const f = ui.form;
  const field = ui.activeField || (!f.home.trim() ? 'home' : !f.away.trim() ? 'away' : null);
  const box = $('#suggest');
  if (!field) { box.innerHTML = ''; return; }
  const q = norm(field === 'home' ? f.home : f.away);
  const other = teamKey(field === 'home' ? f.away : f.home);
  const idx = teamIndex();
  const fk = favKey();
  let items = [...idx.values()].sort((a, b) => (b.key === fk) - (a.key === fk) || b.count - a.count);
  const known = new Set(items.map((e) => e.key));
  for (const [k, p] of Object.entries(TEAM_PRESETS)) if (!known.has(k)) items.push({ key: k, name: p[0], count: 0 });
  if (q) {
    const aliasHits = new Set(Object.entries(TEAM_ALIASES).filter(([a]) => a.startsWith(q)).map(([, k]) => k));
    items = items.filter((e) => norm(e.name).includes(q) || e.key.includes(q) || aliasHits.has(e.key));
    if (q === teamKey(field === 'home' ? f.home : f.away) && items.length === 1 && norm(items[0].name) === q) items = [];
  } else {
    items = items.filter((e) => e.count > 0);
  }
  items = items.filter((e) => e.key !== other).slice(0, 14);
  box.innerHTML = items.map((e) => `<button class="sug" data-team="${esc(e.name)}">${crest(e.name)}${esc(e.name)}</button>`).join('');
  box.dataset.field = field;
}

function pickTeam(name) {
  const field = $('#suggest').dataset.field;
  if (!field) return;
  ui.form[field] = name;
  const input = field === 'home' ? $('#inHome') : $('#inAway');
  input.value = name;
  input.blur();
  ui.activeField = field === 'home' && !ui.form.away.trim() ? 'away' : null;
  syncForm();
}

function canonicalName(typed) {
  const t = typed.trim().replace(/\s+/g, ' ');
  const e = teamIndex().get(teamKey(t));
  if (e) return e.name;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function saveMatch() {
  const f = ui.form;
  f.home = $('#inHome').value; f.away = $('#inAway').value;
  f.comp = $('#inComp').value.trim(); f.note = $('#inNote').value.trim(); f.date = $('#inDate').value || todayISO();
  if (!f.home.trim() || !f.away.trim()) {
    const bad = !f.home.trim() ? $('#inHome') : $('#inAway');
    bad.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(0)' }], { duration: 300 });
    return toast('Escribe los dos equipos');
  }
  const ph = parseInt($('#inPenH').value, 10), pa = parseInt($('#inPenA').value, 10);
  const pens = f.hg !== null && f.hg === f.ag && Number.isFinite(ph) && Number.isFinite(pa);
  const data = {
    home: canonicalName(f.home), away: canonicalName(f.away), hg: f.hg, ag: f.ag, date: f.date,
    hp: pens ? ph : null, ap: pens ? pa : null,
    comp: f.comp, venue: f.venue, rating: f.rating, note: f.note,
  };
  let id;
  if (ui.editingId) {
    const m = state.matches.find((x) => x.id === ui.editingId);
    Object.assign(m, data); id = m.id;
  } else {
    id = uid();
    state.matches.push(Object.assign({ id, seq: Date.now() }, data));
  }
  save();
  closeSheets();
  const y = +data.date.slice(0, 4);
  if (ui.year !== 'all' && ui.year !== y) ui.year = y;
  renderAll();
  const num = ordinals()[id];
  toast(ui.editingId ? 'Cambios guardados' : `Partido nº ${num} de ${y} guardado ✓`);
  const card = $(`.match[data-id="${id}"] .match-inner`);
  if (card && !ui.editingId) card.animate([{ boxShadow: 'inset 0 0 0 2px #30d158' }, { boxShadow: 'inset 0 0 0 2px rgba(48,209,88,0)' }], { duration: 1400 });
}

function setupForm() {
  for (const [id, field] of [['#inHome', 'home'], ['#inAway', 'away']]) {
    const input = $(id);
    input.addEventListener('focus', () => { ui.activeField = field; renderSuggestions(); });
    input.addEventListener('input', () => { ui.form[field] = input.value; $(field === 'home' ? '#crestHome' : '#crestAway').innerHTML = crest(input.value.trim(), 'lg'); renderSuggestions(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); field === 'home' ? $('#inAway').focus() : input.blur(); } });
  }
  // pointerdown evita que el teclado se cierre antes de elegir la sugerencia
  $('#suggest').addEventListener('pointerdown', (e) => { if (e.target.closest('[data-team]')) e.preventDefault(); });
  $('#suggest').addEventListener('click', (e) => { const b = e.target.closest('[data-team]'); if (b) pickTeam(b.dataset.team); });
  $$('[data-step]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.step === 'home' ? 'hg' : 'ag';
    if (ui.form.hg === null || ui.form.ag === null) { ui.form.hg = ui.form.hg ?? 0; ui.form.ag = ui.form.ag ?? 0; }
    ui.form[k] = Math.max(0, Math.min(30, ui.form[k] + +b.dataset.d));
    syncForm();
    const out = $(b.dataset.step === 'home' ? '#outHome' : '#outAway');
    out.classList.remove('bump'); void out.offsetWidth; out.classList.add('bump');
  }));
  $$('[data-quickdate]').forEach((b) => b.addEventListener('click', () => { ui.form.date = todayISO(+b.dataset.quickdate); $('#inDate').value = ui.form.date; syncForm(); }));
  $('#inDate').addEventListener('change', (e) => { ui.form.date = e.target.value; syncForm(); });
  $('#compChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-comp]'); if (!b) return;
    ui.form.comp = ui.form.comp === b.dataset.comp ? '' : b.dataset.comp;
    $('#inComp').value = ui.form.comp; renderCompChips();
  });
  $('#inComp').addEventListener('input', (e) => { ui.form.comp = e.target.value.trim(); renderCompChips(); });
  $('#venueSeg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-venue]'); if (!b) return;
    ui.form.venue = ui.form.venue === b.dataset.venue ? '' : b.dataset.venue; syncForm();
  });
  $('#starsInput').addEventListener('click', (e) => {
    const b = e.target.closest('[data-star]'); if (!b) return;
    const n = +b.dataset.star; ui.form.rating = ui.form.rating === n ? 0 : n;
    $$('#starsInput button').forEach((s) => s.classList.toggle('on', +s.dataset.star <= ui.form.rating));
  });
  $('#btnSave').addEventListener('click', saveMatch);
  $('#btnDelete').addEventListener('click', () => { const id = ui.editingId; closeSheets(); deleteMatch(id); });
}

/* =========================================================
   RESUMEN ANUAL
   ========================================================= */
function computeStats(list) {
  const s = {
    total: list.length, scored: 0, pens: 0, goals: 0, draws: 0, homeWins: 0, awayWins: 0, stadium: 0, atHome: 0, nil: 0,
    months: Array(12).fill(0), days: new Map(), comps: {}, rated: [], biggest: null, highest: null,
  };
  for (const m of list) {
    if (m.venue === 'stadium') s.stadium++;
    if (m.venue === 'home') s.atHome++;
    s.months[+m.date.slice(5, 7) - 1]++;
    s.days.set(m.date, (s.days.get(m.date) || 0) + 1);
    if (m.comp) s.comps[m.comp] = (s.comps[m.comp] || 0) + 1;
    if (m.rating) s.rated.push(m);
    if (!hasScore(m)) continue;
    s.scored++;
    if (hasPens(m)) s.pens++;
    const g = m.hg + m.ag;
    s.goals += g;
    if (m.hg === m.ag) { s.draws++; if (!g) s.nil++; } else if (m.hg > m.ag) s.homeWins++; else s.awayWins++;
    const diff = Math.abs(m.hg - m.ag);
    if (!s.biggest || diff > Math.abs(s.biggest.hg - s.biggest.ag) || (diff === Math.abs(s.biggest.hg - s.biggest.ag) && g > s.biggest.hg + s.biggest.ag)) s.biggest = m;
    if (!s.highest || g > s.highest.hg + s.highest.ag) s.highest = m;
  }
  s.teams = [...teamIndex(list).values()].sort((a, b) => b.count - a.count);
  let busiest = null;
  for (const [d, n] of s.days) if (!busiest || n > busiest[1] || (n === busiest[1] && d > busiest[0])) busiest = [d, n];
  s.busiest = busiest;
  s.bestRated = s.rated.sort((a, b) => b.rating - a.rating || byDateDesc(a, b))[0];
  s.avgRating = s.rated.length ? s.rated.reduce((a, m) => a + m.rating, 0) / s.rated.length : 0;
  return s;
}

const dec = (n) => n.toFixed(1).replace('.', ',');
const mini = (m) => `${esc(m.home)} – ${esc(m.away)}`;

function renderStats() {
  renderYearChips($('#statsYearChips'), ui.statsYear, (y) => { ui.statsYear = y; renderStats(); });
  const list = state.matches.filter((m) => ui.statsYear === 'all' || yearOf(m) === ui.statsYear);
  const el = $('#statsContent');
  if (!list.length) {
    el.innerHTML = `<div class="empty"><div class="big">📊</div><h3>Sin datos${ui.statsYear !== 'all' ? ` en ${ui.statsYear}` : ''}</h3><p>Cuando añadas partidos verás aquí tu resumen.</p></div>`;
    return;
  }
  const s = computeStats(list);
  const label = ui.statsYear === 'all' ? 'en total' : `en ${ui.statsYear}`;
  const maxMonth = Math.max(...s.months, 1);
  const topMonth = s.months.indexOf(Math.max(...s.months));
  const top = s.teams.slice(0, 6);
  const topMax = top[0] ? top[0].count : 1;
  const fk = favKey();
  const favMatches = fk ? list.filter((m) => teamKey(m.home) === fk || teamKey(m.away) === fk) : [];

  let html = `<div class="hero"><div class="label">Partidos vistos ${label}</div><div class="value">${nf.format(s.total)}</div>
    <div class="sub">⚽️ ${nf.format(s.goals)} goles · ${plural(s.days.size, 'día', 'días')} de fútbol</div></div>`;

  html += `<div class="grid">
    <div class="stat"><div class="k">⚽️ Goles por partido</div><div class="v">${dec(s.goals / Math.max(1, s.scored))}</div></div>
    <div class="stat"><div class="k">🤝 Empates</div><div class="v">${s.draws}<small>${Math.round(100 * s.draws / Math.max(1, s.scored))}%</small></div></div>
    <div class="stat"><div class="k">🏟️ En el estadio</div><div class="v">${s.stadium}</div></div>
    <div class="stat"><div class="k">🏠 En casa</div><div class="v">${s.atHome}</div></div>
    <div class="stat"><div class="k">🧱 Partidos 0-0</div><div class="v">${s.nil}</div></div>
    <div class="stat"><div class="k">⭐️ Valoración media</div><div class="v">${s.avgRating ? dec(s.avgRating) : '–'}</div></div>
  </div>`;

  html += `<div class="panel"><h3>Partidos por mes <span class="muted">Récord: ${MONTHS[topMonth]}</span></h3><div class="bars">
    ${s.months.map((n, i) => `<div class="bar${n === maxMonth && n ? ' max' : ''}"><b>${n || ''}</b><i class="${n ? '' : 'zero'}" style="height:${n ? Math.max(4, (n / maxMonth) * 100) : 3}%"></i><span>${MONTHS_SHORT[i].charAt(0)}</span></div>`).join('')}
  </div></div>`;

  if (favMatches.length) {
    let W = 0, D = 0, L = 0, gf = 0, ga = 0;
    for (const m of favMatches) {
      const r = resultFor(m, fk); if (!r) continue; if (r === 'W') W++; else if (r === 'D') D++; else L++;
      const home = teamKey(m.home) === fk; gf += home ? m.hg : m.ag; ga += home ? m.ag : m.hg;
    }
    const favName = teamIndex(favMatches).get(fk)?.name || state.settings.favorite;
    html += `<div class="panel"><h3><span style="display:flex;align-items:center;gap:8px">${crest(favName, 'sm')} ${esc(favName)}</span><span class="muted">${plural(favMatches.length, 'partido', 'partidos')}</span></h3>
      <div class="fav-rec"><div class="W"><b>${W}</b><span>Ganados</span></div><div><b>${D}</b><span>Empatados</span></div><div class="L"><b>${L}</b><span>Perdidos</span></div></div>
      <p class="help small" style="margin:10px 0 0">Goles: ${gf} a favor · ${ga} en contra · ${Math.round(100 * W / Math.max(1, W + D + L))}% de victorias</p></div>`;
  }

  html += `<div class="panel"><h3>Equipos que más has visto</h3><div class="rank">
    ${top.map((t, i) => `<div class="rank-row"><span class="pos">${i + 1}</span>${crest(t.name, 'sm')}<div><div class="name">${esc(t.name)}</div><div class="meter"><i style="width:${(t.count / topMax) * 100}%"></i></div></div><span class="num">${t.count}</span></div>`).join('')}
  </div><p class="help small" style="margin:12px 0 0">${plural(s.teams.length, 'equipo distinto', 'equipos distintos')}</p></div>`;

  const pH = (100 * s.homeWins) / Math.max(1, s.scored), pD = (100 * s.draws) / Math.max(1, s.scored), pA = (100 * s.awayWins) / Math.max(1, s.scored);
  html += `<div class="panel"><h3>Resultados</h3>
    <div class="split"><i style="width:${pH}%;background:var(--accent)"></i><i style="width:${pD}%;background:#8e8e93"></i><i style="width:${pA}%;background:var(--blue)"></i></div>
    <div class="legend"><span style="--c:var(--accent)">Gana local ${Math.round(pH)}%</span><span style="--c:#8e8e93">Empate ${Math.round(pD)}%</span><span style="--c:var(--blue)">Gana visitante ${Math.round(pA)}%</span></div></div>`;

  const hl = [];
  if (s.biggest && s.biggest.hg !== s.biggest.ag) hl.push(['💥 Mayor goleada', mini(s.biggest), `${s.biggest.hg}-${s.biggest.ag}`, s.biggest.date]);
  if (s.highest) hl.push(['🔥 Más goles', mini(s.highest), `${s.highest.hg}-${s.highest.ag}`, s.highest.date]);
  if (s.busiest && s.busiest[1] > 1) hl.push(['📅 Día más futbolero', fmtLong(s.busiest[0]), `${s.busiest[1]} partidos`, null]);
  if (s.pens) hl.push(['🎯 Tandas de penaltis', plural(s.pens, 'partido', 'partidos'), '', null]);
  if (s.bestRated) hl.push(['⭐️ Mejor valorado', mini(s.bestRated), '★'.repeat(s.bestRated.rating), s.bestRated.date]);
  html += `<div class="panel"><h3>Destacados</h3>${hl.map(([l, main, sc, d]) => `<div class="highlight"><div><div class="hl-label">${l}</div><div class="hl-main">${main}</div>${d ? `<div class="muted" style="font-size:13px">${fmtLong(d)}</div>` : ''}</div><div class="hl-score">${sc}</div></div>`).join('')}</div>`;

  const comps = Object.entries(s.comps).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (comps.length) {
    const cmax = comps[0][1];
    html += `<div class="panel"><h3>Competiciones</h3><div class="rank">${comps.map(([c, n]) => `<div class="rank-row" style="grid-template-columns:1fr auto"><div><div class="name">${esc(c)}</div><div class="meter"><i style="width:${(n / cmax) * 100}%;background:var(--blue)"></i></div></div><span class="num">${n}</span></div>`).join('')}</div></div>`;
  }
  el.innerHTML = html;
}

/* =========================================================
   AJUSTES
   ========================================================= */
function renderSettings() {
  const idx = [...teamIndex().values()].sort((a, b) => b.count - a.count);
  $('#teamDatalist').innerHTML = idx.map((t) => `<option value="${esc(t.name)}">`).join('');
  $('#favInput').value = state.settings.favorite || '';
  const last = state.settings.lastBackup;
  $('#backupInfo').textContent = last
    ? `Última copia: ${fmtLong(isoOf(new Date(last)))}. Guárdala en Archivos o en iCloud Drive.`
    : 'Aún no has hecho ninguna copia. Si borras la app, iOS borra también sus datos: exporta de vez en cuando.';
  $('#teamsCount').textContent = idx.length ? `(${idx.length})` : '';
  $('#teamsList').innerHTML = idx.length
    ? idx.map((t) => `<button class="row" data-teamkey="${esc(t.key)}">${crest(t.name, 'sm')}<span class="row-label">${esc(t.name)}</span><span class="row-val">${t.count}</span><span class="row-chev">›</span></button>`).join('')
    : '<div class="row"><span class="row-label muted">Aún no hay equipos</span></div>';
}

function setupSettings() {
  $('#favInput').addEventListener('change', (e) => {
    const v = e.target.value.trim();
    state.settings.favorite = v ? canonicalName(v) : '';
    save(); renderAll();
    if (v) toast(`${state.settings.favorite} es tu equipo ⭐️`);
  });
  $('#btnExport').addEventListener('click', exportJSON);
  $('#btnCsv').addEventListener('click', exportCSV);
  $('#fileImport').addEventListener('change', restoreJSON);
  $('#btnOpenImport').addEventListener('click', openImport);
  $('#btnWipe').addEventListener('click', () => {
    if (!state.matches.length) return toast('No hay datos que borrar');
    if (!confirm(`Vas a borrar ${state.matches.length} partidos. Esto no se puede deshacer.\n\n¿Has exportado una copia antes?`)) return;
    if (!confirm('¿Seguro? Se borrará TODO.')) return;
    state = { matches: [], teams: {}, settings: { favorite: '', lastBackup: null } };
    save(); renderAll(); toast('Datos borrados');
  });
  $('#teamsList').addEventListener('click', (e) => { const b = e.target.closest('[data-teamkey]'); if (b) openTeam(b.dataset.teamkey); });
}

/* ---------- Copias de seguridad ---------- */
async function shareOrDownload(blob, filename) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}
async function exportJSON() {
  if (!state.matches.length) return toast('Aún no hay partidos que exportar');
  const data = { app: 'mis-partidos', version: 1, exportedAt: new Date().toISOString(), ...state };
  const ok = await shareOrDownload(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), `grada-${todayISO()}.json`);
  if (ok) { state.settings.lastBackup = Date.now(); save(); renderAll(); toast('Copia exportada ✓'); }
}
async function exportCSV() {
  if (!state.matches.length) return toast('Aún no hay partidos que exportar');
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Fecha', 'Local', 'Goles local', 'Goles visitante', 'Visitante', 'Penaltis', 'Competición', 'Dónde', 'Valoración', 'Nota']];
  for (const m of [...state.matches].sort((a, b) => -byDateDesc(a, b))) {
    rows.push([m.date, m.home, m.hg ?? '', m.ag ?? '', m.away, hasPens(m) ? `${m.hp}-${m.ap}` : '', m.comp, { home: 'Casa', stadium: 'Estadio', other: 'Otro' }[m.venue] || '', m.rating || '', m.note]);
  }
  const csv = '\ufeff' + rows.map((r) => r.map(q).join(';')).join('\r\n');
  await shareOrDownload(new Blob([csv], { type: 'text/csv' }), `grada-${todayISO()}.csv`);
}
async function restoreJSON(e) {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.matches)) throw new Error('formato');
    const ids = new Set(state.matches.map((m) => m.id));
    const sigs = new Set(state.matches.map(sig));
    let added = 0;
    for (const m of data.matches) {
      if (!m || !m.date || !m.home || !m.away) continue;
      const clean = { id: m.id || uid(), seq: m.seq || Date.now(), home: String(m.home), away: String(m.away), hg: numOrNull(m.hg), ag: numOrNull(m.ag), hp: numOrNull(m.hp), ap: numOrNull(m.ap), date: String(m.date).slice(0, 10), comp: m.comp || '', venue: m.venue || '', rating: +m.rating || 0, note: m.note || '' };
      if (ids.has(clean.id) || sigs.has(sig(clean))) continue;
      state.matches.push(clean); added++;
    }
    state.teams = Object.assign({}, data.teams || {}, state.teams);
    if (!state.settings.favorite && data.settings?.favorite) state.settings.favorite = data.settings.favorite;
    save(); renderAll();
    toast(added ? `${plural(added, 'partido restaurado', 'partidos restaurados')} ✓` : 'No había partidos nuevos en la copia');
  } catch (err) {
    toast('Ese archivo no es una copia válida');
  }
}

/* ---------- Importar desde Notas ---------- */
const MONTH_RE = '(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|ene|feb|mar|abr|may|jun|jul|ago|sep|sept|oct|nov|dic)';
// Marcador: «2-1», «2:1» o con penaltis «2(3-4)2». También «vs» cuando no apuntaste el resultado.
const SCORE_RE = '(\\d{1,2})\\s*(?:\\(\\s*(\\d{1,2})\\s*[-–]\\s*(\\d{1,2})\\s*\\)|[-–—:])\\s*(\\d{1,2})';
const DATE_TXT = `(\\d{1,2})\\s+(?:de\\s+)?${MONTH_RE}\\.?(?:\\s+(?:de\\s+|del\\s+)?(\\d{4}))?`;
const DATE_NUM = '(\\d{1,2})[/.](\\d{1,2})(?:[/.](\\d{2,4}))?';
const LINE_RE = new RegExp(`^(?:\\d+\\s*[.)]\\s*)?(.+?)\\s+(?:${SCORE_RE}|vs\\.?|v\\.?|contra)\\s+(.+?)\\s*[,·-]?\\s+(?:${DATE_TXT}|${DATE_NUM})\\s*$`, 'i');
const monthIndex = (s) => { const n = norm(s).replace('setiembre', 'septiembre').replace('sept', 'sep'); return MONTHS.findIndex((m) => m.startsWith(n.slice(0, 3))); };
const numOrNull = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);
const cleanName = (s) => s.replace(/\p{Regional_Indicator}/gu, '').replace(/\s+/g, ' ').trim();

function parseNotes(text, startYear) {
  const ok = [], bad = [];
  let year = startYear, prevMonth = -1, titleYear = null;
  const lines = text.split(/\r?\n/).map((l) => l.replace(/[\u00a0\u2028\t]/g, ' ').trim()).filter(Boolean);
  for (const line of lines) {
    const m = line.match(LINE_RE);
    if (!m) {
      // Un título como «Partidos vistos en 2026» antes de la lista fija el año
      const ty = !ok.length && line.match(/\b(19[5-9]\d|20\d\d)\b/);
      if (ty) { titleYear = year = +ty[1]; continue; }
      bad.push(line); continue;
    }
    const [, home, hg, hp, ap, ag, away, dT, monT, yT, dN, monN, yN] = m;
    const month = monT ? monthIndex(monT) : +monN - 1;
    const day = +(dT || dN);
    let y = yT ? +yT : yN ? (yN.length === 2 ? 2000 + +yN : +yN) : null;
    if (month < 0 || month > 11 || day < 1 || day > 31) { bad.push(line); continue; }
    if (y) year = y; else if (prevMonth >= 0 && month < prevMonth) year++;
    prevMonth = month;
    const pens = hp !== undefined && hg === ag;
    ok.push({
      home: cleanName(home), away: cleanName(away),
      hg: numOrNull(hg), ag: numOrNull(ag), hp: pens ? +hp : null, ap: pens ? +ap : null,
      date: `${year}-${pad(month + 1)}-${pad(day)}`,
    });
  }
  return { ok, bad, titleYear };
}

function openImport() {
  $('#importYear').value = $('#importYear').value || CURRENT_YEAR;
  updateImportPreview();
  openSheet($('#sheetImport'));
}
function updateImportPreview() {
  const text = $('#importText').value;
  const { ok, bad, titleYear } = parseNotes(text, +$('#importYear').value || CURRENT_YEAR);
  if (titleYear && +$('#importYear').value !== titleYear) $('#importYear').value = titleYear;
  const sigs = new Set(state.matches.map(sig));
  const fresh = ok.filter((m) => !sigs.has(sig(m)));
  $('#btnDoImport').disabled = !fresh.length;
  const el = $('#importPreview');
  if (!text.trim()) { el.innerHTML = ''; return; }
  const row = (m) => `<div><b>${esc(m.home)} ${hasScore(m) ? `${m.hg}-${m.ag}` : 'vs'} ${esc(m.away)}</b><span>${fmtLong(m.date)}</span></div>`;
  const extras = [];
  const nPens = ok.filter(hasPens).length, nNo = ok.filter((m) => !hasScore(m)).length;
  if (titleYear) extras.push(`año ${titleYear} tomado del título`);
  if (nPens) extras.push(plural(nPens, 'con penaltis', 'con penaltis'));
  if (nNo) extras.push(plural(nNo, 'sin resultado', 'sin resultado'));
  el.innerHTML = (ok.length
    ? `<div class="preview-ok">✓ ${plural(ok.length, 'partido reconocido', 'partidos reconocidos')}${ok.length !== fresh.length ? ` · ${ok.length - fresh.length} ya estaban` : ''}<br><span style="font-weight:500;font-size:13px">Del ${fmtLong(ok[0].date)} al ${fmtLong(ok[ok.length - 1].date)}${extras.length ? `<br>${extras.join(' · ')}` : ''}</span></div>
       <div class="preview-list">${ok.slice(0, 2).map(row).join('')}${ok.length > 4 ? '<div style="justify-content:center"><span>…</span></div>' : ''}${ok.slice(Math.max(2, ok.length - 2)).map(row).join('')}</div>`
    : '')
    + (bad.length ? `<div class="preview-bad">⚠️ ${plural(bad.length, 'línea no reconocida', 'líneas no reconocidas')} (se ignorarán):<code>${bad.slice(0, 5).map(esc).join('\n')}${bad.length > 5 ? '\n…' : ''}</code></div>` : '');
  ui.importFresh = fresh;
}
function doImport() {
  const fresh = ui.importFresh || [];
  if (!fresh.length) return;
  const comp = $('#importComp').value.trim();
  const base = Date.now() - fresh.length;
  fresh.forEach((m, i) => state.matches.push(Object.assign({ id: uid(), seq: base + i, comp, venue: '', rating: 0, note: '' }, m)));
  // Unifica la forma de escribir cada equipo («Atleti», «Atl. Madrid», «Atlético» → la que más usas)
  const idx = teamIndex();
  for (const m of state.matches) {
    m.home = idx.get(teamKey(m.home))?.name || m.home;
    m.away = idx.get(teamKey(m.away))?.name || m.away;
  }
  save();
  closeSheets();
  $('#importText').value = ''; $('#importPreview').innerHTML = '';
  ui.year = +fresh[fresh.length - 1].date.slice(0, 4);
  showView('view-matches');
  renderAll();
  toast(`${plural(fresh.length, 'partido importado', 'partidos importados')} ✓`);
}

/* ---------- Editar equipo ---------- */
function openTeam(key) {
  const e = teamIndex().get(key);
  if (!e) return;
  const t = teamInfo(e.name);
  ui.team = { key, name: e.name, c1: t.c1, c2: t.c2, abbr: t.abbr, emoji: t.emoji, img: t.img || '' };
  $('#teamName').value = e.name;
  $('#crestQuery').value = e.name;
  $('#crestResults').innerHTML = '';
  $('#teamC1').value = t.c1.length === 7 ? t.c1.toLowerCase() : '#888888';
  $('#teamC2').value = t.c2.length === 7 ? t.c2.toLowerCase() : '#444444';
  $('#teamAbbr').value = t.abbr;
  $('#teamEmoji').value = t.emoji;
  $('#swatches').innerHTML = SWATCHES.map((c) => `<button style="--c:${c}" data-c="${c}" aria-label="${c}"></button>`).join('');
  updateTeamPreview();
  openSheet($('#sheetTeam'));
}
function readTeamForm() {
  Object.assign(ui.team, {
    c1: $('#teamC1').value.toUpperCase(), c2: $('#teamC2').value.toUpperCase(),
    abbr: $('#teamAbbr').value.trim().toUpperCase().slice(0, 4) || abbrFrom($('#teamName').value),
    emoji: $('#teamEmoji').value.trim(),
  });
}
function updateTeamPreview() {
  readTeamForm();
  const prev = state.teams[ui.team.key];
  state.teams[ui.team.key] = teamRecord();
  $('#teamPreview').innerHTML = `${crest(ui.team.name)}<b>${esc($('#teamName').value || ui.team.name)}</b>`;
  if (prev) state.teams[ui.team.key] = prev; else delete state.teams[ui.team.key];
  $('#btnCrestRemove').hidden = !ui.team.img;
}
function teamRecord() {
  const r = { c1: ui.team.c1, c2: ui.team.c2, abbr: ui.team.abbr, emoji: ui.team.emoji };
  if (ui.team.img) r.img = ui.team.img;
  return r;
}

/* ---------- Escudos reales: búsqueda en TheSportsDB y subida de imagen ---------- */
const CREST_API = 'https://www.thesportsdb.com/api/v1/json/123/searchteams.php?t=';
async function searchCrest() {
  const q = $('#crestQuery').value.trim();
  const box = $('#crestResults');
  if (!q) return;
  if (document.activeElement) document.activeElement.blur();
  box.innerHTML = '<p class="help small">Buscando…</p>';
  let teams;
  try {
    const res = await fetch(CREST_API + encodeURIComponent(q));
    if (res.status === 429) { box.innerHTML = '<p class="help small">Demasiadas búsquedas seguidas. Espera un minuto y vuelve a probar.</p>'; return; }
    if (!res.ok) throw new Error(res.status);
    teams = ((await res.json()).teams || []).filter((t) => t.strBadge && (!t.strSport || t.strSport === 'Soccer'));
  } catch (e) {
    box.innerHTML = `<p class="help small">${navigator.onLine ? 'No se ha podido buscar ahora mismo. Prueba más tarde.' : 'Sin conexión: la búsqueda necesita internet.'}</p>`;
    return;
  }
  if (!teams.length) {
    box.innerHTML = '<p class="help small">No lo encuentro en TheSportsDB. Prueba con otro nombre (por ejemplo sin «CD» o «UD») o sube tu propia imagen.</p>';
    return;
  }
  box.innerHTML = teams.slice(0, 5).map((t) => {
    const img = `${t.strBadge}/small`;
    const league = [t.strLeague && !t.strLeague.startsWith('_') ? t.strLeague : '', t.strCountry].filter(Boolean).join(' · ');
    return `<button type="button" class="crest-found${img === ui.team.img ? ' chosen' : ''}" data-img="${esc(img)}">
      <span class="crest crest-img"><img src="${esc(img)}" alt=""></span>
      <span class="cf-text"><b>${esc(t.strTeam)}</b><span>${esc(league)}</span></span>
      <span class="cf-use">${img === ui.team.img ? 'Elegido' : 'Usar'}</span></button>`;
  }).join('');
}
function pickCrest(img) {
  ui.team.img = img;
  $$('.crest-found', $('#crestResults')).forEach((b) => {
    const on = b.dataset.img === img;
    b.classList.toggle('chosen', on);
    b.querySelector('.cf-use').textContent = on ? 'Elegido' : 'Usar';
  });
  updateTeamPreview();
}
/* Reduce la imagen subida a 160 px como máximo y la guarda dentro de tus datos (va en la copia de seguridad) */
function loadCrestFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const s = Math.min(1, 160 / Math.max(im.naturalWidth, im.naturalHeight));
      const w = Math.max(1, Math.round(im.naturalWidth * s)), h = Math.max(1, Math.round(im.naturalHeight * s));
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(im, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(cv.toDataURL('image/png'));
    };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('imagen')); };
    im.src = url;
  });
}
function setupTeamSheet() {
  ['#teamC1', '#teamC2', '#teamAbbr', '#teamEmoji', '#teamName'].forEach((s) => $(s).addEventListener('input', updateTeamPreview));
  $('#crestSearch').addEventListener('submit', (e) => { e.preventDefault(); searchCrest(); });
  $('#crestResults').addEventListener('click', (e) => { const b = e.target.closest('[data-img]'); if (b) pickCrest(b.dataset.img); });
  $('#btnCrestRemove').addEventListener('click', () => pickCrest(''));
  $('#crestFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { pickCrest(await loadCrestFile(file)); } catch (err) { toast('No se ha podido leer esa imagen'); }
  });
  let pressTimer = null, longPressed = false;
  const sw = $('#swatches');
  sw.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    longPressed = false;
    pressTimer = setTimeout(() => { longPressed = true; $('#teamC2').value = b.dataset.c.toLowerCase(); updateTeamPreview(); }, 450);
  });
  sw.addEventListener('pointerup', () => clearTimeout(pressTimer));
  sw.addEventListener('pointerleave', () => clearTimeout(pressTimer));
  sw.addEventListener('contextmenu', (e) => e.preventDefault());
  sw.addEventListener('click', (e) => {
    const b = e.target.closest('[data-c]'); if (!b || longPressed) return;
    $('#teamC1').value = b.dataset.c.toLowerCase(); updateTeamPreview();
  });
  $('#btnSaveTeam').addEventListener('click', () => {
    readTeamForm();
    const { key } = ui.team;
    const newName = $('#teamName').value.trim().replace(/\s+/g, ' ');
    let targetKey = key;
    if (newName && newName !== ui.team.name) {
      for (const m of state.matches) {
        if (teamKey(m.home) === key) m.home = newName;
        if (teamKey(m.away) === key) m.away = newName;
      }
      if (favKey() === key) state.settings.favorite = newName;
      targetKey = teamKey(newName);
      if (targetKey !== key) delete state.teams[key];
    }
    state.teams[targetKey] = teamRecord();
    save(); closeSheets(); renderAll(); toast('Equipo actualizado');
  });
}

/* =========================================================
   HOJAS, TOAST, NAVEGACIÓN
   ========================================================= */
function openSheet(sheet) {
  $$('.sheet.open').forEach((s) => s.classList.remove('open'));
  sheet.classList.add('open');
  sheet.style.transform = '';
  $('#backdrop').classList.add('show');
  document.body.classList.add('sheet-open');
  sheet.querySelector('.sheet-body').scrollTop = 0;
}
function closeSheets() {
  if (document.activeElement) document.activeElement.blur();
  $$('.sheet.open').forEach((s) => { s.classList.remove('open'); s.style.transform = ''; });
  $('#backdrop').classList.remove('show');
  document.body.classList.remove('sheet-open');
}
function setupSheets() {
  $('#backdrop').addEventListener('click', closeSheets);
  $$('[data-close]').forEach((b) => b.addEventListener('click', closeSheets));
  // Arrastrar hacia abajo desde la cabecera para cerrar
  $$('.sheet').forEach((sheet) => {
    const head = sheet.querySelector('.sheet-head');
    let y0 = null, dy = 0;
    head.addEventListener('touchstart', (e) => { if (e.target.closest('button')) return; y0 = e.touches[0].clientY; dy = 0; sheet.classList.add('dragging'); }, { passive: true });
    head.addEventListener('touchmove', (e) => { if (y0 === null) return; dy = Math.max(0, e.touches[0].clientY - y0); sheet.style.transform = `translateY(${dy}px)`; }, { passive: true });
    head.addEventListener('touchend', () => {
      if (y0 === null) return;
      sheet.classList.remove('dragging');
      if (dy > 110) closeSheets(); else sheet.style.transform = '';
      y0 = null;
    });
  });
  $('#importText').addEventListener('input', updateImportPreview);
  $('#importYear').addEventListener('input', updateImportPreview);
  $('#btnDoImport').addEventListener('click', doImport);
}

let toastTimer;
function toast(text, actionLabel = '', action = null) {
  const t = $('#toast');
  $('#toastText').textContent = text;
  const btn = $('#toastAction');
  btn.textContent = actionLabel;
  btn.onclick = () => { t.classList.remove('show'); if (action) action(); };
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), action ? 5000 : 2600);
}

function showView(id) {
  ui.scroll[ui.view] = window.scrollY;
  ui.view = id;
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === id));
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === id));
  $('#navbarTitle').textContent = $(`#${id}`).dataset.title;
  $('#fab').classList.toggle('hide', id === 'view-settings');
  window.scrollTo(0, ui.scroll[id] || 0);
  onScroll();
}
function onScroll() { $('#navbar').classList.toggle('scrolled', window.scrollY > 46); }

function setupNav() {
  $$('.tab').forEach((t) => t.addEventListener('click', () => {
    if (t.dataset.view === ui.view) window.scrollTo({ top: 0, behavior: 'smooth' });
    else showView(t.dataset.view);
  }));
  $('#fab').addEventListener('click', () => openMatchForm());
  window.addEventListener('scroll', onScroll, { passive: true });
  const search = $('#searchInput');
  let deb;
  search.addEventListener('input', () => {
    $('.search').classList.toggle('has-text', !!search.value);
    clearTimeout(deb); deb = setTimeout(() => { ui.query = search.value.trim(); renderMatches(); }, 120);
  });
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') search.blur(); });
  $('#searchClear').addEventListener('click', () => { search.value = ''; ui.query = ''; $('.search').classList.remove('has-text'); renderMatches(); });
}

function renderAll() {
  renderMatches();
  renderStats();
  renderSettings();
}

/* ---------- Arranque ---------- */
(async function init() {
  injectDefs();
  await loadState();
  if (state.matches.length && !state.matches.some((m) => yearOf(m) === CURRENT_YEAR)) {
    ui.year = ui.statsYear = Math.max(...state.matches.map(yearOf));
  }
  setupNav(); setupSwipe(); setupForm(); setupSheets(); setupSettings(); setupTeamSheet();
  renderAll();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e));
  }
})();
