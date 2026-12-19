import { db, exportAll, importAll, wipeAll, uid, todayKey } from './db.js';
import * as N from './native.js';
import { CHAPTERS, PRINCIPLES, RULES, HELP, ROUTINES, BODY_CHECKS, BAD_DAY_CHECKS, WEEK_CHECKS } from './content.js';
import { keyStore, PROVIDERS, modelOptions, listGeminiModels, buildSystem, runAgent, QUICK, planTask, organizarDespejo } from './assistant.js';
import { cucaSvg, cucaFase } from './cuca.js';
import { SONS, tocarSom, pararSom, volumeSom, somAtual } from './sons.js';
import { shareLink, shareCodeFromUrl, decodeShare } from './sharelink.js';
import { parseCapture, nextOccurrence, repLabel, validRep, guessCat, whenLabel, keyToDate, dateKey } from './capture.js';
import { MOODS, moodOf, face, phraseOfDay } from './mood.js';
import { checkUpdate, cachedUpdate, isNewer, lastChecked, RELEASES_URL } from './update.js';

const VERSION = '2.8 (navegador)';
const TUTORIAL_URL = 'https://cidedson.github.io/como-usar/'; // não pode começar com /t: esses links abrem o app (App Links)

// ---------------- Estado ----------------
const S = {
  tab: 'hoje', settings: null, page: null, viewingPast: false, pastList: null,
  routines: [], logs: [], strat: {}, projects: [], ideas: [], habits: [], week: null, reminders: [],
  calPerm: 'unknown', events: null, eventsWeek: null, notif: false,
  guideQuery: '', guideFilter: 'all', openRoutine: null, editRoutine: false, openProject: null,
  tool: 'remedios', timer: null, importMode: 'merge',
  chat: null, sending: false, meds: [], exact: 'unknown', onb: null, houseForm: false, calendars: null,
  appVersion: null, driveBusy: false,
  drawer: false, prevTab: 'hoje', focus: null, parkOpen: false, medEdit: false,
  catFilter: null, weekPages: {}, whenOpen: {},
  currentVer: null, update: null, updateBusy: false,
  moodOpen: false, moodPick: null, compras: { id: 'compras', items: [] }, chatImg: null, shared: null, photoMode: null, moreOpen: null, perOpen: {}, daySheet: null,
  alarmVol: null, rplay: null, xp: null, search: null, dndPending: false, calMove: null, rAdd: false, waterEdit: false, habEdit: null, habMonth: null,
};

// ---------------- Utilidades ----------------
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const hm = ms => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const DAY = 86400000;
const saveTimers = {};
function later(key, fn, ms = 350) { clearTimeout(saveTimers[key]); saveTimers[key] = setTimeout(fn, ms); }

function toast(msg, ms = 2600) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms);
}

function greeting() {
  const hr = new Date().getHours();
  return hr < 12 ? 'Bom dia' : hr < 18 ? 'Boa tarde' : 'Boa noite';
}

function fmtDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' });
}

function setPath(obj, path, value) {
  const parts = String(path).split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (o[k] === undefined || o[k] === null) o[k] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    o = o[k];
  }
  o[parts[parts.length - 1]] = value;
}
function getPath(obj, path) { return String(path).split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj); }

// ---------------- Carregamento ----------------
function newPage(id) {
  return {
    id, energy: null, dump: '', top3: [{ t: '', s: '', d: false }, { t: '', s: '', d: false }, { t: '', s: '', d: false }],
    blocks: { manha: '', tarde: '', noite: '' }, body: {}, done: [], good: '',
    bad: false, badChecks: {}, badTask: '', badTomorrow: '',
  };
}

async function loadAll() {
  S.settings = await db.get('settings', 'main');
  if (!S.settings) {
    S.settings = { id: 'main', name: '', bodyChecks: [...BODY_CHECKS], createdAt: Date.now(), lastBackup: null };
    await db.put('settings', S.settings);
  }
  if (!Array.isArray(S.settings.bodyChecks)) S.settings.bodyChecks = [...BODY_CHECKS];
  if (!Array.isArray(S.settings.cats)) { S.settings.cats = DEFAULT_CATS.map(([id, name, color]) => ({ id, name, color })); await db.put('settings', S.settings); }
  let routines = await db.all('routines');
  if (!routines.length) {
    routines = ROUTINES.map((r, i) => ({ ...r, steps: [...r.steps], order: i, notifyTime: null, run: null }));
    await db.putMany('routines', routines);
  }
  S.routines = routines.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  S.logs = await db.all('logs');
  S.strat = Object.fromEntries((await db.all('strategies')).map(x => [x.id, x]));
  S.projects = (await db.all('projects')).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  S.ideas = (await db.all('ideas')).sort((a, b) => (b.at || 0) - (a.at || 0));
  S.habits = (await db.all('habits')).sort((a, b) => (a.order || 0) - (b.order || 0));
  for (const hb of S.habits) if (hb.marks || !hb.days || !hb.times) { habNorm(hb); await db.put('habits', hb); }
  S.reminders = await db.all('reminders');
  S.meds = (await db.all('meds')).sort((a, b) => (a.order || 0) - (b.order || 0));
  S.week = (await db.get('misc', 'week')) || { id: 'week', checks: {}, top3: [{ t: '', s: '', d: false }, { t: '', s: '', d: false }, { t: '', s: '', d: false }], notes: '' };
  S.chat = (await db.get('misc', 'chat')) || { id: 'chat', display: [] };
  S.compras = (await db.get('misc', 'compras')) || { id: 'compras', items: [] };
  await loadXp();
  await loadPage(todayKey());
  await loadWeekPages();
  await tidyTasks();
  S.update = cachedUpdate();
}

// Últimos 7 dias (hoje incluso), para o humor da semana e o resumo.
const lastDays = (n = 7) => Array.from({ length: n }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (n - 1 - i)); return todayKey(d); });
const pageFor = k => (S.page && S.page.id === k ? S.page : S.weekPages[k]) || null;
async function loadWeekPages() {
  const out = {};
  for (const k of lastDays()) out[k] = k === S.page.id ? S.page : await db.get('pages', k);
  S.weekPages = out;
}

async function loadPage(key) {
  const p = await db.get('pages', key);
  S.page = p ? { ...newPage(key), ...p } : newPage(key);
  S.viewingPast = key !== todayKey();
}

function savePage() { S.page.updatedAt = Date.now(); xpPage(S.page); return db.put('pages', S.page); }

function objFor(store, id) {
  switch (store) {
    case 'pages': return S.page;
    case 'settings': return S.settings;
    case 'misc': return S.week;
    case 'routines': return S.routines.find(r => r.id === id);
    case 'projects': return S.projects.find(r => r.id === id);
    case 'ideas': return S.ideas.find(r => r.id === id);
    case 'habits': return S.habits.find(r => r.id === id);
    case 'reminders': return S.reminders.find(r => r.id === id);
    case 'meds': return S.meds.find(r => r.id === id);
    case 'strategies': return S.strat[id] || (S.strat[id] = { id, fav: false, status: '', note: '' });
    default: return null;
  }
}

function persist(store, obj, now = false) {
  if (!obj) return;
  if (store === 'pages') obj.updatedAt = Date.now();
  const run = () => db.put(store, obj).catch(e => toast('Erro ao salvar: ' + e.message));
  if (now) return run();
  later(store + ':' + obj.id, run);
}

// ---------------- Agenda do celular ----------------
async function loadEvents() {
  if (S.calPerm !== 'granted') return;
  try {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const tomorrow = new Date(start.getTime() + DAY);
    const weekEnd = new Date(start.getTime() + 8 * DAY);
    S.events = await N.eventsBetween(start, tomorrow);
    S.eventsWeek = await N.eventsBetween(tomorrow, weekEnd);
  } catch (e) {
    S.events = []; S.eventsWeek = [];
    toast('Não consegui ler a agenda: ' + (e.message || e));
  }
}

function focusGaps(events) {
  // Brechas de 45 min ou mais entre 8h e 18h, a partir de agora.
  const start = new Date(); start.setHours(8, 0, 0, 0);
  const end = new Date(); end.setHours(18, 0, 0, 0);
  let cursor = Math.max(start.getTime(), Date.now());
  const busy = (events || []).filter(e => !e.allDay).map(e => [e.start, e.end]).sort((a, b) => a[0] - b[0]);
  const gaps = [];
  for (const [s, e] of busy) {
    if (s - cursor >= 45 * 60000 && s <= end.getTime()) gaps.push([cursor, Math.min(s, end.getTime())]);
    cursor = Math.max(cursor, e);
  }
  if (end.getTime() - cursor >= 45 * 60000) gaps.push([cursor, end.getTime()]);
  return gaps.slice(0, 4);
}

// ---------------- Remédios e água ----------------
const followMin = () => (S.settings.doseFollowMin ?? 30);
const carryMin = () => (S.settings.carryMin ?? 60);
const KINDS = [['remedio', 'Remédio'], ['agua', 'Água'], ['outro', 'Outro']];

function dosesForDay(day) {
  const dk = day || (S.page && S.page.id) || todayKey();
  const out = [], cup = waterCopo();
  for (const m of S.meds) for (const t of (m.times || [])) {
    if (!/^\d{2}:\d{2}$/.test(t)) continue;
    const kind = m.kind || 'remedio';
    out.push({ key: `${m.id}@${t}`, medId: m.id, name: m.name || 'Sem nome', kind, time: t, carry: kind !== 'agua' && m.carry !== false, ...(kind === 'agua' ? { ml: cup } : {}) });
  }
  const tr = trainingFor(dk);
  if (tr) out.push({ key: `treino@${tr.time}`, medId: 'treino', name: 'Garrafa do treino', kind: 'agua', time: tr.time, carry: false, ml: tr.ml, once: true, treino: tr });
  return out.sort((a, b) => a.time.localeCompare(b.time) || a.name.localeCompare(b.name));
}
function atTime(day, hhmm) { const [hr, mi] = hhmm.split(':').map(Number); const d = new Date(day); d.setHours(hr, mi, 0, 0); return d; }

// Compromissos (não de dia inteiro) que cobrem o horário de um remédio: de 15 min antes do início até o fim.
function carryPlan(events) {
  const doses = dosesForDay().filter(d => d.carry);
  const res = [];
  if (!doses.length) return res;
  for (const e of (events || [])) {
    if (e.allDay || !(e.end > e.start)) continue;
    const day0 = new Date(e.start); day0.setHours(0, 0, 0, 0);
    for (let d = new Date(day0); d.getTime() < e.end; d = new Date(d.getTime() + DAY)) {
      const items = doses.filter(x => { const t = atTime(d, x.time).getTime(); return t >= e.start - 15 * 60000 && t < e.end; });
      if (items.length) res.push({ event: e, dayKey: todayKey(d), items, notifyAt: new Date(e.start - carryMin() * 60000) });
    }
  }
  return res;
}

function doseRow(d) {
  const p = S.page; const taken = (p.doses || {})[d.key];
  const isToday = p.id === todayKey();
  const late = isToday && !taken && Date.now() > atTime(new Date(), d.time).getTime();
  const st = taken ? `feito às ${hm(taken)}` : late ? (d.kind === 'agua' ? 'passou do horário' : 'ainda não marcado') : d.treino ? `treino às ${d.treino.start}, vá bebendo aos goles` : (d.carry && carryToday().has(d.key) ? 'levar junto' : '');
  const sub = [d.ml ? `${d.ml} mL` : '', st].filter(Boolean).join(' · ');
  return `<div class="dose-row ${taken ? 'done' : ''}"><span class="t">${d.time}</span><span class="nm">${h(d.name)}${sub ? `<div class="small" style="font-weight:500;${late || st === 'levar junto' ? 'color:var(--warn)' : ''}">${sub}</div>` : ''}</span><button class="circ ${taken ? 'on' : ''}" onclick="A.toggleDose('${d.key}')" aria-label="${taken ? 'Desmarcar' : 'Marcar'} ${h(d.name)} das ${d.time}">${taken ? svg('check', 16, 3) : ''}</button></div>`;
}
// Chaves das doses de hoje que caem dentro de um compromisso
function carryToday() {
  const out = new Set();
  for (const c of carryPlan(S.events)) if (c.dayKey === todayKey()) c.items.forEach(i => out.add(i.key));
  return out;
}


async function syncDoses() {
  await applyWaterPlan();
  if (!N.isNative()) return;
  const plan = await dosePlan();
  try { await N.syncDoseNotifications(plan); } catch (e) { toast('Erro ao agendar lembretes: ' + (e.message || e)); }
}
// Os avisos de remédio e água. Item já marcado hoje antes do horário não toca hoje.
async function dosePlan() {
  const doses = dosesForDay(todayKey()).filter(d => !d.once);
  const today = todayKey();
  const tp = S.page.id === today ? S.page : ((await db.get('pages', today)) || {});
  const takenToday = (tp && tp.doses) || {};
  const daily = doses.map(d => {
    const [hour, minute] = d.time.split(':').map(Number);
    const title = d.kind === 'agua' ? `Água: beba ${d.ml} mL` : `Hora de: ${d.name}`;
    const body = d.kind === 'agua' ? `${d.name}. Toque em Feito quando beber.` : `Horário das ${d.time}. Toque em Feito quando fizer.`;
    const skipToday = !!takenToday[d.key] && atTime(new Date(), d.time).getTime() > Date.now();
    return { key: d.key, hour, minute, title, body, skipToday, extra: { kind: 'dose', key: d.key, title, body } };
  });
  const once = [];
  const follow = followMin();
  if (follow > 0) {
    for (let i = 0; i < 7; i++) {
      const day = new Date(); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() + i);
      const dk = todayKey(day);
      for (const d of doses) {
        if (d.kind === 'agua' || (dk === today && takenToday[d.key])) continue;
        const title = `Ainda não marcou: ${d.name}`, body = `Era às ${d.time}. Já fez? Toque em Feito.`;
        once.push({ id: N.hashId(`fu:${d.key}:${dk}`), title, body, at: new Date(atTime(day, d.time).getTime() + follow * 60000), actions: true, extra: { kind: 'dose-followup', key: d.key, day: dk, title, body } });
      }
    }
  }
  for (let i = 0; i < 7; i++) {
    const day = new Date(); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() + i);
    const dk = todayKey(day), tr = trainingFor(dk); if (!tr) continue;
    const key = `treino@${tr.time}`; if (dk === today && takenToday[key]) continue;
    const title = `Treino às ${tr.start}: encha a garrafa`, body = `Leve ${tr.ml} mL e vá bebendo aos goles durante o treino. Toque em Feito quando terminar a garrafa.`;
    once.push({ id: N.hashId(`treino:${dk}`), title, body, at: atTime(day, tr.time), actions: true, extra: { kind: 'dose', key, day: dk, title, body } });
  }
  for (const c of carryPlan([...(S.events || []), ...(S.eventsWeek || [])])) {
    once.push({ id: N.hashId(`carry:${c.event.id}:${c.dayKey}`), title: 'Leve o remédio', body: `${c.items.map(i => `${i.name} (${i.time})`).join(', ')}. Você vai estar em "${c.event.title}" às ${hm(c.event.start)}.`, at: c.notifyAt, extra: { kind: 'carry' } });
  }
  return { daily, once };
}

async function markDose(key, day, value) {
  const page = S.page.id === day ? S.page : { ...newPage(day), ...((await db.get('pages', day)) || {}) };
  page.doses = page.doses || {};
  if (value) page.doses[key] = Date.now(); else delete page.doses[key];
  const dd = value && dosesForDay(day).find(x => x.key === key);
  if (dd && dd.ml) (page.aguaMl = page.aguaMl || {})[key] = dd.ml; else if (!value && page.aguaMl) delete page.aguaMl[key];
  page.updatedAt = Date.now();
  xpPage(page);
  await db.put('pages', page);
  checkWaterGoal(page);
  if (value) {
    await N.cancelIds([N.hashId(`fu:${key}:${day}`)]); await N.cancelSnooze(key);
    // Marcou antes do horário: refaz os avisos para o de hoje não tocar.
    const d = dd || dosesForDay(day).find(x => x.key === key);
    if (d && day === todayKey() && atTime(new Date(), d.time).getTime() > Date.now()) await syncDoses();
  } else await syncDoses();
}

async function onDoseAction(actionId, extra) {
  N.stopAlarm();
  if (extra && extra.kind === 'habito') {
    const hb = S.habits.find(x => x.id === extra.id);
    if (actionId === 'hab_feito' && hb) {
      if (!hb.days[extra.day]) { hb.days[extra.day] = 1; await db.put('habits', hb); habXp(hb, extra.day); }
      await syncHabits(); toast('Hábito marcado');
    } else if (actionId === 'hab_snooze') { await N.scheduleOnce('habsnz:' + extra.id, extra.title, extra.body, new Date(Date.now() + 15 * 60000)); toast('Aviso de novo em 15 min'); }
    S.tab = 'habitos'; S.openRoutine = null; S.drawer = false; render(); return;
  }
  if (extra && extra.kind === 'fixo') {
    lastPinKey = null; // o Android tira a notificação ao tocar: postar de novo
    if (S.page.id !== todayKey()) await loadPage(todayKey());
    if (actionId === 'fixo_tomei' && extra.dose) { await markDose(extra.dose, todayKey(), true); toast('Marcado como feito'); }
    else if (actionId === 'fixo_feito') await completeCurrent(extra);
    S.tab = 'hoje'; S.openRoutine = null; S.drawer = false; render(); return;
  }
  if (extra && String(extra.kind || '').startsWith('focus')) {
    if (S.focus && S.focus.phase === 'run' && focusLeft() <= 0) focusFinished();
    if (S.focus) { if (S.tab !== 'foco') { S.prevTab = S.tab; S.tab = 'foco'; } S.drawer = false; render(); }
    return;
  }
  if (extra && extra.key === 'resumo-semana') { S.tab = 'semana'; S.drawer = false; render(); return; }
  if (extra && String(extra.key || '').startsWith('manha:')) { if (S.page.id !== todayKey()) await loadPage(todayKey()); S.viewingPast = false; S.tab = 'hoje'; S.drawer = false; render(); window.scrollTo(0, 0); return; }
  if (extra && extra.key && actionId === 'taken') { await markDose(extra.key, extra.day || todayKey(), true); toast('Marcado como feito'); }
  else if (extra && extra.key && actionId === 'snooze') { await N.snoozeDose(extra, 15); toast('Aviso de novo em 15 min'); }
  if (S.page.id !== todayKey() && !S.viewingPast) await loadPage(todayKey());
  S.tab = 'hoje'; S.openRoutine = null; render();
}

function waterAutoBox(m) {
  const pl = waterPlan(), tr = trainingFor(todayKey());
  const sub = m.auto && pl ? planLine(pl, tr) : pl ? `Pela sua meta: ${pl.n} copos de ${pl.cup} mL, a cada ${durLabel(pl.step)}.` : 'Diga seu peso para o app calcular.';
  return `<div class="mt">${toggle(!!m.auto, 'Horários automáticos pela meta', `A.toggleWaterAuto('${m.id}')`, sub)}
    ${m.auto ? `<div class="pills" style="margin-top:6px">${(m.times || []).map(t => `<span class="pill on ro">${t}</span>`).join('')}</div>` : ''}
    <button class="linkbtn2" onclick="A.waterEditOpen()">Peso, dia a dia, copo e academia</button></div>`;
}
function toolRemedios(tipo = '') {
  const meds = !tipo ? S.meds : S.meds.filter(m => tipo === 'agua' ? m.kind === 'agua' : (m.kind || 'remedio') !== 'agua');
  const list = meds.map(m => `<div class="top3"><div class="row"><div class="grow">${input('meds', m.id, 'name', m.name, 'Nome e dose, ex.: Remédio X 10 mg')}</div><button class="icon" onclick="A.removeMed('${m.id}')">×</button></div>
    <div class="pills mt">${KINDS.map(([k, l]) => `<button class="pill ${(m.kind || 'remedio') === k ? 'on' : ''}" onclick="A.setMedKind('${m.id}', '${k}')">${l}</button>`).join('')}</div>
    ${(m.kind || 'remedio') === 'agua' ? waterAutoBox(m) : ''}
    ${(m.kind || 'remedio') === 'agua' && m.auto ? '' : `<div class="small mt">Horários</div>
    <div class="pills" style="margin-top:4px">${(m.times || []).map((t, i) => `<button class="pill on" onclick="A.removeTime('${m.id}', ${i})" title="Remover">${t} ×</button>`).join('') || '<span class="small">Nenhum horário ainda</span>'}</div>
    <div class="row mt"><input type="time" id="t-${m.id}" class="grow"><button class="mini" onclick="A.addTime('${m.id}')">+ horário</button></div>`}
    ${(m.kind || 'remedio') !== 'agua' ? toggle(m.carry !== false, 'Avisar para levar se eu tiver compromisso nesse horário', `A.toggleCarry('${m.id}')`) : ''}</div>`).join('');
  const body = S.settings.bodyChecks;
  const fromBody = body.length ? `<div class="card"><h2>Trazer do "Corpo em dia"</h2><p class="hint">Toque num item para virar um lembrete com horário. Ele sai da lista do Corpo em dia.</p>
    ${body.map((c, i) => `<div class="list-item"><div class="grow">${h(c)}</div><button class="mini ghost" onclick="A.bodyToMed(${i})">Trazer</button></div>`).join('')}</div>` : '';
  const opt = (v, cur, l) => `<option value="${v}" ${Number(cur) === v ? 'selected' : ''}>${l}</option>`;
  const exact = !N.isNative() ? '' : S.exact === 'granted'
    ? '<p class="small mt">Alarmes exatos: permitidos. Os avisos chegam na hora certa.</p>'
    : `<div class="alert mt">Para os avisos chegarem na hora exata, permita "Alarmes e lembretes" para este app.</div><button class="mt" style="width:100%" onclick="A.openExact()">Permitir alarmes exatos</button>`;
  return `<div class="card"><h2>${tipo === 'agua' ? 'Lembretes de água' : tipo ? 'Remédios' : 'Remédios e água'}</h2><p class="hint">Cada horário vira um aviso diário com o botão "Feito". Se você não marcar, o app avisa de novo. Se tiver um compromisso no horário, avisa antes para você levar.</p>
    <div class="row"><input class="grow" type="text" id="medInput" placeholder="${tipo === 'agua' ? 'Novo lembrete, ex.: Água ao longo do dia' : 'Novo item, ex.: Remédio X 10 mg'}" onkeydown="if(event.key==='Enter')A.addMed()"><button onclick="A.addMed()">+</button></div>
    <div class="mt">${list || '<p class="hint" style="margin:0">Nada cadastrado ainda.</p>'}</div></div>
  ${fromBody}
  <div class="card"><h2>Avisos</h2>
    <h3>Se eu não marcar "Feito", avisar de novo</h3><select onchange="A.setDoseSetting('doseFollowMin', this.value)">${opt(0, followMin(), 'Não avisar de novo')}${opt(15, followMin(), '15 min depois')}${opt(30, followMin(), '30 min depois')}${opt(60, followMin(), '1 hora depois')}</select>
    <h3>Aviso de levar o remédio</h3><select onchange="A.setDoseSetting('carryMin', this.value)">${opt(30, carryMin(), '30 min antes do compromisso')}${opt(60, carryMin(), '1 hora antes do compromisso')}${opt(90, carryMin(), '1h30 antes do compromisso')}${opt(120, carryMin(), '2 horas antes do compromisso')}</select>
    <p class="small mt">O aviso de levar usa a agenda do celular dos próximos 7 dias e se atualiza toda vez que você abre o app.</p>
    ${exact}</div>`;
}

const scrRemedios = () => scrDoses('remedio');
const scrAgua = () => scrDoses('agua');
function scrDoses(tipo) {
  const agua = tipo === 'agua', titulo = agua ? 'Água' : 'Remédios';
  const doses = dosesForDay().filter(d => agua ? d.kind === 'agua' : d.kind !== 'agua');
  const plus = `<button class="iconbtn" style="background:var(--accent-soft);color:var(--accent);border-radius:22px" onclick="A.medAdd('${tipo}')" aria-label="${agua ? 'Adicionar lembrete de água' : 'Adicionar remédio'}">${svg('plus', 22, 2.2)}</button>`;
  if (!doses.length) return [titulo, agua ? 'Meta, copos e lembretes' : 'Horários com aviso e botão Feito', (agua ? waterCard() : '') + toolRemedios(tipo), { right: plus }];
  const p = S.page; p.doses = p.doses || {}; const tk = p.doses;
  const isToday = p.id === todayKey();
  const n = doses.length, done = doses.filter(d => tk[d.key]).length;
  const parts = agua ? (waterGoal() ? `${fmtL(waterToday())} de ${fmtL(waterGoal())}` : '') : '';
  const bar = n <= 16
    ? `<div class="segbar" style="grid-template-columns:repeat(${n},minmax(0,1fr))">${doses.map(d => `<i class="${tk[d.key] ? 'on' : ''}"></i>`).join('')}</div>`
    : `<div class="segbar" style="grid-template-columns:1fr"><i style="background:linear-gradient(90deg,var(--accent) ${Math.round(100 * done / n)}%,var(--line2) 0)"></i></div>`;
  let hero = '';
  if (isToday) {
    const now = Date.now();
    const next = doses.find(d => !tk[d.key] && atTime(new Date(), d.time).getTime() > now - 2 * 3600000) || doses.find(d => !tk[d.key]);
    if (next) {
      const c = carryPlan(S.events).find(x => x.dayKey === todayKey() && x.items.some(i => i.key === next.key));
      const late = atTime(new Date(), next.time).getTime() < now;
      hero = `<div class="hero"><div class="row" style="align-items:flex-start"><div class="grow"><p class="eyebrow">${late ? 'Atrasado' : 'Próximo'} · ${next.time}</p><p class="bigname">${h(next.name)}</p></div>${c ? '<span class="tag warn">Levar junto</span>' : ''}</div>
        ${c ? `<p class="sub2 mt">Você vai estar em "${h(c.event.title)}" das ${hm(c.event.start)} às ${hm(c.event.end)}. O aviso de levar chega às ${hm(c.notifyAt.getTime())}.</p>` : ''}
        <div class="row mt" style="gap:10px"><button class="light" style="display:inline-flex;align-items:center;justify-content:center;gap:8px" onclick="A.toggleDose('${next.key}')">${svg('check', 18, 2.6)}Feito</button><button class="outline" onclick="A.snoozeNow('${next.key}')">Lembrar em 15 min</button></div></div>`;
    } else hero = `<div class="hero"><p class="eyebrow">Hoje</p><p class="bigname">Tudo marcado por hoje.</p></div>`;
  }
  const hr = d => Number(d.time.slice(0, 2));
  const grp = (lbl, list) => list.length ? `<p class="eyebrow" style="margin:12px 0 2px">${lbl}</p>${list.map(doseRow).join('')}` : '';
  const list = grp('Manhã', doses.filter(d => hr(d) < 12)) + grp('Tarde', doses.filter(d => hr(d) >= 12 && hr(d) < 18)) + grp('Noite', doses.filter(d => hr(d) >= 18));
  const body = `<div class="card"><div class="row" style="align-items:baseline"><p class="grow" style="margin:0;font-size:26px;font-weight:800">${done} <span style="font-size:16px;font-weight:600;color:var(--muted)">de ${n} hoje</span></p><span class="small" style="font-weight:600">${parts}</span></div>${bar}</div>
    ${hero}
    ${agua ? waterCard() : ''}
    <div class="card" style="padding-top:4px">${list}</div>
    <button class="ghost" style="width:100%;margin-bottom:12px" onclick="A.toggleMedEdit()">${S.medEdit ? 'Fechar edição' : 'Editar horários e avisos'}</button>
    ${S.medEdit ? toolRemedios(tipo) : ''}`;
  return [titulo, isToday ? 'Toque no círculo quando fizer' : `Página de ${fmtDateKey(p.id)}`, body, { right: plus }];
}

// ---------------- Próximo fixo na barra de notificações ----------------
// O que está em andamento nas 3 do dia: a primeira não feita, com o próximo passo da tarefa ligada.
function currentAction() {
  const p = S.page; if (!p) return null;
  const i = p.top3.findIndex(t => (t.t || '').trim() && !t.d);
  if (i < 0) return null;
  const t = p.top3[i];
  const task = t.task ? S.projects.find(x => x.id === t.task && !x.done) : null;
  const st = task ? nextStep(task) : null;
  return { top: i, title: t.t, step: st ? st.t : (t.s || ''), taskId: task ? task.id : null, stepIdx: st ? task.steps.indexOf(st) : null };
}
// Remédio: o primeiro não marcado de hoje. Água atrasada mais de 1 h sai da frente.
function pinnedDose() {
  const tk = (S.page && S.page.doses) || {};
  const now = Date.now();
  return dosesForDay().find(d => !tk[d.key] && !(d.kind === 'agua' && atTime(new Date(), d.time).getTime() < now - 3600000)) || null;
}
function pinnedPlan() {
  const st = S.settings;
  if (!st || st.pinOn === false || !S.page || S.page.id !== todayKey()) return null;
  const dose = pinnedDose();
  const cur = st.pinTasks === false ? null : currentAction();
  if (!dose && !cur) return null;
  const now = Date.now();
  const lines = [];
  let title, body, actionType;
  if (dose) {
    const late = atTime(new Date(), dose.time).getTime() < now;
    title = `${late ? 'Atrasado' : 'Próximo'}: ${dose.time} · ${dose.name}`;
    const c = dose.carry ? carryPlan(S.events).find(x => x.dayKey === todayKey() && x.items.some(i => i.key === dose.key)) : null;
    if (c) lines.push(`Leve junto: você vai estar em "${c.event.title}" às ${hm(c.event.start)}.`);
  }
  if (cur) {
    const curTxt = `${cur.title}${cur.step && cur.step !== cur.title ? ' — ' + cur.step : ''}`;
    if (dose) { body = `Agora: ${curTxt}`; lines.push(body); actionType = 'FIXO_DP'; }
    else { title = `Agora: ${cur.title}`; body = cur.step && cur.step !== cur.title ? `Passo: ${cur.step}` : 'Toque em Feito quando terminar.'; lines.push(body); actionType = 'FIXO_P'; }
  } else { body = lines[0] || 'Toque em Feito quando fizer.'; actionType = 'FIXO_D'; if (!lines.length) lines.push(body); }
  const nextEv = (S.events || []).filter(e => !e.allDay && e.start > now).sort((a, b) => a.start - b.start)[0];
  if (nextEv) lines.push(`Agenda: ${hm(nextEv.start)} ${nextEv.title}`);
  const { done, total } = progressToday();
  if (total) lines.push(`Hoje: ${done} de ${total} feitos.`);
  if (waterGoal()) lines.push(`Água: ${fmtL(waterToday())} de ${fmtL(waterGoal())}.`);
  return { title, body, big: lines.join('\n'), actionType, extra: { dose: dose ? dose.key : null, top: cur ? cur.top : null, taskId: cur ? cur.taskId : null, stepIdx: cur ? cur.stepIdx : null } };
}
// Cada vez que a notificação fixa é postada de novo, relógios (Amazfit/Zepp, Galaxy Watch) vibram.
// Por isso: nunca posta com o app aberto, e ao sair só posta se o conteúdo mudou ou se ela sumiu.
// A última versão postada fica guardada, para abrir e fechar o app não repostar nada.
let lastPinKey = null;
try { lastPinKey = localStorage.getItem('pin_key'); } catch (e) { }
function savePinKey(k) { lastPinKey = k; try { if (k == null) localStorage.removeItem('pin_key'); else localStorage.setItem('pin_key', k); } catch (e) { } }
// pinIO separado para os testes conseguirem simular o celular.
const pinIO = { native: () => N.isNative(), show: p => N.showPinned(p), clear: () => N.clearPinned(), visible: () => N.pinnedVisible() };
async function updatePinned(force = false) {
  if (!pinIO.native()) return;
  const plan = pinnedPlan();
  const key = JSON.stringify(plan);
  if (!plan) { // tirar não vibra nada: pode na hora
    if (key !== lastPinKey) { savePinKey(key); await Promise.resolve(pinIO.clear()).catch(() => { }); }
    return;
  }
  if (!force && document.visibilityState === 'visible') return;
  if (!force && key === lastPinKey && await pinIO.visible()) return;
  savePinKey(key);
  try { await pinIO.show(plan); } catch (e) { savePinKey(null); }
}
// Botão "Feito" da notificação fixa: marca o passo da tarefa ou a prioridade.
async function completeCurrent(x) {
  const task = x.taskId ? S.projects.find(t => t.id === x.taskId) : null;
  if (task && x.stepIdx != null && task.steps[x.stepIdx]) {
    task.steps[x.stepIdx].d = true; stepXp(task, x.stepIdx);
    let next = null;
    if (!nextStep(task)) next = await finishTask(task);
    else { await db.put('projects', task); await syncTopForTask(task); }
    toast(task.done ? `Tarefa concluída: ${task.title}${next ? '. ' + nextLabel(next) : ''}` : 'Passo feito');
  } else if (x.top != null && S.page.top3[x.top]) {
    S.page.top3[x.top].d = true; await savePage(); toast('Feito');
  }
}

// ---------------- Backup no Google Drive ----------------
const DRIVE_KEYS = ['driveUri', 'driveName', 'lastDriveBackup', 'driveError'];
const AUTO_BACKUP_MS = 6 * 3600000;

// Dados para backup, sem o que só vale neste aparelho (arquivo do Drive conectado).
async function backupPayload() {
  const data = await exportAll();
  data.appVersion = S.appVersion || VERSION;
  data.stores.settings = (data.stores.settings || []).map(o => { const c = { ...o }; DRIVE_KEYS.forEach(k => delete c[k]); return c; });
  return data;
}

async function driveBackup(silent = false) {
  if (!S.settings.driveUri || S.driveBusy) return false;
  S.driveBusy = true;
  try {
    const text = JSON.stringify(await backupPayload());
    await N.drive.write(S.settings.driveUri, text);
    const back = await N.drive.read(S.settings.driveUri).catch(() => null);
    if (back && back.data) {
      const parsed = JSON.parse(back.data);
      if (!parsed || parsed.app !== 'tdah-vida-real') throw new Error('o arquivo gravado não confere');
    }
    S.settings.lastDriveBackup = Date.now(); S.settings.lastBackup = Date.now(); S.settings.driveError = null;
    await db.put('settings', S.settings);
    if (!silent) toast('Backup salvo no Google Drive');
    return true;
  } catch (e) {
    S.settings.driveError = String(e.message || e);
    await db.put('settings', S.settings);
    if (!silent) toast('Backup no Drive falhou: ' + S.settings.driveError);
    return false;
  } finally { S.driveBusy = false; }
}

function maybeAutoBackup(maxAge = AUTO_BACKUP_MS) {
  if (!N.isNative() || !S.settings.driveUri) return;
  if (Date.now() - (S.settings.lastDriveBackup || 0) < maxAge) return;
  driveBackup(true).then(() => { if (S.tab === 'ajustes' || S.tab === 'hoje') render(); });
}

function driveCard() {
  const s = S.settings;
  if (!N.isNative()) return `<div class="card"><h2>Backup no Google Drive</h2><p class="hint" style="margin:0">Disponível no app Android.</p></div>`;
  const when = s.lastDriveBackup ? new Date(s.lastDriveBackup).toLocaleString('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'ainda não';
  if (!s.driveUri) {
    return `<div class="card"><h2>Backup no Google Drive</h2>
      <p class="hint">Conecte um arquivo no seu Google Drive. O app grava o backup nele sozinho, enquanto você usa, e você restaura se reinstalar ou trocar de celular.</p>
      <ol class="small" style="padding-left:18px;margin:0 0 10px"><li>Toque em Conectar Google Drive.</li><li>Na tela que abrir, toque no menu ☰ e escolha <b>Drive</b> (a sua conta).</li><li>Escolha a pasta e toque em <b>Salvar</b>.</li></ol>
      <button style="width:100%" onclick="A.connectDrive()" ${S.driveBusy ? 'disabled' : ''}>Conectar Google Drive</button>
      <button class="ghost mt" style="width:100%" onclick="A.restoreDrive()">Restaurar do Google Drive</button></div>`;
  }
  return `<div class="card"><h2>Backup no Google Drive</h2>
    <p style="margin:0 0 6px">Conectado: <b>${h(s.driveName || 'arquivo do Drive')}</b></p>
    <p class="hint">Último backup: ${when}. O app grava sozinho a cada 6 horas de uso.</p>
    ${s.driveError ? `<div class="alert" style="margin-bottom:10px">O último backup falhou: ${h(s.driveError)}. Tente de novo ou conecte o arquivo outra vez.</div>` : ''}
    <button style="width:100%" onclick="A.backupNow()" ${S.driveBusy ? 'disabled' : ''}>Fazer backup agora</button>
    <div class="row mt"><button class="ghost grow" onclick="A.connectDrive()">Trocar arquivo</button><button class="ghost grow" onclick="A.disconnectDrive()">Desconectar</button></div>
    <button class="ghost mt" style="width:100%" onclick="A.restoreDrive()">Restaurar do Google Drive</button></div>`;
}

// ---------------- Notificações ----------------
async function syncNotifications() {
  if (!N.isNative()) return;
  S.notif = await N.notificationsAllowed(false);
  if (!S.notif) return;
  await N.syncRoutineReminders(S.routines);
  for (const r of S.reminders) {
    if (!r.done && r.at) await N.scheduleOnce(r.id, 'Lembrete', r.title, new Date(r.at));
    else await N.cancelOnce(r.id);
  }
  await syncDoses();
  await syncHabits();
  await scheduleWeekNotif();
  await scheduleMorning();
}

// ---------------- Componentes ----------------
function check(on, label, action, sub = '') {
  return `<div class="check ${on ? 'on' : ''}" onclick="${action}"><div class="box"></div><div class="grow"><div class="lbl">${label}</div>${sub ? `<div class="small">${sub}</div>` : ''}</div></div>`;
}
// Opção liga/desliga (sem riscar o texto quando marcada)
function toggle(on, label, action, sub = '') { return check(on, label, action, sub).replace('class="check ', 'class="check toggle '); }
const fieldAttr = (store, id, path) => `oninput="A.field('${store}', ${typeof id === 'number' ? id : `'${id}'`}, '${path}', this.value)"`;
function input(store, id, path, value, ph = '') {
  return `<input type="text" value="${h(value)}" placeholder="${h(ph)}" ${fieldAttr(store, id, path)}>`;
}
function area(store, id, path, value, ph = '', rows = 3) {
  return `<textarea rows="${rows}" placeholder="${h(ph)}" ${fieldAttr(store, id, path)}>${h(value)}</textarea>`;
}

const MIC = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="vertical-align:-3px"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
const ICONS = {
  hoje: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  remedios: '<path d="M10.5 20.5a4.95 4.95 0 0 1-7-7l6-6a4.95 4.95 0 0 1 7 7z"/><path d="M8.5 8.5l7 7"/>',
  rotinas: '<path d="M4 12a8 8 0 0 1 13.7-5.7L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.7L4 15.5M4 20v-4.5h4.5"/>',
  guia: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  assistente: '<path d="M12 3l1.8 4.6L18.5 9.4l-4.7 1.8L12 16l-1.8-4.8L5.5 9.4l4.7-1.8z"/><path d="M18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z"/>',
  foco: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6M12 2v3"/>',
  busca: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/>',
  agua: '<path d="M12 3.5s6 6.4 6 10.6a6 6 0 0 1-12 0c0-4.2 6-10.6 6-10.6z"/><path d="M9.2 14.6a3 3 0 0 0 2.6 2.6"/>',
  calendario: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"/>',
  pontos: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5.5a2.5 2.5 0 0 0 2.6 3.9M16 6h2.5a2.5 2.5 0 0 1-2.6 3.9M12 13v4M8.5 20h7M10 17h4v3h-4z"/>',
  play: '<path d="M7 5l12 7-12 7z" fill="currentColor"/>',
  tutorial: '<circle cx="12" cy="12" r="9"/><path d="M10 8.6l5.2 3.4-5.2 3.4z"/>',
  juntos: '<circle cx="9" cy="8" r="3"/><path d="M3.5 20a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.4"/><path d="M15.6 14.3A4.6 4.6 0 0 1 21 19"/>',
  semana: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  tarefas: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
  ideias: '<path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2z"/>',
  habitos: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><path d="M15 17.5l2 2 4-4"/>',
  lembretes: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  agenda: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M9.5 15.5l2 2 3.5-4"/>',
  kit: '<path d="M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.4l-5.2 2.8 1-5.9L3.5 9.2l5.9-.8z"/>',
  menu: '<path d="M4 7h16M4 12h10M4 17h16"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  send: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  check: '<path d="M5 13l4 4L19 7"/>',
  dump: '<path d="M4 4h16v12H5.2L4 17.2z"/><path d="M8 9h8M8 12h5"/>',
  cloud: '<path d="M17.5 19a4.5 4.5 0 1 0-1.4-8.8A6 6 0 0 0 4.5 12 3.5 3.5 0 0 0 6 19z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  compras: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2.5 3.5h3l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.4a1.5 1.5 0 0 0 1.5-1.2L21 7.5H6.4"/>',
  camera: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.4-2h4.6l1.4 2h1.8A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3.5"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  pin: '<path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/>',
  importa: '<path d="M4 5h16l-6 7.5V18l-4 2v-7.5z"/>',
  respirar: '<path d="M3 8h9a3 3 0 1 0-3-3M3 12h13a3 3 0 1 1-3 3M3 16h6"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>',
};
const svg = (k, size = 22, sw = 2) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg>`;

function nav() {
  const b = (k, l) => `<button class="${S.tab === k ? 'on' : ''}" onclick="A.tab('${k}')"><span class="icw">${svg(k)}</span>${l}</button>`;
  return `<nav class="tabs">${b('hoje', 'Hoje')}${b('remedios', 'Remédios')}<button class="fab" onclick="A.fab()" aria-label="Falar com o assistente">${svg('mic', 26)}</button>${b('rotinas', 'Rotinas')}${b('guia', 'Guia')}</nav>`;
}

function sinceLabel(ms) {
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 60) return min <= 1 ? 'agora' : `há ${min} min`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `há ${hr} h`;
  const d = Math.round(hr / 24);
  return `há ${d} ${d === 1 ? 'dia' : 'dias'}`;
}

function backupLine() {
  const s = S.settings;
  if (s.driveUri && s.driveError) return 'Backup no Drive falhou';
  if (s.driveUri && s.lastDriveBackup) return `Backup no Drive ${sinceLabel(s.lastDriveBackup)}`;
  if (s.lastBackup) return `Último backup ${sinceLabel(s.lastBackup)}`;
  return 'Sem backup ainda';
}

function drawer() {
  if (!S.drawer) return '';
  const s = S.settings;
  const dz = dosesForDay(); const tk = (S.page.id === todayKey() && S.page.doses) || {};
  const dzR = dz.filter(d => d.kind !== 'agua');
  const remToday = S.reminders.filter(r => !r.done && r.at && dueLabel(r.at).startsWith('hoje')).length;
  const ideas = S.ideas.filter(i => !i.done).length;
  const favs = Object.values(S.strat).filter(x => x.fav).length;
  const openProj = activeTasks().length;
  const focusCnt = S.focus && ['run', 'paused'].includes(S.focus.phase) ? fmtClock(focusLeft()) : '';
  const item = (k, label, cnt = '', act = null) => `<button class="item ${S.tab === k ? 'on' : ''}" onclick="${act || `A.tab('${k}')`}">${svg(k)}<span>${label}</span>${cnt !== '' && cnt !== 0 ? `<span class="cnt">${cnt}</span>` : ''}</button>`;
  return `<div class="scrim" onclick="A.menu(false)"></div><nav class="drawer" aria-label="Menu">
    <div class="who"><div class="avatar">${h((s.name || '?').trim().charAt(0).toUpperCase())}</div><div class="grow"><div style="font-weight:800;font-size:16px">${h(s.name || 'Bem-vindo')}</div><div class="small">${backupLine()}</div></div></div>
    <p class="grp">Dia a dia</p>
    ${item('hoje', 'Hoje')}${item('importa', 'Só o que importa')}${item('respirar', 'Respirar')}${item('busca', 'Buscar', '', 'A.openSearch()')}${item('remedios', 'Remédios', dzR.length ? `${dzR.filter(d => tk[d.key]).length}/${dzR.length}` : '')}${item('agua', 'Água', waterGoal() ? fmtL(waterToday()) : '')}${item('rotinas', 'Rotinas')}${item('assistente', 'Assistente', '', 'A.openAssistant()')}${item('foco', 'Bloco de foco', focusCnt)}
    <p class="grp">Organizar</p>
    ${item('calendario', 'Calendário')}${item('semana', 'Semana')}${item('tarefas', 'Prioridades', openProj)}${item('ideias', 'Ideias', ideas)}${item('habitos', 'Hábitos')}${item('lembretes', 'Lembretes', remToday ? `${remToday} hoje` : '')}${item('compras', 'Compras', comprasAbertas().length || '')}${item('pontos', 'Pontos e recompensas', S.xp && xpOn() ? `nível ${xpLevel()}` : '')}
    <p class="grp">Juntos e aprender</p>
    ${item('agenda', 'Agenda da casa')}${item('tutorial', 'Como usar (tutorial)', '', 'A.openTutorial()')}${item('guia', 'Guia · 100 estratégias', '', 'A.openGuide()')}${item('kit', 'Meu kit', favs, "A.openKit()")}
    <div class="foot">${item('ajustes', 'Ajustes')}<p class="small" style="margin:6px 14px 0">versão ${h(S.appVersion || VERSION)}</p></div>
  </nav>`;
}

// ---------------- Tela: Hoje ----------------
function welcomeCard() {
  return `<div class="card"><h2>Bem-vindo</h2><p class="hint">Como você quer ser chamado? Se já tem um arquivo de perfil ou backup, importe e o app fica pronto.</p>
  <div class="row"><input class="grow" type="text" id="nameInput" placeholder="Seu nome"><button onclick="A.saveName()">Salvar</button></div>
  <button class="ghost mt" onclick="A.pickImport('merge')">Importar perfil ou backup</button>
  <button class="ghost mt" onclick="A.startOnboarding()">Configuração guiada</button></div>`;
}

// ---------------- Aviso de versão nova ----------------
const hasUpdate = () => !!(S.currentVer && S.update && isNewer(S.update.version, S.currentVer));
async function maybeCheckUpdate(force = false) {
  if (S.daPlay) { if (force) toast('As atualizações chegam pela Play Store.'); return; }
  if (!force && S.settings.updateCheck === false) return;
  if (!S.currentVer) { if (force) toast('A procura por versão nova funciona no app Android.'); return; }
  if (force) { S.updateBusy = true; render(); }
  try {
    const info = await checkUpdate({ force });
    if (info) S.update = info;
    if (hasUpdate() && S.settings.updateNotified !== S.update.version) {
      S.settings.updateNotified = S.update.version; await db.put('settings', S.settings);
      await N.scheduleOnce('versao-nova', 'Versão nova do app', `A ${S.update.version} está disponível. Toque para ver as novidades.`, new Date(Date.now() + 2000), false);
    }
    if (force) toast(hasUpdate() ? `Versão ${S.update.version} disponível` : 'Você já está na última versão');
  } catch (e) { if (force) toast('Não consegui ver agora: ' + (e.message || e)); }
  S.updateBusy = false; render();
}
function updateCard() {
  if (S.daPlay || !hasUpdate() || S.settings.updateCheck === false) return '';
  const u = S.update, snooze = (S.settings.updateSnooze || {})[u.version];
  if (snooze && Date.now() < snooze) return '';
  return `<div class="hero upd"><p class="eyebrow">Versão nova</p><p class="bigname">TDAH na Vida Real ${h(u.version)}</p>
    ${u.notes && u.notes.length ? `<ul class="updnotes">${u.notes.map(n => `<li>${h(n)}</li>`).join('')}</ul>` : ''}
    <p class="sub2" style="margin-top:8px">Instale por cima: seus dados continuam no celular.</p>
    <div class="row" style="margin-top:12px;gap:8px"><a class="abtn light" href="${h(u.url)}" target="_blank" rel="noopener">Baixar e instalar</a><button class="outline" onclick="A.updateLater()">Depois</button></div></div>`;
}

function backupNudge() {
  if (S.settings.driveUri && S.settings.driveError) {
    return `<div class="card row"><div class="grow small">O backup no Google Drive falhou.</div><button class="mini" onclick="A.tab('ajustes')">Resolver</button></div>`;
  }
  const last = S.settings.lastBackup;
  const hasData = S.settings.name || S.logs.length || S.ideas.length;
  if (!hasData) return '';
  const days = last ? Math.floor((Date.now() - last) / DAY) : null;
  if (days !== null && days < 14) return '';
  return `<div class="card row"><div class="grow small">${days === null ? 'Você ainda não fez backup dos dados.' : `Último backup há ${days} dias.`}</div><button class="mini" onclick="A.exportData()">Fazer backup</button></div>`;
}

function agendaCard() {
  if (!N.isNative()) return `<div class="card"><h2>Agenda de hoje</h2><p class="hint" style="margin:0">A agenda do celular aparece aqui no app Android.</p></div>`;
  if (S.calPerm !== 'granted') {
    return `<div class="card"><h2>Agenda de hoje</h2><p class="hint">Conecte a agenda do celular para ver aqui seus compromissos pessoais e do trabalho, de todas as contas sincronizadas no aparelho.</p><button onclick="A.connectCalendar()">Conectar agenda</button></div>`;
  }
  const ev = S.events || [];
  const house = S.settings.houseCalendarId;
  const casaTag = e => (house && e.calendarId === house) ? ' <span class="tag">Casa</span>' : '';
  const list = ev.length
    ? ev.map(e => `<div class="ev"><div class="t">${e.allDay ? 'dia' : hm(e.start)}</div>${e.color ? `<div class="dot" style="background:${h(e.color)}"></div>` : ''}<div class="grow">${h(e.title)}${casaTag(e)}${e.location ? `<div class="small">${h(e.location)}</div>` : ''}</div></div>`).join('')
    : '<p class="hint" style="margin:0">Nada na agenda hoje.</p>';
  const houseHtml = !house
    ? `<button class="ghost mini mt" onclick="A.tab('ajustes')">Configurar agenda da casa</button>`
    : S.houseForm ? houseFormHtml()
    : `<button class="ghost mini mt" onclick="A.openHouseForm()">+ Compromisso da casa</button>`;
  const gaps = focusGaps(ev);
  const gapsHtml = gaps.length ? `<h3>Brechas para foco</h3><div class="pills">${gaps.map(([a, b]) => `<span class="tag">${hm(a)}–${hm(b)}</span>`).join('')}</div>` : '';
  const wk = S.eventsWeek || [];
  let weekHtml = '';
  if (wk.length) {
    const byDay = {};
    for (const e of wk) { const k = todayKey(new Date(e.start)); (byDay[k] = byDay[k] || []).push(e); }
    const hk = S.settings.houseCalendarId;
    weekHtml = `<details class="mt"><summary style="font-size:15px">Próximos 7 dias (${wk.length})</summary>${Object.keys(byDay).sort().map(k => `<h3>${cap(fmtDateKey(k))}</h3>${byDay[k].map(e => `<div class="ev"><div class="t">${e.allDay ? 'dia' : hm(e.start)}</div><div class="grow">${h(e.title)}${hk && e.calendarId === hk ? ' <span class="tag">Casa</span>' : ''}</div></div>`).join('')}`).join('')}</details>`;
  }
  return `<div class="card"><div class="row"><h2 class="grow" style="margin:0">Agenda de hoje</h2><button class="icon" onclick="A.refreshEvents()" title="Atualizar">⟳</button></div><div class="mt">${list}</div>${gapsHtml}${weekHtml}${houseHtml}</div>`;
}

function houseFormHtml() {
  const d = new Date(Date.now() + 60 * 60000); d.setMinutes(0, 0, 0);
  const local = `${todayKey(d)}T${pad(d.getHours())}:00`;
  return `<div class="top3 mt"><h3 style="margin-top:0">Compromisso da casa</h3><p class="small" style="margin-top:0">Vai para "${h(S.settings.houseCalendarTitle || 'Agenda da casa')}" e aparece no celular de quem compartilha a agenda.</p>
    <div class="stack"><input type="text" id="hTitle" placeholder="O quê, ex.: reunião da escola"><input type="datetime-local" id="hStart" value="${local}">
    <select id="hDur">${[[30, '30 min'], [60, '1 hora'], [90, '1h30'], [120, '2 horas'], [180, '3 horas']].map(([v, l]) => `<option value="${v}" ${v === 60 ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <input type="text" id="hLoc" placeholder="Local (opcional)"></div>
    <div class="row mt"><button class="ghost" onclick="A.closeHouseForm()">Cancelar</button><div class="grow"></div><button onclick="A.saveHouseEvent()">Salvar na agenda</button></div></div>`;
}

async function createHouseEvent({ title, start, durMin = 60, location = '' }) {
  if (!S.settings.houseCalendarId) throw new Error('Agenda da casa não configurada. Escolha em Ajustes.');
  if (!(start instanceof Date) || isNaN(start)) throw new Error('Data e hora inválidas.');
  const end = new Date(start.getTime() + (Number(durMin) || 60) * 60000);
  await N.createCalendarEvent({ calendarId: S.settings.houseCalendarId, title, start, end, location, description: `Criado no app TDAH na Vida Real por ${S.settings.name || 'alguém da casa'}.`, alertMin: 30 });
  await loadEvents(); await syncDoses();
  return `Compromisso criado na agenda da casa: ${title} (${start.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })} às ${hm(start.getTime())}).`;
}

function dueLabel(at) {
  if (!at) return 'sem data';
  const d = new Date(at); if (isNaN(d)) return h(at);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const that = new Date(d); that.setHours(0, 0, 0, 0);
  const diff = Math.round((that - today) / DAY);
  const time = (d.getHours() || d.getMinutes()) ? ' ' + hm(d) : '';
  if (diff === 0) return 'hoje' + time;
  if (diff === 1) return 'amanhã' + time;
  if (diff > 1 && diff < 7) return `em ${diff} dias`;
  if (diff < 0) return 'já passou';
  return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }) + time;
}

function sortedReminders() {
  return [...S.reminders].sort((a, b) => (a.done - b.done) || ((a.at ? new Date(a.at).getTime() : 9e15) - (b.at ? new Date(b.at).getTime() : 9e15)));
}


function progressToday() {
  const p = S.page;
  const tops = p.top3.filter(t => (t.t || '').trim());
  const dz = dosesForDay(); const tk = p.doses || {};
  const body = S.settings.bodyChecks;
  const total = tops.length + dz.length + body.length;
  const done = tops.filter(t => t.d).length + dz.filter(d => tk[d.key]).length + body.filter(c => p.body[c]).length;
  return { done, total };
}
function ringSvg(done, total, size = 64, stroke = 7, color = 'var(--hero-chip)', track = 'rgba(255,255,255,.2)') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, f = total ? Math.min(1, done / total) : 0;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
}
function quickActions() {
  const q = (icon, label, act, warm = false) => `<button onclick="${act}"><span class="qi ${warm ? 'warm' : ''}">${svg(icon)}</span>${label}</button>`;
  const bad = S.page.bad;
  return `<div class="quick">${q('dump', 'Descarregar', 'A.quickDump()')}${q('foco', 'Foco 25', 'A.focusStart(25)')}${bad ? q('hoje', 'Dia normal', 'A.setBad(false)') : q('cloud', 'Dia ruim', 'A.setBad(true)', true)}${q('plus', 'Anotar', 'A.newTask()')}</div>`;
}

// ---------------- Humor em 1 toque ----------------
// pick: os dias viram botões para marcar ou mudar o humor daquele dia.
function moodWeek(size = 22, pick = false) {
  return `<div class="moodweek">${lastDays().map(k => {
    const pg = pageFor(k); const m = pg && pg.mood; const d = keyToDate(k);
    const inner = `${m ? face(m, size) : '<i class="mdot"></i>'}<small>${'DSTQQSS'[d.getDay()]}</small>`;
    const cls = `${k === todayKey() ? 'today' : ''} ${S.moodPick === k ? 'pick' : ''}`;
    return pick
      ? `<button class="${cls}" onclick="A.moodPickDay('${k}')" aria-label="${h(cap(fmtDateKey(k)))}: ${h(moodOf(m) ? moodOf(m)[1] : 'sem humor')}. Toque para ${m ? 'mudar' : 'marcar'}">${inner}</button>`
      : `<div class="${cls}" title="${h(moodOf(m) ? moodOf(m)[1] : 'sem registro')}">${inner}</div>`;
  }).join('')}</div>`;
}
// Marcar o humor de outro dia (esqueceu ontem, por exemplo).
function moodPicker() {
  const k = S.moodPick; if (!k) return '';
  const cur = (pageFor(k) || {}).mood;
  return `<div class="moodpick"><p class="small" style="margin:0 0 6px;font-weight:700">Como foi ${h(fmtDateKey(k))}?</p>
    <div class="mfaces">${MOODS.map(([m, l]) => `<button class="${cur === m ? 'on' : ''}" onclick="A.setMoodFor('${k}', '${m}')" aria-label="${l}" title="${l}">${face(m, 30)}</button>`).join('')}</div>
    <button class="ghost mini mt" onclick="A.moodPickDay(null)">Cancelar</button></div>`;
}

// ---------------- Resumo da semana ----------------
function weekStats() {
  const days = lastDays(); const start = keyToDate(days[0]).getTime();
  const doneTasks = S.projects.filter(t => t.done && !t.skipped && (t.doneAt || 0) >= start);
  let top = 0, topT = 0, doses = 0, used = 0, feitos = 0, moods = 0, focusMin = 0, focusN = 0;
  const score = {};
  for (const k of days) {
    const pg = pageFor(k); if (!pg) continue; used++;
    const tt = (pg.top3 || []).filter(t => (t.t || '').trim());
    topT += tt.length; top += tt.filter(t => t.d).length;
    doses += Object.values(pg.doses || {}).filter(Boolean).length;
    feitos += (pg.done || []).length; if (pg.mood) moods++;
    focusMin += pg.focusMin || 0; focusN += pg.focusN || 0;
    score[k] = tt.filter(t => t.d).length + (pg.done || []).length;
  }
  for (const t of doneTasks) { const k = todayKey(new Date(t.doneAt)); score[k] = (score[k] || 0) + 1; }
  const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  const perDay = dosesForDay(todayKey()).filter(d => !d.once).length;
  return { days, doneTasks, top, topT, doses, dosePct: perDay && used ? Math.min(100, Math.round(100 * doses / (perDay * used))) : null, feitos, moods, focusMin, focusN, best: best && best[1] > 0 ? best[0] : null };
}
const weekId = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 7) % 7)); return todayKey(d); }; // domingo da semana
function showWeekOnHoje() {
  if (S.settings.weekSummary === false) return false;
  const d = new Date(), wd = d.getDay(), hr = d.getHours();
  const id = wd === 1 ? todayKey(new Date(Date.now() - DAY)) : weekId();
  return ((wd === 0 && hr >= 17) || (wd === 1 && hr < 12)) && S.settings.weekSeen !== id;
}
function weekSummaryCard(onHoje = false) {
  const st = weekStats();
  const a = keyToDate(st.days[0]), z = keyToDate(st.days[6]);
  const f = d => d.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'numeric' }).replace('.', '');
  const tile = (n, l) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`;
  const best = st.best ? keyToDate(st.best).toLocaleDateString('pt-BR', { weekday: 'long' }) : '';
  return `<div class="card weekcard"><div class="row"><h2 class="grow" style="margin:0">Sua semana</h2>${onHoje ? '<button class="icon" onclick="A.weekDismiss()" aria-label="Fechar">×</button>' : ''}</div>
    <p class="hint mt">Últimos 7 dias, de ${f(a)} a ${f(z)}.</p>
    <div class="stats">${tile(st.doneTasks.length, st.doneTasks.length === 1 ? 'tarefa concluída' : 'tarefas concluídas')}${tile(st.topT ? `${st.top}/${st.topT}` : '0', 'das 3 do dia')}${st.dosePct !== null ? tile(st.dosePct + '%', 'remédios e água') : tile(st.doses, 'horários marcados')}${tile(st.feitos, 'no Feito hoje')}</div>
    ${st.moods ? `<p class="eyebrow" style="margin-top:14px">Humor</p>${moodWeek()}` : ''}
    ${st.focusN ? `<p class="small mt" style="margin-bottom:0">Foco: <b>${fmtMin(st.focusMin)}</b> em ${st.focusN} ${st.focusN === 1 ? 'bloco' : 'blocos'}.</p>` : ''}
    ${best ? `<p class="small mt" style="margin-bottom:0">Dia que mais rendeu: <b>${best}</b>.</p>` : ''}
    ${S.habits.length ? `<p class="eyebrow" style="margin-top:14px">Hábitos</p>${S.habits.map(hb => { const n = st.days.filter(k => hb.days && hb.days[k]).length, g = Math.min(7, hb.goal || 7); return `<div class="small" style="padding:2px 0">${n >= g ? '✓' : '·'} ${h(hb.t)}: <b>${n}</b> de ${g}</div>`; }).join('')}` : ''}
    ${st.doneTasks.length ? `<details class="mt"><summary style="font-size:14px">O que você concluiu (${st.doneTasks.length})</summary><div class="mt">${st.doneTasks.slice(0, 12).map(t => `<div class="small" style="padding:3px 0">${cdot(taskCat(t))}${h(t.title)}</div>`).join('')}</div></details>` : ''}
    ${hasAI() ? `<button class="${onHoje ? 'light' : 'ghost'} mt" style="width:100%" onclick="A.askWeek()">${svg('assistente', 16)} Resumo com a IA</button>` : ''}
    ${onHoje ? `<button class="ghost mini mt" onclick="A.tab('semana')">Abrir a revisão da semana</button>` : ''}</div>`;
}
async function scheduleWeekNotif() {
  if (!N.isNative()) return;
  if (S.settings.weekSummary === false) return N.cancelOnce('resumo-semana');
  const at = new Date(); at.setHours(19, 0, 0, 0); at.setDate(at.getDate() + ((7 - at.getDay()) % 7));
  if (at <= new Date()) at.setDate(at.getDate() + 7);
  await N.scheduleOnce('resumo-semana', 'Sua semana', 'O resumo da semana está pronto. Toque para ver.', at, false);
}

// Página com alguma marca do dia (para a lista de páginas anteriores).
function pageHasContent(p) {
  return !!(p.dump || p.good || p.bad || p.mood || p.focusN || (p.done && p.done.length) || (p.top3 || []).some(t => (t.t || '').trim())
    || Object.values(p.doses || {}).some(Boolean) || (p.aguaExtra || []).length || Object.values(p.body || {}).some(Boolean));
}
function pastSummary(p, k) {
  const parts = [], m = p.mood && moodOf(p.mood);
  if (m) parts.push(m[1]);
  const tops = (p.top3 || []).filter(t => (t.t || '').trim());
  if (tops.length) parts.push(`${tops.filter(t => t.d).length}/${tops.length} prioridades`);
  const nd = Object.values(p.doses || {}).filter(Boolean).length;
  if (nd) parts.push(`${nd} ${nd === 1 ? 'remédio ou água' : 'remédios e água'}`);
  const nh = S.habits.filter(hb => hb.days && hb.days[k]).length;
  if (nh) parts.push(`${nh} ${nh === 1 ? 'hábito' : 'hábitos'}`);
  const nr = (S.logs || []).filter(l => l.at && todayKey(new Date(l.at)) === k).length;
  if (nr) parts.push(`${nr} ${nr === 1 ? 'rotina' : 'rotinas'}`);
  if ((p.done || []).length) parts.push(`${p.done.length} no Feito hoje`);
  if (p.focusN) parts.push(`${p.focusN} ${p.focusN === 1 ? 'bloco' : 'blocos'} de foco`);
  if (p.bad) parts.push('dia ruim');
  return parts.join(' · ');
}

function badDay() {
  const p = S.page, id = p.id;
  return `<div class="card"><h2>Dia ruim</h2><p class="hint">Hoje o objetivo é só atravessar o dia. Marcou estas cinco, o dia está cumprido.</p>
  ${BAD_DAY_CHECKS.map((c, i) => check(!!p.badChecks[i], h(c), `A.toggleBadCheck(${i})`)).join('')}
  <h3>A tarefa de hoje foi</h3>${input('pages', id, 'badTask', p.badTask, '')}
  <h3>O que eu preciso amanhã para o dia ser um pouco melhor</h3>${input('pages', id, 'badTomorrow', p.badTomorrow, 'Dormir cedo, pedir ajuda, adiar algo…')}
  <div class="alert mt">Se os dias ruins viram semanas, ou aparecem pensamentos de se machucar, procure ajuda. CVV: 188, gratuito e 24 horas. Emergência: SAMU 192.</div></div>`;
}


// ---------------- Hoje (1.9: uma tela só com o que importa agora) ----------------
const PERIODS = [['manha', 'Manhã', 12], ['tarde', 'Tarde', 18], ['noite', 'Noite', 24]];
const perName = k => (PERIODS.find(x => x[0] === k) || [null, 'Sem horário'])[1];
const perOfHour = hr => (hr < 12 ? 'manha' : hr < 18 ? 'tarde' : 'noite');
const perOfTime = hhmm => perOfHour(Number(String(hhmm).split(':')[0]));
const isTodayPage = () => S.page && S.page.id === todayKey() && !S.viewingPast;

// O cartão de cima: o progresso do dia e UMA coisa para agora, com o botão certo.
function agoraCard() {
  const { done, total } = progressToday();
  const today = isTodayPage();
  const dose = today ? pinnedDose() : null;
  const cur = today && !S.page.bad ? currentAction() : null;
  const now = Date.now();
  let main, acts = '', acts2 = '';
  if (dose) {
    const late = atTime(new Date(), dose.time).getTime() < now;
    main = `<p class="eyebrow">${late ? 'Atrasado' : 'Próximo'} · ${dose.time}</p><p class="bigname">${h(dose.name)}</p>`;
    acts = `<button class="light" onclick="A.toggleDose('${dose.key}')">${svg('check', 16, 3)} Feito</button><button class="outline" onclick="A.snoozeNow('${dose.key}')">Em 15 min</button>`;
  } else if (cur) {
    main = `<p class="eyebrow">Agora</p><p class="bigname">${h(cur.title)}</p>${cur.step && cur.step !== cur.title ? `<p class="sub2">Passo: ${h(cur.step)}</p>` : ''}`;
    acts = `<button class="light" onclick="A.focusStart(25, ${cur.top})">${svg('foco', 16)} Focar 25 min</button><button class="outline" onclick="A.doneCurrent()">Feito</button>`;
    acts2 = `<button class="linkin agora5" onclick="A.passo5(${cur.top})">Travado? Só 5 min no primeiro passo</button>`;
  } else {
    main = `<p class="eyebrow">${S.page.bad ? 'Dia ruim · só o mínimo' : 'Seu dia'}</p><p class="bigname">${total && done >= total ? 'Tudo feito por hoje' : total ? `${done} de ${total} feitos` : 'Comece pelas 3 de hoje'}</p>`;
  }
  const carry = today ? carryPlan(S.events).find(c => c.dayKey === S.page.id && c.event.end > now) : null;
  const carryTxt = carry ? `<p class="sub2 carry">${svg('remedios', 14)} Leve: ${carry.items.map(i => `${h(i.name)} (${i.time})`).join(', ')} · ${h(carry.event.title)} ${hm(carry.event.start)}</p>` : '';
  return `<div class="hero agora"><div class="row" style="gap:14px;align-items:center"><div class="ringbox">${ringSvg(done, total, 56, 6)}<b>${done}/${total}</b></div><div class="grow" style="min-width:0">${main}</div></div>${carryTxt}${acts ? `<div class="row acts">${acts}</div>` : ''}${acts2}</div>`;
}

// Humor numa linha: as 5 carinhas; depois de marcar, uma linha que abre a frase do dia.
function moodStrip() {
  const p = S.page;
  const yest = todayKey(new Date(Date.now() - DAY));
  const forgot = !S.viewingPast && !(pageFor(yest) || {}).mood;
  if (!p.mood) return `<div class="card moodstrip"><span class="lbl">${S.viewingPast ? 'Como foi o dia?' : 'Como você está?'}</span><div class="mfaces">${MOODS.map(([k, l]) => `<button onclick="A.setMood('${k}')" aria-label="${l}" title="${l}">${face(k, 34)}</button>`).join('')}</div>
    ${forgot && S.moodPick !== yest ? `<button class="linkbtn2" style="margin-top:6px" onclick="A.moodPickDay('${yest}')">Esqueceu ontem? Marcar o humor de ontem</button>` : ''}${moodPicker()}</div>`;
  const m = moodOf(p.mood) || MOODS[1];
  const low = lastDays().filter(k => (pageFor(k) || {}).mood === 'pra-baixo').length;
  const energy = ['baixa', 'média', 'alta'].map(e => `<button class="pill ${p.energy === e ? 'on' : ''}" onclick="A.setEnergy('${e}')">${e}</button>`).join('');
  const open = S.moodOpen;
  return `<div class="card moodstrip ${open ? 'open' : ''}"><button class="mrow" onclick="A.moodToggle()" aria-expanded="${open}">${face(p.mood, 30)}<span class="grow"><b>${m[1]}</b>${p.energy ? `<span class="small"> · energia ${p.energy}</span>` : ''}<span class="small"> · frase do dia</span></span>${svg(open ? 'up' : 'down', 18)}</button>
    ${open ? `<div class="fortune ${S.moodJust ? 'pop' : ''}"><p class="eyebrow">Frase do dia</p><p>${h(phraseOfDay(p.mood, p.id))}</p></div>
    <div class="row mt" style="gap:10px;align-items:center"><span class="small" style="font-weight:700">Energia</span><div class="pills grow" style="flex-wrap:nowrap">${energy}</div></div>
    <div class="row" style="margin-top:12px;align-items:flex-end"><div class="grow"><p class="eyebrow" style="margin:0">Sua semana</p>${moodWeek(22, !S.viewingPast)}${!S.viewingPast ? '<p class="small" style="margin:4px 0 0">Toque num dia para marcar ou mudar o humor dele.</p>' : ''}</div></div>
    ${moodPicker()}
    <button class="ghost mini mt" onclick="A.moodReset()">Mudar o humor${S.viewingPast ? ' deste dia' : ' de hoje'}</button>` : ''}
    ${low >= 3 ? '<div class="alert mt">Vários dias pra baixo nesta semana. Vale contar para alguém de confiança ou para quem te acompanha. Se pesar demais: CVV 188, de graça, a qualquer hora.</div>' : ''}</div>`;
}

// Tudo que tem lugar no dia, já separado em Manhã, Tarde e Noite.
function dayEntries() {
  const p = S.page, today = isTodayPage(), out = [];
  p.top3.forEach((t, i) => { if ((t.t || '').trim()) out.push({ kind: 'prio', i, per: t.per || null, time: '', title: t.t, sub: t.s && t.s !== t.t ? t.s : '', done: !!t.d }); });
  (p.items || []).forEach(x => out.push({ kind: 'item', id: x.id, per: x.per || null, time: x.time || '', title: x.t, done: !!x.d }));
  if (today) {
    for (const e of S.events || []) if (!e.allDay) out.push({ kind: 'event', per: perOfHour(new Date(e.start).getHours()), time: hm(e.start), title: e.title, sub: `até ${hm(e.end)}`, done: e.end < Date.now() });
    for (const c of carryPlan(S.events)) {
      if (c.dayKey !== p.id) continue;
      const tk = p.doses || {};
      out.push({ kind: 'carry', per: perOfHour(new Date(c.event.start).getHours()), time: hm(c.event.start), title: `Levar ${c.items.map(i => i.name).join(', ')}`, sub: `${c.items.map(i => i.time).join(', ')} · para ${c.event.title}`, done: c.items.every(i => tk[i.key]) || c.event.end < Date.now() });
    }
    for (const t of S.projects) if (!t.done && !t.someday && t.time && t.deadline === p.id) out.push({ kind: 'task', id: t.id, per: perOfTime(t.time), time: t.time, title: t.title, sub: t.place || '', done: false });
    for (const r of S.reminders) {
      if (r.done || r.taskId || !r.at || todayKey(new Date(r.at)) !== p.id) continue;
      const d = new Date(r.at); out.push({ kind: 'rem', id: r.id, per: perOfHour(d.getHours()), time: hm(d.getTime()), title: r.title, sub: r.note || '', done: false });
    }
  }
  if (S.settings.dosesNoDia !== false) {
    const tk = p.doses || {};
    for (const d of dosesForDay(p.id)) out.push({ kind: 'dose', key: d.key, agua: d.kind === 'agua', per: perOfTime(d.time), time: d.time, title: d.name, sub: d.kind === 'agua' && d.ml ? `${d.ml} mL` : '', done: !!tk[d.key] });
  }
  for (const [k] of PERIODS) { const txt = ((p.blocks || {})[k] || '').trim(); if (txt) out.push({ kind: 'note', per: k, time: '', title: txt, done: false }); }
  return out;
}
function dayRow(e) {
  const star = e.kind === 'prio';
  const box = (on, act, label) => `<button class="dbox ${on ? 'on' : ''}" onclick="${act}" aria-label="${label}">${on ? svg('check', 14, 3) : ''}</button>`;
  let lead, act = '', tap = '';
  if (e.kind === 'prio') { lead = box(e.done, `A.toggleTop(${e.i})`, e.done ? 'Desmarcar' : 'Feito'); tap = `A.daySheetOpen('prio', ${e.i})`; if (!e.done && isTodayPage()) act = `<button class="dgo" onclick="A.focusStart(25, ${e.i})" aria-label="Focar em ${h(e.title)}">${svg('foco', 18)}</button>`; }
  else if (e.kind === 'item') { lead = box(e.done, `A.toggleDayItem('${e.id}')`, e.done ? 'Desmarcar' : 'Feito'); tap = `A.daySheetOpen('item', '${e.id}')`; }
  else if (e.kind === 'rem') { lead = box(false, `A.toggleReminder('${e.id}')`, 'Feito'); }
  else if (e.kind === 'task') { lead = `<span class="dico">${svg('tarefas', 16)}</span>`; tap = `A.openProject('${e.id}')`; }
  else if (e.kind === 'event') lead = `<span class="dico">${svg('agenda', 16)}</span>`;
  else if (e.kind === 'carry') { lead = `<span class="dico" style="color:var(--warn)">${svg('remedios', 16)}</span>`; tap = `A.tab('remedios')`; }
  else if (e.kind === 'dose') { lead = box(e.done, `A.toggleDose('${e.key}')`, e.done ? 'Desmarcar' : 'Feito'); tap = `A.tab('${e.agua ? 'agua' : 'remedios'}')`; e.sub = `${e.agua ? 'Água' : 'Remédio'}${e.sub ? ` · ${e.sub}` : ''}`; }
  else { lead = `<span class="dico">${svg('dump', 16)}</span>`; tap = `A.editBlockNote('${e.per}')`; }
  return `<div class="drow k-${e.kind === 'dose' ? (e.agua ? 'agua' : 'rem') : e.kind} ${e.done ? 'done' : ''} ${star ? 'prio' : ''}">${lead}<div class="dtxt" ${tap ? `onclick="${tap}" role="button"` : ''}>${e.time ? `<span class="dtime">${e.time}</span>` : ''}<span class="dt">${star ? '<span class="dstar" aria-label="prioridade">★ </span>' : ''}${h(e.title)}</span>${e.sub ? `<span class="ds">${h(e.sub)}</span>` : ''}</div>${act}</div>`;
}
function meuDiaCard() {
  const p = S.page, today = isTodayPage();
  const all = dayEntries();
  const prios = all.filter(e => e.kind === 'prio');
  const pd = prios.filter(e => e.done).length;
  const byTime = (a, b) => (a.time || '99').localeCompare(b.time || '99') || (b.kind === 'prio') - (a.kind === 'prio');
  const loose = all.filter(e => !e.per).sort(byTime);
  const nowPer = perOfHour(new Date().getHours());
  const perIdx = PERIODS.findIndex(x => x[0] === nowPer);
  let html = '';
  // Sugestão quando ainda não há prioridade
  const sug = !prios.length && today && S.settings.prioSuggest !== false ? suggestThree() : [];
  if (!prios.length) html += `<div class="dempty"><p style="margin:0;font-weight:700">Escolha até 3 prioridades</p><p class="small" style="margin:2px 0 10px">Só três. Se der tempo, você pega mais depois.</p>${sug.length ? `<button style="width:100%" onclick="A.useThree()">Usar a sugestão da matriz (${sug.length})</button><p class="small" style="margin:6px 0 0">${sug.map(t => h(t.title)).join(' · ')}</p>` : ''}<button class="ghost" style="width:100%;margin-top:8px" onclick="A.daySheetOpen('new', 'prio')">${svg('plus', 16)} Escrever uma prioridade</button></div>`;
  if (loose.length) html += `<div class="dper"><p class="dph">Sem horário</p>${loose.map(dayRow).join('')}</div>`;
  PERIODS.forEach(([k, label], idx) => {
    const list = all.filter(e => e.per === k).sort(byTime);
    if (!list.length) return;
    const past = today && idx < perIdx;
    const pending = list.some(e => !e.done && (e.kind === 'prio' || e.kind === 'item' || e.kind === 'rem'));
    const open = S.perOpen[k] ?? !(past && !pending);
    const dn = list.filter(e => e.done).length;
    html += `<div class="dper ${k === nowPer && today ? 'now' : ''}"><button class="dph" onclick="A.togglePer('${k}')" aria-expanded="${open}">${label}${k === nowPer && today ? ' <span class="nowtag">agora</span>' : ''}<span class="grow"></span>${!open ? `<span class="small">${dn} de ${list.length}</span>` : ''}${svg(open ? 'up' : 'down', 16)}</button>${open ? list.map(dayRow).join('') : ''}</div>`;
  });
  const doses = dosesForDay(); const tk = p.doses || {};
  const dR = doses.filter(d => d.kind !== 'agua');
  const chips = `<div class="dchips">${doses.length ? `${dR.length ? `<button class="chip" onclick="A.tab('remedios')">${svg('remedios', 14)} Remédios ${dR.filter(d => tk[d.key]).length}/${dR.length}</button>` : ''}` : `<button class="chip" onclick="A.tab('remedios')">${svg('remedios', 14)} Cadastrar remédios</button>`}${today && waterGoal() ? `<button class="chip" onclick="A.tab('agua')">${svg('agua', 14)} ${fmtL(waterToday()).replace(' L', '')}/${fmtL(waterGoal())}</button>` : ''}${today && S.habits.length ? `<button class="chip" onclick="A.tab('habitos')">${svg('habitos', 14)} Hábitos ${S.habits.filter(hb => hb.days && hb.days[todayKey()]).length}/${S.habits.length}</button>` : ''}${today ? `<button class="chip" onclick="A.tab('calendario')">${svg('calendario', 14)} Semana</button>` : ''}</div>`;
  const conn = today && N.isNative() && S.calPerm !== 'granted' ? `<p class="small" style="margin:8px 0 0">Conecte a agenda em Ajustes para ver seus compromissos aqui.</p>` : '';
  return `<div class="card meudia"><div class="row"><h2 class="grow" style="margin:0">Meu dia</h2>${prios.length ? `<span class="tag">★ ${pd} de ${prios.length}</span>` : ''}<button class="iconbtn sm" onclick="A.daySheetOpen('new')" aria-label="Adicionar ao dia">${svg('plus', 20, 2.2)}</button></div>${chips}${html}${conn}
    ${prios.length && prios.length < 3 && today ? `<button class="ghost mini mt" onclick="A.daySheetOpen('new', 'prio')">★ Adicionar prioridade</button>` : ''}</div>`;
}
// Folha para criar ou editar o que está no dia.
function daySheet() {
  const d = S.daySheet; if (!d) return '';
  const p = S.page;
  const full = p.top3.filter(t => (t.t || '').trim()).length >= 3;
  const per = d.per ?? null;
  const pills = [...PERIODS.map(([k, l]) => [k, l]), [null, 'Sem horário']].map(([k, l]) => `<button class="pill ${per === k ? 'on' : ''}" onclick="A.daySheetPer(${k ? `'${k}'` : 'null'})">${l}</button>`).join('');
  const isPrio = d.prio;
  const sug = isPrio && d.mode === 'new' && S.settings.prioSuggest !== false ? suggestThree().filter(t => !p.top3.some(x => x.task === t.id)) : [];
  const head = d.mode === 'new' ? 'Adicionar ao dia' : isPrio ? `Prioridade ${d.i + 1}` : 'Item do dia';
  return `<div class="scrim" style="z-index:32" onclick="A.daySheetClose()"></div><div class="sheet" role="dialog" aria-label="${head}"><div class="grab"></div>
    <p class="eyebrow">${head}</p>
    <input type="text" id="dsTitle" class="mt" placeholder="${isPrio ? 'O que importa hoje' : 'O que fazer'}" value="${h(d.t || '')}">
    ${isPrio ? `<input type="text" id="dsStep" class="mt" placeholder="Primeiro passo, bem pequeno (opcional)" value="${h(d.s || '')}">` : ''}
    <div class="setrow" style="border:0;min-height:48px"><div class="lb">★ Uma das 3 prioridades<div class="small" style="font-weight:500">${full && !isPrio ? 'Já tem 3. Conclua ou tire uma antes.' : 'Aparece no topo e na notificação fixa'}</div></div>${d.mode === 'new' ? sw(isPrio, 'Uma das 3 prioridades', full && !isPrio ? '' : 'A.daySheetPrio()') : ''}</div>
    <p class="small" style="margin:4px 0 6px;font-weight:700">Quando no dia</p><div class="pills">${pills}</div>
    ${sug.length ? `<p class="small" style="margin:14px 0 6px;font-weight:700">Da sua matriz</p><div class="pills">${sug.map(t => `<button class="pill" onclick="A.daySheetFromTask('${t.id}')">${h(t.title)}</button>`).join('')}</div>` : ''}
    <button style="width:100%;margin-top:16px" onclick="A.daySheetSave()">${d.mode === 'new' ? 'Adicionar' : 'Salvar'}</button>
    <div class="row mt">${d.mode === 'edit' ? `<button class="ghost grow" onclick="A.daySheetRemove()">${isPrio ? 'Tirar das 3' : 'Tirar do dia'}</button>` : ''}${d.mode === 'edit' && isPrio && p.top3[d.i] && p.top3[d.i].task ? `<button class="ghost grow" onclick="A.daySheetClose();A.openProject('${p.top3[d.i].task}')">Abrir a tarefa</button>` : ''}<button class="ghost grow" onclick="A.daySheetClose()">Cancelar</button></div></div>`;
}
// O resto do dia, fechado em linhas: abre uma de cada vez.
function maisDoDia() {
  const p = S.page, id = p.id, today = isTodayPage();
  const bodyN = S.settings.bodyChecks.filter(c => p.body[c]).length;
  const dumpN = (p.dump || '').split('\n').filter(x => x.trim()).length;
  const remN = today ? sortedReminders().filter(r => !r.done && (!r.at || new Date(r.at).getTime() < Date.now() + 14 * DAY)).length : 0;
  const rows = [
    ['dump', 'Descarrego mental', dumpN ? `${dumpN} ${dumpN === 1 ? 'linha' : 'linhas'}` : 'vazio', 'dump'],
    ['corpo', 'Corpo em dia', `${bodyN}/${S.settings.bodyChecks.length}`, 'hoje'],
    ['feito', 'Feito hoje', String((p.done || []).length), 'check'],
    ['boa', 'Uma coisa boa', (p.good || '').trim() ? 'anotada' : '', 'kit'],
  ];
  if (today) rows.push(['lemb', 'Próximos lembretes', String(remN), 'lembretes']);
  rows.push(['antes', 'Páginas anteriores', '', 'semana']);
  const body = k => {
    if (k === 'dump') return `<div class="row"><p class="hint grow" style="margin:0">Tudo que está rodando na cabeça, sem ordem e sem filtro.</p><button class="ghost mini" onclick="A.voiceDump()">${MIC} Falar</button></div><textarea id="dumpArea" class="mt" rows="5" placeholder="Joga tudo aqui…" ${fieldAttr('pages', id, 'dump')}>${h(p.dump)}</textarea>${hasAI() && today ? `<button class="ghost mini mt" onclick="A.organizeDump()">${svg('assistente', 16)} Organizar com a IA</button>` : ''}`;
    if (k === 'corpo') return S.settings.bodyChecks.map((c, i) => check(!!p.body[c], h(c), `A.toggleBody(${i})`)).join('') || '<p class="hint">Edite esta lista em Ajustes.</p>';
    if (k === 'feito') return `<p class="hint" style="margin-top:0">Vale tudo, até o que não estava na lista.</p>${(p.done || []).map((d, i) => `<div class="list-item"><div class="grow">${h(d)}</div><button class="icon" onclick="A.removeDone(${i})">×</button></div>`).join('')}<div class="row mt"><input class="grow" type="text" id="doneInput" placeholder="O que eu fiz" onkeydown="if(event.key==='Enter')A.addDone()"><button onclick="A.addDone()" aria-label="Adicionar">+</button></div>`;
    if (k === 'boa') return input('pages', id, 'good', p.good, 'Uma coisa boa de hoje');
    if (k === 'lemb') { const soon = sortedReminders().filter(r => !r.done && (!r.at || new Date(r.at).getTime() < Date.now() + 14 * DAY)).slice(0, 6); return (soon.map(r => check(false, h(r.title), `A.toggleReminder('${r.id}')`, dueLabel(r.at) + (r.note ? ' · ' + h(r.note) : ''))).join('') || '<p class="hint" style="margin:0">Nada nos próximos 14 dias.</p>') + `<button class="ghost mini mt" onclick="A.tab('lembretes')">Ver todos</button>`; }
    if (k === 'antes') { if (S.pastList === null) { if (!S._pastLoading) { S._pastLoading = true; setTimeout(() => A.loadPast(), 0); } return '<p class="hint" style="margin:0">Carregando…</p>'; } const items = S.pastList.filter(x => x !== p.id); return items.length ? items.map(x => `<div class="list-item"><div class="grow">${cap(fmtDateKey(x))}${(S.pastInfo || {})[x] ? `<div class="small">${h(S.pastInfo[x])}</div>` : ''}</div><button class="mini ghost" onclick="A.openPage('${x}')" aria-label="Abrir ${h(fmtDateKey(x))}">Abrir</button></div>`).join('') : '<p class="hint" style="margin:0">Nenhuma ainda. Dia em branco é só um dia em branco.</p>'; }
    return '';
  };
  return `<div class="card mais"><p class="eyebrow" style="margin:0 0 4px">Mais do dia</p>${rows.map(([k, l, st, ic]) => { const open = S.moreOpen === k; return `<div class="mitem ${open ? 'open' : ''}"><button class="mhead2" onclick="A.toggleMore('${k}')" aria-expanded="${open}"><span class="mi">${svg(ic, 18)}</span><span class="grow">${l}</span>${st ? `<span class="small">${st}</span>` : ''}${svg(open ? 'up' : 'down', 16)}</button>${open ? `<div class="mbody" ${k === 'dump' ? 'id="dumpCard"' : ''}>${body(k)}</div>` : ''}</div>`; }).join('')}</div>`;
}

function scrHoje() {
  const p = S.page;
  const title = greeting() + (S.settings.name ? `, ${h(S.settings.name)}` : '');
  const sub = S.viewingPast ? `Página de ${fmtDateKey(p.id)}` : cap(new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }));
  let b = '';
  if (!S.settings.name && !S.viewingPast) b += welcomeCard();
  if (S.viewingPast) b += `<div class="card row"><div class="grow small">Você está vendo uma página anterior.</div><button class="mini" onclick="A.openPage('${todayKey()}')">Voltar para hoje</button></div>`;
  b += backupNudge();
  if (!S.viewingPast) b += updateCard();
  if (!S.viewingPast) b += hojeCena();
  b += agoraCard();
  b += morningCard();
  if (!S.viewingPast) b += quickActions();
  if (!S.viewingPast && showWeekOnHoje()) b += weekSummaryCard(true);
  if (S.settings.moodOn !== false) b += moodStrip();
  b += p.bad ? badDay() : meuDiaCard();
  if (isTodayPage() && !p.bad) { b += habSugCard(1); later('habsug', () => habSugCalc(), 1500); }
  b += maisDoDia();
  b += sqiEntrada();
  b += tutorialNudge() || aiNudge();
  b += daySheet();
  const s = S.settings;
  const right = `<button class="iconbtn" onclick="A.openSearch()" aria-label="Buscar em tudo">${svg('busca')}</button>` + (S.viewingPast ? '' : xpChip()) + (s.driveUri ? `<button class="chip ${s.driveError ? 'warn' : ''}" onclick="A.tab('ajustes')">${svg('cloud', 14, 2.2)}${s.driveError ? 'Backup falhou' : 'Backup ok'}</button>` : '');
  return [title, sub, b, { right }];
}

// ---------------- Tela: Rotinas ----------------
function runOf(r) {
  const k = todayKey();
  if (!r.run || r.run.date !== k) r.run = { date: k, checks: [], minimal: false };
  return r.run;
}
function timesLast7(rid) {
  const since = Date.now() - 7 * DAY;
  return S.logs.filter(l => l.routineId === rid && l.at >= since).length;
}

function scrRotinas() {
  if (S.openRoutine) return routineDetail(S.routines.find(r => r.id === S.openRoutine));
  const cards = S.routines.map(r => {
    const run = runOf(r);
    const done = run.checks.filter(Boolean).length;
    const n = timesLast7(r.id);
    return `<div class="card" onclick="A.openRoutine('${r.id}')" style="cursor:pointer"><div class="row"><div class="grow"><h2 style="margin:0">${h(r.title)}</h2><div class="small">${h(r.when)} · ${h(r.duration)}${r.notifyTime ? ` · lembrete ${rotDias(r) ? rotDiasRotulo(r) + ' ' : ''}${h(r.notifyTime)}` : ''}</div></div><span class="tag">${done}/${r.steps.length}</span></div>
    <div class="small mt">${n ? `Feita ${n} ${n === 1 ? 'vez' : 'vezes'} nos últimos 7 dias` : 'Comece por uma só. Sem cobrança.'}</div></div>`;
  }).join('');
  return ['Rotinas', 'Sete rotinas prontas. Escolha uma e comece hoje.', cards];
}

function timerCard(r) {
  const f = S.focus;
  if (f && ['run', 'paused'].includes(f.phase)) return `<div class="card"><h2>Timer</h2><p class="hint">Bloco de foco em andamento: ${fmtClock(focusLeft())} restantes.</p><button style="width:100%" onclick="A.tab('foco')">Abrir o foco</button></div>`;
  return `<div class="card"><h2>Timer</h2><p class="hint">Abre o bloco de foco, com som no final.</p><div class="pills">${[15, 25, 50].map(m => `<button class="pill" onclick="A.focusStart(${m}, null, ${h(JSON.stringify(r.title))})">${m} min</button>`).join('')}</div></div>`;
}

function routineDetail(r) {
  if (!r) { S.openRoutine = null; return scrRotinas(); }
  const run = runOf(r);
  const back = `<button class="ghost mini" onclick="A.closeRoutine()">← Rotinas</button>`;
  if (S.editRoutine) {
    const mins = stepMins(r);
    const steps = r.steps.map((s, i) => `<div class="row" style="margin-bottom:6px"><input class="grow" type="text" value="${h(s)}" ${fieldAttr('routines', r.id, `steps.${i}`)}><input type="number" inputmode="numeric" min="1" max="180" class="minin" value="${mins[i]}" aria-label="Minutos do passo ${i + 1}" onchange="A.setStepMin(${i}, this.value)"><span class="small">min</span><button class="icon" onclick="A.removeStep(${i})" aria-label="Tirar o passo ${i + 1}">×</button></div>`).join('');
    return [h(r.title), 'Editando', `${back}<div class="card mt"><h2>Nome</h2>${input('routines', r.id, 'title', r.title)}
      <h3>Quando</h3>${input('routines', r.id, 'when', r.when)}<h3>Duração</h3>${input('routines', r.id, 'duration', r.duration)}
      <h3>Gatilho</h3>${input('routines', r.id, 'trigger', r.trigger)}
      <h3>Passos e minutos</h3><p class="small" style="margin-top:0">Os minutos valem para a rotina guiada.</p>${steps}<button class="ghost mini" onclick="A.addStep()">+ passo</button>
      <h3>Se travar</h3>${area('routines', r.id, 'ifStuck', r.ifStuck, '', 2)}
      <h3>Versão mínima</h3>${input('routines', r.id, 'minimal', r.minimal)}
      <button class="mt" onclick="A.doneEditing()">Pronto</button></div>`];
  }
  const steps = run.minimal
    ? check(!!run.checks[0], h(r.minimal), 'A.toggleStep(0)')
    : r.steps.map((s, i) => check(!!run.checks[i], h(s), `A.toggleStep(${i})`)).join('');
  const tot = stepMins(r).reduce((a, b) => a + b, 0);
  const body = `${back}
  ${r.steps.length ? `<div class="card mt"><button style="width:100%;min-height:52px;display:flex;align-items:center;justify-content:center;gap:10px;font-size:16px" onclick="A.rplayStart()">${svg('play', 18)} Começar guiada · ${tot} min</button><p class="small mt" style="margin-bottom:0">Um passo por vez, com tempo e aviso no fim de cada um. Os minutos de cada passo mudam em Editar.</p>
    <div class="setrow"><div class="lb">Falar os passos<div class="small" style="font-weight:500">Diz o passo e o tempo dele</div></div>${sw(rpVoice(), 'Falar os passos', 'A.rplayVoice()')}</div>
    <div class="setrow"><div class="lb">Avançar sozinho<div class="small" style="font-weight:500">Acabou o tempo, vai para o próximo</div></div>${sw(rpAuto(), 'Avançar sozinho', 'A.rplayAuto()')}</div></div>` : ''}
  <div class="card mt"><div class="small">${h(r.when)} · ${h(r.duration)}</div><div class="mt"><b>Gatilho:</b> ${h(r.trigger)}</div>
    <div class="pills mt"><button class="pill ${!run.minimal ? 'on' : ''}" onclick="A.setMinimal(false)">Completa</button><button class="pill ${run.minimal ? 'on' : ''}" onclick="A.setMinimal(true)">Versão mínima</button></div></div>
  <div class="card">${steps}<button class="mt" style="width:100%" onclick="A.finishRoutine()">Concluí a rotina</button></div>
  ${r.timer ? timerCard(r) : ''}
  <div class="card"><b>Se travar:</b> ${h(r.ifStuck)}${r.alert ? `<div class="alert mt">${h(r.alert)}</div>` : ''}</div>
  <div class="card"><h2>Lembrete</h2><p class="hint">${N.isNative() ? 'O celular avisa nos dias e no horário escolhidos.' : 'Disponível no app Android.'}</p>
    <div class="row"><select id="notifyDay" style="width:150px">${ROT_DIAS.map(([v, l]) => `<option value="${v}" ${rotDiasValor(r) === v ? 'selected' : ''}>${l}</option>`).join('')}</select><input class="grow" type="time" id="notifyTime" value="${h(r.notifyTime || '')}"></div>
    <div class="row mt"><button class="grow" onclick="A.saveNotify()">Salvar lembrete</button>${r.notifyTime ? '<button class="ghost" onclick="A.clearNotify()">Tirar</button>' : ''}</div></div>
  <button class="ghost" style="width:100%" onclick="A.editRoutine()">Editar esta rotina</button>`;
  return [h(r.title), `Feita ${timesLast7(r.id)}x nos últimos 7 dias`, body];
}

// ---------------- Tela: Guia ----------------
const STATUS = [['', 'Sem status'], ['quero', 'Quero testar'], ['testando', 'Testando'], ['funcionou', 'Funcionou'], ['nao', 'Não funcionou']];

function stratCard([n, t, txt]) {
  const st = S.strat[n] || {};
  return `<div class="strat"><div class="row" style="align-items:flex-start"><div class="grow"><div class="ttl"><span class="n">${n}.</span>${h(t)}</div><div class="mt" style="margin-top:4px">${h(txt)}</div></div>
    <button class="star ${st.fav ? 'on' : ''}" onclick="A.toggleFav(${n})" title="Meu kit">${st.fav ? '★' : '☆'}</button></div>
    <div class="row mt"><select class="grow" onchange="A.setStatus(${n}, this.value)">${STATUS.map(([v, l]) => `<option value="${v}" ${st.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <details class="mt"><summary style="font-size:14px;font-weight:500;color:var(--muted)">Anotação${st.note ? ' ·' : ''}</summary><div class="mt">${area('strategies', n, 'note', st.note || '', 'Como aplico isso na minha vida…', 2)}</div></details></div>`;
}

function guideList() {
  const q = S.guideQuery.trim().toLowerCase();
  const f = S.guideFilter;
  const match = ([n, t, txt]) => {
    const st = S.strat[n] || {};
    if (f === 'kit' && !st.fav) return false;
    if (f === 'testando' && st.status !== 'testando' && st.status !== 'quero') return false;
    if (f === 'funcionou' && st.status !== 'funcionou') return false;
    if (q && !(`${n} ${t} ${txt} ${st.note || ''}`.toLowerCase().includes(q))) return false;
    return true;
  };
  const filtering = q || f !== 'all';
  let out = '';
  for (const ch of CHAPTERS) {
    const items = ch.items.filter(match);
    if (!items.length) continue;
    out += `<div class="card"><details ${filtering ? 'open' : ''}><summary>${h(ch.title)} <span class="small">(${items.length})</span></summary><p class="hint mt">${h(ch.intro)}</p>${items.map(stratCard).join('')}</details></div>`;
  }
  return out || '<p class="hint">Nada encontrado com esse filtro.</p>';
}

function scrGuia() {
  const favs = Object.values(S.strat).filter(s => s.fav).length;
  const filters = [['all', 'Todas'], ['kit', `Meu kit (${favs})`], ['testando', 'Testando'], ['funcionou', 'Funcionou']];
  const body = `
  <div class="card"><details><summary>Como usar o guia</summary>
    <p class="mt">Escolha 3 estratégias, teste por 7 dias e fique só com o que funcionar. Marque com a estrela as que entram no seu kit.</p>
    <h3>As cinco ideias por trás</h3>${PRINCIPLES.map(([a, b]) => `<div class="list-item"><div><b>${h(a)}</b> — ${h(b)}</div></div>`).join('')}
    <h3>Regras do jogo</h3>${RULES.map((r, i) => `<div class="list-item"><div>${i + 1}. ${h(r)}</div></div>`).join('')}
  </details></div>
  <input type="text" placeholder="Buscar estratégia, ex.: alarme, dinheiro, foco" value="${h(S.guideQuery)}" oninput="A.guideSearch(this.value)">
  <div class="seg mt">${filters.map(([k, l]) => `<button class="pill ${S.guideFilter === k ? 'on' : ''}" onclick="A.guideFilter('${k}')">${l}</button>`).join('')}</div>
  <div id="glist">${guideList()}</div>
  <div class="card"><details><summary>Quando procurar ajuda profissional</summary>${HELP.map(([a, b]) => `<div class="list-item"><div><b>${h(a)}.</b> ${h(b)}</div></div>`).join('')}
  <p class="small mt">Este app complementa, mas não substitui, avaliação e acompanhamento profissional.</p></details></div>`;
  return ['Guia', '100 estratégias para uma rotina que nem sempre coopera', body];
}

// ---------------- Ferramentas (semana, ideias, hábitos, lembretes) ----------------
function toolSemana() {
  const w = S.week;
  return `<div class="card"><h2>Revisão de 15 minutos</h2><p class="hint">Use no dia que preferir. Quinze minutos aqui economizam horas de "o que eu tinha que fazer mesmo?".</p>
    ${WEEK_CHECKS.map((c, i) => check(!!w.checks[i], h(c), `A.toggleWeekCheck(${i})`)).join('')}</div>
  <div class="card"><h2>As 3 da semana</h2>${w.top3.map((t, i) => `<div class="top3"><div class="row"><div class="num">${i + 1}</div><div class="grow">${input('misc', 'week', `top3.${i}.t`, t.t, 'Prioridade da semana')}</div><button class="icon" onclick="A.toggleWeekTop(${i})" style="color:${t.d ? 'var(--ok)' : 'var(--muted)'}">${t.d ? '✔' : '○'}</button></div><div class="mt">${input('misc', 'week', `top3.${i}.s`, t.s, 'Próximo passo')}</div></div>`).join('')}</div>
  <div class="card"><h2>Compromissos e prazos</h2>${area('misc', 'week', 'notes', w.notes, 'Um por linha. Criou o lembrete? Marque com ✓', 5)}</div>
  <button class="ghost" style="width:100%" onclick="A.newWeek()">Começar nova semana</button>`;
}

// ---------------- Prioridades: matriz + tarefa em 3 fases ----------------
const QUADS = { q1: ['Faz hoje', 'importante e urgente'], q2: ['Agenda', 'importante, sem pressa'], q3: ['Rápido ou repassa', 'urgente, pouco importante'], q4: ['Solta', 'nem um nem outro'] };
const PHASES = [['oque', 'O quê'], ['como', 'Como'], ['faz', 'Faz']];
function deadlineDays(t) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t.deadline || '');
  if (!m) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((new Date(+m[1], +m[2] - 1, +m[3]) - today) / DAY);
}
function deadlineLabel(t) {
  const dd = deadlineDays(t);
  if (dd === null) return t.deadline ? `prazo ${t.deadline}` : '';
  if (dd < 0) return 'prazo passou'; if (dd === 0) return 'vence hoje'; if (dd === 1) return 'prazo amanhã';
  if (dd < 7) return `prazo em ${dd} dias`;
  const [y, m, d] = t.deadline.split('-').map(Number);
  return 'prazo ' + new Date(y, m - 1, d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });
}
function isUrgent(t) { if (t.urg === true) return true; const dd = deadlineDays(t); return S.settings.prioAuto !== false && dd !== null && dd <= 1; }
function quadOf(t) { if (t.imp !== true && t.imp !== false) return null; const imp = t.imp, urg = isUrgent(t); return imp && urg ? 'q1' : imp ? 'q2' : urg ? 'q3' : 'q4'; }
function phaseOf(t) { if (t.done) return 'feito'; if (!t.whatDone || !(t.what || '').trim()) return 'oque'; if (!t.ready) return 'como'; return 'faz'; }
const realSteps = t => (t.steps || []).filter(x => (x.t || '').trim());
function nextStep(t) { return (t.steps || []).find(x => (x.t || '').trim() && !x.d) || null; }
// Repetição com a próxima data a mais de 3 dias fica fora da matriz, em "Repetições agendadas".
function isParked(t) { if (!t.rep || t.done || t.someday) return false; const dd = deadlineDays(t); return dd !== null && dd > 3; }
const activeTasks = () => S.projects.filter(t => !t.done && !t.someday && !isParked(t));
const DEFAULT_CATS = [['casa', 'Casa', '#2f7d6d'], ['trabalho', 'Trabalho', '#3d5a99'], ['saude', 'Saúde', '#b5523b'], ['familia', 'Família', '#8a5a9e'], ['financas', 'Finanças', '#a07c1f']];
const CAT_COLORS = ['#2f7d6d', '#3d5a99', '#b5523b', '#8a5a9e', '#a07c1f', '#4f7f2f', '#9e4e6e', '#5c6770'];
const cats = () => S.settings.cats || [];
const taskCat = t => cats().find(c => c.id === t.cat) || null;
const catByName = n => { const f = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); return cats().find(c => f(c.name) === f(n)) || null; };
const cdot = c => c ? `<i class="cdot" style="background:${h(c.color)}"></i>` : '';
function whenText(t) { return t.time && /^\d{4}-\d{2}-\d{2}$/.test(t.deadline || '') ? whenLabel(t.deadline, t.time) : deadlineLabel(t); }
function taskSub(t) {
  const st = realSteps(t), d = st.filter(x => x.d).length;
  const steps = st.length > 1 ? `${d}/${st.length} passos` : st.length ? '' : (phaseOf(t) === 'oque' ? 'definir o quê' : 'definir o como');
  return [whenText(t), t.place || '', t.rep ? '↻ ' + repLabel(t.rep) : '', steps].filter(Boolean).join(' · ');
}
function findTask(q) {
  const s = String(q || '').trim().toLowerCase(); if (!s) return null;
  const list = S.projects.filter(t => !t.done);
  return list.find(t => (t.title || '').toLowerCase() === s) || list.find(t => (t.title || '').toLowerCase().includes(s)) || list.find(t => s.includes((t.title || '').toLowerCase()) && t.title) || null;
}
// Tarefas na "Solta" por 7 dias vão para "Talvez um dia".
async function tidyTasks() {
  for (const t of S.projects) {
    if (t.done || t.someday || t.rep) continue;
    const q = quadOf(t); let changed = false;
    if (q === 'q4' && !t.soltaSince) { t.soltaSince = Date.now(); changed = true; }
    if (q !== 'q4' && t.soltaSince) { t.soltaSince = null; changed = true; }
    if (q === 'q4' && t.soltaSince && Date.now() - t.soltaSince > 7 * DAY) { t.someday = true; changed = true; }
    if (changed) await db.put('projects', t);
  }
}
function suggestThree() {
  const act = activeTasks().filter(t => quadOf(t));
  const by = q => act.filter(t => quadOf(t) === q).sort((a, b) => ((deadlineDays(a) ?? 999) - (deadlineDays(b) ?? 999)) || ((a.createdAt || 0) - (b.createdAt || 0)));
  const q1 = by('q1'), q2 = by('q2'), q3 = by('q3');
  const pick = [q1[0], q2[0], q3[0]].filter(Boolean);
  for (const t of [...q1.slice(1), ...q2.slice(1), ...q3.slice(1)]) { if (pick.length >= 3) break; pick.push(t); }
  return pick.slice(0, 3);
}
function newTaskObj(title, plan) {
  const t = { id: uid(), title: title.trim(), deadline: '', steps: [], createdAt: Date.now(), what: '', need: '', when: '', imp: null, urg: null, ready: false, done: false, someday: false };
  if (plan) applyPlan(t, plan, true);
  return t;
}
function applyPlan(t, p, full) {
  if (p.pronto_quando) { t.what = String(p.pronto_quando); t.whatDone = true; }
  if (typeof p.importante === 'boolean') t.imp = p.importante;
  if (typeof p.urgente === 'boolean') t.urg = p.urgente ? true : null;
  if (p.prazo !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(p.prazo || '')) t.deadline = p.prazo;
  if (p.preciso_de) t.need = String(p.preciso_de);
  if (Array.isArray(p.passos) && p.passos.length) {
    const keep = full ? [] : (t.steps || []).filter(x => x.d && (x.t || '').trim());
    t.steps = [...keep, ...p.passos.map(x => ({ t: String(x.texto || '').trim(), est: x.minutos || '', d: false }))].filter(x => x.t);
  }
}
const hasAI = () => !!keyStore.get();

// Aviso no horário da tarefa: um lembrete ligado a ela (aparece em Lembretes e notifica).
const ALERTS = [[0, 'Na hora'], [15, '15 min antes'], [30, '30 min antes'], [60, '1 hora antes'], [1440, '1 dia antes']];
const localIso = d => `${todayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
function taskAlarmAt(t) {
  if (t.done || t.someday || !t.time || !/^\d{4}-\d{2}-\d{2}$/.test(t.deadline || '')) return null;
  const d = keyToDate(t.deadline); const [hh, mi] = t.time.split(':').map(Number); d.setHours(hh, mi, 0, 0);
  return new Date(d.getTime() - (Number(t.alertMin) || 0) * 60000);
}
async function syncTaskAlarm(t) {
  const at = taskAlarmAt(t);
  let r = S.reminders.find(x => x.taskId === t.id);
  if (!at) { if (r) { S.reminders = S.reminders.filter(x => x !== r); await db.del('reminders', r.id); await N.cancelOnce(r.id); } return; }
  if (!r) { r = { id: uid(), taskId: t.id }; S.reminders.push(r); }
  Object.assign(r, { title: t.title + (t.place ? ` · ${t.place}` : ''), at: localIso(at), note: t.alertMin ? `começa às ${t.time}` : 'tarefa', done: false });
  await db.put('reminders', r);
  await N.scheduleOnce(r.id, t.alertMin ? `Às ${t.time}` : 'Lembrete', r.title, at);
}
// Concluir: guarda, tira o aviso e, se repete, cria a próxima.
async function finishTask(t, skipped = false) {
  t.done = true; t.doneAt = Date.now(); if (skipped) t.skipped = true;
  if (!skipped) { xpSet('t:' + t.id, 10 + ageBonus(t)); celebrate(); habitoAuto(t.title); }
  await db.put('projects', t); await syncTaskAlarm(t);
  const next = t.rep && !t.spawned ? await spawnNext(t) : null;
  await syncTopForTask(t);
  return next;
}
async function spawnNext(t) {
  const base = keyToDate(t.deadline); const today = keyToDate(todayKey());
  const d = nextOccurrence(t.rep, base && base > today ? base : today, false);
  if (!d) return null;
  t.spawned = true; await db.put('projects', t);
  const n = JSON.parse(JSON.stringify(t));
  Object.assign(n, { id: uid(), createdAt: Date.now(), done: false, doneAt: null, skipped: false, spawned: false, someday: false, soltaSince: null, deadline: dateKey(d), series: t.series || t.id, steps: realSteps(t).map(x => ({ ...x, d: false })) });
  S.projects.unshift(n); await db.put('projects', n); await syncTaskAlarm(n);
  return n;
}
const nextLabel = n => n ? `Próxima: ${whenText(n)}` : '';

// Captura: junta o que o leitor local achou com o que a IA devolveu (o leitor ganha em data e hora).
function repFromAI(p) {
  const k = { diaria: 'dia', dias_uteis: 'semana', semanal: 'semana', mensal: 'mes' }[p && p.repete];
  if (!k) return null;
  if (p.repete === 'dias_uteis') return { kind: 'semana', days: [1, 2, 3, 4, 5] };
  return validRep({ kind: k, days: p.dias_semana || [], dom: p.dia_mes });
}
function finalizeCapture(c) {
  const now = new Date();
  if (c.rep && !c.date) { let d = nextOccurrence(c.rep, now, true); if (d && c.time && todayKey(d) === todayKey()) { const [hh, mi] = c.time.split(':').map(Number); const at = new Date(); at.setHours(hh, mi, 0, 0); if (at <= now) d = nextOccurrence(c.rep, now, false); } c.date = d ? dateKey(d) : ''; }
  if (c.time && !c.date) { const [hh, mi] = c.time.split(':').map(Number); const at = new Date(); at.setHours(hh, mi, 0, 0); const d = new Date(); if (at <= now) d.setDate(d.getDate() + 1); c.date = todayKey(d); }
  if (c.alertMin == null) c.alertMin = c.place ? 30 : 0;
  return c;
}
function mergeCapture(local, p, manualCat) {
  const okDate = x => /^\d{4}-\d{2}-\d{2}$/.test(x || '') ? x : '';
  const okTime = x => { const m = /^(\d{1,2}):(\d{2})$/.exec(x || ''); return m && +m[1] < 24 && +m[2] < 60 ? `${pad(+m[1])}:${m[2]}` : ''; };
  const none = manualCat === 'none';
  const c = { title: local.title, date: local.date, time: local.time, place: local.place, rep: local.rep, cat: none ? null : manualCat || null, alertMin: null };
  if (p) {
    if ((p.titulo || '').trim()) c.title = p.titulo.trim();
    c.date = c.date || okDate(p.data) || '';
    c.time = c.time || okTime(p.hora);
    if ((p.local || '').trim()) c.place = p.local.trim();
    c.rep = c.rep || repFromAI(p);
    if (!c.cat && !none && p.categoria) { const k = catByName(p.categoria); if (k) c.cat = k.id; }
    if (Number.isFinite(Number(p.avisar_antes_min)) && p.avisar_antes_min !== '' && p.avisar_antes_min !== null) c.alertMin = Math.max(0, Math.round(Number(p.avisar_antes_min)));
  }
  if (!c.cat && !none) c.cat = guessCat(local.title + ' ' + (local.place || ''), cats());
  return finalizeCapture(c);
}
function applyCapture(t, c) {
  if (!c) return t;
  t.title = c.title || t.title;
  if (c.date) t.deadline = c.date;
  t.time = c.time || ''; t.place = c.place || ''; t.rep = c.rep || null; t.cat = c.cat || null; t.alertMin = c.alertMin || 0;
  if (t.rep && !t.series) t.series = t.id;
  return t;
}
function captureChips(c) {
  if (!c) return '';
  const k = taskCat({ cat: c.cat });
  const chip = (txt, icon) => `<span class="cchip">${icon ? svg(icon, 14, 2.2) : ''}${h(txt)}</span>`;
  return [c.date ? chip(whenLabel(c.date, c.time), 'semana') : '', c.place ? chip(c.place, 'pin') : '', c.rep ? chip(repLabel(c.rep), 'rotinas') : '', k ? `<span class="cchip">${cdot(k)}${h(k.name)}</span>` : ''].join('');
}

function quadPills(t) {
  const q = quadOf(t);
  return `<div class="pills">${Object.entries(QUADS).map(([k, [l]]) => `<button class="pill ${q === k ? 'on' : ''}" onclick="A.setQuad('${t.id}','${k}')">${l}</button>`).join('')}</div>`;
}

// Mantém as 3 do dia ligadas a uma tarefa em dia com o próximo passo.
async function syncTopForTask(t) {
  const today = todayKey();
  const page = S.page.id === today ? S.page : null;
  if (!page || !page.top3.some(x => x.task === t.id)) return;
  for (const x of page.top3) if (x.task === t.id) { const st = nextStep(t); x.t = t.title; x.s = st ? st.t : ''; if (t.done) x.d = true; }
  await savePage();
}

const ntEffCat = n => n.cat === 'none' ? null : n.cat || ((n.title || '').trim() ? guessCat(parseCapture(n.title).title + ' ' + parseCapture(n.title).place, cats()) : null);
function ntCatPills(n) {
  if (!cats().length) return '';
  const eff = ntEffCat(n);
  return cats().map(c => `<button class="pill ${eff === c.id ? 'on' : ''}" style="white-space:nowrap" onclick="A.ntCat('${c.id}')">${cdot(c)}${h(c.name)}</button>`).join('');
}
// Tarefa criada pelo + de um dia do calendário: fica naquele dia, se o texto não disser outro.
function withDay(c, n) { if (n && n.day && c && !c.date) c.date = n.day; return c; }
function newTaskSheet() {
  const n = S.newTask; if (!n) return '';
  const p = n.plan;
  let inner;
  if (n.busy) inner = `<p class="hint" style="margin:14px 0 0">${svg('assistente', 16)} ${S.settings.autoSlice !== false ? 'Lendo e fatiando com a IA…' : 'Lendo com a IA…'}</p>`;
  else if (p) {
    const c = n.cap || {};
    const total = p.passos.reduce((a, x) => a + (Number(x.minutos) || 0), 0);
    const q = quadOf({ imp: p.importante, urg: p.urgente ? true : null, deadline: c.date || p.prazo || '' });
    const when = !c.time && p.sugestao_quando && !isNaN(new Date(p.sugestao_quando)) && new Date(p.sugestao_quando) > new Date() ? new Date(p.sugestao_quando) : null;
    const chips = captureChips(c);
    inner = `<p style="margin:14px 0 4px;font-size:17px;font-weight:800">${h(c.title || n.title)}</p>${chips ? `<div class="cchips">${chips}</div>` : ''}
      <p style="margin:12px 0 10px;font-weight:800;color:var(--accent-ink)">${svg('assistente', 16)} ${p.grande ? `Tarefa grande. Fatiei em ${p.passos.length} passos, revise:` : `Tarefa rápida, uns ${total} min.`}</p>
      <div class="row" style="align-items:stretch"><div class="grow" style="background:var(--bg);border-radius:14px;padding:9px 12px"><p class="eyebrow">Pronto quando</p><p style="margin:2px 0 0;font-size:14px">${h(p.pronto_quando)}</p></div>
      <div class="grow" style="background:var(--accent-soft);border-radius:14px;padding:9px 12px"><p class="eyebrow">Prioridade</p><p style="margin:2px 0 0;font-size:14px;font-weight:800;color:var(--accent-ink)">${q ? QUADS[q][0] : '—'}${!c.date && p.prazo ? ` · ${h(deadlineLabel({ deadline: p.prazo }))}` : ''}</p></div></div>
      ${p.grande ? `<div class="steps mt">${p.passos.map((x, i) => `<div class="steprow"><span class="sn ${i === 0 ? 'cur' : ''}">${i + 1}</span><span class="grow" style="${i === 0 ? 'font-weight:700' : ''}">${h(x.texto)}</span><span class="small">${x.minutos} min</span></div>`).join('')}</div>` : ''}
      <p class="small mt">${total ? `Total: ${total >= 60 ? `${Math.floor(total / 60)} h ${total % 60 ? (total % 60) + ' min' : ''}` : total + ' min'}.` : ''}${c.time ? ` Aviso ${c.alertMin ? ALERTS.find(a => a[0] === c.alertMin)?.[1].toLowerCase() || c.alertMin + ' min antes' : 'na hora'}.` : ''}${when ? ` Sugiro o passo 1 ${dueLabel(when.toISOString())}.` : ''}${p.preciso_de ? ` Precisa de: ${h(p.preciso_de)}.` : ''}</p>
      <button style="width:100%;margin-top:6px" onclick="A.ntAccept(${when ? 'true' : 'false'})">${when ? 'Aceitar e agendar o passo 1' : 'Aceitar'}</button>
      <div class="row mt">${p.grande ? '<button class="ghost grow" onclick="A.ntFiner()">Fatiar mais fino</button>' : ''}<button class="ghost grow" onclick="A.ntEdit()">Editar</button></div>`;
  } else {
    const pre = (n.title || '').trim() ? captureChips({ ...mergeCapture(parseCapture(n.title), null, null), cat: null }) : '';
    inner = `<div id="ntPreview" class="cchips" ${pre ? '' : 'style="display:none"'}>${pre}</div>${cats().length ? `<div id="ntCats" class="pills catbar" style="margin:10px -2px 0">${ntCatPills(n)}</div>` : ''}
      ${n.error ? `<div class="alert mt">${h(n.error)}</div><button class="ghost mt" style="width:100%" onclick="A.ntPlain()">Adicionar sem a IA</button>` : ''}
      <div class="row mt"><button class="ghost grow" onclick="A.ntClose()">Cancelar</button><button class="grow" onclick="A.ntSubmit()">${hasAI() && S.settings.autoSlice !== false ? 'Adicionar e fatiar' : 'Adicionar'}</button></div>
      <button class="linkbtn2" onclick="A.pasteShared()">Colar mensagem copiada (WhatsApp)</button>
      <p class="small mt" style="margin-bottom:0">Escreva do seu jeito: "dentista sexta 15h no centro", "pagar a luz todo dia 10". O app pega a data, a hora, o local e a repetição.${hasAI() && S.settings.autoSlice !== false ? ' A IA ainda fatia em passos pequenos. Nada é salvo sem você aceitar.' : ''}</p>`;
  }
  return `<div class="scrim" style="z-index:32" onclick="A.ntClose()"></div><div class="sheet" role="dialog" aria-label="Nova tarefa"><div class="grab"></div>
    ${n.day ? `<p class="small" style="margin:0 0 8px">${svg('calendario', 14)} Para ${n.day === todayKey() ? 'hoje' : fmtDateKey(n.day)}, se você não escrever outro dia.</p>` : ''}
    <div class="row"><input class="grow" type="text" id="ntTitle" placeholder="Ex.: dentista sexta 15h no centro" value="${h(n.title)}" oninput="A.ntSet(this.value)" onkeydown="if(event.key==='Enter')A.ntSubmit()" ${n.busy || p ? 'disabled' : ''}><button class="iconbtn" style="background:var(--accent-soft);color:var(--accent)" onclick="A.ntVoice()" aria-label="Ditar a tarefa" ${n.busy || p ? 'disabled' : ''}>${svg('mic', 22)}</button></div>${inner}</div>`;
}

function scrTarefas() {
  if (S.openProject) {
    const t = S.projects.find(x => x.id === S.openProject);
    if (t) return taskDetail(t);
    S.openProject = null;
  }
  const plus = `<button class="iconbtn" style="background:var(--accent-soft);color:var(--accent);border-radius:22px" onclick="A.newTask()" aria-label="Nova tarefa">${svg('plus', 22, 2.2)}</button>`;
  const cf = S.catFilter && cats().some(c => c.id === S.catFilter) ? S.catFilter : null;
  const inCat = t => !cf || t.cat === cf;
  const act = activeTasks().filter(inCat);
  const loose = act.filter(t => !quadOf(t));
  const chip = t => { const ab = xpOn() ? ageBonus(t) : 0; return `<button class="tk" onclick="A.openProject('${t.id}')">${cdot(taskCat(t))}${h(t.title || 'Sem título')}<span>${h(taskSub(t))}${ab >= 3 ? `<em class="agev">vale ${10 + ab} pts</em>` : ''}</span></button>`; };
  const quad = k => { const list = act.filter(t => quadOf(t) === k); return `<div class="quad ${k}"><p class="qt">${QUADS[k][0]}</p><p class="qs">${QUADS[k][1]}</p>${list.map(chip).join('') || '<p class="qs" style="margin-top:8px">Nada aqui.</p>'}${k === 'q4' && list.length ? '<p class="qs" style="margin-top:6px">Vai pro "Talvez um dia" em 7 dias, sem culpa.</p>' : ''}</div>`; };
  const sug = S.settings.prioSuggest !== false ? suggestThree() : [];
  const someday = S.projects.filter(t => !t.done && t.someday && inCat(t));
  const parked = S.projects.filter(t => isParked(t) && inCat(t)).sort((a, b) => (a.deadline || '').localeCompare(b.deadline || ''));
  const done = S.projects.filter(t => t.done && !t.skipped && inCat(t)).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 10);
  const used = new Set(S.projects.filter(t => !t.done).map(t => t.cat));
  const filt = cats().length && S.projects.some(t => t.cat) ? `<div class="pills catbar">${[`<button class="pill ${!cf ? 'on' : ''}" onclick="A.setCatFilter(null)">Todas</button>`, ...cats().filter(c => used.has(c.id) || c.id === cf).map(c => `<button class="pill ${cf === c.id ? 'on' : ''}" onclick="A.setCatFilter('${c.id}')">${cdot(c)}${h(c.name)}</button>`)].join('')}</div>` : '';
  let b = filt + `<p class="hint"><b style="color:var(--ink)">Importante</b> te leva pra frente. <b style="color:var(--ink)">Urgente</b> tem prazo agora.</p>`;
  if (!S.projects.length) b += `<div class="card"><h2>Comece por uma</h2><p class="hint" style="margin:0">Toque no + e escreva ou dite a tarefa. ${hasAI() ? 'A IA fatia em passos pequenos e sugere onde ela entra na matriz.' : 'Depois você define onde ela entra e os passos.'}</p></div>`;
  if (loose.length) b += `<div class="card"><h2>Para classificar (${loose.length})</h2>${loose.map(t => `<div class="top3"><button class="tk plain" onclick="A.openProject('${t.id}')">${h(t.title || 'Sem título')}<span>${h(taskSub(t))}</span></button><div class="mt">${quadPills(t)}</div></div>`).join('')}</div>`;
  b += `<div class="mhead"><p class="eyebrow">Urgente</p><p class="eyebrow">Sem pressa</p></div><div class="matrix">${quad('q1')}${quad('q2')}${quad('q3')}${quad('q4')}</div>`;
  if (sug.length) b += `<div class="hero" style="margin-top:12px"><div class="row"><p class="grow" style="margin:0;font-weight:800;font-size:16px">Sugestão para as 3 do dia</p></div><p class="sub2" style="font-size:13px">1 do Faz hoje, 1 da Agenda e 1 rápida, quando houver.</p>
    <div class="pills mt">${sug.map(t => `<span class="tag ${quadOf(t) === 'q1' ? 'warn' : ''}" style="font-size:13px;padding:5px 10px">${h(t.title)}</span>`).join('')}</div>
    <button class="light" style="width:100%;margin-top:12px" onclick="A.useThree()">Usar estas ${sug.length}</button></div>`;
  if (parked.length) b += `<div class="card mt"><details><summary style="font-size:15px">Repetições agendadas (${parked.length})</summary><p class="hint mt">Entram na matriz 3 dias antes.</p>${parked.map(t => `<div class="list-item" onclick="A.openProject('${t.id}')" style="cursor:pointer"><div class="grow">${cdot(taskCat(t))}${h(t.title)}<div class="small">${h(whenText(t))} · ↻ ${h(repLabel(t.rep))}</div></div></div>`).join('')}</details></div>`;
  if (someday.length) b += `<div class="card mt"><details><summary style="font-size:15px">Talvez um dia (${someday.length})</summary><div class="mt">${someday.map(t => `<div class="list-item"><div class="grow">${h(t.title)}</div><button class="ghost mini" onclick="A.taskBack('${t.id}')">Trazer de volta</button></div>`).join('')}</div></details></div>`;
  if (done.length) b += `<div class="card"><details><summary style="font-size:15px">Concluídas (${done.length})</summary><div class="mt">${done.map(t => `<div class="list-item"><div class="grow muted" style="text-decoration:line-through">${h(t.title)}</div><button class="ghost mini" onclick="A.taskReopen('${t.id}')">Reabrir</button></div>`).join('')}</div></details></div>`;
  return ['Prioridades', `${act.length} ${act.length === 1 ? 'tarefa' : 'tarefas'} na matriz`, b, { right: plus }];
}

// ---------------- Compartilhar e receber tarefas ----------------
// Só os campos preenchidos: cada caractere a menos deixa o link mais curto (o WhatsApp corta mensagem longa).
const compact = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length)));
function taskPayload(t) {
  const tarefa = compact({ title: t.title, what: t.what, imp: t.imp, urg: t.urg, deadline: t.deadline, need: t.need, when: t.when, steps: realSteps(t).map(x => compact({ t: x.t, est: x.est })),
    time: t.time, place: t.place, rep: t.rep, alertMin: t.alertMin || null, cat: taskCat(t) ? taskCat(t).name : null });
  return compact({ app: 'tdah-vida-real', kind: 'tarefa', v: 1, de: S.settings.name, tarefa });
}
// Com link, ele vai logo no começo: o WhatsApp recolhe mensagem longa em "Ler mais"
// e, recolhida, o toque abre só o pedaço visível do link.
function taskShareText(t, link) {
  const st = realSteps(t);
  const lines = [];
  const quem = S.settings.name ? `${S.settings.name} te mandou uma tarefa` : 'Tarefa';
  if (link) { lines.push(`${quem}. Toque no link para adicionar no app TDAH na Vida Real:`); lines.push(link); lines.push(''); }
  else lines.push(quem + ':');
  lines.push(`*${t.title}*`);
  if (t.what) lines.push(`Pronto quando: ${t.what}`);
  const dl = whenText(t); if (dl) lines.push(cap(dl) + '.');
  if (t.place) lines.push(`Local: ${t.place}`);
  if (t.rep) lines.push(`Repete: ${repLabel(t.rep)}`);
  if (st.length) { lines.push(''); lines.push('Passos:'); st.forEach((x, i) => lines.push(`${i + 1}. ${x.t}${x.est ? ` (${x.est} min)` : ''}`)); }
  if (t.need) lines.push(`Precisa de: ${t.need}`);
  return lines.join('\n');
}
const slugify = s => String(s || 'tarefa').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'tarefa';

// Conteúdo de um arquivo aberto com o app: tarefa (mostra a folha para aceitar) ou backup/perfil (oferece importar).
async function handleIncomingData(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { return toast('Esse arquivo não é do TDAH na Vida Real.'); }
  if (data && data.app === 'tdah-vida-real' && data.kind === 'tarefa' && data.tarefa && data.tarefa.title) {
    S.incoming = { de: String(data.de || ''), task: data.tarefa }; S.drawer = false; render(); return;
  }
  if (data && data.stores) {
    if (!confirm('Importar este arquivo de perfil ou backup? Ele mescla com os seus dados, sem apagar nada.')) return;
    const keep = Object.fromEntries(DRIVE_KEYS.map(k => [k, S.settings[k]]));
    const n = await importAll(data, 'merge'); await loadAll();
    Object.assign(S.settings, keep); await db.put('settings', S.settings); await syncNotifications();
    toast(`Importado: ${n} registros`); render(); return;
  }
  toast('Esse arquivo não é do TDAH na Vida Real.');
}
async function handleIncomingUri(uri) {
  if (!uri) return;
  const code = shareCodeFromUrl(uri);
  if (!code && !/^(content|file):/i.test(uri)) return;
  try { if (sessionStorage.getItem('last_incoming') === uri) return; sessionStorage.setItem('last_incoming', uri); } catch (e) { /* segue */ }
  try {
    const text = code ? await decodeShare(code) : await N.readSharedUri(uri);
    await handleIncomingData(text);
  } catch (e) { code ? toast('O link chegou cortado. No WhatsApp, toque em "Ler mais" na mensagem e depois no link.', 8000) : toast('Não consegui abrir o arquivo: ' + (e.message || e)); }
}
// Cria e salva uma tarefa no formato do link de tarefa (aceitar tarefa recebida, Só o que importa).
async function addTaskFromPayload(x, de) {
  const t = newTaskObj(String(x.title));
  t.what = String(x.what || ''); t.whatDone = !!t.what;
  t.imp = x.imp === true ? true : x.imp === false ? false : null; t.urg = x.urg === true ? true : null;
  t.deadline = /^\d{4}-\d{2}-\d{2}$/.test(x.deadline || '') ? x.deadline : '';
  t.need = String(x.need || ''); t.when = String(x.when || '');
  t.steps = (x.steps || []).filter(s => (s.t || '').trim()).map(s => ({ t: String(s.t), est: s.est || '', d: false }));
  t.ready = !!t.what && t.steps.length > 0;
  t.from = de || '';
  if (/^\d{1,2}:\d{2}$/.test(x.time || '')) t.time = x.time;
  t.place = String(x.place || ''); t.alertMin = Number(x.alertMin) || 0;
  t.rep = validRep(x.rep); if (t.rep) t.series = t.id;
  const kc = x.cat ? catByName(x.cat) : null; if (kc) t.cat = kc.id;
  S.projects.unshift(t); await db.put('projects', t); await syncTaskAlarm(t); await tidyTasks();
  return t;
}
function incomingSheet() {
  const inc = S.incoming; if (!inc) return '';
  const t = inc.task, st = (t.steps || []).filter(x => (x.t || '').trim());
  const q = quadOf({ imp: t.imp, urg: t.urg, deadline: t.deadline || '' });
  const total = st.reduce((a, x) => a + (Number(x.est) || 0), 0);
  const dup = S.projects.some(p => !p.done && (p.title || '').trim().toLowerCase() === String(t.title).trim().toLowerCase());
  return `<div class="scrim" style="z-index:32" onclick="A.incomingClose()"></div><div class="sheet" role="dialog" aria-label="Tarefa recebida"><div class="grab"></div>
    <p class="eyebrow">Tarefa recebida</p>
    <h2 style="margin:4px 0 2px;font-size:20px;font-weight:800">${h(t.title)}</h2>
    <p class="hint">${inc.de ? `${h(inc.de)} te mandou esta tarefa.` : 'Alguém te mandou esta tarefa.'}</p>
    ${t.what || q ? `<div class="row" style="align-items:stretch">${t.what ? `<div class="grow" style="background:var(--bg);border-radius:14px;padding:9px 12px"><p class="eyebrow">Pronto quando</p><p style="margin:2px 0 0;font-size:14px">${h(t.what)}</p></div>` : ''}${q ? `<div class="grow" style="background:var(--accent-soft);border-radius:14px;padding:9px 12px"><p class="eyebrow">Prioridade</p><p style="margin:2px 0 0;font-size:14px;font-weight:800;color:var(--accent-ink)">${QUADS[q][0]}${t.deadline ? ` · ${h(deadlineLabel({ deadline: t.deadline }))}` : ''}</p></div>` : ''}</div>` : ''}
    ${st.length ? `<div class="steps mt">${st.map((x, i) => `<div class="steprow"><span class="sn">${i + 1}</span><span class="grow">${h(x.t)}</span>${x.est ? `<span class="small">${h(x.est)} min</span>` : ''}</div>`).join('')}</div>` : ''}
    ${total ? `<p class="small mt">Total: ${total} min.</p>` : ''}
    ${dup ? '<div class="alert mt">Você já tem uma tarefa com esse nome. Se adicionar, fica com as duas.</div>' : ''}
    <button style="width:100%;margin-top:12px" onclick="A.incomingAccept()">Adicionar às minhas tarefas</button>
    <button class="ghost mt" style="width:100%" onclick="A.incomingClose()">Agora não</button></div>`;
}

function whenCard(t) {
  const id = t.id, rep = t.rep, kind = rep ? rep.kind : 'nao';
  const dk = /^\d{4}-\d{2}-\d{2}$/.test(t.deadline || '') ? t.deadline : '';
  const sum = [whenText(t), t.place || '', rep ? '↻ ' + repLabel(rep) : '', taskCat(t) ? taskCat(t).name : ''].filter(Boolean).join(' · ') || 'sem data';
  const open = S.whenOpen[id] ?? (phaseOf(t) === 'oque');
  const reps = [['nao', 'Não'], ['dia', 'Todo dia'], ['semana', 'Semanal'], ['mes', 'Mensal']].map(([k, l]) => `<button class="pill ${kind === k ? 'on' : ''}" onclick="A.setRep('${id}','${k}')">${l}</button>`).join('');
  const wd = kind === 'semana' ? `<div class="wdays mt">${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((l, i) => `<button class="${rep.days.includes(i) ? 'on' : ''}" aria-label="${['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][i]}" onclick="A.toggleRepDay('${id}', ${i})">${l}</button>`).join('')}</div>` : '';
  const dm = kind === 'mes' ? `<div class="row mt"><span class="small">Todo dia</span><input type="number" min="1" max="31" inputmode="numeric" style="width:90px" value="${rep.dom}" onchange="A.setRepDom('${id}', this.value)"><span class="small grow">do mês</span></div>` : '';
  return `<div class="card"><details ${open ? 'open' : ''} ontoggle="A.whenToggle('${id}', this.open)"><summary class="fsum"><span class="grow"><b>Quando e onde</b><span class="small" style="display:block;font-weight:500">${h(sum)}</span></span></summary>
    <div class="grid2 mt"><label><span class="small">Data ou prazo</span><input type="date" value="${dk}" onchange="A.setDeadline('${id}', this.value)"></label><label><span class="small">Horário</span><input type="time" value="${h(t.time || '')}" onchange="A.setTaskTime('${id}', this.value)"></label></div>
    ${t.time ? `<label class="mt" style="display:block"><span class="small">Avisar</span><select onchange="A.setTaskAlert('${id}', this.value)">${ALERTS.map(([v, l]) => `<option value="${v}" ${(Number(t.alertMin) || 0) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
    <label class="mt" style="display:block"><span class="small">Local</span><input type="text" value="${h(t.place || '')}" placeholder="Opcional" oninput="A.setTaskPlace('${id}', this.value)"></label>
    <h3>Repetir</h3><div class="pills">${reps}</div>${wd}${dm}
    ${rep ? `<p class="small mt" style="margin-bottom:0">Ao concluir, a próxima volta sozinha para a matriz.</p>` : ''}
    ${cats().length ? `<h3>Categoria</h3><div class="pills">${cats().map(c => `<button class="pill ${t.cat === c.id ? 'on' : ''}" onclick="A.setTaskCat('${id}','${c.id}')">${cdot(c)}${h(c.name)}</button>`).join('')}</div>` : ''}
  </details></div>`;
}

function taskDetail(t) {
  const ph = phaseOf(t);
  const q = quadOf(t);
  const idx = PHASES.findIndex(([k]) => k === ph);
  const stepper = `<div class="stepper">${PHASES.map(([k, l], i) => `<div class="${ph === 'feito' || i < idx ? 'done' : i === idx ? 'cur' : ''}">${ph === 'feito' || i < idx ? svg('check', 14, 3) : ''}${i + 1} ${l}</div>`).join('')}</div>`;
  const busy = S.taskBusy === t.id;
  const st = t.steps || [];
  const total = st.reduce((a, x) => a + (Number(x.est) || 0), 0);
  let b = `<div class="card"><input type="text" class="title-input" value="${h(t.title)}" placeholder="Nome da tarefa" ${fieldAttr('projects', t.id, 'title')}>${q || taskCat(t) ? `<div class="mt">${q ? `<span class="tag ${q === 'q1' ? 'warn' : ''}">${QUADS[q][0]}</span> ` : ''}${taskCat(t) ? `<span class="tag">${cdot(taskCat(t))}${h(taskCat(t).name)}</span> ` : ''}${t.deadline ? `<span class="small">${h(whenText(t))}</span>` : ''}</div>` : ''}${t.from ? `<p class="small" style="margin:8px 0 0">Recebida de ${h(t.from)}</p>` : ''}${t.pomos ? `<p class="small" style="margin:8px 0 0">${svg('foco', 14)} ${t.pomos} ${t.pomos === 1 ? 'bloco' : 'blocos'} de foco · ${fmtMin(t.focusMin || 0)}</p>` : ''}</div>${stepper}`;

  // 1. O quê
  if (ph === 'oque' || S.editWhat === t.id) {
    b += `<div class="card"><h2>1. O quê</h2><p class="hint">Uma frase: como você sabe que acabou?</p>${input('projects', t.id, 'what', t.what || '', 'Ex.: PDF enviado ao gestor')}
      <h3>Onde ela entra</h3>${quadPills(t)}
      ${t.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(t.deadline) ? `<p class="small mt">Prazo anotado antes: ${h(t.deadline)}</p>` : ''}
      <button style="width:100%;margin-top:14px" onclick="A.taskNext('${t.id}')">${ph === 'oque' ? 'Próximo: como fazer' : 'Pronto'}</button></div>`;
  } else {
    b += `<div class="card row" style="align-items:flex-start"><div class="grow"><p class="eyebrow">Pronto quando</p><p style="margin:3px 0 0">${h(t.what)}</p></div><button class="icon" onclick="A.editWhat('${t.id}')" aria-label="Editar o quê">✎</button></div>`;
  }

  if (ph !== 'feito') b += whenCard(t);

  // 2. Como
  if (ph === 'como') {
    const rows = st.map((x, i) => `<div class="top3"><div class="row"><div class="num">${i + 1}</div><div class="grow">${input('projects', t.id, `steps.${i}.t`, x.t, 'Verbo + objeto')}</div><button class="icon" onclick="A.removeProjStep(${i})" aria-label="Tirar passo">×</button></div>
      <div class="row mt"><input type="number" inputmode="numeric" min="0" style="width:100px" value="${h(x.est)}" placeholder="min" ${fieldAttr('projects', t.id, `steps.${i}.est`)}><span class="small grow">minutos</span></div></div>`).join('');
    b += `<div class="card"><div class="row"><h2 class="grow" style="margin:0">2. Como vou fazer</h2>${hasAI() ? `<button class="chip" onclick="A.taskSlice('${t.id}')" ${busy ? 'disabled' : ''}>${busy ? 'Fatiando…' : 'IA: fatiar pra mim'}</button>` : ''}</div>
      <p class="hint mt">Fatie até o primeiro passo parecer fácil a ponto de ser bobo.</p>${rows}<button class="ghost mini" onclick="A.addProjStep()">+ passo</button>
      ${total ? `<p class="small mt">Estimativa: ${total} min. Com a margem de 1,5x: ${Math.round(total * 1.5)} min.</p>` : ''}
      <h3>Preciso de</h3>${input('projects', t.id, 'need', t.need || '', 'Material, acesso, alguém')}
      <h3>Quando</h3>${input('projects', t.id, 'when', t.when || '', 'Ex.: amanhã às 9h, 35 min')}
      <button style="width:100%;margin-top:14px" onclick="A.taskReady('${t.id}')">Pronto, agora é só fazer →</button>
      <p class="small mt" style="margin-bottom:0;text-align:center">No "Faz" os passos ficam travados. Ideia nova vai pro estacionamento.</p></div>`;
  } else if (ph === 'faz' || ph === 'feito') {
    const cur = nextStep(t);
    const list = st.filter(x => (x.t || '').trim()).map(x => { const i = st.indexOf(x); return `<div class="steprow ${x.d ? 'done' : ''}" onclick="A.toggleProjStep(${i})" style="cursor:pointer"><span class="sn ${x === cur ? 'cur' : ''} ${x.d ? 'ok' : ''}">${x.d ? svg('check', 13, 3) : i + 1}</span><span class="grow" style="${x === cur ? 'font-weight:800' : ''}">${h(x.t)}</span>${x.est ? `<span class="small">${x.est} min</span>` : ''}</div>`; }).join('');
    b += `<div class="card"><h2>${ph === 'feito' ? 'Passos' : '3. Faz'}</h2>${ph === 'faz' && cur ? `<p class="hint">Agora é só o próximo passo. Sem decidir nada no meio.</p>` : ''}<div class="steps">${list}</div>
      ${t.need || t.when ? `<p class="small mt" style="margin-bottom:0">${t.need ? `Preciso de: ${h(t.need)}. ` : ''}${t.when ? `Quando: ${h(t.when)}.` : ''}</p>` : ''}</div>`;
    if (ph === 'faz') {
      if (cur) b += `<button style="width:100%;min-height:54px;font-size:16px" onclick="A.taskFocus('${t.id}')">${svg('foco', 20)} Começar no foco: passo ${st.indexOf(cur) + 1}</button>
        <button class="outline mt" style="width:100%;min-height:48px" onclick="A.passo5(null, '', { taskId: '${t.id}' })">Só 5 min neste passo</button>
        <div class="row mt"><button class="ghost grow" style="font-size:14px;padding:11px 6px" onclick="A.taskStuck('${t.id}')" ${busy ? 'disabled' : ''}>${busy ? 'Quebrando…' : 'Travei neste passo'}</button><button class="ghost grow" style="font-size:14px;padding:11px 6px" onclick="A.taskEdit('${t.id}')">Editar o plano</button></div>`;
      else b += `<button style="width:100%;min-height:54px;font-size:16px" onclick="A.taskComplete('${t.id}')">Concluir tarefa</button>`;
      if (t.rep) b += `<button class="ghost mt" style="width:100%" onclick="A.taskSkip('${t.id}')">Pular esta vez</button>`;
    } else b += `<div class="card"><p style="margin:0;font-weight:700">Concluída${t.doneAt ? ' em ' + new Date(t.doneAt).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }) : ''}.</p><button class="ghost mini mt" onclick="A.taskReopen('${t.id}')">Reabrir</button></div>`;
  }
  b += `<button class="ghost" style="width:100%;margin-top:16px;display:flex;align-items:center;justify-content:center;gap:8px" onclick="A.shareTask('${t.id}')">${svg('share', 18)}Compartilhar tarefa</button>`;
  b += `<div class="row" style="margin-top:10px"><button class="ghost grow" onclick="A.taskSomeday('${t.id}')">Talvez um dia</button><button class="danger grow" onclick="A.deleteProject()">Apagar</button></div>`;
  return ['Tarefa', ph === 'feito' ? 'Concluída' : `Fase: ${PHASES[idx][1]}`, b, { back: 'A.closeProject()' }];
}

function toolIdeias() {
  const open = S.ideas.filter(i => !i.done), done = S.ideas.filter(i => i.done);
  const row = i => `<div class="top3"><div class="row"><div class="grow">${input('ideas', i.id, 't', i.t)}</div><button class="icon" onclick="A.toggleIdea('${i.id}')" style="color:${i.done ? 'var(--ok)' : 'var(--muted)'}">${i.done ? '✔' : '○'}</button><button class="icon" onclick="A.removeIdea('${i.id}')">×</button></div><div class="mt">${input('ideas', i.id, 'when', i.when, 'Quando olho isso de novo?')}</div></div>`;
  return `<div class="card"><h2>Estacionamento de ideias</h2><p class="hint">Ideia boa fora de hora vem para cá. Você não perde a ideia nem o foco.</p>
    <div class="row"><input class="grow" type="text" id="ideaInput" placeholder="Nova ideia" onkeydown="if(event.key==='Enter')A.addIdea()"><button onclick="A.addIdea()">+</button></div>
    <div class="mt">${open.map(row).join('') || '<p class="hint" style="margin:0">Vazio por enquanto.</p>'}</div>
    ${done.length ? `<details class="mt"><summary style="font-size:14px">Já resolvidas (${done.length})</summary><div class="mt">${done.map(row).join('')}</div></details>` : ''}</div>`;
}

// ----- Hábitos (2.3): com data, meta por semana, sequência, lembretes com Feito e mapa do mês -----
const WD1 = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const WDFULL = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const habGoalLabel = g => (g >= 7 ? 'Todo dia' : `${g}x por semana`);
// Hábito antigo (7 quadradinhos sem data) vira hábito com data, meta "todo dia" e sem lembretes.
function habNorm(hb) {
  if (!hb.days || typeof hb.days !== 'object') hb.days = {};
  if (!(hb.goal >= 1 && hb.goal <= 7)) hb.goal = 7;
  if (!Array.isArray(hb.times)) hb.times = [];
  delete hb.marks;
  return hb;
}
const addDaysKey = (k, n) => { const d = keyToDate(k); d.setDate(d.getDate() + n); return todayKey(d); };
const weekStartKey = k => { const d = keyToDate(k); d.setDate(d.getDate() - d.getDay()); return todayKey(d); }; // domingo
function habWeekCount(hb, k = todayKey()) {
  const s = weekStartKey(k); let n = 0;
  for (let i = 0; i < 7; i++) if (hb.days[addDaysKey(s, i)]) n++;
  return n;
}
// Ritmo: dias feitos (todo dia, com até 2 dias de descanso no meio) ou semanas seguidas batendo a meta. Hoje em aberto não conta.
function habStreak(hb) {
  const today = todayKey();
  if (hb.goal >= 7) {
    // até 2 dias seguidos de descanso não interrompem o ritmo
    let k = hb.days[today] ? today : addDaysKey(today, -1), n = 0, falta = 0;
    for (let i = 0; i < 4000; i++) { if (hb.days[k]) { n++; falta = 0; } else if (++falta >= 3) break; k = addDaysKey(k, -1); }
    return { n, unit: n === 1 ? 'dia' : 'dias' };
  }
  let w = weekStartKey(today), n = 0;
  if (habWeekCount(hb, w) < hb.goal) w = addDaysKey(w, -7);
  while (habWeekCount(hb, w) >= hb.goal && n < 520) { n++; w = addDaysKey(w, -7); }
  return { n, unit: n === 1 ? 'semana' : 'semanas' };
}
function habXp(hb, k) {
  if (!S.xp) return;
  xpSet(`hab:${hb.id}:${k}`, hb.days[k] ? 3 : 0, k, true);
  if (hb.goal >= 7) return;
  const w = weekStartKey(k), hit = habWeekCount(hb, w) >= hb.goal;
  if (xpSet(`habw:${hb.id}:${w}`, hit ? 10 : 0, k, true) > 0) {
    celebrate(); if (xpOn()) popPoints(10);
    setTimeout(() => toast(`Meta da semana batida: ${hb.t}!`, 3200), 80);
  }
}
function habMonth(hb) {
  const today = todayKey(), cur = today.slice(0, 7);
  const ym = (S.habMonth && S.habMonth.id === hb.id && S.habMonth.ym) || cur;
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(y, m - 1, 1), nd = new Date(y, m, 0).getDate();
  const cells = Array.from({ length: first.getDay() }, () => '<i></i>');
  let doneN = 0, pastN = 0;
  for (let d = 1; d <= nd; d++) {
    const k = `${ym}-${pad(d)}`, fut = k > today, on = !!hb.days[k];
    if (on) doneN++; if (!fut) pastN++;
    cells.push(`<button class="mday ${on ? 'on' : ''} ${k === today ? 'today' : ''}" ${fut ? 'disabled' : ''} onclick="A.habToggle('${hb.id}', '${k}')" aria-label="Dia ${d}: ${on ? 'feito' : 'não feito'}">${d}</button>`);
  }
  const mes = first.toLocaleDateString('pt-BR', { month: 'long' }), label = `${mes.charAt(0).toUpperCase()}${mes.slice(1)} de ${y}`;
  return `<div class="hmonth"><div class="row" style="align-items:center"><button class="icon" onclick="A.habMonthNav('${hb.id}', -1)" aria-label="Mês anterior">‹</button><b class="grow" style="text-align:center">${label}</b><button class="icon" onclick="A.habMonthNav('${hb.id}', 1)" aria-label="Próximo mês" ${ym >= cur ? 'disabled' : ''}>›</button></div>
    <div class="mgrid">${WD1.map(w => `<span>${w}</span>`).join('')}${cells.join('')}</div>
    <p class="small" style="margin:6px 0 0">${doneN} ${doneN === 1 ? 'dia feito' : 'dias feitos'}${pastN ? ` de ${pastN} até agora (${Math.round(100 * doneN / pastN)}%)` : ''}.</p></div>`;
}
function habitEdit(hb) {
  return `<div class="hedit">${input('habits', hb.id, 't', hb.t, 'Nome do hábito')}
    <p class="small" style="margin:10px 0 4px">Meta</p><div class="pills">${[7, 6, 5, 4, 3, 2, 1].map(g => `<button class="pill ${hb.goal === g ? 'on' : ''}" onclick="A.habGoal('${hb.id}', ${g})">${g === 7 ? 'Todo dia' : `${g}x por semana`}</button>`).join('')}</div>
    <p class="small" style="margin:10px 0 4px">Lembretes</p><div class="pills">${hb.times.map((t, i) => `<button class="pill on" onclick="A.habTimeDel('${hb.id}', ${i})" aria-label="Tirar o lembrete das ${t}">${t} ×</button>`).join('') || '<span class="small">Sem lembrete</span>'}</div>
    <div class="row mt"><input type="time" id="ht-${hb.id}" class="grow" aria-label="Horário do lembrete"><button class="mini" onclick="A.habTimeAdd('${hb.id}')">+ horário</button></div>
    <p class="small mt" style="margin-bottom:0">O aviso vem com o botão <b>Feito</b>. Não avisa no dia em que você já fez, nem depois de bater a meta da semana.</p>
    <div class="setrow mt"><div class="lb">Marcar sozinho</div>${sw(!hb.autoOff, 'Marcar sozinho', `A.habAutoToggle('${hb.id}')`)}</div>
    ${hb.autoOff ? '' : `<label class="small" style="display:block">Quando eu concluir algo com estas palavras (tarefa, rotina, item do dia)<input type="text" value="${h(habTermos(hb).join(', '))}" onchange="A.habAutoTermos('${hb.id}', this.value)"></label>`}
    <div class="row mt"><button class="ghost mini grow" onclick="A.habEdit(null)">Pronto</button><button class="danger mini" onclick="A.removeHabit('${hb.id}')">Apagar</button></div></div>`;
}
function habitCard(hb) {
  const today = todayKey(), ws = weekStartKey(today), cnt = habWeekCount(hb), st = habStreak(hb), done = !!hb.days[today];
  const prog = hb.goal >= 7 ? `${cnt} de 7 nesta semana` : `${cnt} de ${hb.goal} nesta semana${cnt >= hb.goal ? ' · meta batida' : ''}`;
  const strip = Array.from({ length: 7 }, (_, i) => {
    const k = addDaysKey(ws, i), fut = k > today, on = !!hb.days[k];
    return `<button class="hday ${on ? 'on' : ''} ${k === today ? 'today' : ''}" ${fut ? 'disabled' : ''} onclick="A.habToggle('${hb.id}', '${k}')" aria-label="${WDFULL[i]}, dia ${Number(k.slice(8))}: ${on ? 'feito' : 'não feito'}"><small>${WD1[i]}</small>${Number(k.slice(8))}</button>`;
  }).join('');
  const monthOpen = S.habMonth && S.habMonth.id === hb.id;
  return `<div class="card hcard" id="hab-${hb.id}"><div class="row" style="align-items:flex-start;gap:10px"><div class="grow"><p class="htitle">${h(hb.t || 'Sem nome')}</p>
      <p class="small" style="margin:2px 0 0">${habGoalLabel(hb.goal)} · ${prog}${hb.times.length ? ` · aviso às ${hb.times.join(', ')}` : ''}</p></div>
      ${st.n ? `<span class="tag" title="Sequência">${st.n} ${st.unit} ${st.unit.startsWith('semana') ? (st.n === 1 ? 'seguida' : 'seguidas') : 'no ritmo'}</span>` : ''}</div>
    <div class="hweek">${strip}</div>
    <div class="row mt" style="gap:8px"><button class="${done ? 'ghost' : ''} grow" onclick="A.habToggle('${hb.id}', '${today}')">${done ? 'Desfazer hoje' : 'Feito hoje'}</button><button class="ghost" onclick="A.habMonthToggle('${hb.id}')" aria-expanded="${monthOpen ? 'true' : 'false'}">Mês</button><button class="ghost" onclick="A.habEdit('${hb.id}')">Editar</button></div>
    ${monthOpen ? habMonth(hb) : ''}${S.habEdit === hb.id ? habitEdit(hb) : ''}</div>`;
}
function toolHabitos() {
  return `<div class="card"><p class="hint" style="margin-top:0">Quadradinho vazio não é falha: é informação. O hábito que falha mais precisa ficar menor, mais fácil ou mudar de horário.</p>
    <div class="row"><input class="grow" type="text" id="habitInput" placeholder="Novo hábito, ex.: Academia" onkeydown="if(event.key==='Enter')A.addHabit()"><button onclick="A.addHabit()" aria-label="Adicionar hábito">+</button></div></div>
    ${S.habits.map(habitCard).join('')}`;
}
// Avisos dos próximos 7 dias. Pula o dia já feito e a semana com a meta batida. Refeito ao abrir o app.
async function syncHabits() {
  if (!N.isNative()) return;
  try { await N.syncHabitNotifications(habitPlan()); } catch (e) { /* segue sem os avisos de hábito */ }
}
function habitPlan() {
  const items = [], now = Date.now();
  for (const hb of S.habits) {
    if (!(hb.times || []).length) continue;
    for (let i = 0; i < 7; i++) {
      const day = new Date(); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() + i);
      const dk = todayKey(day);
      if (hb.days[dk] || (hb.goal < 7 && habWeekCount(hb, dk) >= hb.goal)) continue;
      const cnt = habWeekCount(hb, dk);
      for (const t of hb.times) {
        const at = atTime(day, t); if (at.getTime() <= now) continue;
        const title = `Hábito: ${hb.t}`;
        const body = hb.goal >= 7 ? 'Toque em Feito quando fizer.' : `Meta: ${hb.goal}x na semana, ${cnt} ${cnt === 1 ? 'feito' : 'feitos'}. Toque em Feito quando fizer.`;
        items.push({ id: N.hashId(`hab:${hb.id}:${dk}:${t}`), title, body, at, extra: { kind: 'habito', id: hb.id, day: dk, title, body } });
      }
    }
  }
  return items;
}

function toolLembretes() {
  const list = sortedReminders().map(r => `<div class="top3 ${r.done ? 'muted' : ''}"><div class="row"><div class="grow">${input('reminders', r.id, 't_title', r.title)}</div><button class="icon" onclick="A.toggleReminder('${r.id}')" style="color:${r.done ? 'var(--ok)' : 'var(--muted)'}">${r.done ? '✔' : '○'}</button><button class="icon" onclick="A.removeReminder('${r.id}')">×</button></div>
    <div class="small mt">${dueLabel(r.at)}${r.note ? ' · ' + h(r.note) : ''}</div></div>`).join('');
  return `<div class="card"><h2>Novo lembrete</h2><p class="hint">Escreva com verbo: "Confirmar consulta no app", não só "Consulta".</p>
    <div class="stack"><input type="text" id="remTitle" placeholder="O que fazer"><input type="datetime-local" id="remAt"><input type="text" id="remNote" placeholder="Detalhe (opcional)"><button onclick="A.addReminder()">Adicionar</button></div></div>
    <div class="card"><h2>Todos os lembretes</h2>${list || '<p class="hint" style="margin:0">Nenhum lembrete.</p>'}</div>`;
}

function scrSemana() { return ['Semana', 'Resumo, revisão de 15 minutos e as 3 da semana', weekSummaryCard(false) + toolSemana()]; }
function scrIdeias() { return ['Ideias', 'Ideia boa fora de hora vem para cá', toolIdeias()]; }
function scrHabitos() { later('habsug', () => habSugCalc(), 300); return ['Hábitos', 'Meta, lembrete e mapa do mês', habSugCard(3) + toolHabitos()]; }
function scrLembretes() { return ['Lembretes', 'Com verbo e com horário', toolLembretes()]; }
function scrAgenda() { return ['Agenda', 'Seus compromissos e a agenda da casa', agendaCard()]; }

// ---------------- Tela: Assistente ----------------
function md(text) {
  // Markdown mínimo e seguro: escapa tudo, depois aplica negrito e quebras de linha.
  return h(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
}

function buildContext() {
  const p = S.page.id === todayKey() ? S.page : null;
  const lines = [];
  lines.push(`Sobre a pessoa: ${S.settings.about || '(não preenchido)'}`);
  if (S.calPerm === 'granted') {
    const hk = S.settings.houseCalendarId, ct = e => (hk && e.calendarId === hk ? ' [Casa]' : '');
    lines.push('Agenda de hoje: ' + ((S.events || []).map(e => `${e.allDay ? 'dia todo' : hm(e.start) + '–' + hm(e.end)} ${e.title}${ct(e)}`).join('; ') || 'nada'));
    lines.push('Próximos 7 dias: ' + ((S.eventsWeek || []).slice(0, 20).map(e => `${fmtDateKey(todayKey(new Date(e.start)))} ${e.allDay ? 'dia todo' : hm(e.start)} ${e.title}${ct(e)}`).join('; ') || 'nada'));
    lines.push(hk ? `Agenda da casa: "${S.settings.houseCalendarTitle || ''}" (eventos marcados com [Casa]).` : 'Agenda da casa: não configurada.');
  } else lines.push('Agenda do celular: não conectada.');
  if (p) {
    lines.push(`Página de hoje: humor ${moodOf(p.mood) ? moodOf(p.mood)[1].toLowerCase() : 'não marcado'}; energia ${p.energy || 'não marcada'}; ${p.bad ? 'marcado como DIA RUIM' : 'dia normal'}.`);
    const mw = lastDays().map(k => { const pg = pageFor(k); return pg && pg.mood ? `${fmtDateKey(k)}: ${moodOf(pg.mood)[1].toLowerCase()}` : null; }).filter(Boolean);
    if (mw.length) lines.push('Humor nos últimos 7 dias: ' + mw.join('; '));
    lines.push('As 3 do dia: ' + p.top3.map((t, i) => `${i + 1}) ${t.t || '(vazio)'}${t.s ? ' — 1º passo: ' + t.s : ''}${t.per ? ' (' + perName(t.per).toLowerCase() + ')' : ''}${t.d ? ' [feito]' : ''}`).join(' | '));
    if ((p.items || []).length) lines.push('Outros itens do dia: ' + p.items.map(x => `${x.t}${x.per ? ' (' + perName(x.per).toLowerCase() + ')' : ''}${x.d ? ' [feito]' : ''}`).join('; '));
    if (p.dump) lines.push('Descarrego mental: ' + p.dump.slice(0, 1200));
    if (p.done.length) lines.push('Feito hoje: ' + p.done.join('; '));
    if (S.settings.shareBody) {
      const body = S.settings.bodyChecks.map(c => `${c}: ${p.body[c] ? 'sim' : 'não'}`).join('; ');
      if (body) lines.push('Corpo em dia: ' + body);
    } else {
      const n = S.settings.bodyChecks.filter(c => p.body[c]).length;
      lines.push(`Corpo em dia: ${n} de ${S.settings.bodyChecks.length} itens marcados (detalhes não compartilhados).`);
    }
  }
  if (S.meds.length) {
    const share = !!S.settings.shareBody;
    const items = S.meds.filter(m => share || m.kind !== 'remedio').map(m => `${m.name} [${m.kind || 'remedio'}]: ${(m.times || []).join(', ') || 'sem horário'}`);
    const hidden = share ? 0 : S.meds.filter(m => m.kind === 'remedio').length;
    lines.push('Itens de Remédios e água: ' + (items.join('; ') || 'nenhum visível') + (hidden ? ` (+${hidden} remédio(s) com nomes não compartilhados)` : ''));
  }
  if (comprasAbertas().length) lines.push(`Lista de compras (${comprasAbertas().length}): ${comprasAbertas().slice(0, 30).map(i => i.t).join(', ')}`);
  if (waterGoal()) { const tr = trainingFor(), pl = waterAuto() && waterPlan(); lines.push(`Água hoje: ${fmtL(waterToday())} de ${fmtL(waterGoal())} (meta por peso, ${mlPorKg()} mL/kg${tr ? `, mais ${tr.ml} mL do treino às ${tr.start}` : ''}).${pl ? ' Plano: ' + planLine(pl, tr) : ''}`); }
  const dz = dosesForDay();
  if (dz.length) {
    const tk = (p && p.doses) || {};
    lines.push(S.settings.shareBody
      ? 'Remédios e água hoje: ' + dz.map(d => `${d.time} ${d.name}${tk[d.key] ? ' (feito)' : ''}`).join('; ')
      : `Remédios e água hoje: ${dz.filter(d => tk[d.key]).length} de ${dz.length} horários marcados (detalhes não compartilhados).`);
  }
  lines.push('Rotinas: ' + S.routines.map(r => { const run = runOf(r); return `${r.title} (${run.checks.filter(Boolean).length}/${r.steps.length} hoje, ${timesLast7(r.id)}x em 7 dias${r.notifyTime ? ', lembrete ' + (rotDias(r) ? rotDiasRotulo(r) + ' ' : '') + r.notifyTime : ''})`; }).join('; '));
  const kit = Object.values(S.strat).filter(s => s.fav).map(s => `${s.id}${s.status ? ' (' + s.status + ')' : ''}`);
  lines.push('Meu kit (números do guia): ' + (kit.join(', ') || 'vazio'));
  const rem = sortedReminders().filter(r => !r.done).slice(0, 12).map(r => `${r.title} — ${dueLabel(r.at)}`);
  lines.push('Lembretes pendentes: ' + (rem.join('; ') || 'nenhum'));
  const act = activeTasks().slice(0, 20).map(t => {
    const q = quadOf(t), real = realSteps(t), nx = nextStep(t);
    return `- ${t.title} | ${q ? QUADS[q][0] : 'sem classificar'}${taskCat(t) ? ' | ' + taskCat(t).name : ''}${t.time ? ' | ' + whenText(t) : ''}${t.place ? ' | local: ' + t.place : ''}${t.rep ? ' | repete ' + repLabel(t.rep) : ''} | fase ${PHASES.find(([k]) => k === phaseOf(t))[1]} | ${real.filter(x => x.d).length}/${real.length} passos${t.deadline ? ' | ' + deadlineLabel(t) : ''}${t.what ? ' | pronto quando: ' + t.what : ''}${nx ? ' | próximo passo: ' + nx.t : ''}`;
  });
  lines.push('Tarefas na matriz de prioridades:' + (act.length ? '\n' + act.join('\n') : ' nenhuma'));
  const pk = S.projects.filter(isParked);
  if (pk.length) lines.push('Repetições agendadas (fora da matriz até 3 dias antes): ' + pk.map(t => `${t.title} (${repLabel(t.rep)}, próxima ${whenText(t)})`).join('; '));
  if (cats().length) lines.push('Categorias de tarefa: ' + cats().map(c => c.name).join(', '));
  const ws = weekStats();
  lines.push(`Últimos 7 dias: ${ws.doneTasks.length} tarefas concluídas${ws.doneTasks.length ? ' (' + ws.doneTasks.slice(0, 10).map(t => t.title).join('; ') + ')' : ''}; 3 do dia: ${ws.top} de ${ws.topT} feitas; ${ws.feitos} itens no Feito hoje${ws.best ? '; dia que mais rendeu: ' + fmtDateKey(ws.best) : ''}.`);
  const sd = S.projects.filter(t => !t.done && t.someday).length;
  if (sd) lines.push(`Talvez um dia: ${sd} tarefas guardadas.`);
  if (S.habits.length) lines.push('Hábitos: ' + S.habits.map(hb => { const st = habStreak(hb); return `${hb.t} (${habGoalLabel(hb.goal).toLowerCase()}): ${habWeekCount(hb)} nesta semana${hb.days[todayKey()] ? ', feito hoje' : ''}${st.n ? `, sequência de ${st.n} ${st.unit}` : ''}`; }).join('; '));
  const now = new Date().toLocaleString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return { name: S.settings.name, now, tone: S.settings.aiTone || 'direto', text: lines.join('\n') };
}

// Campos de captura que o assistente pode mandar ao criar ou mudar uma tarefa.
function applyAiExtras(t, x) {
  const has = k => x[k] !== undefined && x[k] !== null;
  if (has('hora')) { const m = /^(\d{1,2}):(\d{2})$/.exec(x.hora || ''); t.time = m ? `${pad(+m[1])}:${m[2]}` : ''; }
  if (has('local')) t.place = String(x.local || '').trim();
  if (has('avisar_antes_min')) t.alertMin = Math.max(0, Math.round(Number(x.avisar_antes_min) || 0));
  if (has('categoria')) { const c = catByName(x.categoria); t.cat = c ? c.id : null; }
  if (has('repete')) {
    t.rep = x.repete === 'nao' ? null : repFromAI(x);
    if (t.rep) { t.series = t.series || t.id; t.spawned = false; }
  }
  if ((t.time || t.rep) && !/^\d{4}-\d{2}-\d{2}$/.test(t.deadline || '')) { const c = finalizeCapture({ time: t.time, rep: t.rep, date: '' }); t.deadline = c.date; }
  if (t.place && !has('avisar_antes_min') && t.alertMin == null) t.alertMin = 30;
}

async function execTool(name, input) {
  if (S.page.id !== todayKey()) await loadPage(todayKey());
  const p = S.page;
  switch (name) {
    case 'definir_tres_do_dia': {
      (input.itens || []).slice(0, 3).forEach((it, i) => { p.top3[i] = { t: it.prioridade || '', s: it.primeiro_passo || '', d: false, per: ['manha', 'tarde', 'noite'].includes(it.periodo) ? it.periodo : null }; });
      await savePage();
      return 'As 3 do dia foram definidas.';
    }
    case 'adicionar_lembrete': {
      const r = { id: uid(), title: input.titulo, at: input.quando || '', note: input.detalhe || '', done: false };
      S.reminders.push(r); await db.put('reminders', r);
      if (r.at) await N.scheduleOnce(r.id, 'Lembrete', r.title, new Date(r.at));
      return `Lembrete criado: ${r.title}${r.at ? ' (' + dueLabel(r.at) + ')' : ''}.`;
    }
    case 'criar_tarefa_grande': {
      const t = newTaskObj(String(input.titulo || 'Tarefa'), { pronto_quando: input.pronto_quando, importante: input.importante, urgente: input.urgente, prazo: input.prazo, passos: (input.passos || []).map(x => ({ texto: x.texto, minutos: x.minutos })), preciso_de: input.preciso_de });
      t.ready = realSteps(t).length > 0 && !!(t.what || '').trim();
      applyAiExtras(t, input);
      S.projects.unshift(t); await db.put('projects', t); await syncTaskAlarm(t); await tidyTasks();
      const q = quadOf(t);
      return `Tarefa criada: ${t.title}${q ? ` (${QUADS[q][0]})` : ''}, ${realSteps(t).length} passos${t.time ? `, ${whenText(t)}` : ''}${t.rep ? `, ${repLabel(t.rep)}` : ''}.`;
    }
    case 'atualizar_tarefa': {
      const t = findTask(input.tarefa); if (!t) throw new Error(`Não achei a tarefa "${input.tarefa}".`);
      if (input.novo_titulo) t.title = String(input.novo_titulo);
      applyPlan(t, { pronto_quando: input.pronto_quando, importante: input.importante, urgente: input.urgente, passos: input.passos, prazo: input.prazo }, false);
      if (input.prazo === '') t.deadline = '';
      if (typeof input.urgente === 'boolean' && !input.urgente) t.urg = null;
      if (Array.isArray(input.passos) && input.passos.length && (t.what || '').trim()) t.ready = true;
      if (input.talvez_um_dia) t.someday = true;
      applyAiExtras(t, input);
      await db.put('projects', t); await syncTaskAlarm(t); await tidyTasks(); await syncTopForTask(t);
      if (input.concluir) { const nx = await finishTask(t); return `Tarefa concluída: ${t.title}.${nx ? ' ' + nextLabel(nx) + '.' : ''}`; }
      return input.talvez_um_dia ? `${t.title} foi para Talvez um dia.` : `Tarefa atualizada: ${t.title}.`;
    }
    case 'marcar_passo': {
      const t = findTask(input.tarefa); if (!t) throw new Error(`Não achei a tarefa "${input.tarefa}".`);
      const real = realSteps(t); const st = real[Number(input.passo) - 1];
      if (!st) throw new Error(`A tarefa tem ${real.length} passos.`);
      st.d = input.feito !== false; stepXp(t, t.steps.indexOf(st));
      if (!nextStep(t)) await finishTask(t);
      else { await db.put('projects', t); await syncTopForTask(t); }
      return t.done ? `Último passo feito: ${t.title} concluída.` : `Passo ${input.passo} de ${t.title} ${st.d ? 'feito' : 'desmarcado'}.`;
    }
    case 'adicionar_compras': {
      const novos = addCompras(Array.isArray(input.itens) ? input.itens : String(input.itens || '').split(','));
      return novos.length ? `Na lista de compras: ${novos.map(i => i.t).join(', ')}` : 'Esses itens já estavam na lista de compras';
    }
    case 'guardar_ideia': {
      const i = { id: uid(), t: input.texto, when: input.quando_rever || '', at: Date.now(), done: false };
      S.ideas.unshift(i); await db.put('ideas', i);
      return `Ideia guardada: ${i.t}.`;
    }
    case 'registrar_feito': {
      p.done.push(input.texto); await savePage();
      return `Registrado em Feito hoje: ${input.texto}.`;
    }
    case 'definir_horarios': {
      const nome = String(input.nome || '').trim(); if (!nome) throw new Error('Informe o nome do item.');
      const times = (input.horarios || []).map(t => { const m = String(t).match(/^(\d{1,2}):(\d{2})$/); return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${pad(Number(m[1]))}:${m[2]}` : null; }).filter(Boolean);
      if (!times.length) throw new Error('Nenhum horário válido (use HH:MM).');
      const norm = x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      let med = S.meds.find(m => norm(m.name) === norm(nome)) || S.meds.find(m => norm(m.name).includes(norm(nome)) || norm(nome).includes(norm(m.name)));
      const kind = input.tipo || (med && med.kind) || (/^\s*agua/.test(norm(nome)) ? 'agua' : 'remedio');
      if (!med) { med = { id: uid(), name: nome, kind, times: [], carry: kind === 'remedio', order: S.meds.length }; S.meds.push(med); }
      med.kind = kind;
      med.times = [...new Set([...(input.modo === 'adicionar' ? (med.times || []) : []), ...times])].sort();
      await db.put('meds', med);
      if (N.isNative() && !S.notif) S.notif = await N.notificationsAllowed(true);
      await syncDoses();
      return `Horários diários de "${med.name}": ${med.times.join(', ')}.`;
    }
    case 'criar_compromisso_casa': {
      return await createHouseEvent({ title: input.titulo, start: new Date(input.inicio), durMin: input.duracao_min || 60, location: input.local || '' });
    }
    case 'adicionar_ao_kit': {
      const n = Number(input.numero);
      if (!(n >= 1 && n <= 100)) throw new Error('Número fora do guia.');
      const o = objFor('strategies', n); o.fav = true; if (!o.status) o.status = 'quero'; await db.put('strategies', o);
      return `Estratégia ${n} adicionada ao Meu kit.`;
    }
    default: throw new Error('Ferramenta desconhecida: ' + name);
  }
}

const SUGGEST = [['O que eu como?', -1], ['Planeja meu dia', 0], ['Estou travado', 1], ['Fatia uma tarefa', 2], ['Fecha meu dia', 5], ['Resumo da semana', 6], ['Dia ruim', 3], ['Qual estratégia testar?', 4]];
function scrAssistente() {
  const prov = keyStore.provider();
  const P = PROVIDERS[prov];
  const key = keyStore.get();
  const bar = `<header class="appbar"><button class="iconbtn" onclick="A.back()" aria-label="Fechar o assistente">${svg('close')}</button><div class="ttl"><h1>Assistente</h1><div class="sub">Vê sua agenda e o seu dia</div></div>${key ? `<span class="chip">${h(P.label.split(' (')[0])}</span>` : ''}</header>`;
  if (!key) {
    return { raw: bar + `<main><div class="card"><h2>Escolha a IA</h2>
      <div class="pills">${Object.entries(PROVIDERS).map(([k, v]) => `<button class="pill ${prov === k ? 'on' : ''}" onclick="A.setProvider('${k}')">${v.label}</button>`).join('')}</div>
      <p class="hint mt">${h(P.billing)} A chave fica só neste celular e não vai no backup.</p>
      ${P.warning ? `<div class="alert" style="margin-bottom:10px">${h(P.warning)}</div>` : ''}
      <ol class="small" style="padding-left:18px;margin:0 0 10px">${P.howTo.map(x => `<li>${h(x)}</li>`).join('')}</ol>
      ${keyLink(P)}
      <input class="mt" type="text" id="apiKey" placeholder="${h(P.keyHint)}" autocomplete="off" autocapitalize="off" spellcheck="false">
      <button class="mt" style="width:100%" onclick="A.saveKey()">Salvar chave</button></div></main>` };
  }
  const msgs = S.chat.display;
  const list = msgs.map((m, i) => m.role === 'user'
    ? `<div class="bubble me">${m.img ? `<img class="chatimg" src="${m.img}" alt="Foto enviada">` : ''}${md(m.text)}</div>`
    : `<div class="bubble ai">${md(m.text || '…')}${(m.actions || []).length ? `<div class="mt">${m.actions.map(x => `<span class="tag" style="margin:2px 4px 2px 0">✓ ${h(x)}</span>`).join('')}</div>` : ''}${m.err && m === msgs[msgs.length - 1] && !S.sending ? `<div class="mt"><button class="ghost mini" onclick="A.retrySend()">Tentar de novo</button></div>` : ''}${m.text && !m.err ? reportarIA(m, i) : ''}</div>`).join('');
  const empty = !msgs.length ? `<div class="card"><p style="margin:0;font-weight:800">Fale ou escreva o que está rolando.</p><p class="hint mt" style="margin-bottom:0">Ele vê sua agenda, a página de hoje, as rotinas, o kit e os lembretes. Pode criar e fatiar tarefas na matriz, marcar passos, montar as 3 do dia, criar lembretes e organizar o seu descarrego.</p></div>` : '';
  const thinking = S.sending ? '<div class="bubble ai"><span class="muted">Pensando…</span></div>' : '';
  const dis = S.sending ? 'disabled' : '';
  const comp = `<div class="composer"><div class="suggest">${SUGGEST.map(([l, i]) => `<button onclick="${i < 0 ? 'A.fotoComida()' : `A.send(${h(JSON.stringify(QUICK[i]))})`}" ${dis}>${l}</button>`).join('')}</div>
    ${S.chatImg ? `<div class="row" style="gap:8px;align-items:center;margin-bottom:6px"><img src="${S.chatImg.thumb}" alt="Foto anexada" style="width:52px;height:52px;object-fit:cover;border-radius:10px"><span class="small grow">Foto anexada. Escreva a pergunta ou só envie.</span><button class="icon" onclick="A.chatImgClear()" aria-label="Tirar a foto">×</button></div>` : ''}
    <div class="row"><button class="send" onclick="A.pickPhoto('anexar')" aria-label="Anexar foto" ${dis}>${svg('camera', 20)}</button><textarea id="chatInput" rows="1" aria-label="Mensagem" placeholder="Escreva aqui" ${dis}></textarea><button class="send" onclick="A.send()" aria-label="Enviar" ${dis}>${svg('send', 20, 2.2)}</button></div>
    <div class="microw"><button class="ghost mini" style="width:118px;white-space:nowrap;font-size:13px;padding:7px 6px" onclick="A.newChat()">Nova conversa</button><button class="micbig" onclick="A.voiceSend()" aria-label="Falar com o assistente" ${dis}>${svg('mic', 28)}</button><span class="small" style="width:118px;text-align:right">Toque e fale</span></div></div>`;
  return { raw: bar + `<main class="chat"><div class="msgs" id="chatList">${empty}${list}${thinking}</div></main>` + comp };
}

// ---------------- Bloco de foco ----------------
const FOCUS_KEY = 'focus_state';
const PREP = ['Água por perto e banheiro antes', 'Só uma aba ou janela aberta', 'Celular virado ou longe da mão'];
const RING_C = 2 * Math.PI * 104;
const fmtClock = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; };
function saveFocus() { try { if (S.focus) localStorage.setItem(FOCUS_KEY, JSON.stringify(S.focus)); else localStorage.removeItem(FOCUS_KEY); } catch (e) { /* sem armazenamento */ } later('live', syncLive, 150); }
function loadFocus() {
  try { S.focus = JSON.parse(localStorage.getItem(FOCUS_KEY) || 'null'); } catch (e) { S.focus = null; }
  if (S.focus && S.focus.phase === 'run' && S.focus.end <= Date.now()) S.focus.phase = S.focus.mode === 'pausa' ? 'breakdone' : 'done';
}
function focusLeft() { const f = S.focus; if (!f) return 0; return f.phase === 'paused' ? f.left : f.phase === 'run' ? Math.max(0, f.end - Date.now()) : 0; }
const focusRunning = () => !!(S.focus && ['run', 'paused'].includes(S.focus.phase));
// Com o Não perturbe do foco ligado, o fim toca pelo alarme para conseguir passar por ele.
function focusSoundMode() { const s = S.settings; return s.focusSound === false ? 'mudo' : s.focusSilent || s.focusDnd ? 'alarme' : 'som'; }
async function scheduleFocusAlerts() {
  const f = S.focus;
  syncDnd();
  if (!f || f.phase !== 'run') { await N.cancelFocus(); return; }
  const pausa = f.mode === 'pausa';
  const longo = ((f.cycle || 0) + 1) % 4 === 0;
  let ok = false;
  try {
    ok = await N.scheduleFocus({
      end: f.end, warnAt: !pausa && !f.passo && S.settings.focusWarn && f.total > 5 * 60000 ? f.end - 2 * 60000 : null,
      title: pausa ? 'Pausa acabou' : f.passo ? `${Math.round(f.total / 60000)} minutos passaram` : 'Bloco de foco terminou', body: pausa ? 'Bora para o próximo bloco?' : f.passo ? 'Seguir ou parar: você decide.' : `${f.label ? f.label + '. ' : ''}Hora da pausa de ${longo ? 15 : 5} min.`, mode: focusSoundMode(),
      half: !pausa && !f.passo && (f.buddy || S.settings.focusHalf) && f.total >= 10 * 60000 ? f.end - f.total / 2 : null,
      halfText: f.label ? `Metade do bloco. Segue em: ${f.label}` : '',
    });
  } catch (e) { ok = false; }
  if (S.focus) { S.focus.native = ok; saveFocus(); }
  if (N.isNative() && !ok && !S._warnedNotif) { S._warnedNotif = true; toast('Ative os lembretes em Ajustes para o sino tocar com a tela apagada'); }
}
let audioCtx = null;
function primeAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC && !audioCtx) audioCtx = new AC();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) { /* sem áudio */ }
}
// Sino suave: três toques com harmônicos que somem devagar.
function chime() {
  try {
    primeAudio(); if (!audioCtx) return;
    const t0 = audioCtx.currentTime + 0.05;
    for (const off of [0, 0.95, 1.9]) {
      for (const [mult, gain, decay] of [[1, 0.5, 1.4], [2, 0.22, 0.9], [2.76, 0.14, 0.6], [5.4, 0.06, 0.3]]) {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'sine'; o.frequency.value = 784 * mult;
        g.gain.setValueAtTime(0.0001, t0 + off);
        g.gain.exponentialRampToValueAtTime(gain, t0 + off + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + off + decay * 1.6);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(t0 + off); o.stop(t0 + off + decay * 1.6 + 0.05);
      }
    }
  } catch (e) { /* sem áudio */ }
}
function focusTick() {
  clearInterval(A._fiv);
  if (!S.focus || S.focus.phase !== 'run') return;
  A._fiv = setInterval(() => {
    const f = S.focus;
    if (!f || f.phase !== 'run') { clearInterval(A._fiv); return; }
    const left = focusLeft();
    if (left <= 0) { focusFinished(); return; }
    const el = document.getElementById('ftime'); if (el) el.textContent = fmtClock(left);
    const ring = document.getElementById('fring'); if (ring) ring.setAttribute('stroke-dasharray', `${(RING_C * left / f.total).toFixed(1)} ${RING_C.toFixed(1)}`);
    const disc = document.getElementById('fdisc'); if (disc) disc.setAttribute('d', discPath(left / f.total));
  }, 1000);
}
function focusFinished() {
  const f = S.focus; clearInterval(A._fiv);
  if (!f) return;
  pararSom(2);
  f.phase = f.mode === 'pausa' ? 'breakdone' : 'done'; f.answered = ''; f.rang = S.settings.focusSound !== false;
  saveFocus(); countFocus(f); syncDnd();
  try { if (navigator.vibrate) navigator.vibrate([400, 200, 400, 200, 600]); } catch (e) { /* sem vibração */ }
  if (!f.native && S.settings.focusSound !== false) chime();
  if (S.tab !== 'foco') { if (!['assistente', 'ajustes'].includes(S.tab)) S.prevTab = S.tab; S.tab = 'foco'; S.drawer = false; }
  const active = document.activeElement;
  if (!active || !['INPUT', 'TEXTAREA'].includes(active.tagName)) render();
}

function stepLabel(f) {
  const t = f.taskId && S.projects.find(x => x.id === f.taskId);
  if (!t || f.stepIdx == null) return 'Primeiro passo';
  const real = realSteps(t);
  return `Passo ${real.indexOf(t.steps[f.stepIdx]) + 1} de ${real.length}`;
}
function scrFoco() {
  const f = S.focus;
  const head = (title, sub) => `<header class="appbar"><button class="iconbtn" onclick="A.back()" aria-label="Voltar">${svg('back')}</button><div class="ttl"><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div></header>`;
  const prep = arr => `<div class="fcard" style="padding:4px 16px">${PREP.map((t, i) => check(!!(arr || [])[i], h(t), `A.focusPrep(${i})`)).join('')}</div>`;
  const park = () => S.parkOpen
    ? `<div class="fcard"><p class="eyebrow">Estacionar ideia</p><div class="row mt"><input class="grow" type="text" id="parkInput" placeholder="A ideia, do jeito que vier" onkeydown="if(event.key==='Enter')A.parkSave()"><button class="fbtn" onclick="A.parkSave()">Guardar</button></div></div>`
    : `<button class="coral" style="width:100%;margin-top:14px;min-height:54px;display:flex;align-items:center;justify-content:center;gap:10px" onclick="A.parkToggle()">${svg('ideias', 20)}Estacionar uma ideia sem sair do foco</button>`;
  const ring = focusRing;

  if (!f) {
    const min = S.focusMin || 25;
    const tops = S.page.id === todayKey() ? S.page.top3.map((t, i) => [t, i]).filter(([t]) => (t.t || '').trim() && !t.d) : [];
    const pick = S.focusPick;
    return { raw: `<div class="focus">${head('Bloco de foco', 'Escolha o tempo e no que vai focar')}
      <div class="fcard"><p class="eyebrow">Tempo</p><div class="pills mt">${[15, 25, 50].map(m => `<button class="pill ${min === m ? 'on' : ''}" onclick="A.focusMinSet(${m})">${m} min</button>`).join('')}</div></div>
      <div class="fcard"><p class="eyebrow">No que vou focar</p>${tops.length ? `<div class="pills mt">${tops.map(([t, i]) => `<button class="pill ${pick === i ? 'on' : ''}" onclick="A.focusPickSet(${i})">${h(t.t)}</button>`).join('')}</div>` : ''}
        <input class="mt" type="text" id="focusLabel" placeholder="${tops.length ? 'Ou escreva outra coisa' : 'Ex.: relatório do mês'}" value="${h(S.focusDraft || '')}" oninput="A.focusDraftSet(this.value)"></div>
      ${focoSomCard(false)}
      <p class="eyebrow" style="margin:18px 4px 0">Antes de começar</p>${prep(S.focusPrepDraft)}
      <button class="fbtn" style="width:100%;margin-top:16px;min-height:56px;font-size:16px" onclick="A.focusGo()">Começar ${min} min</button>
      <button class="outline" style="width:100%;margin-top:10px;min-height:50px" onclick="A.passo5Go()">Travado? Só o primeiro passo · 5 min</button></div>` };
  }

  const pausa = f.mode === 'pausa';
  if (f.phase === 'run' || f.phase === 'paused') {
    const left = focusLeft();
    const endAt = f.phase === 'run' ? hm(f.end) : '';
    const sub = (f.phase === 'paused' ? 'Pausado' : f.native ? `O sino toca às ${endAt}, mesmo com a tela apagada` : `Termina às ${endAt}`) + (f.dnd && f.phase === 'run' && !pausa ? ' · Não perturbe ligado' : '');
    const center = `<p class="ftime" id="ftime">${fmtClock(left)}</p><p class="muted2" style="margin:0;font-size:14px">${f.phase === 'paused' ? 'pausado' : `de ${Math.round(f.total / 60000)} minutos`}</p>`;
    const dial = discMode() || f.passo ? `<div class="discwrap">${discSvg(f.total ? left / f.total : 0, 'fdisc')}</div><div class="dcenter">${center}</div>` : ring(f.total ? left / f.total : 0, center);
    const buddy = pausa ? '' : f.buddy
      ? `<div class="fcard row" style="gap:10px">${svg('juntos', 20)}<p class="grow" style="margin:0;font-size:14px">Focando junto. No fim, conte como foi.</p></div>`
      : `<button class="outline" style="width:100%;margin-top:12px;min-height:48px;display:flex;align-items:center;justify-content:center;gap:8px" onclick="A.focusInvite()">${svg('juntos', 18)}Chamar alguém para focar junto</button>`;
    const mainBtn = f.phase === 'run'
      ? `<button class="fbtn main" onclick="A.focusPause()" aria-label="Pausar"><svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.5"/><rect x="14" y="5" width="4" height="14" rx="1.5"/></svg></button>`
      : `<button class="fbtn main" onclick="A.focusResume()" aria-label="Continuar"><svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l12 7-12 7z"/></svg></button>`;
    return { raw: `<div class="focus">${head(pausa ? 'Pausa' : f.passo ? 'Primeiro passo' : 'Bloco de foco', sub)}
      ${!pausa && f.label ? `<div class="fcard"><p class="eyebrow">Agora</p><p style="margin:4px 0 0;font-size:17px;font-weight:700">${h(f.label)}</p>${f.step ? `<p class="muted2" style="margin:2px 0 0;font-size:14px">${stepLabel(f)}: ${h(f.step)}</p>` : ''}${f.taskId && hasAI() && f.step ? `<button class="outline mini" style="margin-top:10px" onclick="A.taskStuck('${f.taskId}')" ${S.taskBusy ? 'disabled' : ''}>${S.taskBusy ? 'Quebrando…' : 'Travei neste passo'}</button>` : ''}</div>` : ''}
      ${pausa ? '<div class="fcard"><p class="eyebrow">Pausa</p><p style="margin:4px 0 0;font-size:15px">Levante, beba água, olhe longe. Sem tela nova.</p></div>' : ''}
      ${dial}
      ${f.passo ? '<p class="muted2" style="text-align:center;margin:12px 0 0;font-size:14px">Só começar. Quando o disco acabar, você decide se segue.</p>' : cycleDots(f)}
      <div class="fctl"><button class="outline side" onclick="A.focusPlus(5)">+5 min</button>${mainBtn}<button class="outline side" onclick="A.focusStop()">Parar</button></div>
      ${f.passo ? '' : `<button class="linkbtn" onclick="A.focusVisual()">${discMode() ? 'Ver como anel' : 'Ver como disco (tempo visual)'}</button>`}
      ${pausa ? '' : focoSomCard(true)}${buddy}${pausa ? '' : prep(f.prep)}${pausa ? '' : park()}</div>` };
  }

  if (f.phase === 'breakdone') {
    return { raw: `<div class="focus">${head('Pausa acabou', '')}
      ${ring(1, `<p style="margin:0;font-size:20px;font-weight:800">Pausa feita</p>`)}
      <div style="margin-top:28px;display:flex;flex-direction:column;gap:10px"><button class="fbtn" style="min-height:54px;font-size:16px" onclick="A.focusAgain()">Outro bloco de ${S.focusMin || 25} min</button><button class="outline" style="min-height:48px" onclick="A.focusStop()">Encerrar</button></div></div>` };
  }

  // phase === 'done'
  const mins = Math.round(f.total / 60000);
  if (f.passo) return { raw: `<div class="focus">${head(`${mins} minutos passaram`, f.rang ? (f.native ? 'O sino tocou' : 'Tocou o sino') : '')}
    <div class="discwrap">${discSvg(0, 'fdisc')}</div><div class="dcenter"><p class="ftime">${mins} min</p><p class="muted2" style="margin:0;font-size:14px">de começo</p></div>
    <div class="fcard"><p style="margin:0;font-size:16px;font-weight:700">Você começou.</p><p class="muted2" style="margin:4px 0 0;font-size:14px">Seguir ou parar aqui: as duas valem.</p></div>
    <div style="margin-top:16px;display:flex;flex-direction:column;gap:10px"><button class="fbtn" style="min-height:54px;font-size:16px" onclick="A.passoSeguir()">Seguir no foco ${S.focusMin || 25} min</button>
    <div class="row" style="gap:10px"><button class="outline grow" style="min-height:48px" onclick="A.focusPlus(10)">+10 min</button><button class="outline grow" style="min-height:48px" onclick="A.focusStop()">Parar aqui</button></div></div></div>` };
  const asks = f.taskId && f.step ? f.step : f.label;
  const question = asks && !f.answered
    ? `<div class="fcard"><p class="eyebrow">${f.taskId && f.step ? `${stepLabel(f)} · terminou?` : 'Terminou?'}</p><p style="margin:4px 0 10px;font-size:16px;font-weight:700">${h(asks)}</p><div class="row"><button class="fbtn grow" onclick="A.focusDone(true)">Sim, feito</button><button class="outline grow" onclick="A.focusDone(false)">Ainda não</button></div></div>`
    : f.answered === 'sim' ? `<div class="fcard"><p style="margin:0;font-weight:700">${f.taskId ? (f.nextText ? `Anotado. Depois da pausa: ${h(f.nextText)}` : 'Tarefa concluída. Boa!') : 'Anotado em Feito hoje.'}</p></div>` : '';
  const longo = longBreakNext(f);
  return { raw: `<div class="focus">${head('Bloco concluído', f.rang ? (f.native ? 'O sino tocou' : 'Tocou o sino') : '')}
    ${ring(1, `${svg('check', 34, 2.4)}<p style="margin:0;font-size:20px;font-weight:800">${mins} min feitos</p>`)}
    ${cycleDots(f)}
    ${question}
    ${f.buddy ? `<button class="outline" style="width:100%;margin-top:12px;min-height:48px;display:flex;align-items:center;justify-content:center;gap:8px" onclick="A.focusTell()">${svg('juntos', 18)}Contar como foi</button>` : ''}
    <div style="margin-top:16px;display:flex;flex-direction:column;gap:10px"><button class="coral" style="min-height:54px;font-size:16px" onclick="A.focusBreak(${longo ? 15 : 5})">${longo ? '4 blocos feitos: pausa longa de 15 min' : 'Começar pausa de 5 min'}</button>
    <div class="row" style="gap:10px"><button class="outline grow" style="min-height:48px" onclick="A.focusPlus(5)">+5 min de foco</button><button class="outline grow" style="min-height:48px" onclick="A.focusStop()">Encerrar</button></div></div></div>` };
}

// ---------------- Tela: Ajustes ----------------
const sw = (on, label, act) => `<button class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${h(label)}" onclick="${act}"></button>`;
function appearanceCard() {
  const cur = S.settings.theme || 'auto';
  const lines = (bg, bar, card) => `<span style="flex:1;background:${bg};padding:8px 6px;display:flex;flex-direction:column;gap:4px"><span style="height:7px;border-radius:3px;background:${bar}"></span><span style="height:13px;border-radius:4px;background:${card}"></span><span style="height:13px;border-radius:4px;background:${card}"></span></span>`;
  const opt = (k, l, pv) => `<button class="${cur === k ? 'on' : ''}" aria-pressed="${cur === k}" onclick="A.setTheme('${k}')"><span class="pv">${pv}</span>${l}</button>`;
  return `<div class="card"><h2>Aparência</h2><div class="themes">${opt('auto', 'Automático', '<span style="flex:1;background:#f4f3ef"></span><span style="flex:1;background:#0f1716"></span>')}${opt('claro', 'Claro', lines('#f4f3ef', '#1f5f5b', '#fdfcf9'))}${opt('escuro', 'Escuro', lines('#0f1716', '#6fc2b8', '#182220'))}</div>
    <p class="hint mt" style="margin-bottom:0">Automático acompanha o modo escuro do celular. O bloco de foco é sempre escuro.</p>
    <h3 style="margin:16px 0 8px">Estilo</h3><div class="themes estilos">${VISUAIS.map(([k, l, a, b2, c]) => `<button class="${visualAtual() === k ? 'on' : ''}" aria-pressed="${visualAtual() === k}" onclick="A.setVisual('${k}')"><span class="pv">${lines(a, b2, c)}</span>${l}</button>`).join('')}</div>
    <p class="hint mt" style="margin-bottom:0">Aconchegante e Noite mostram a Cuca no topo do Hoje; Colorido pinta remédios, água, prioridades e agenda cada um de uma cor. Noite é sempre escuro.</p></div>`;
}
function visualAtual() { return (S.settings && S.settings.visual) || 'aconchego'; }
const VISUAIS = [['classico', 'Clássico', '#f4f3ef', '#1f5f5b', '#fdfcf9'], ['aconchego', 'Aconchegante', '#f3ecdf', '#3f7b58', '#fffaf0'], ['cores', 'Colorido', '#f6f5fb', '#5a54d6', '#ffffff'], ['noite', 'Noite', '#12201c', '#f2c14e', '#1b2b26']];
function pinSettingsCard() {
  const s = S.settings;
  const on = s.pinOn !== false;
  return `<div class="card" style="padding-top:6px;padding-bottom:6px"><h2 style="margin-top:10px">Barra de notificações</h2>
    <div class="setrow"><div class="lb">Próximo fixo na barra<div class="small" style="font-weight:500">Fica lá até você concluir, sem som. Só muda quando você sai do app e algo mudou, para não vibrar o relógio à toa</div></div>${sw(on, 'Próximo fixo na barra', "A.setPinOpt('pinOn')")}</div>
    ${on ? `<div class="setrow"><div class="lb">Incluir as 3 do dia<div class="small" style="font-weight:500">Mostra o passo atual com o botão Feito</div></div>${sw(s.pinTasks !== false, 'Incluir as 3 do dia', "A.setPinOpt('pinTasks')")}</div>` : ''}</div>`;
}
function prioSettingsCard() {
  const s = S.settings;
  return `<div class="card" style="padding-top:6px;padding-bottom:6px"><h2 style="margin-top:10px">Prioridades</h2>
    <div class="setrow"><div class="lb">Prazo perto = urgente<div class="small" style="font-weight:500">Vence até amanhã, sobe sozinha</div></div>${sw(s.prioAuto !== false, 'Prazo perto vira urgente', "A.setPrioOpt('prioAuto')")}</div>
    <div class="setrow"><div class="lb">Sugerir as 3 do dia</div>${sw(s.prioSuggest !== false, 'Sugerir as 3 do dia', "A.setPrioOpt('prioSuggest')")}</div>
    <div class="setrow"><div class="lb">IA fatia ao adicionar<div class="small" style="font-weight:500">Precisa da chave de IA</div></div>${sw(s.autoSlice !== false, 'IA fatia ao adicionar', "A.setPrioOpt('autoSlice')")}</div></div>`;
}
function focusSettingsCard() {
  const s = S.settings;
  const soundOn = s.focusSound !== false;
  return `<div class="card" style="padding-top:6px;padding-bottom:6px"><h2 style="margin-top:10px">Bloco de foco</h2>
    <div class="setrow"><div class="lb">Som ao terminar</div>${sw(soundOn, 'Som ao terminar', "A.setFocusOpt('focusSound')")}</div>
    <div class="setrow"><div class="lb">Não perturbe durante o foco<div class="small" style="font-weight:500">Silencia os outros apps e desliga sozinho no fim. Ligações e exceções do seu Não perturbe continuam.</div></div>${sw(!!s.focusDnd, 'Não perturbe durante o foco', 'A.setFocusDnd()')}</div>
    <div class="setrow"><div class="lb">Aviso na metade do bloco<div class="small" style="font-weight:500">Só vibra. Liga sozinho quando você chama alguém para focar junto.</div></div>${sw(!!s.focusHalf, 'Aviso na metade do bloco', "A.setFocusOpt('focusHalf')")}</div>
    <div class="setrow"><div class="lb">Tela acesa no foco e na rotina<div class="small" style="font-weight:500">Não apaga enquanto o tempo corre</div></div>${sw(s.keepAwake !== false, 'Tela acesa no foco e na rotina', "A.setLiveOpt('keepAwake')")}</div>
    <div class="setrow"><div class="lb">Tempo na barra de notificações<div class="small" style="font-weight:500">Contagem regressiva do foco e da rotina</div></div>${sw(s.liveTimer !== false, 'Tempo na barra de notificações', "A.setLiveOpt('liveTimer')")}</div>
    <div class="setrow"><div class="lb">Aviso 2 min antes do fim<div class="small" style="font-weight:500">Só vibra</div></div>${sw(!!s.focusWarn, 'Aviso 2 min antes do fim', "A.setFocusOpt('focusWarn')")}</div>
    <div class="setrow"><div class="lb">Som: sino</div><button class="ghost mini" onclick="A.testSound()">Testar</button></div></div>`;
}

function catsCard() {
  const list = cats().map((c, i) => `<div class="row" style="margin-bottom:8px"><button class="cswatch" style="background:${h(c.color)}" onclick="A.cycleCatColor(${i})" aria-label="Trocar a cor de ${h(c.name)}"></button><input class="grow" type="text" value="${h(c.name)}" oninput="A.renameCat(${i}, this.value)"><button class="icon" onclick="A.removeCat(${i})" aria-label="Tirar ${h(c.name)}">×</button></div>`).join('');
  return `<div class="card"><h2>Categorias</h2><p class="hint">Aparecem como filtro na matriz. Toque na bolinha para trocar a cor.</p>${list}
    <div class="row mt"><input class="grow" type="text" id="catInput" placeholder="Nova categoria" onkeydown="if(event.key==='Enter')A.addCat()"><button onclick="A.addCat()" aria-label="Adicionar categoria">+</button></div></div>`;
}
function moodSettingsCard() {
  const s = S.settings;
  return `<div class="card" style="padding-top:6px;padding-bottom:6px"><h2 style="margin-top:10px">Humor e semana</h2>
    <div class="setrow"><div class="lb">Check-in de humor<div class="small" style="font-weight:500">Na tela Hoje, com a frase do dia</div></div>${sw(s.moodOn !== false, 'Check-in de humor', "A.setPrioOpt('moodOn')")}</div>
    <div class="setrow"><div class="lb">Resumo da semana<div class="small" style="font-weight:500">Domingo às 19h, com aviso</div></div>${sw(s.weekSummary !== false, 'Resumo da semana', "A.setWeekOpt()")}</div>
    <div class="setrow"><div class="lb">Resumo da manhã<div class="small" style="font-weight:500">O dia inteiro num aviso, às ${morningAt()}</div></div>${sw(s.morningOn !== false, 'Resumo da manhã', "A.setMorningOn()")}</div>
    ${s.morningOn !== false ? `<label class="small" style="display:block;margin-top:6px">Horário do resumo<input type="time" value="${h(morningAt())}" onchange="A.setMorningAt(this.value)"></label>` : ''}</div>`;
}
const TONES = [['direto', 'Direto'], ['encorajador', 'Encorajador'], ['humor', 'Bem-humorado']];

const REPO_URL = 'https://github.com/cidedson/tdah-vida-real';
const PRIVACIDADE_URL = 'https://cidedson.github.io/como-usar/privacidade.html';
// ---------------- Reportar resposta da IA ----------------
// Exigência da Google Play para apps com IA: reportar sem sair do app. Vai para um Formulário Google
// (REPORT_FORM: link .../formResponse e os campos entry.N). Sem formulário configurado, abre o e-mail.
const REPORT_FORM = { url: '', resposta: '', motivo: '', versao: '' };
const REPORT_EMAIL = ''; // e-mail de contato do desenvolvedor (o mesmo da ficha da Play Store)
const REPORT_MOTIVOS = ['Ofensiva ou inadequada', 'Errada ou perigosa', 'Outro motivo'];
function reportarIA(m, i) {
  if (m.reportado) return '<p class="small muted" style="margin:8px 0 0">Obrigado. Resposta reportada.</p>';
  if (S.reportando !== i) return `<button class="linkin repia" onclick="A.reportarIA(${i})">Reportar resposta</button>`;
  return `<div class="repbox"><p class="small" style="margin:0 0 6px;font-weight:700">O que tem de errado?</p><div class="pills">${REPORT_MOTIVOS.map((r, k) => `<button class="pill ${S.reportMotivo === k ? 'on' : ''}" onclick="A.reportMotivo(${k})">${r}</button>`).join('')}</div>
    <div class="row mt" style="gap:8px"><button class="grow" onclick="A.reportEnviar(${i})" ${S.reportMotivo == null ? 'disabled' : ''}>Enviar</button><button class="ghost grow" onclick="A.reportarIA(null)">Cancelar</button></div>
    <p class="small muted" style="margin:6px 0 0">Vai só o texto desta resposta, o motivo e a versão do app.</p></div>`;
}
async function enviarReport(texto, motivo) {
  const versao = S.appVersion || VERSION;
  if (REPORT_FORM.url) {
    const f = new URLSearchParams({ [REPORT_FORM.resposta]: String(texto).slice(0, 4000), [REPORT_FORM.motivo]: motivo, [REPORT_FORM.versao]: versao });
    await fetch(REPORT_FORM.url, { method: 'POST', mode: 'no-cors', body: f });
    return true;
  }
  if (!REPORT_EMAIL) throw new Error('sem destino');
  const corpo = `Motivo: ${motivo}\nVersão: ${versao}\n\nResposta:\n${String(texto).slice(0, 1500)}`;
  window.open(`mailto:${REPORT_EMAIL}?subject=${encodeURIComponent('Resposta da IA reportada')}&body=${encodeURIComponent(corpo)}`, '_system');
  return true;
}
function updateLine() {
  if (S.daPlay) return `<div class="setrow" style="border-top:1px solid var(--line);margin-bottom:8px"><div class="lb">Atualizações<div class="small" style="font-weight:500">Chegam pela Play Store</div></div></div>`;
  const on = S.settings.updateCheck !== false;
  const lc = lastChecked();
  const st = hasUpdate() ? `<b style="color:var(--accent-ink)">Versão ${h(S.update.version)} disponível.</b> <a href="${h(S.update.url)}" target="_blank" rel="noopener" style="font-weight:700">Baixar</a>`
    : S.currentVer && S.update ? 'Você está na última versão.' : '';
  return `<div class="setrow" style="border-top:1px solid var(--line);margin-bottom:8px"><div class="lb">Avisar de versão nova<div class="small" style="font-weight:500">Confere no GitHub uma vez por dia</div></div>${sw(on, 'Avisar de versão nova', 'A.toggleUpdateCheck()')}</div>
    <div class="row" style="margin-bottom:10px"><p class="small grow" style="margin:0">${st || 'Ainda não procurou.'}${lc ? ` Última procura: ${sinceLabel(lc)}.` : ''}</p><button class="ghost mini" onclick="A.checkUpdateNow()" ${S.updateBusy ? 'disabled' : ''}>${S.updateBusy ? 'Procurando…' : 'Procurar agora'}</button></div>`;
}
function aboutCard() {
  const ext = (url, label) => `<a href="${url}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:700">${label} ↗</a>`;
  return `<div class="card"><h2>Sobre o app</h2>
    <p style="margin:0 0 8px"><b>TDAH na Vida Real</b> · versão ${h(S.appVersion || VERSION)}</p>
    ${updateLine()}
    <p class="hint">Guia, planner, rotinas e assistente para quem tem TDAH. Sem conta e sem servidor: tudo fica neste celular, e o backup vai para o seu Google Drive.</p>
    <p class="hint">O app ajuda a organizar a rotina, mas não substitui avaliação nem acompanhamento médico ou psicológico. Em crise, ligue 188 (CVV) ou 192 (SAMU).</p>
    <p class="small" style="margin:0 0 6px">Aprenda a usar cada função: ${ext(TUTORIAL_URL, 'tutorial guiado')}</p>
    <p class="small" style="margin:0 0 6px">${S.daPlay ? `Novidades: ${ext(REPO_URL + '/blob/main/CHANGELOG.md', 'o que mudou')}` : `Código, novidades e versões: ${ext(REPO_URL, 'GitHub')} · ${ext(REPO_URL + '/releases', 'baixar a última versão')}`}</p>
    <p class="small" style="margin:0 0 6px">${ext(PRIVACIDADE_URL, 'Política de privacidade')}</p>
    <p class="small" style="margin:0">Feito com Capacitor. Fonte Plus Jakarta Sans (licença SIL OFL 1.1).</p></div>`;
}
function scrAjustes() {
  const s = S.settings;
  const body = s.bodyChecks.map((c, i) => `<div class="row" style="margin-bottom:6px"><input class="grow" type="text" value="${h(c)}" oninput="A.editBody(${i}, this.value)"><button class="icon" onclick="A.removeBody(${i})">×</button></div>`).join('');
  const calTxt = !N.isNative() ? 'Disponível no app Android.' : S.calPerm === 'granted' ? 'Conectada. O app lê todas as agendas sincronizadas no celular.' : 'Não conectada.';
  const last = s.lastBackup ? new Date(s.lastBackup).toLocaleDateString('pt-BR') : 'nunca';
  const out = `
  <button class="ghost" style="width:100%;margin-bottom:12px" onclick="A.startOnboarding()">Configuração guiada (refazer as perguntas)</button>
  ${appearanceCard()}
  ${loudCard()}
  ${focusSettingsCard()}
  ${pinSettingsCard()}
  ${prioSettingsCard()}
  ${moodSettingsCard()}
  ${catsCard()}
  <div class="card"><h2>Seu nome</h2>${input('settings', 'main', 'name', s.name, 'Como quer ser chamado')}</div>
  <div class="card"><h2>Sobre mim</h2><p class="hint">O assistente lê este texto para entender sua rotina. Só sai do celular quando você usa o assistente.</p>${area('settings', 'main', 'about', s.about || '', 'Trabalho, família, horários, o que mais te trava…', 6)}</div>
  <div class="card"><h2>Assistente de IA</h2>
    <div class="pills">${Object.entries(PROVIDERS).map(([k, v]) => `<button class="pill ${keyStore.provider() === k ? 'on' : ''}" onclick="A.setProvider('${k}')">${v.label}</button>`).join('')}</div>
    <p class="hint mt">${keyStore.get() ? 'Chave salva neste celular.' : 'Sem chave ainda. Leva uns 2 minutos:'} ${h(PROVIDERS[keyStore.provider()].billing)}</p>
    ${PROVIDERS[keyStore.provider()].warning ? `<div class="alert" style="margin-bottom:10px">${h(PROVIDERS[keyStore.provider()].warning)}</div>` : ''}
    ${keyStore.get() ? '' : `<div id="keySetup" style="margin-bottom:6px">${keySetup(PROVIDERS[keyStore.provider()])}</div>`}
    <h3>Tom do assistente</h3><div class="pills">${TONES.map(([k, l]) => `<button class="pill ${(s.aiTone || 'direto') === k ? 'on' : ''}" onclick="A.setTone('${k}')">${l}</button>`).join('')}</div>
    <h3>Modelo</h3><select onchange="A.setModel(this.value)">${modelOptions().map(([v, l]) => `<option value="${h(v)}" ${keyStore.model() === v ? 'selected' : ''}>${h(l)}</option>`).join('')}</select>
    ${keyStore.provider() === 'gemini' && keyStore.get() ? '<button class="ghost mini mt" onclick="A.loadModels()">Carregar modelos da minha conta</button>' : ''}
    ${toggle(!!s.shareBody, 'Enviar ao assistente os itens do "Corpo em dia" e os remédios', 'A.toggleShareBody()', 'Desligado: o assistente só vê quantos itens você marcou.')}
    ${keyStore.get() ? '<button class="ghost mt" style="width:100%" onclick="A.removeKey()">Remover chave</button>' : ''}</div>
  <div class="card"><h2>Corpo em dia</h2><p class="hint">Itens que aparecem todo dia na página de hoje.</p>${body}<button class="ghost mini" onclick="A.addBody()">+ item</button></div>
  <div class="card"><h2>Agenda do celular</h2><p class="hint">${calTxt}</p>${N.isNative() && S.calPerm !== 'granted' ? '<button onclick="A.connectCalendar()">Conectar agenda</button>' : ''}
    <p class="small">Para ver a agenda do trabalho, ative a sincronização de calendário no app do Outlook (Configurações › conta › Sincronizar calendários).</p></div>
  <div class="card"><h2>Agenda da casa</h2><p class="hint">Um calendário do Google compartilhado entre vocês (ex.: "Family"). O que um marca aparece no app do outro.</p>
    ${s.houseCalendarId ? `<p>Usando: <b>${h(s.houseCalendarTitle || '')}</b></p>` : ''}
    ${!N.isNative() ? '<p class="small">Disponível no app Android.</p>' : S.calendars ? (S.calendars.length ? S.calendars.map(c => `<div class="list-item"><div class="grow">${c.color ? `<span class="dot" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${h(c.color)};margin-right:6px"></span>` : ''}${h(c.title)}<div class="small">${h(c.account)}</div></div><button class="mini ${s.houseCalendarId === c.id ? '' : 'ghost'}" onclick="A.setHouse('${h(c.id)}')">${s.houseCalendarId === c.id ? 'Em uso' : 'Usar'}</button></div>`).join('') : '<p class="small">Nenhum calendário com permissão de escrita.</p>')
      : '<button onclick="A.loadCalendars()">Escolher calendário</button>'}
    <p class="small mt">Não tem um calendário compartilhado? No Google Agenda pelo navegador, crie uma agenda "Casa" e compartilhe com a outra pessoa, com permissão para fazer alterações.</p></div>
  <div class="card"><h2>Lembretes do celular</h2><p class="hint">${!N.isNative() ? 'Disponível no app Android.' : S.notif ? 'Ativados.' : 'Desativados.'}</p>${N.isNative() && !S.notif ? '<button onclick="A.enableNotif()">Ativar lembretes</button>' : ''}</div>
  ${driveCard()}
  <div class="card"><h2>Seus dados</h2><p class="hint">Tudo fica só neste aparelho. Último backup: ${last}.</p>
    <button style="width:100%" onclick="A.exportData()">Exportar backup (JSON)</button>
    <h3>Importar</h3><div class="pills"><button class="pill ${S.importMode === 'merge' ? 'on' : ''}" onclick="A.setImportMode('merge')">Mesclar com o que tenho</button><button class="pill ${S.importMode === 'replace' ? 'on' : ''}" onclick="A.setImportMode('replace')">Substituir tudo</button></div>
    <button class="ghost mt" style="width:100%" onclick="A.pickImport()">Escolher arquivo para importar</button>
    <button class="danger mt" style="width:100%" onclick="A.wipe()">Apagar todos os dados</button></div>
  ${aboutCard()}`;
  return ['Ajustes', '', out, { back: 'A.back()' }];
}

// ---------------- Configuração guiada ----------------
const AREAS = [
  ['manha', 'Manhã e começar o dia', [1, 2]], ['comecar', 'Começar tarefas', [12, 13]], ['tempo', 'Tempo e prazos', [24, 25]],
  ['foco', 'Foco e distrações', [33, 35]], ['casa', 'Casa e objetos perdidos', [41, 44]], ['dinheiro', 'Dinheiro e contas', [51, 59]],
  ['trabalho', 'Trabalho e reuniões', [62, 64]], ['corpo', 'Sono, comida e corpo', [71, 75]], ['emocoes', 'Emoções e autoestima', [81, 82]],
  ['relacoes', 'Relações e conversas', [95, 96]],
];
const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']; // índice + 1 = dia no Android
const WORK = [['casa', 'Em casa'], ['presencial', 'Presencial'], ['hibrido', 'Híbrido'], ['nao', 'Não estou trabalhando']];
const ONB_STEPS = ['inicio', 'voce', 'travas', 'remedios', 'sobre', 'ia', 'permissoes'];

function keyLink(P) {
  return `<a href="${h(P.keyUrl)}" target="_blank" rel="noopener" style="display:block;text-align:center;text-decoration:none;padding:10px 14px;border-radius:10px;border:1px solid var(--line);color:var(--accent)">${h(P.keyUrlLabel)} ↗</a>`;
}
function shiftTime(hhmm, min) {
  const [hr, mi] = hhmm.split(':').map(Number);
  const t = ((hr * 60 + mi + min) % 1440 + 1440) % 1440;
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}
function newOnb(step = 'inicio') {
  return { step, d: { name: S.settings.name || '', wake: '07:00', sleep: '23:00', work: 'casa', wStart: '09:00', wEnd: '18:00', weekDay: 1, weekTime: '18:00', areas: [], meds: [], water: true, waterEvery: 2, about: S.settings.about || '' } };
}
function aboutDraft(d) {
  const w = { casa: 'Trabalha em casa', presencial: 'Trabalha presencialmente', hibrido: 'Trabalha em esquema híbrido', nao: 'No momento não está trabalhando' }[d.work];
  const parts = [];
  if (d.name) parts.push(`${d.name.trim()}.`);
  parts.push(d.work === 'nao' ? `${w}.` : `${w}, das ${d.wStart} às ${d.wEnd}.`);
  parts.push(`Costuma acordar por volta das ${d.wake} e dormir por volta das ${d.sleep}.`);
  if (d.areas.length) parts.push('O que mais trava: ' + d.areas.map(a => AREAS.find(x => x[0] === a)[1].toLowerCase()).join(', ') + '.');
  return parts.join(' ');
}
function waterTimes(d) {
  const out = [];
  const [wh, wm] = d.wake.split(':').map(Number), [sh, sm] = d.sleep.split(':').map(Number);
  let start = wh * 60 + wm + 60, end = sh * 60 + sm - 60;
  if (end <= start) end += 1440;
  for (let t = start; t <= end; t += d.waterEvery * 60) out.push(`${pad(Math.floor((t % 1440) / 60))}:${pad(t % 60)}`);
  return [...new Set(out)].sort();
}

async function applyOnb() {
  const d = S.onb.d;
  if (d.name.trim()) S.settings.name = d.name.trim();
  S.settings.about = d.about || aboutDraft(d);
  await db.put('settings', S.settings);
  const setR = async (id, t, wd = 0) => { const r = S.routines.find(x => x.id === id); if (r && t) { r.notifyTime = t; r.notifyWeekday = wd; r.notifyDays = wd ? [wd] : null; await db.put('routines', r); } };
  await setR('manha', d.wake);
  if (d.work !== 'nao') { await setR('ignicao', d.wStart); await setR('fechamento', shiftTime(d.wEnd, -15)); }
  await setR('noite', shiftTime(d.sleep, -60));
  S.settings.sleepFrom = shiftTime(d.sleep, -60); S.settings.sleepTo = d.wake; await db.put('settings', S.settings);
  await setR('semanal', d.weekTime, Number(d.weekDay));
  for (const a of d.areas) for (const n of AREAS.find(x => x[0] === a)[2]) {
    const o = objFor('strategies', n); o.fav = true; if (!o.status) o.status = 'quero'; await db.put('strategies', o);
  }
  for (const m of d.meds) {
    const med = { id: uid(), name: m.name, kind: 'remedio', times: [...m.times].sort(), carry: true, order: S.meds.length };
    S.meds.push(med); await db.put('meds', med);
  }
  if (d.water && !S.meds.some(m => m.kind === 'agua')) {
    const med = { id: uid(), name: 'Água (1 copo)', kind: 'agua', times: waterTimes(d), carry: false, order: S.meds.length };
    S.meds.push(med); await db.put('meds', med);
  }
  d.meds = [];
}

function scrOnboarding() {
  const o = S.onb, d = o.d, i = ONB_STEPS.indexOf(o.step);
  const nav2 = (next = 'Próximo') => `<div class="row mt">${i > 1 ? '<button class="ghost" onclick="A.onbBack()">Voltar</button>' : ''}<div class="grow"></div><button onclick="A.onbNext()">${next}</button></div>`;
  const pill = (on, label, action) => `<button class="pill ${on ? 'on' : ''}" onclick="${action}">${label}</button>`;
  const set = k => `oninput="A.onbSet('${k}', this.value)"`;
  let title = '', body = '';
  switch (o.step) {
    case 'inicio':
      title = 'Vamos configurar';
      body = `<div class="card"><p>Uns 5 minutos de perguntas e o app fica com a sua cara: horários das rotinas, lembretes de remédio e água, estratégias para começar e o assistente de IA.</p><p class="hint">Dá para mudar tudo depois em Ajustes.</p>
        <button style="width:100%" onclick="A.onbNext()">Começar</button>
        ${N.isNative() ? '<button class="ghost mt" style="width:100%" onclick="A.restoreDrive()">Restaurar backup do Google Drive</button>' : ''}
        <button class="ghost mt" style="width:100%" onclick="A.pickImport('merge')">Já tenho um arquivo de perfil ou backup</button>
        <button class="ghost mt" style="width:100%" onclick="A.onbFinish()">Pular por agora</button></div>`;
      break;
    case 'voce':
      title = 'Sobre você';
      body = `<div class="card"><h3>Como quer ser chamado?</h3><input type="text" value="${h(d.name)}" placeholder="Seu nome" ${set('name')}>
        <div class="row mt"><div class="grow"><h3>Acordo por volta de</h3><input type="time" value="${h(d.wake)}" ${set('wake')}></div><div class="grow"><h3>Quero dormir às</h3><input type="time" value="${h(d.sleep)}" ${set('sleep')}></div></div>
        <h3>Trabalho</h3><div class="pills">${WORK.map(([k, l]) => pill(d.work === k, l, `A.onbSet('work','${k}',true)`)).join('')}</div>
        ${d.work !== 'nao' ? `<div class="row mt"><div class="grow"><h3>Começo às</h3><input type="time" value="${h(d.wStart)}" ${set('wStart')}></div><div class="grow"><h3>Termino às</h3><input type="time" value="${h(d.wEnd)}" ${set('wEnd')}></div></div>` : ''}
        <h3>Revisão da semana (15 min)</h3><div class="row"><select class="grow" onchange="A.onbSet('weekDay', this.value)">${WEEKDAYS.map((w, k) => `<option value="${k + 1}" ${Number(d.weekDay) === k + 1 ? 'selected' : ''}>${w}</option>`).join('')}</select><input type="time" style="width:130px" value="${h(d.weekTime)}" ${set('weekTime')}></div>
        <p class="small mt">Esses horários viram os lembretes das rotinas de manhã, trabalho, noite e revisão da semana.</p>${nav2()}</div>`;
      break;
    case 'travas':
      title = 'O que mais trava?';
      body = `<div class="card"><p class="hint">Escolha até 3. O app separa 2 estratégias de cada para o seu kit inicial.</p>
        <div class="pills">${AREAS.map(([k, l]) => pill(d.areas.includes(k), l, `A.onbArea('${k}')`)).join('')}</div>${nav2()}</div>`;
      break;
    case 'remedios':
      title = 'Remédios e água';
      body = `<div class="card"><p class="hint">Cada horário vira um aviso com o botão "Feito". Se tiver compromisso na agenda no horário, o app avisa antes para você levar. Não usa remédio? Pode pular.</p>
        <h3>Remédio e horário</h3><input type="text" id="onbMedName" placeholder="Nome e dose, ex.: Remédio X 10 mg">
        <div class="row mt"><input type="time" id="onbMedTime" class="grow"><button onclick="A.onbAddMed()">+ Adicionar</button></div>
        <p class="small">Toma mais de uma vez por dia? Adicione o mesmo nome com outro horário.</p>
        ${d.meds.map((m, k) => `<div class="list-item"><div class="grow"><b>${h(m.name)}</b><div class="small">${m.times.join(', ')}</div></div><button class="icon" onclick="A.onbRemoveMed(${k})">×</button></div>`).join('')}
        <h3>Água</h3>${toggle(d.water, 'Quero lembrete para beber água', 'A.onbSet(\'water\', ' + !d.water + ', true)')}
        ${d.water ? `<select onchange="A.onbSet('waterEvery', Number(this.value), true)">${[1, 2, 3].map(n => `<option value="${n}" ${d.waterEvery === n ? 'selected' : ''}>A cada ${n} hora${n > 1 ? 's' : ''}, do acordar até 1h antes de dormir</option>`).join('')}</select><p class="small">${waterTimes(d).join(' · ')}</p>` : ''}
        ${nav2()}</div>`;
      break;
    case 'sobre':
      title = 'O que o assistente deve saber';
      if (!d.about) d.about = aboutDraft(d);
      body = `<div class="card"><p class="hint">Esse texto ajuda o assistente de IA a entender sua rotina. Acrescente o que quiser: com quem mora, objetivos, o que costuma dar errado.</p>
        <textarea rows="8" ${set('about')}>${h(d.about)}</textarea>${nav2('Salvar e continuar')}</div>`;
      break;
    case 'ia': {
      title = 'Assistente de IA';
      const prov = keyStore.provider(), P = PROVIDERS[prov];
      const has = keyStore.get();
      body = `<div class="card"><p class="hint">Opcional. O assistente planeja o dia, fatia tarefas e cria lembretes por você. Precisa de uma chave de API.</p>
        <div class="pills">${Object.entries(PROVIDERS).map(([k, v]) => pill(prov === k, v.label, `A.setProvider('${k}')`)).join('')}</div>
        <p class="small mt">${h(P.billing)}</p>${P.warning ? `<div class="alert" style="margin-bottom:10px">${h(P.warning)}</div>` : ''}
        ${has ? '<p><b>Chave salva neste celular.</b></p>' : `<ol class="small" style="padding-left:18px;margin:0 0 10px">${P.howTo.map(x => `<li>${h(x)}</li>`).join('')}</ol>${keyLink(P)}
        <input class="mt" type="text" id="apiKey" placeholder="${h(P.keyHint)}" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="mt" style="width:100%" onclick="A.saveKey()">Salvar chave</button>`}
        ${has ? '' : '<p class="small mt" style="margin-bottom:0">Se pular, a chave fica em Ajustes › Assistente de IA e no microfone do meio, com este mesmo passo a passo.</p>'}
        <div class="row mt">${i > 1 ? '<button class="ghost" onclick="A.onbBack()">Voltar</button>' : ''}<div class="grow"></div><button ${has ? '' : 'class="ghost"'} onclick="A.onbNext()">${has ? 'Próximo' : 'Pular por agora'}</button></div></div>`;
      break;
    }
    case 'permissoes': {
      title = 'Permissões';
      const st = (ok, txt) => `<span class="tag" style="${ok ? '' : 'background:var(--warn-soft);color:var(--warn)'}">${ok ? 'ok' : txt}</span>`;
      body = N.isNative() ? `<div class="card"><p class="hint">Para os lembretes funcionarem, o Android precisa de três permissões.</p>
        <div class="list-item"><div class="grow"><b>Notificações</b><div class="small">Avisos de rotinas, remédios e lembretes</div></div>${S.notif ? st(true) : '<button class="mini" onclick="A.enableNotif()">Permitir</button>'}</div>
        <div class="list-item"><div class="grow"><b>Alarmes na hora exata</b><div class="small">Remédio na hora certa, sem atraso</div></div>${S.exact === 'granted' ? st(true) : '<button class="mini" onclick="A.openExact()">Permitir</button>'}</div>
        <div class="list-item"><div class="grow"><b>Agenda</b><div class="small">Mostra os compromissos e avisa para levar o remédio</div></div>${S.calPerm === 'granted' ? st(true) : '<button class="mini" onclick="A.connectCalendar()">Conectar</button>'}</div>
        <button class="mt" style="width:100%" onclick="A.onbFinish()">Concluir</button>
        <p class="small mt" style="margin-bottom:0">Quer ver como usar cada função? ${tutorialLink('Abra o tutorial guiado')} (uns 10 minutos). Ele também fica no menu ☰.</p></div>`
        : `<div class="card"><p>No navegador não há permissões para dar. No app Android, esta tela pede notificações, alarmes exatos e agenda.</p><button style="width:100%" onclick="A.onbFinish()">Concluir</button></div>`;
      break;
    }
  }
  const prog = i > 0 ? `Passo ${i} de ${ONB_STEPS.length - 1}` : 'TDAH na Vida Real';
  return `<header class="top"><h1>${title}</h1><div class="sub">${prog}</div></header><main>${body}</main>`;
}

// ---------------- Render ----------------
// ---------------- 2.0: tocar no silencioso, Não perturbe, pomodoro, pontos, rotina guiada, busca ----------------

// ----- Tocar no silencioso (volume de alarme) -----
function applyLoud() { N.setLoud({ dose: !!S.settings.loudDose, rem: !!S.settings.loudRem }); applyQuiet(); }
async function refreshAlarmVol() {
  if (!N.isNative()) return;
  const v = await N.alarmVolume();
  if (JSON.stringify(v) !== JSON.stringify(S.alarmVol)) { S.alarmVol = v; if (S.tab === 'ajustes') render(); }
}
// O volume de alarme é o mesmo do despertador do celular.
function volHint(pct) {
  if (pct === 0) return '<span style="color:var(--warn);font-weight:700">Zerado: nada toca, nem o despertador.</span>';
  return `${pct < 40 ? '<span style="color:var(--warn);font-weight:700">Baixo: pode não dar para ouvir.</span> ' : ''}É o mesmo volume do despertador do celular. Ao soltar, toca 2 segundos.`;
}
function loudCard() {
  const s = S.settings, v = S.alarmVol;
  const row = (k, label, small) => `<div class="setrow"><div class="lb">${label}${small ? `<div class="small" style="font-weight:500">${small}</div>` : ''}</div>${sw(!!s[k], label, `A.setLoud('${k}')`)}</div>`;
  let vol = '';
  if (v && v.max) {
    const pct = Math.round(100 * v.vol / v.max);
    vol = `<div class="volbox" id="volBox"><div class="row" style="align-items:baseline"><div class="lb grow">Volume de alarme</div><b id="volPct" style="font-size:18px">${pct}%</b></div>
      <div class="row" style="gap:6px;align-items:center;margin-top:2px"><button class="icon volbtn" aria-label="Diminuir o volume de alarme" onclick="A.alarmStep(-1)">−</button>
      <input type="range" class="grow" id="volRange" min="0" max="${v.max}" step="1" value="${v.vol}" aria-label="Volume de alarme" oninput="A.alarmVolInput(this.value)" onchange="A.alarmVolSet(this.value)">
      <button class="icon volbtn" aria-label="Aumentar o volume de alarme" onclick="A.alarmStep(1)">+</button></div>
      <p class="small" id="volHint" style="margin:2px 0 0">${volHint(pct)}</p>
      <button class="ghost mini mt" onclick="A.alarmPreview()">Ouvir o alarme neste volume</button></div>`;
  } else if (!N.isNative()) vol = '<p class="small" style="margin:8px 0">No app Android, o volume de alarme aparece aqui.</p>';
  return `<div class="card" id="loudCard" style="padding-top:6px;padding-bottom:12px"><h2 style="margin-top:10px">Tocar no silencioso</h2>
    <p class="hint" style="margin-bottom:4px">Usa o volume de alarme: toca mesmo com o celular no silencioso ou no vibrar.</p>
    ${row('loudDose', 'Remédios e água')}
    ${row('loudRem', 'Tarefas, lembretes e rotinas')}
    ${row('focusSilent', 'Fim do foco e dos passos da rotina')}
    ${vol}
    ${quietCardPart()}
    <div class="row mt"><button class="ghost grow" onclick="A.testLoud('dose')">Testar remédio</button><button class="ghost grow" onclick="A.testLoud('rem')">Testar lembrete</button></div>
    ${s.loudDose || s.loudRem || s.focusSilent ? '<p class="small mt" style="margin-bottom:0">Com o Não perturbe ligado, toca se ele deixar os alarmes passarem (é o padrão do Android).</p>' : ''}</div>`;
}

// ----- Não perturbe durante o foco -----
async function syncDnd() {
  if (!N.isNative() || !S.settings.focusDnd) return;
  const f = S.focus;
  if (f && f.mode !== 'pausa' && f.phase === 'run') {
    const ok = await N.dndOn(f.end);
    if (f === S.focus) { f.dnd = ok; saveFocus(); }
  } else await N.dndOff();
}

// ----- Pomodoro: blocos e minutos de foco -----
const fmtMin = m => (m >= 60 ? `${Math.floor(m / 60)}h${pad(m % 60)}` : `${m} min`);
async function countFocus(f) {
  if (!f || f.counted || f.mode === 'pausa') return;
  f.counted = true; if (!f.passo) f.cycle = (f.cycle || 0) + 1; saveFocus();
  const mins = Math.max(1, Math.round(f.total / 60000));
  const k = todayKey();
  const pg = S.page.id === k ? S.page : { ...newPage(k), ...((await db.get('pages', k)) || {}) };
  pg.focusN = (pg.focusN || 0) + 1; pg.focusMin = (pg.focusMin || 0) + mins; pg.updatedAt = Date.now();
  xpPage(pg); await db.put('pages', pg); S.weekPages[k] = pg;
  const t = f.taskId && S.projects.find(x => x.id === f.taskId);
  if (t) { t.pomos = (t.pomos || 0) + 1; t.focusMin = (t.focusMin || 0) + mins; await db.put('projects', t); }
}
const longBreakNext = f => ((f.cycle || 0) % 4 === 0 && (f.cycle || 0) > 0);
function cycleDots(f) {
  const c = f.cycle || 0;
  const running = f.mode !== 'pausa' && (f.phase === 'run' || f.phase === 'paused');
  const filled = running ? c % 4 : (c % 4 || (c ? 4 : 0));
  return `<div class="cycle" aria-label="${running ? `Bloco ${filled + 1} de 4` : `${filled} de 4 blocos feitos`}">${[0, 1, 2, 3].map(i => `<i class="${i < filled ? 'on' : running && i === filled ? 'cur' : ''}"></i>`).join('')}</div>`;
}

// ----- Tempo visual (disco que diminui, estilo Time Timer) -----
function discPath(frac) {
  const r = 104, c = 120;
  frac = Math.max(0, Math.min(1, frac || 0));
  if (frac >= 0.9995) return `M${c} ${c - r}A${r} ${r} 0 1 0 ${c} ${c + r}A${r} ${r} 0 1 0 ${c} ${c - r}Z`;
  if (frac <= 0.0005) return 'M120 120Z';
  const a = frac * 2 * Math.PI;
  return `M${c} ${c}L${c} ${c - r}A${r} ${r} 0 ${frac > 0.5 ? 1 : 0} 0 ${(c - r * Math.sin(a)).toFixed(2)} ${(c - r * Math.cos(a)).toFixed(2)}Z`;
}
function discSvg(frac, id) {
  const ticks = Array.from({ length: 12 }, (_, i) => {
    const a = i * Math.PI / 6, s = Math.sin(a), c = Math.cos(a);
    return `<line x1="${(120 + 110 * s).toFixed(1)}" y1="${(120 - 110 * c).toFixed(1)}" x2="${(120 + 117 * s).toFixed(1)}" y2="${(120 - 117 * c).toFixed(1)}" stroke="#4d6e69" stroke-width="${i % 3 ? 2 : 4}" stroke-linecap="round"/>`;
  }).join('');
  return `<svg aria-hidden="true" width="240" height="240" viewBox="0 0 240 240"><circle cx="120" cy="120" r="104" fill="#1e3532"/>${ticks}<path id="${id}" d="${discPath(frac)}" fill="#e8785f"/><circle cx="120" cy="120" r="9" fill="#0f1716"/></svg>`;
}
function focusRing(frac, center) {
  return `<div class="ringwrap"><svg aria-hidden="true" width="240" height="240" viewBox="0 0 240 240"><circle cx="120" cy="120" r="104" fill="none" stroke="#1e3532" stroke-width="14"/><circle id="fring" cx="120" cy="120" r="104" fill="none" stroke="#6fc2b8" stroke-width="14" stroke-linecap="round" stroke-dasharray="${(RING_C * frac).toFixed(1)} ${RING_C.toFixed(1)}" transform="rotate(-90 120 120)"/></svg><div class="center">${center}</div></div>`;
}
const discMode = () => S.settings.focusVisual !== 'anel'; // disco (Time Timer) é o padrão desde a 2.8

// ----- Rotina guiada (um passo por vez, com tempo, voz e avanço automático) -----
// S.rplay = { rid, i, phase: 'run'|'paused'|'done', list: [{ t, m, o }], total, stepEnd, left, startedAt, skipped, doneN, rang, native }
// list é a lista desta vez: o = índice do passo na rotina (-1 = passo incluído só nesta vez).
const RPLAY_KEY = 'rplay_state';
function saveRplay() { try { if (S.rplay) localStorage.setItem(RPLAY_KEY, JSON.stringify(S.rplay)); else localStorage.removeItem(RPLAY_KEY); } catch (e) { /* sem armazenamento */ } later('live', syncLive, 150); }
function loadRplay() {
  try { S.rplay = JSON.parse(localStorage.getItem(RPLAY_KEY) || 'null'); } catch (e) { S.rplay = null; }
  const r = S.rplay && S.routines.find(x => x.id === S.rplay.rid);
  if (!r) { S.rplay = null; return; }
  if (!S.rplay.list) { const m = stepMins(r); S.rplay.list = r.steps.map((t, k) => ({ t, m: m[k], o: k })); } // estado salvo pela 2.0
}
function stepMins(r) {
  const n = r.steps.length || 1;
  const m = String(r.duration || '').match(/\d+/);
  const per = m ? Math.max(1, Math.round(Number(m[0]) / n)) : 3;
  return r.steps.map((_, i) => { const v = Number((r.stepMin || [])[i]); return v > 0 ? Math.round(v) : per; });
}
const rpLeft = p => (p.phase === 'paused' ? p.left : p.stepEnd - Date.now());
const rpVoice = () => S.settings.rVoice !== false;
const rpAuto = () => !!S.settings.rAuto;
const minTxt = m => `${m} ${m === 1 ? 'minuto' : 'minutos'}`;
function rpSay(text) { if (rpVoice()) N.speak(text); }
async function rpSchedule() {
  const p = S.rplay, r = p && S.routines.find(x => x.id === p.rid);
  if (!p || !r || p.phase !== 'run') { await N.cancelRoutineStep(); return; }
  let ok = false;
  if (S.settings.focusSound !== false) {
    const steps = [];
    if (rpAuto()) {
      let at = p.stepEnd;
      for (let k = p.i + 1; k <= p.list.length; k++) {
        const nx = p.list[k];
        steps.push(nx ? { at, title: `Agora: ${nx.t}`, body: `${r.title} · passo ${k + 1} de ${p.list.length} · ${minTxt(nx.m)}` } : { at, title: `${r.title}: rotina concluída`, body: 'Boa! Pode fechar a rotina.' });
        if (nx) at += nx.m * 60000;
      }
    } else steps.push({ at: p.stepEnd, title: `Tempo do passo: ${p.list[p.i].t}`, body: `${r.title}. Toque em Feito quando terminar.` });
    try { ok = await N.scheduleRoutineSteps(steps, focusSoundMode()); } catch (e) { ok = false; }
  }
  if (S.rplay === p) { p.native = ok; saveRplay(); }
}
// Avança sozinho quando o tempo do passo acaba (também alcança o que passou com o app fechado).
function rpAutoAdvance() {
  const p = S.rplay, r = p && S.routines.find(x => x.id === p.rid);
  if (!p || !r || p.phase !== 'run' || !rpAuto()) return false;
  let moved = false;
  const run = runOf(r);
  while (p.phase === 'run' && p.stepEnd <= Date.now()) {
    const cur = p.list[p.i];
    if (cur.o >= 0) run.checks[cur.o] = true;
    p.doneN++; moved = true;
    if (p.i + 1 >= p.list.length) { p.phase = 'done'; p.doneAt = p.stepEnd; break; }
    p.i++; p.total = p.list[p.i].m * 60000; p.stepEnd += p.total; p.rang = false;
  }
  if (!moved) return false;
  persist('routines', r, true); saveRplay();
  if (p.phase === 'done') { clearInterval(A._riv); N.cancelRoutineStep(); logRoutine(r, false); rpSay('Rotina concluída. Boa!'); }
  else rpSay(`${p.list[p.i].t}. ${minTxt(p.list[p.i].m)}.`);
  return true;
}
function rpTick() {
  clearInterval(A._riv);
  if (!S.rplay || S.rplay.phase !== 'run') return;
  if (rpAutoAdvance()) render();
  A._riv = setInterval(() => {
    const p = S.rplay;
    if (!p || p.phase !== 'run') { clearInterval(A._riv); return; }
    if (rpAutoAdvance()) { if (S.tab === 'rotina') render(); return; }
    const left = rpLeft(p);
    const el = document.getElementById('rtime');
    if (el) { el.textContent = left >= 0 ? fmtClock(left) : '+' + fmtClock(-left); el.classList.toggle('over', left < 0); }
    const d = document.getElementById('rdisc'); if (d) d.setAttribute('d', discPath(Math.max(0, left) / p.total));
    if (left <= 0 && !p.rang) {
      p.rang = true; saveRplay();
      try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) { /* sem vibração */ }
      if (!p.native && S.settings.focusSound !== false) chime();
      const nx = p.list[p.i + 1];
      rpSay(`Tempo do passo acabou. ${nx ? 'Depois: ' + nx.t + '.' : 'É o último.'}`);
      const o = document.getElementById('rover'); if (o) o.hidden = false;
    }
  }, 1000);
}
async function logRoutine(r, minimal) {
  const log = { id: uid(), routineId: r.id, at: Date.now(), minimal: !!minimal };
  S.logs.push(log); await db.put('logs', log);
  r.run = { date: todayKey(), checks: [], minimal: false }; await db.put('routines', r);
  xpSet('r:' + log.id, minimal ? 5 : 10);
  celebrate(); habitoAuto(r.title);
  return log;
}
function scrRotinaPlay() {
  const p = S.rplay, r = p && S.routines.find(x => x.id === p.rid);
  if (!p || !r) { S.rplay = null; saveRplay(); S.tab = 'rotinas'; return scrRotinas(); }
  const head = sub => `<header class="appbar"><button class="iconbtn" onclick="A.rplayExit()" aria-label="Sair da rotina guiada">${svg('close')}</button><div class="ttl"><h1>${h(r.title)}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div></header>`;
  if (p.phase === 'done') {
    const took = Math.max(1, Math.round((p.doneAt - p.startedAt) / 60000));
    return { raw: `<div class="focus">${head('Rotina concluída')}
      ${focusRing(1, `${svg('check', 34, 2.4)}<p style="margin:0;font-size:20px;font-weight:800">Feita em ${took} min</p>`)}
      <p class="muted2" style="text-align:center;margin-top:16px">${p.doneN} de ${p.list.length} passos feitos${p.skipped.length ? `, ${p.skipped.length} ${p.skipped.length === 1 ? 'pulado' : 'pulados'}` : ''}.</p>
      <button class="fbtn" style="width:100%;margin-top:14px;min-height:54px;font-size:16px" onclick="A.rplayClose()">Voltar para a rotina</button></div>` };
  }
  const cur = p.list[p.i];
  const left = rpLeft(p), over = left < 0, paused = p.phase === 'paused';
  const rest = p.list.slice(p.i + 1).reduce((a, b) => a + b.m, 0);
  const endAt = hm(Math.max(Date.now(), paused ? Date.now() + p.left : p.stepEnd) + rest * 60000);
  const after = p.list.slice(p.i + 1).map(x => `<div class="rnext"><span>${h(x.t)}${x.o < 0 ? ' <em class="muted2" style="font-style:normal">(só hoje)</em>' : ''}</span><span class="muted2">${x.m} min</span></div>`).join('');
  const add = S.rAdd
    ? `<div class="fcard"><p class="eyebrow">Incluir passo, só nesta vez</p><div class="row mt"><input class="grow" type="text" id="rAddT" placeholder="O que fazer" onkeydown="if(event.key==='Enter')A.rplayAddStep()"><select id="rAddM" style="width:84px" aria-label="Minutos">${[1, 2, 3, 5, 10, 15].map(m => `<option value="${m}" ${m === 2 ? 'selected' : ''}>${m} min</option>`).join('')}</select></div><div class="row mt" style="gap:10px"><button class="outline grow" onclick="A.rplayAddToggle()">Cancelar</button><button class="fbtn grow" onclick="A.rplayAddStep()">Incluir depois deste</button></div></div>`
    : '';
  const sub = paused ? 'Pausada' : `Passo ${p.i + 1} de ${p.list.length} · termina por volta de ${endAt}`;
  return { raw: `<div class="focus">${head(sub)}
    <div class="rdots">${p.list.map((_, k) => `<i class="${k < p.i ? (p.skipped.includes(k) ? 'skip' : 'on') : k === p.i ? 'cur' : ''}"></i>`).join('')}</div>
    <p class="rstep">${h(cur.t)}</p>
    <div class="discwrap">${discSvg(Math.max(0, left) / p.total, 'rdisc')}</div>
    <p class="ftime rtime ${over ? 'over' : ''}" id="rtime">${over ? '+' + fmtClock(-left) : fmtClock(left)}</p>
    <p class="muted2" id="rover" ${over && !rpAuto() ? '' : 'hidden'} style="text-align:center;margin:4px 0 0">Passou do tempo, sem problema. Toque em Feito quando terminar.</p>
    <div class="fctl"><button class="outline side" onclick="A.rplayPlus()">+1 min</button><button class="fbtn main" onclick="A.rplayDone()" aria-label="Feito, próximo passo">${svg('check', 30, 2.6)}</button><button class="outline side" onclick="A.rplaySkip()">Pular</button></div>
    <div class="rtools"><button class="linkbtn" onclick="A.${paused ? 'rplayResume' : 'rplayPause'}()">${paused ? 'Continuar' : 'Pausar'}</button><button class="linkbtn" onclick="A.rplayAddToggle()">+ Incluir passo</button><button class="linkbtn" onclick="A.rplayVoice()">Voz: ${rpVoice() ? 'ligada' : 'desligada'}</button></div>
    ${add}
    ${after ? `<p class="eyebrow" style="margin:22px 4px 0">Depois${rpAuto() ? ' · avança sozinho' : ''}</p><div class="fcard" style="padding:4px 16px">${after}</div>` : '<p class="muted2" style="text-align:center;margin-top:18px">Último passo.</p>'}
  </div>` };
}

// ----- Tela acesa e tempo na barra de notificações (foco e rotina) -----
function syncLive() {
  const f = S.focus, p = S.rplay, st = S.settings || {};
  const fRun = f && ['run', 'paused'].includes(f.phase), pRun = p && ['run', 'paused'].includes(p.phase);
  N.keepAwake(st.keepAwake !== false && ((f && f.phase === 'run') || (p && p.phase === 'run')));
  if (st.liveTimer === false || (!fRun && !pRun)) { N.hideCountdown(); return; }
  if (fRun) {
    const pausa = f.mode === 'pausa', paused = f.phase === 'paused';
    const end = paused ? Date.now() + f.left : f.end;
    N.showCountdown({ title: pausa ? 'Pausa' : 'Bloco de foco', text: paused ? `Pausado · faltam ${fmtClock(f.left)}` : (f.label || (pausa ? 'Levante e beba água' : 'Foco')), end, paused, hideAt: paused ? 0 : f.end + 60000 });
    return;
  }
  const r = S.routines.find(x => x.id === p.rid), cur = p.list && p.list[p.i];
  if (!r || !cur) { N.hideCountdown(); return; }
  const paused = p.phase === 'paused';
  N.showCountdown({ title: `${r.title} · passo ${p.i + 1} de ${p.list.length}`, text: paused ? `Pausada · ${cur.t}` : cur.t, end: paused ? Date.now() + p.left : p.stepEnd, paused, hideAt: paused ? 0 : p.stepEnd + 30 * 60000 });
}

// ----- Calendário da semana: compromissos, tarefas e lembretes juntos (ideia do TickTick) -----
function calDays() {
  const out = [], d = new Date(); d.setHours(0, 0, 0, 0);
  for (let i = 0; i < 7; i++) { out.push(new Date(d)); d.setDate(d.getDate() + 1); }
  return out;
}
function calItems(day) {
  const k = todayKey(day), items = [];
  const evs = [...(S.events || []), ...(S.eventsWeek || [])];
  const seen = new Set();
  for (const e of evs) {
    if (seen.has(e.id + ':' + e.start) || todayKey(new Date(e.start)) !== k) continue;
    seen.add(e.id + ':' + e.start);
    items.push({ kind: 'ev', at: e.allDay ? null : e.start, title: e.title, sub: e.allDay ? 'Dia todo' : `até ${hm(e.end)}${e.location ? ' · ' + e.location : ''}` });
  }
  for (const t of activeTasks()) if (t.deadline === k) items.push({ kind: 'task', at: t.time ? atTime(day, t.time).getTime() : null, title: t.title, id: t.id, cat: taskCat(t), sub: [t.place, t.rep ? '↻ ' + repLabel(t.rep) : ''].filter(Boolean).join(' · ') });
  for (const r of S.reminders) if (!r.done && !r.taskId && r.at && String(r.at).slice(0, 10) === k) items.push({ kind: 'rem', at: new Date(r.at).getTime(), title: r.title, sub: 'Lembrete' });
  return items.sort((a, b) => (a.at === null ? -1 : a.at) - (b.at === null ? -1 : b.at));
}
function calRow(x) {
  const time = x.at === null ? '<span class="ctime muted">—</span>' : `<span class="ctime">${hm(x.at)}</span>`;
  const dot = x.kind === 'ev' ? '<span class="cdot ev"></span>' : x.kind === 'rem' ? `<span class="cdot rem">${svg('lembretes', 12, 2.4)}</span>` : `<span class="cdot" style="background:${h((x.cat && x.cat.color) || 'var(--accent)')}"></span>`;
  const body = `<span class="ctit">${h(x.title)}${x.sub ? `<span class="small">${h(x.sub)}</span>` : ''}</span>`;
  if (x.kind === 'task') return `<div class="crow">${time}${dot}<button class="cbody" onclick="A.openProject('${x.id}')">${body}</button><button class="icon" onclick="A.calMoveOpen('${x.id}')" aria-label="Mudar o dia de ${h(x.title)}">${svg('semana', 18)}</button></div>`;
  return `<div class="crow">${time}${dot}<div class="cbody">${body}</div></div>`;
}
function calLabel(d, i) {
  const wd = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  return i === 0 ? `Hoje · ${wd} ${d.getDate()}` : i === 1 ? `Amanhã · ${wd} ${d.getDate()}` : cap(d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'short' }).replace('.', ''));
}
function scrCalendario() {
  const days = calDays();
  const late = activeTasks().filter(t => /^\d{4}-\d{2}-\d{2}$/.test(t.deadline || '') && t.deadline < todayKey());
  const strip = `<div class="cstrip">${days.map((d, i) => { const n = calItems(d).length; return `<a class="cday ${i === 0 ? 'on' : ''}" href="#cal-${todayKey(d)}"><span>${d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '').slice(0, 3)}</span><b>${d.getDate()}</b><i>${n ? '•'.repeat(Math.min(3, n)) : ''}</i></a>`; }).join('')}</div>`;
  let b = strip;
  if (S.calPerm !== 'granted') b += `<div class="card row"><div class="grow small">Conecte a agenda do celular para ver seus compromissos aqui.</div>${N.isNative() ? '<button class="mini" onclick="A.connectCalendar()">Conectar</button>' : ''}</div>`;
  if (late.length) b += `<div class="card"><h2>Atrasadas <span class="small">${late.length}</span></h2><p class="hint" style="margin-top:0">Sem culpa: escolha um dia novo.</p>${late.map(t => calRow({ kind: 'task', at: null, title: t.title, id: t.id, cat: taskCat(t), sub: 'era ' + fmtDateKey(t.deadline) })).join('')}</div>`;
  b += days.map((d, i) => {
    const k = todayKey(d), items = calItems(d);
    return `<div class="card cdaycard" id="cal-${k}"><div class="row"><h2 class="grow" style="margin:0">${calLabel(d, i)}</h2><button class="icon" onclick="A.calAdd('${k}')" aria-label="Nova tarefa para ${calLabel(d, i)}">${svg('plus', 20, 2.2)}</button></div>
      <div class="mt">${items.map(calRow).join('') || '<p class="small" style="margin:0">Livre.</p>'}</div></div>`;
  }).join('');
  if (S.calMove) {
    const t = S.projects.find(x => x.id === S.calMove);
    if (t) b += `<div class="scrim" onclick="A.calMoveOpen(null)"></div><div class="sheet"><p class="eyebrow" style="margin:0 0 4px">Mudar o dia</p><h2 style="margin:0 0 12px">${h(t.title)}</h2>
      <div class="pills">${days.map((d, i) => `<button class="pill ${t.deadline === todayKey(d) ? 'on' : ''}" onclick="A.calMoveTo('${todayKey(d)}')">${i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : d.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric' }).replace('.', '')}</button>`).join('')}<button class="pill" onclick="A.calMoveTo('')">Sem data</button></div>
      <button class="ghost mt" style="width:100%" onclick="A.calMoveOpen(null)">Cancelar</button></div>`;
  }
  return ['Calendário', 'Próximos 7 dias', b, { back: 'A.back()' }];
}

// ----- Horário de dormir (2.2): depois que a higiene do sono começa, nada toca até acordar -----
function sleepWindow() {
  const s = S.settings, r = id => (S.routines.find(x => x.id === id) || {}).notifyTime;
  return { from: s.sleepFrom || r('noite') || '22:00', to: s.sleepTo || r('manha') || '07:00', on: s.quietOn !== false };
}
function applyQuiet() { N.setQuiet(sleepWindow()); }
function quietCardPart() {
  const w = sleepWindow();
  const night = dosesForDay().filter(d => { const [hh, mm] = d.time.split(':').map(Number); return w.on && N.inQuiet(hh, mm); });
  const names = [...new Set(night.map(d => `${d.name} (${d.time})`))];
  return `<h3 style="margin-top:14px">Horário de dormir</h3>
    <p class="hint" style="margin-top:0">Da higiene do sono até acordar, nada toca nem vibra: os avisos aparecem quietos e o "ainda não marcou" espera a manhã. O lembrete que abre a higiene do sono continua tocando.</p>
    <div class="row" style="gap:10px"><label class="grow small">Começa às<input type="time" value="${h(w.from)}" onchange="A.setSleep('sleepFrom', this.value)"></label><label class="grow small">Até<input type="time" value="${h(w.to)}" onchange="A.setSleep('sleepTo', this.value)"></label></div>
    <div class="setrow"><div class="lb">Silenciar nesse horário</div>${sw(w.on, 'Silenciar no horário de dormir', 'A.setQuietOn()')}</div>
    ${names.length ? `<div class="alert" style="margin:6px 0 0">Cai no horário de dormir e vai aparecer sem tocar: ${h(names.join(', '))}. Se precisa tocar, mude o horário do remédio ou o do sono.</div>` : ''}`;
}

// ----- Água (2.2): meta pelo peso e pelo dia a dia, copos espalhados entre acordar e a higiene do sono, garrafa no treino -----
const mlPorKg = () => S.settings.aguaNivel === 'sedentario' ? 30 : 35;
const CUPS = [200, 250, 300, 350, 400, 500];
const TREINO_RX = /academia|treino|muscula|\bgym\b|crossfit|funcional|pilates|nata[cç][aã]o|spinning/i;
const WDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const minHM = m => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
const hmMin = t => { const [a, b] = String(t || '').split(':').map(Number); return (a || 0) * 60 + (b || 0); };
const durLabel = m => { m = Math.round(m / 5) * 5; const hh = Math.floor(m / 60), mm = m % 60; return hh ? `${hh}h${mm ? pad(mm) : ''}` : `${mm} min`; };
function waterGoalBase() {
  const m = Number(S.settings.aguaMetaMl); if (m > 0) return Math.round(m);
  const kg = Number(S.settings.pesoKg);
  return kg > 0 ? Math.round(kg * mlPorKg() / 50) * 50 : 0;
}
// Treino do dia: um evento da agenda com "academia", "treino"... ou os dias fixos escolhidos no card da água.
function trainingFor(dk = todayKey()) {
  const s = S.settings; if (!s.treinoOn) return null;
  const ev = [...(S.events || []), ...(S.eventsWeek || [])]
    .filter(e => !e.allDay && e.end > e.start && TREINO_RX.test(e.title || '') && todayKey(new Date(e.start)) === dk)
    .sort((a, b) => a.start - b.start)[0];
  let start, min, src;
  if (ev) { start = hm(ev.start); min = Math.round((ev.end - ev.start) / 60000); src = 'agenda'; }
  else {
    const d = keyToDate(dk);
    if (!d || !s.treinoHora || !(s.treinoDias || []).includes(d.getDay())) return null;
    start = s.treinoHora; min = Number(s.treinoMin) || 60; src = 'fixo';
  }
  min = Math.min(180, Math.max(20, min));
  // 0,6 L por hora de treino: o meio da faixa de 0,4 a 0,8 L/h do ACSM.
  return { start, min, src, ml: Math.round(min / 60 * 600 / 50) * 50, time: shiftTime(start, -30) };
}
function waterGoal(dk = todayKey()) {
  const b = waterGoalBase(); if (!b) return 0;
  const tr = trainingFor(dk); return b + (tr ? tr.ml : 0);
}
const waterAuto = () => S.meds.find(m => m.kind === 'agua' && m.auto) || null;
// Copos iguais, do horário de acordar até 30 min antes da higiene do sono, perto de 1 copo a cada 1h30.
function waterPlan() {
  const goal = waterGoalBase(); if (!goal) return null;
  const w = sleepWindow();
  let from = hmMin(w.to), to = hmMin(w.from) - 30;
  if (to - from < 180) { from = 7 * 60; to = 21 * 60; }
  const span = to - from;
  const fit = c => { const n = Math.max(1, Math.ceil(goal / c)); return { c, n, step: n > 1 ? span / (n - 1) : 0 }; };
  const fixed = Number(S.settings.aguaCopo) || 0;
  const pick = fixed ? fit(fixed) : (CUPS.map(fit).filter(x => x.n >= 4).sort((a, b) => Math.abs(a.step - 90) - Math.abs(b.step - 90))[0] || fit(500));
  const times = [...new Set(Array.from({ length: pick.n }, (_, i) => minHM(Math.round((from + i * pick.step) / 5) * 5)))];
  return { goal, cup: pick.c, n: times.length, step: pick.step, times, from: times[0], to: times[times.length - 1], total: times.length * pick.c, tight: times.length > 1 && pick.step < 40 };
}
function waterCopo() {
  const f = Number(S.settings.aguaCopo); if (f > 0) return f;
  const pl = waterAuto() && waterPlan(); return pl ? pl.cup : 250;
}
async function applyWaterPlan() {
  const m = waterAuto(), pl = m && waterPlan(); if (!pl) return false;
  if ((m.times || []).join() === pl.times.join()) return false;
  m.times = pl.times; await db.put('meds', m); return true;
}
// Salvou peso, copo, dia a dia ou treino: refaz os horários, a meta e os avisos.
async function waterSaved() {
  S.waterEdit = true; await db.put('settings', S.settings);
  await applyWaterPlan(); render(); checkWaterGoal(S.page); await syncDoses();
}
function waterToday(p = S.page) {
  if (!p) return 0;
  const ag = new Set(S.meds.filter(m => m.kind === 'agua').map(m => m.id));
  const ml = p.aguaMl || {}; let t = 0;
  for (const k of Object.keys(p.doses || {})) {
    const id = k.split('@')[0];
    if (id === 'treino') t += Number(ml[k]) || (trainingFor(p.id) || { ml: 600 }).ml;
    else if (ag.has(id)) t += Number(ml[k]) || waterCopo();
  }
  return t + (p.aguaExtra || []).reduce((a, b) => a + (Number(b) || 0), 0);
}
const fmtL = ml => (ml / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + ' L';
function checkWaterGoal(p) {
  if (!p || !S.xp || p.id !== todayKey()) return;
  const g = waterGoal(p.id), hit = g > 0 && waterToday(p) >= g;
  const d = xpSet('agua:' + p.id, hit ? 10 : 0, p.id, true);
  if (d > 0) { celebrate(); if (xpOn()) popPoints(10); setTimeout(() => toast(`Meta de água batida: ${fmtL(waterToday(p))}!`, 3500), 80); }
}
const planLine = (pl, tr) => `${pl.n} copos de ${pl.cup} mL, ${pl.n > 1 ? `a cada ${durLabel(pl.step)}, das ${pl.from} às ${pl.to}` : `às ${pl.from}`}${tr ? `. Dia de treino: garrafa de ${tr.ml} mL às ${tr.time}` : ''}.`;
function waterSettings() {
  const s = S.settings, copo = Number(s.aguaCopo) || 0, base = waterGoalBase();
  const pill = (on, txt, act, lbl = '') => `<button class="pill ${on ? 'on' : ''}" onclick="${act}"${lbl ? ` aria-label="${lbl}"` : ''}>${txt}</button>`;
  const treino = s.treinoOn ? `<p class="small" style="margin:10px 0 4px">Dias de treino</p><div class="pills">${WDAYS.map((d, i) => pill((s.treinoDias || []).includes(i), d, `A.treinoDia(${i})`)).join('')}</div>
      <div class="row mt" style="gap:10px;align-items:flex-start"><label class="grow small">Horário<input type="time" value="${h(s.treinoHora || '18:00')}" onchange="A.setTreino('treinoHora', this.value)"></label><label class="grow small">Duração<select onchange="A.setTreino('treinoMin', this.value)">${[30, 45, 60, 75, 90, 120].map(v => `<option value="${v}" ${(Number(s.treinoMin) || 60) === v ? 'selected' : ''}>${durLabel(v)}</option>`).join('')}</select></label></div>
      <p class="small mt" style="margin-bottom:0">No dia de treino, a meta sobe 0,6 L por hora de treino e chega um aviso 30 min antes para encher a garrafa. Se a agenda do celular tiver um evento com "academia" ou "treino" no nome, vale o horário de lá.</p>` : '';
  return `<div class="mt"><div class="row" style="gap:10px"><label class="grow small">Seu peso (kg)<input type="number" inputmode="decimal" min="20" max="300" value="${h(s.pesoKg || '')}" onchange="A.setWater('pesoKg', this.value)"></label><label class="grow small">Meta (mL)<input type="number" inputmode="numeric" min="500" step="50" placeholder="${base || 'automática'}" value="${h(s.aguaMetaMl || '')}" onchange="A.setWater('aguaMetaMl', this.value)"></label></div>
    <p class="small" style="margin:10px 0 4px">No dia a dia</p><div class="pills">${pill(s.aguaNivel === 'sedentario', 'Sentado quase o dia todo', "A.setWaterNivel('sedentario')")}${pill(s.aguaNivel === 'ativo', 'Em pé ou andando bastante', "A.setWaterNivel('ativo')")}</div>
    <p class="small" style="margin:10px 0 4px">Copo dos lembretes</p><div class="pills">${pill(!copo, 'Automático', "A.setWater('aguaCopo', 0)")}${[200, 250, 300, 400, 500].map(v => pill(copo === v, `${v} mL`, `A.setWater('aguaCopo', ${v})`)).join('')}</div>
    <label class="small" style="display:block;margin-top:10px">Botões de copo (mL, separados por vírgula)<input type="text" inputmode="numeric" value="${waterCopos().join(', ')}" onchange="A.aguaCoposSalvar(this.value)"></label>
    <div class="setrow" style="margin-top:6px"><div class="lb">Vou à academia</div>${sw(!!s.treinoOn, 'Vou à academia', 'A.treinoToggle()')}</div>${treino}
    <p class="small mt" style="margin-bottom:0">Meta: ${mlPorKg()} mL por kg${s.aguaNivel === 'sedentario' ? ' (sentado quase o dia todo)' : ''}, a referência para adultos. Calor pede mais. Quem tem doença nos rins ou no coração segue o que o médico orientar.</p>
    ${waterGoal() ? `<button class="ghost mini mt" onclick="A.waterEditToggle()">Pronto</button>` : ''}</div>`;
}
function waterCard() {
  const dk = S.page.id, g = waterGoal(dk), t = waterToday(), copo = waterCopo();
  const isToday = dk === todayKey(), tr = trainingFor(dk), pl = waterPlan(), auto = waterAuto();
  const items = S.meds.filter(m => m.kind === 'agua');
  const pct = g ? Math.min(100, Math.round(100 * t / g)) : 0;
  const head = g
    ? `<div class="row" style="align-items:baseline"><p class="grow" style="margin:0;font-size:24px;font-weight:800">${fmtL(t)} <span style="font-size:15px;font-weight:600;color:var(--muted)">de ${fmtL(g)}</span></p>${t >= g ? '<span class="tag">Meta batida</span>' : `<span class="small">faltam ${fmtL(g - t)}</span>`}</div><div class="wbar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Água de hoje"><i style="width:${pct}%"></i></div>`
    : `<p style="margin:0;font-size:22px;font-weight:800">${fmtL(t)} hoje</p><p class="small" style="margin:4px 0 0">Diga seu peso para o app calcular a meta e espalhar os copos pelo dia.</p>`;
  const ult = Number(S.settings.aguaUltimo) || copo;
  const btns = isToday ? `<div class="copos mt">${waterCopos().map(ml => `<button class="${ml === ult ? '' : 'ghost'}" onclick="A.aguaAdd(${ml})">+ ${ml >= 1000 ? fmtL(ml) : `${ml} mL`}</button>`).join('')}<button class="ghost" onclick="A.aguaOutro()">Outro</button><button class="icon" onclick="A.aguaUndo()" aria-label="Desfazer o último">↶</button></div>` : '';
  let plan = '';
  if (pl && auto) plan = `<p class="small mt" style="margin-bottom:0"><b>Automático:</b> ${planLine(pl, tr)}${pl.tight ? ' Ficou apertado: escolha um copo maior.' : ''}</p>`;
  else if (pl) {
    const cov = dosesForDay(dk).filter(d => d.kind === 'agua' && !d.once).reduce((a, d) => a + d.ml, 0);
    plan = `${items.length ? `<p class="small mt" style="margin-bottom:0">Seus lembretes de água somam ${fmtL(cov)} por dia.</p>` : ''}
      <button class="mt" style="width:100%" onclick="A.waterAutoOn()">${items.length ? 'Distribuir pela meta' : 'Criar os lembretes de água'}: ${pl.n} copos de ${pl.cup} mL</button>`;
  }
  return `<div class="card" id="waterCard"><p class="eyebrow" style="margin:0 0 6px">Água de hoje</p>${head}
    ${tr ? `<p class="small" style="margin:8px 0 0">Hoje tem treino às ${tr.start} (${durLabel(tr.min)}): +${tr.ml} mL na meta.</p>` : ''}${btns}${plan}
    ${S.waterEdit || !g ? waterSettings() : `<button class="linkbtn2" onclick="A.waterEditToggle()">Ajustar peso, dia a dia, copo e treino</button>`}</div>`;
}

// ----- 2.4: ideias do Toqi — lista de compras, foto para a IA, receber do WhatsApp e resumo da manhã -----

// Lista de compras (fica em misc 'compras').
const comprasAbertas = () => (S.compras.items || []).filter(i => !i.done);
// "ovos (12)" e "12 ovos" são o mesmo item que "ovos".
const compraKey = t => t.toLowerCase().replace(/\(.*?\)/g, '').replace(/^\d+[.,]?\d*\s*(x|un|und|kg|g|l|ml|pct|cx)?\s+/, '').replace(/\s+/g, ' ').trim();
function addCompras(list) {
  const open = new Map((S.compras.items || []).filter(i => !i.done).map(i => [compraKey(i.t), i]));
  const novos = []; let mudou = false;
  for (const raw of list) {
    const t = String(raw || '').replace(/^[-•*\s]+/, '').trim(); if (!t) continue;
    const k = compraKey(t), ja = open.get(k);
    if (ja) { if (t.length > ja.t.length) { ja.t = t; mudou = true; } continue; }
    const it = { id: uid(), t, done: false, at: Date.now() };
    open.set(k, it); novos.push(it);
  }
  S.compras.items = [...(S.compras.items || []), ...novos];
  if (novos.length || mudou) db.put('misc', S.compras);
  return novos;
}
const comprasTexto = () => 'Lista de compras:\n' + comprasAbertas().map(i => `- ${i.t}`).join('\n');
function scrCompras() {
  const open = comprasAbertas(), done = (S.compras.items || []).filter(i => i.done);
  const row = i => `<div class="list-item"><button class="circ ${i.done ? 'on' : ''}" onclick="A.compraToggle('${i.id}')" aria-label="${i.done ? 'Voltar para a lista' : 'Comprado'}: ${h(i.t)}">${i.done ? svg('check', 14, 3) : ''}</button><div class="grow" style="${i.done ? 'text-decoration:line-through;color:var(--muted)' : ''}">${h(i.t)}</div><button class="icon" onclick="A.compraDel('${i.id}')" aria-label="Tirar ${h(i.t)}">×</button></div>`;
  const body = `<div class="card"><div class="row"><input class="grow" type="text" id="compraInput" placeholder="Ex.: ovos, frango, banana" onkeydown="if(event.key==='Enter')A.compraAdd()"><button onclick="A.compraAdd()" aria-label="Adicionar à lista">+</button></div>
      <p class="small" style="margin:6px 0 0">Separe por vírgula para pôr vários de uma vez. Também dá para pedir ao assistente: "acabou o café".</p></div>
    <div class="card">${open.length ? open.map(row).join('') : '<p class="hint" style="margin:0">Nada para comprar.</p>'}
      ${open.length ? `<div class="row mt" style="gap:8px"><button class="grow" onclick="A.compraShare()">Mandar a lista</button></div>` : ''}</div>
    <div class="row" style="gap:8px;margin-bottom:12px"><button class="ghost grow" style="white-space:nowrap;padding:11px 8px;display:flex;align-items:center;justify-content:center;gap:6px" onclick="A.fotoComida()">${svg('camera', 18)} O que eu como?</button><button class="ghost grow" style="white-space:nowrap;padding:11px 8px" onclick="A.pasteShared('compras')">Colar lista</button></div>
    ${done.length ? `<div class="card"><p class="eyebrow" style="margin:0 0 4px">No carrinho (${done.length})</p>${done.map(row).join('')}<button class="ghost mini mt" onclick="A.compraLimpar()">Limpar os comprados</button></div>` : ''}`;
  return ['Compras', open.length ? `${open.length} para comprar` : 'Lista vazia', body];
}

// Foto para a IA: reduz para no máximo 1024 px antes de mandar.
const FOTO_COMIDA = 'Esta é uma foto da minha geladeira ou despensa. 1) Liste o que você reconhece com certeza e, separado, o que ficou em dúvida. 2) Sugira 3 refeições práticas, de até 20 minutos, usando principalmente o que tem; priorize proteína e siga as minhas metas de alimentação se estiverem no meu resumo. Para cada uma: tempo e um passo a passo curto. 3) Diga o que falta comprar para essas refeições e ponha na lista de compras. Não invente item que não aparece na foto.';
function shrinkImage(file, max = 1024) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const full = c.toDataURL('image/jpeg', 0.8);
      const t = document.createElement('canvas'), tk = Math.min(1, 160 / Math.max(c.width, c.height));
      t.width = Math.round(c.width * tk); t.height = Math.round(c.height * tk); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
      URL.revokeObjectURL(url);
      resolve({ mime: 'image/jpeg', data: full.split(',')[1], thumb: t.toDataURL('image/jpeg', 0.7) });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não consegui abrir a foto.')); };
    img.src = url;
  });
}
function thumbOf(dataB64, mime = 'image/jpeg') {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => { const t = document.createElement('canvas'), k = Math.min(1, 160 / Math.max(img.width, img.height)); t.width = Math.round(img.width * k); t.height = Math.round(img.height * k); t.getContext('2d').drawImage(img, 0, 0, t.width, t.height); resolve(t.toDataURL('image/jpeg', 0.7)); };
    img.onerror = () => resolve('');
    img.src = `data:${mime};base64,${dataB64}`;
  });
}

// Recebido de outro app (WhatsApp → Compartilhar → TDAH na Vida Real).
async function checkShared() {
  const r = await N.takeShared(); if (!r) return;
  const txt = [r.assunto, r.texto].filter(Boolean).join('\n').trim();
  if (!txt && !r.imagem) return;
  S.shared = { text: txt, image: r.imagem ? { mime: r.mime || 'image/jpeg', data: r.imagem, thumb: await thumbOf(r.imagem, r.mime) } : null };
  S.drawer = false; S.onb = S.onb || null; render();
}
function sharedSheet() {
  const sh = S.shared; if (!sh) return '';
  const ai = hasAI();
  const lines = sh.text ? sh.text.split(/\n+/).map(x => x.trim()).filter(Boolean) : [];
  const opts = sh.image
    ? `${ai ? `<button style="width:100%" onclick="A.sharedFoto('comida')">${svg('camera', 18)} O que eu como com isso?</button><button class="ghost mt" style="width:100%" onclick="A.sharedFoto('perguntar')">Perguntar à IA sobre a foto</button>` : '<div class="alert">Para ler a foto, ligue o assistente de IA em Ajustes.</div>'}`
    : `${ai ? `<button style="width:100%" onclick="A.sharedAI()">${svg('assistente', 18)} A IA organiza</button><p class="small" style="margin:6px 0 10px">Ela decide se vira tarefa, lembrete com data, compra ou compromisso.</p>` : ''}
      <div class="row" style="gap:8px;flex-wrap:wrap"><button class="ghost grow" onclick="A.sharedTo('tarefa')">Tarefa</button><button class="ghost grow" onclick="A.sharedTo('compras')">Compras${lines.length > 1 ? ` (${lines.length})` : ''}</button><button class="ghost grow" onclick="A.sharedTo('ideia')">Ideia</button></div>`;
  return `<div class="scrim" style="z-index:32" onclick="A.sharedClose()"></div><div class="sheet" role="dialog" aria-label="Recebido de outro app"><div class="grab"></div>
    <p class="eyebrow">Recebido</p>
    ${sh.image && sh.image.thumb ? `<img src="${sh.image.thumb}" alt="Foto recebida" style="max-width:160px;border-radius:12px;display:block;margin:6px 0">` : ''}
    ${sh.text ? `<div class="quote">${h(sh.text.length > 400 ? sh.text.slice(0, 400) + '…' : sh.text)}</div>` : ''}
    <div class="mt">${opts}</div>
    <button class="ghost mini mt" onclick="A.sharedClose()">Fechar</button></div>`;
}

// Resumo da manhã: o dia inteiro num aviso, na hora de acordar.
const morningAt = () => S.settings.morningAt || sleepWindow().to;
function dayDigest(dk = todayKey()) {
  const parts = [], lines = [];
  const evs = [...(S.events || []), ...(S.eventsWeek || [])].filter(e => todayKey(new Date(e.start)) === dk).sort((a, b) => a.start - b.start);
  if (evs.length) { parts.push(`${evs.length} ${evs.length === 1 ? 'compromisso' : 'compromissos'}`); lines.push('Agenda: ' + evs.slice(0, 3).map(e => `${e.allDay ? 'dia todo' : hm(e.start)} ${e.title}`).join(' · ') + (evs.length > 3 ? ` e mais ${evs.length - 3}` : '')); }
  const doses = dosesForDay(dk), rem = doses.filter(d => d.kind !== 'agua');
  if (rem.length) { parts.push(`${rem.length} ${rem.length === 1 ? 'remédio' : 'remédios'}`); lines.push(`Remédios: ${rem.length}, o primeiro às ${rem[0].time}.`); }
  for (const c of carryPlan(evs).filter(c => c.dayKey === dk)) lines.push(`Leve: ${c.items.map(i => `${i.name} (${i.time})`).join(', ')}. Você vai estar em ${c.event.title} às ${hm(c.event.start)}.`);
  const g = waterGoal(dk); if (g) lines.push(`Água: meta de ${fmtL(g)}.`);
  const tr = trainingFor(dk); if (tr) { parts.push(`treino às ${tr.start}`); lines.push(`Treino às ${tr.start}: garrafa de ${tr.ml} mL às ${tr.time}.`); }
  const due = S.projects.filter(t => !t.done && /^\d{4}-\d{2}-\d{2}/.test(t.deadline || '') && t.deadline.slice(0, 10) <= dk);
  if (due.length) { parts.push(`${due.length} ${due.length === 1 ? 'tarefa com prazo' : 'tarefas com prazo'}`); lines.push('Prazo: ' + due.slice(0, 3).map(t => t.title).join(' · ') + (due.length > 3 ? ` e mais ${due.length - 3}` : '') + '.'); }
  const rems = S.reminders.filter(r => !r.done && r.at && todayKey(new Date(r.at)) === dk);
  if (rems.length) lines.push(`Lembretes: ${rems.map(r => `${hm(r.at)} ${r.title}`).slice(0, 3).join(' · ')}.`);
  const habs = S.habits.filter(hb => !hb.days[dk] && (hb.goal >= 7 || habWeekCount(hb, dk) < hb.goal));
  if (habs.length) lines.push(`Hábitos: ${habs.map(hb => hb.t).join(', ')}.`);
  const nc = comprasAbertas().length; if (nc) lines.push(`Compras: ${nc} ${nc === 1 ? 'item' : 'itens'} na lista.`);
  const title = parts.length ? `Seu dia: ${parts.join(', ')}` : 'Seu dia está livre';
  return { title, lines, body: lines.join('\n') || 'Nada marcado. Escolha as 3 prioridades do dia.' };
}
async function scheduleMorning() {
  if (!N.isNative()) return;
  const keys = [0, 1].map(i => { const d = new Date(); d.setDate(d.getDate() + i); return todayKey(d); });
  for (const dk of keys) {
    if (S.settings.morningOn === false) { await N.cancelOnce('manha:' + dk); continue; }
    const at = atTime(keyToDate(dk), morningAt());
    if (at.getTime() <= Date.now()) continue;
    const dg = dayDigest(dk);
    await N.scheduleOnce('manha:' + dk, dg.title, dg.body, at, false, { largeBody: dg.body });
  }
}
function morningCard() {
  const s = S.settings, today = todayKey(), now = new Date();
  if (s.morningOn === false || s.morningSeen === today || S.viewingPast) return '';
  const m = now.getHours() * 60 + now.getMinutes(), from = hmMin(morningAt());
  if (m < from || m >= 12 * 60) return '';
  const dg = dayDigest(today);
  return `<div class="card" id="morningCard"><div class="row" style="align-items:flex-start"><div class="grow"><p class="eyebrow" style="margin:0">Resumo da manhã</p><p style="margin:4px 0 0;font-weight:800;font-size:17px">${h(dg.title)}</p></div><button class="icon" onclick="A.morningDismiss()" aria-label="Fechar o resumo da manhã">×</button></div>
    ${dg.lines.length ? `<ul class="small" style="margin:8px 0 0;padding-left:18px">${dg.lines.map(l => `<li>${h(l)}</li>`).join('')}</ul>` : ''}
    ${hasAI() ? `<button class="ghost mt" style="width:100%" onclick="A.morningAI()">${svg('assistente', 16)} Montar meu dia com a IA</button>` : ''}</div>`;
}

// ----- Widgets (2.5): o resumo do dia vai para a tela inicial; os botões voltam como ações -----
function widgetState() {
  const dk = todayKey(), p = S.page && S.page.id === dk ? S.page : null;
  if (!p) return null;
  const tk = p.doses || {};
  const doses = dosesForDay(dk).map(d => ({ k: d.key, n: d.name, h: d.time, t: !!tk[d.key], a: d.kind === 'agua', r: d.kind === 'remedio', u: !!d.once }));
  const itens = calItems(new Date()).filter(x => x.at !== null).map(x => ({ h: hm(x.at), n: x.title, tipo: x.kind }));
  const { done, total } = progressToday();
  const g = waterGoal(dk);
  return { dia: dk, doses, itens, feitos: done, total, agua: g ? { ml: waterToday(p), meta: g, copo: waterCopo() } : null,
    hab: { f: S.habits.filter(hb => hb.days && hb.days[dk]).length, t: S.habits.length } };
}
let widgetSent = '';
function syncWidgets() {
  if (!N.isNative()) return;
  const st = widgetState(); if (!st) return;
  const j = JSON.stringify(st); if (j === widgetSent) return;
  widgetSent = j; N.updateWidgets(j);
}
async function checkWidgetAction() {
  const a = await N.takeWidgetAction();
  if (a) await runWidgetAction(a);
}
async function runWidgetAction(a) {
  if (S.onb) return;
  if (S.page.id !== todayKey()) await loadPage(todayKey());
  S.viewingPast = false; S.drawer = false; S.shared = null;
  if (a === 'abrir:remedios') { S.tab = 'remedios'; render(); return; }
  if (a === 'anotar') { S.tab = 'hoje'; render(); A.newTask(); return; }
  if (a === 'falar') { A.openAssistant(); setTimeout(() => A.voiceSend(), 400); return; }
  if (a === 'colar') { S.tab = 'hoje'; render(); setTimeout(() => A.pasteShared(), 300); return; }
  if (a === 'foco') { A.focusStart(25); return; }
  if (a.startsWith('tomei:')) {
    const key = a.slice(6), d = dosesForDay(todayKey()).find(x => x.key === key);
    S.tab = 'hoje';
    if (d && !(S.page.doses || {})[key]) { await markDose(key, todayKey(), true); toast(`${d.name}: marcado`); }
    render(); return;
  }
  if (a === 'agua+') { S.tab = 'remedios'; render(); await A.aguaAdd(waterCopo()); toast(`+ ${waterCopo()} mL de água`); return; }
  S.tab = 'hoje'; render(); window.scrollTo(0, 0);
}

// ----- Pontos, nível, sequência e recompensas -----
const XP_RULES = [['Dia perfeito: prioridades e remédios do dia feitos', 20], ['Meta de água batida', 10], ['Meta da semana de um hábito', 10], ['Tarefa concluída (+1 a cada 3 dias parada, até +10)', 10], ['Bloco de foco', 10], ['Respirar (uma vez por dia)', 3], ['Rotina concluída (mínima: 5)', 10], ['Prioridade do dia feita', 5], ['Passo de tarefa', 2], ['Hábito feito', 3], ['Remédio ou água marcado', 2], ['Item do Feito hoje ou do Meu dia', 2], ['Item do Corpo em dia', 1], ['Humor do dia', 1]];
const DEFAULT_REWARDS = [['Um episódio de série', 40], ['Café ou doce especial', 60], ['Uma hora de jogo sem culpa', 100]];
const xpLvlAt = n => 50 * n * (n - 1); // pontos para chegar ao nível n: 0, 100, 300, 600, 1000…
const xpOn = () => S.settings.xpOn !== false;
async function loadXp() {
  S.xp = (await db.get('misc', 'xp')) || { id: 'xp', ev: {}, base: 0, spent: [], rewards: DEFAULT_REWARDS.map(([name, cost]) => ({ id: uid(), name, cost })) };
  S.xp.ev = S.xp.ev || {}; S.xp.spent = S.xp.spent || []; S.xp.rewards = S.xp.rewards || [];
  const cut = todayKey(new Date(Date.now() - 120 * DAY));
  let moved = false;
  for (const [k, [d, p]] of Object.entries(S.xp.ev)) if (d < cut) { S.xp.base = (S.xp.base || 0) + p; delete S.xp.ev[k]; moved = true; }
  if (moved) await db.put('misc', S.xp);
}
function xpTotal() { let t = S.xp.base || 0; for (const k in S.xp.ev) t += S.xp.ev[k][1]; return t; }
function xpLevel(t = xpTotal()) { let n = 1; while (xpLvlAt(n + 1) <= t) n++; return n; }
function xpCoins() { return xpTotal() - S.xp.spent.reduce((a, b) => a + (b.cost || 0), 0); }
function xpSet(key, pts, day = todayKey(), silent = false) {
  if (!S.xp) return 0;
  const cur = S.xp.ev[key] ? S.xp.ev[key][1] : 0;
  if (cur === pts) return 0;
  const before = xpLevel();
  if (pts) S.xp.ev[key] = [day, pts]; else delete S.xp.ev[key];
  later('xp', () => db.put('misc', S.xp), 300);
  const diff = pts - cur;
  if (!silent && xpOn()) {
    const after = xpLevel();
    if (after > before) { celebrate(); setTimeout(() => toast(`Nível ${after}! Bora que tá rendendo.`, 3200), 60); }
    else if (diff > 0) popPoints(diff);
  }
  return diff;
}
function pagePts(p) {
  const tops = (p.top3 || []).filter(t => (t.t || '').trim() && t.d).length;
  const doses = Object.values(p.doses || {}).filter(Boolean).length;
  const body = Object.values(p.body || {}).filter(Boolean).length;
  const items = (p.items || []).filter(x => x.d).length;
  return 5 * tops + 2 * doses + 2 * Math.min(20, (p.done || []).length) + body + (p.mood ? 1 : 0) + 10 * (p.focusN || 0) + 2 * items;
}
// Dia perfeito: as prioridades do dia feitas e todos os remédios e água marcados.
function perfectDay(p) {
  const tops = (p.top3 || []).filter(t => (t.t || '').trim());
  if (!tops.length || !tops.every(t => t.d)) return false;
  const doses = dosesForDay(p.id).filter(d => !d.once), tk = p.doses || {};
  return doses.every(d => tk[d.key]);
}
function xpPage(p, silent = false) {
  if (!S.xp || !p || !p.id) return;
  xpSet('dia:' + p.id, pagePts(p), p.id, silent);
  if (p.id !== todayKey()) return;
  const d = xpSet('perfeito:' + p.id, perfectDay(p) ? 20 : 0, p.id, true);
  if (d > 0 && !silent && xpOn()) { celebrate(); popPoints(20); setTimeout(() => toast('Dia perfeito: prioridades e remédios em dia. +20 pontos', 3500), 80); }
}
// Tarefa parada vale mais (ideia do Habitica, sem punição): +1 ponto a cada 3 dias, até +10.
const ageBonus = t => Math.max(0, Math.min(10, Math.floor((Date.now() - (t.createdAt || Date.now())) / (3 * DAY))));
const stepXp = (t, i) => xpSet(`s:${t.id}:${i}`, t.steps[i] && t.steps[i].d ? 2 : 0);
function xpStreak() {
  const per = {};
  for (const k in S.xp.ev) { const [d, p] = S.xp.ev[k]; per[d] = (per[d] || 0) + p; }
  const d = new Date();
  if (!(per[todayKey(d)] > 0)) d.setDate(d.getDate() - 1);
  let n = 0, miss = 0;
  for (let i = 0; i < 130; i++) {
    if (per[todayKey(d)] > 0) { n++; miss = 0; } else if (++miss >= 3) break; // descanso de até 2 dias não conta contra
    d.setDate(d.getDate() - 1);
  }
  return n;
}
function popPoints(n) {
  let el = document.getElementById('ptspop');
  if (!el) { el = document.createElement('div'); el.id = 'ptspop'; el.className = 'ptspop'; el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
  el._sum = (el.classList.contains('show') ? (el._sum || 0) : 0) + n;
  el.textContent = `+${el._sum} ${el._sum === 1 ? 'ponto' : 'pontos'}`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(el._h); el._h = setTimeout(() => el.classList.remove('show'), 1700);
}
// Comemoração: confete rápido (desliga sozinho se o celular pede menos animação).
function celebrate() {
  if (S.settings.celebrate === false) return;
  try { if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) { /* segue */ }
  const box = document.createElement('div'); box.className = 'confetti'; box.setAttribute('aria-hidden', 'true');
  const colors = ['#6fc2b8', '#f2b84b', '#e8785f', '#8fb3ff', '#c99be0'];
  for (let i = 0; i < 28; i++) {
    const s = document.createElement('i');
    s.style.left = (4 + Math.random() * 92) + '%'; s.style.background = colors[i % colors.length];
    s.style.animationDelay = (Math.random() * 0.25).toFixed(2) + 's';
    s.style.setProperty('--x', Math.round(Math.random() * 140 - 70) + 'px');
    s.style.setProperty('--r', Math.round(Math.random() * 720 - 360) + 'deg');
    box.appendChild(s);
  }
  document.body.appendChild(box); setTimeout(() => box.remove(), 1900);
  const pop = document.createElement('div'); pop.className = 'cucapop'; pop.setAttribute('aria-hidden', 'true');
  pop.innerHTML = cucaSvg({ pose: 'festa', fase: cucaNivelFase(), tam: 110 }); document.body.appendChild(pop); setTimeout(() => pop.remove(), 1900);
}
function xpChip() {
  if (!S.xp || !xpOn()) return '';
  const lv = xpLevel(), st = xpStreak();
  return `<button class="chip xpchip" onclick="A.tab('pontos')" aria-label="Nível ${lv}${st > 1 ? `, ${st} dias no ritmo` : ''}. Pontos e recompensas">${cucaSvg({ fase: cucaNivelFase(), tam: 24, classe: 'cucamini' })}${lv}${st > 1 ? `<span class="xpst">· ${st}d</span>` : ''}</button>`;
}
function scrPontos() {
  const t = xpTotal(), lv = xpLevel(t), a = xpLvlAt(lv), b = xpLvlAt(lv + 1), coins = xpCoins(), st = xpStreak();
  const today = Object.values(S.xp.ev).filter(([d]) => d === todayKey()).reduce((s, [, p]) => s + p, 0);
  const tile = (n, l) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`;
  const rewards = S.xp.rewards.map(r => `<div class="list-item"><div class="grow"><b>${h(r.name)}</b><div class="small">${r.cost} moedas</div></div><button class="mini" ${coins < r.cost ? 'disabled' : ''} onclick="A.redeem('${r.id}')">Resgatar</button><button class="icon" onclick="A.removeReward('${r.id}')" aria-label="Tirar ${h(r.name)}">×</button></div>`).join('') || '<p class="small">Nenhuma ainda. Crie a primeira abaixo.</p>';
  const spent = S.xp.spent.slice(-5).reverse().map(x => `<div class="small" style="padding:3px 0">${new Date(x.at).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })} · ${h(x.name)} (−${x.cost})</div>`).join('');
  const body = `${cucaCard()}<div class="card"><div class="row"><div class="lvl">${lv}</div><div class="grow"><b style="font-size:18px">Nível ${lv}</b><div class="small">${t} pontos · faltam ${b - t} para o nível ${lv + 1}</div><span class="xpbar big"><i style="width:${Math.round(100 * (t - a) / (b - a))}%"></i></span></div></div>
      <div class="stats3 mt">${tile(today, 'pontos hoje')}${tile(st, st === 1 ? 'dia no ritmo' : 'dias no ritmo')}${tile(coins, 'moedas')}</div>
      <p class="small mt" style="margin-bottom:0">Descansar faz parte: até 2 dias seguidos sem nada não mudam o seu ritmo. Ninguém perde ponto, nível nem moeda.</p></div>
    <div class="card"><h2>Recompensas</h2><p class="hint">Você escolhe o prêmio e o preço. Cada ponto vira uma moeda, e gastar não tira nível.</p>${rewards}
      <div class="row mt"><input class="grow" type="text" id="rwName" placeholder="Ex.: pedir uma pizza" onkeydown="if(event.key==='Enter')A.addReward()"><input type="number" id="rwCost" inputmode="numeric" min="1" step="5" value="50" style="width:78px" aria-label="Preço em moedas"><button onclick="A.addReward()" aria-label="Adicionar recompensa">+</button></div>
      ${spent ? `<h3>Últimos resgates</h3>${spent}` : ''}</div>
    <div class="card"><h2>Como ganhar pontos</h2>${XP_RULES.map(([l, p]) => `<div class="row small" style="padding:3px 0"><span class="grow">${l}</span><b>+${p}</b></div>`).join('')}
      <div class="setrow mt"><div class="lb">Mostrar pontos no Hoje</div>${sw(xpOn(), 'Mostrar pontos no Hoje', 'A.toggleXp()')}</div>
      <div class="setrow"><div class="lb">Comemorar ao concluir<div class="small" style="font-weight:500">Confete rápido</div></div>${sw(S.settings.celebrate !== false, 'Comemorar ao concluir', "A.setFocusOpt('celebrate')")}</div></div>`;
  return ['Pontos e recompensas', `Nível ${lv} · ${coins} moedas`, body, { back: 'A.back()' }];
}

// ----- Busca em tudo -----
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function snip(text, q) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  const i = norm(t).indexOf(q);
  if (i < 0) return h(t.slice(0, 90));
  const a = Math.max(0, i - 30), z = Math.min(t.length, i + q.length + 60);
  return (a > 0 ? '…' : '') + h(t.slice(a, i)) + '<mark>' + h(t.slice(i, i + q.length)) + '</mark>' + h(t.slice(i + q.length, z)) + (z < t.length ? '…' : '');
}
function searchResults(raw) {
  const q = norm(String(raw || '').trim());
  if (q.length < 2) return '<p class="hint" style="margin:8px 4px">Digite pelo menos 2 letras.</p>';
  const has = s => norm(s).includes(q);
  const row = (act, main, sub) => `<button class="sres" onclick="${act}"><span class="sm">${main}</span>${sub ? `<span class="small">${sub}</span>` : ''}</button>`;
  const groups = [];
  const add = (title, items) => { if (items.length) groups.push(`<div class="card"><h2>${title} <span class="small">${items.length > 8 ? `8 de ${items.length}` : items.length}</span></h2>${items.slice(0, 8).join('')}</div>`); };
  add('Tarefas', S.projects.filter(t => has(t.title) || has(t.place) || has(t.what) || (t.steps || []).some(s => has(s.t)))
    .sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0))
    .map(t => { const st = !has(t.title) && (t.steps || []).find(s => has(s.t)); return row(`A.openProject('${t.id}')`, has(t.title) ? snip(t.title, q) : h(t.title), st ? 'Passo: ' + snip(st.t, q) : t.done ? 'Concluída' : h(whenText(t) || '')); }));
  add('Lembretes', S.reminders.filter(r => !r.taskId && has(r.title)).map(r => row("A.tab('lembretes')", snip(r.title, q), r.at ? h(dueLabel(r.at)) : '')));
  add('Ideias', S.ideas.filter(i => has(i.t)).map(i => row("A.tab('ideias')", snip(i.t, q), i.done ? 'Já usada' : '')));
  add('Remédios', S.meds.filter(m => has(m.name) || has(m.note)).map(m => row("A.tab('remedios')", snip(m.name, q), '')));
  const pages = (S.search && S.search.pages) || [];
  add('Páginas dos dias', pages.map(p => {
    const texts = [p.dump, p.good, p.badTask, ...(p.done || []), ...(p.top3 || []).map(t => t.t), ...(p.items || []).map(x => x.t)];
    const hit = texts.find(x => x && has(x));
    return hit ? row(`A.searchPage('${p.id}')`, h(fmtDateKey(p.id)), snip(hit, q)) : null;
  }).filter(Boolean));
  add('Rotinas', S.routines.filter(r => has(r.title) || r.steps.some(has)).map(r => { const st = !has(r.title) && r.steps.find(has); return row(`A.searchRoutine('${r.id}')`, has(r.title) ? snip(r.title, q) : h(r.title), st ? 'Passo: ' + snip(st, q) : ''); }));
  add('Guia', CHAPTERS.flatMap(ch => ch.items).filter(([, t, txt]) => has(t) || has(txt)).map(([n, t, txt]) => row('A.searchGuide()', `${n}. ${has(t) ? snip(t, q) : h(t)}`, has(t) ? '' : snip(txt, q))));
  return groups.join('') || `<p class="hint" style="margin:8px 4px">Nada encontrado para "${h(raw)}".</p>`;
}
function scrBusca() {
  if (!S.search) S.search = { q: '', pages: null };
  if (!S.search.pages) {
    S.search.pages = [];
    db.all('pages').then(ps => {
      S.search.pages = ps.sort((a, b) => (a.id < b.id ? 1 : -1));
      const el = document.getElementById('sres'); if (el && S.tab === 'busca' && S.search.q.trim()) el.innerHTML = searchResults(S.search.q);
    });
  }
  const empty = '<p class="hint" style="margin:8px 4px">Procura em tarefas e passos, lembretes, ideias, remédios, nos dias anteriores (descarrego, feito e prioridades), nas rotinas e no guia.</p>';
  const body = `<input type="search" id="searchInput" class="search-input" placeholder="Digite uma palavra" value="${h(S.search.q)}" oninput="A.searchSet(this.value)" autocomplete="off" enterkeyhint="search">
    <div id="sres" class="mt">${S.search.q.trim() ? searchResults(S.search.q) : empty}</div>`;
  return ['Buscar', 'Em tudo do app', body, { back: 'A.back()' }];
}

// ----- Assistente: deixar a chave sempre achável -----
function keySetup(P) {
  return `<ol class="small" style="padding-left:18px;margin:0 0 10px">${P.howTo.map(x => `<li>${h(x)}</li>`).join('')}</ol>${keyLink(P)}
    <input class="mt" type="text" id="apiKey" placeholder="${h(P.keyHint)}" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="mt" style="width:100%" onclick="A.saveKey()">Salvar chave</button>`;
}
function tutorialLink(label) { return `<a href="${TUTORIAL_URL}" target="_blank" rel="noopener" onclick="A.tutorialSeen()" style="color:var(--accent);font-weight:700">${label} ↗</a>`; }
function tutorialNudge() {
  if (S.viewingPast || !S.settings.name || S.settings.tutorialSeen) return '';
  return `<div class="card ainudge row"><span class="nudgeic">${svg('tutorial', 20)}</span><div class="grow"><b>Como usar o app</b><div class="small" style="margin:0">Tutorial guiado, uns 10 min</div></div><a class="btn-mini" href="${TUTORIAL_URL}" target="_blank" rel="noopener" onclick="A.tutorialSeen()">Abrir</a><button class="icon" onclick="A.tutorialSeen(true)" aria-label="Agora não">×</button></div>`;
}
function aiNudge() {
  if (hasAI() || S.viewingPast || !S.settings.name || (S.settings.aiNudgeUntil || 0) > Date.now()) return '';
  return `<div class="card ainudge row"><span class="nudgeic">${svg('assistente', 20)}</span><div class="grow"><b>Ligar o assistente de IA</b><div class="small" style="margin:0">Grátis com o Gemini, leva 2 min</div></div><button class="mini" onclick="A.openAssistant()">Conectar</button><button class="icon" onclick="A.aiNudgeLater()" aria-label="Agora não">×</button></div>`;
}

// ---------------- Só o que importa (resumo das notificações dos outros apps) ----------------
// Especificação: docs/especificacoes/so-o-que-importa.md. Regras que vencem qualquer outra decisão:
// nenhum push, badge, contador ou streak; o que não foi visto expira e some; silêncio é estado válido.
// As capturas ficam só no aparelho (parte nativa, fora do backup). Aqui o app classifica, agrupa e mostra,
// sempre a partir da lista recém-lida: nada de cache guardado entre aberturas da tela.
const sqiIO = { // separado para os testes simularem o celular
  native: () => N.isNative(), status: () => N.capturaStatus(), listar: d => N.capturaListar(d), apagar: () => N.capturaApagar(),
  permissao: () => N.capturaPermissao(), infoApp: () => N.capturaInfoApp(), abrirApp: (p, k) => N.capturaAbrirApp(p, k),
};
// Apps que começam ignorados (dá para mudar em Apps ignorados).
const SQI_IGNORAR = ['com.instagram.android', 'com.instagram.barcelona', 'com.facebook.katana', 'com.facebook.lite', 'com.zhiliaoapp.musically', 'com.ss.android.ugc.trill', 'com.google.android.youtube', 'com.twitter.android', 'com.pinterest', 'com.kwai.video', 'com.netflix.mediaclient', 'com.spotify.music', 'com.google.android.apps.photos', 'com.android.vending', 'com.google.android.gms', 'com.android.systemui', 'android'];
// Apps de conversa: mensagem direta de uma pessoa sempre pede ação.
const SQI_CONVERSA = ['com.whatsapp', 'com.whatsapp.w4b', 'org.telegram.messenger', 'org.thoughtcrime.securesms', 'com.google.android.apps.messaging', 'com.samsung.android.messaging', 'com.facebook.orca'];
const sqiNorm = x => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const SQI_PROMO = /\b(promo|promocao|promocoes|oferta|ofertas|desconto|descontos|cupom|cupons|cashback|frete gratis|black friday|liquidacao|imperdivel|so hoje|aproveite|ultimas unidades|condicao especial|condicoes especiais|preco especial|exclusiv\w*|garanta|nao perca|ultima chance|ultimos dias|valido ate|valida ate|so ate|sorteio|brinde|newsletter)\b|\d+\s?%\s?off\b/;
const SQI_ACAO = /\b(codigo|senha|token|otp|verificacao|chamada perdida|ligacao perdida|chamada nao atendida|entrega|entregue|entregador|chegou|portaria|retirada|retirar|seguranca|suspeit\w*|bloquead\w*|novo dispositivo|novo acesso|login|vence hoje|vencid\w*|atrasad\w*|em atraso|pendente|responda|confirme|aguardando (sua|seu|resposta)|sua resposta)\b/;
const SQI_PRAZO = /\b(vence|vencimento|fatura|boleto|agendad\w*|agendamento|consulta|reuniao|confirmad\w*|confirmacao|lembrete|prazo)\b/;
const SQI_ORDEM = { acao: 0, prazo: 1, info: 2 };

function sqiIgnorado(pkg) { const o = (S.settings.sqiIgn || {})[pkg]; return o === undefined ? SQI_IGNORAR.includes(pkg) : !!o; }
// acao | prazo | info | ignorado
function sqiBalde(it) {
  if (sqiIgnorado(it.pkg)) return 'ignorado';
  const t = sqiNorm(`${it.t || ''} ${it.x || ''}`);
  if (it.cat === 'missed_call' || /chamada perdida|ligacao perdida|chamada nao atendida/.test(t)) return 'acao';
  if (it.conv && SQI_CONVERSA.includes(it.pkg)) {
    if (!it.grupo) return 'acao'; // alguém esperando resposta
    const nome = sqiNorm((S.settings.name || '').trim().split(/\s+/)[0]).replace(/[^a-z]/g, '');
    return nome.length >= 3 && new RegExp(`(^|[^a-z])${nome}([^a-z]|$)`).test(t) ? 'acao' : 'info'; // grupo: só se te chamaram
  }
  if (SQI_PROMO.test(t)) return 'info';
  if (SQI_ACAO.test(t)) return 'acao';
  if (SQI_PRAZO.test(t)) return 'prazo';
  return 'info';
}
// Fim do dia do prazo citado no texto (hoje, amanhã, 20/12), ou null.
function sqiPrazo(it) {
  const t = sqiNorm(`${it.t || ''} ${it.x || ''}`), base = new Date(it.quando);
  const fim = d => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x.getTime(); };
  const datas = [];
  const m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (m) {
    const dd = +m[1], mm = +m[2]; let yy = m[3] ? +m[3] : base.getFullYear(); if (yy < 100) yy += 2000;
    if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
      let d = new Date(yy, mm - 1, dd);
      if (!m[3] && d.getTime() < base.getTime() - 180 * DAY) d = new Date(yy + 1, mm - 1, dd);
      datas.push(fim(d));
    }
  }
  if (/\bhoje\b/.test(t)) datas.push(fim(base));
  if (/\bamanha\b/.test(t)) { const a = new Date(base); a.setDate(a.getDate() + 1); datas.push(fim(a)); }
  return datas.length ? Math.min(...datas) : null;
}
// Expiração (anti-dívida): só informação em 24 h; o resto em 72 h ou no prazo citado, o que vier primeiro.
function sqiExpira(it, balde) {
  if (balde === 'info' || balde === 'ignorado') return it.quando + DAY;
  const p = sqiPrazo(it), lim = it.quando + 3 * DAY;
  return p != null ? Math.min(lim, p) : lim;
}
const sqiPessoa = it => String(it.t || '').replace(/\s*\(\d+\s+(novas\s+)?(mensagens|messages)\)\s*$/i, '').trim() || it.app || it.pkg;
const sqiChave = it => it.conv ? `${it.pkg}|${sqiPessoa(it)}` : it.pkg;
function sqiArq() { try { return JSON.parse(localStorage.getItem('sqi_arq') || '{}') || {}; } catch (e) { return {}; } }
function sqiArqSet(k, ate) {
  const a = sqiArq(), limite = Date.now() - 4 * DAY; a[k] = ate;
  for (const x of Object.keys(a)) if (a[x] < limite) delete a[x];
  try { localStorage.setItem('sqi_arq', JSON.stringify(a)); } catch (e) { /* segue */ }
}
// { top: até 5 grupos importantes, resto: quantos importantes ficaram de fora, arquivados: o restante }
function sqiMontar(itens, now = Date.now()) {
  const arq = sqiArq(), mapa = new Map();
  for (const raw of itens || []) {
    if (!raw || !raw.quando) continue;
    const b = sqiBalde(raw); if (b === 'ignorado' || sqiExpira(raw, b) <= now) continue;
    const it = { ...raw, b }, k = sqiChave(it);
    let g = mapa.get(k);
    if (!g) mapa.set(k, g = { k, pkg: it.pkg, app: it.app || it.pkg, nome: it.conv ? sqiPessoa(it) : (it.app || it.pkg), conv: !!it.conv, itens: [], b: 'info', ultimo: 0, ultimoImp: 0, n: 0 });
    g.itens.push(it); g.n += Math.max(1, Number(it.n) || 1);
    if (SQI_ORDEM[b] < SQI_ORDEM[g.b]) g.b = b;
    g.ultimo = Math.max(g.ultimo, it.quando);
    if (b !== 'info') g.ultimoImp = Math.max(g.ultimoImp, it.quando);
  }
  const grupos = [...mapa.values()];
  grupos.forEach(g => g.itens.sort((a, b) => b.quando - a.quando));
  // Arquivar esconde o que já chegou; mensagem nova (importante) depois disso traz o grupo de volta.
  const visto = g => (arq[g.k] || 0) >= g.ultimoImp;
  const imp = grupos.filter(g => g.b !== 'info' && !visto(g)).sort((a, b) => SQI_ORDEM[a.b] - SQI_ORDEM[b.b] || b.ultimoImp - a.ultimoImp);
  const top = imp.slice(0, 5);
  const arquivados = grupos.filter(g => !top.includes(g)).sort((a, b) => b.ultimo - a.ultimo);
  return { top, resto: imp.length - top.length, arquivados };
}
const sqiHora = ms => { const d = new Date(ms), x = `${d.getHours()}h${pad(d.getMinutes())}`; return todayKey(d) === todayKey() ? x : `${d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')} ${x}`; };
function sqiLinha(g) {
  if (g.conv) return g.n === 1 ? `1 mensagem às ${sqiHora(g.ultimo)}` : `${g.n} mensagens, última às ${sqiHora(g.ultimo)}`;
  return g.itens.length === 1 ? `às ${sqiHora(g.ultimo)}` : `${g.itens.length} avisos, último às ${sqiHora(g.ultimo)}`;
}
function sqiPayload(g) {
  const it = g.itens.find(x => x.b !== 'info') || g.itens[0];
  const p = sqiPrazo(it);
  const assunto = it.t && sqiNorm(it.t) !== sqiNorm(g.app) ? it.t : (it.x || it.t);
  const title = (g.conv ? `Responder ${g.nome}` : `${g.app}: ${assunto}`).slice(0, 90);
  return { title, what: g.conv ? `Respondi ${g.nome}` : '', imp: g.b !== 'info', urg: g.b === 'acao' ? true : null, deadline: p ? todayKey(new Date(p)) : '', steps: [] };
}
function sqiCard(g, lista, i) {
  const imp = g.itens.filter(x => x.b !== 'info');
  const mostrar = (imp.length ? imp : g.itens).slice(0, g.conv ? 1 : 2);
  const prev = mostrar.map(x => g.conv ? (x.x || '') : [x.t && sqiNorm(x.t) !== sqiNorm(g.app) ? x.t : '', x.x].filter(Boolean).join(' · ').replace(/\s+/g, ' ').trim()).filter(Boolean).map(x => `<p class="sqiprev">${h(x.length > 140 ? x.slice(0, 139) + '…' : x)}</p>`).join('');
  const p = g.b === 'prazo' ? sqiPrazo(imp[0] || g.itens[0]) : null;
  const tag = g.b === 'acao' ? 'Pede ação' : g.b === 'prazo' ? (p ? `Prazo ${new Date(p).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}` : 'Tem prazo') : '';
  return `<div class="card sqig"><button class="sqimain" onclick="A.sqiAbrir('${lista}', ${i})" aria-label="Abrir no ${h(g.app)}">
      <span class="sqihead"><b>${h(g.nome)}</b>${g.conv ? `<span class="small">${h(g.app)}</span>` : ''}${tag ? `<span class="pill ro">${tag}</span>` : ''}</span>
      <span class="small">${sqiLinha(g)}</span>${prev}</button>
    <div class="row" style="gap:8px;margin-top:8px"><button class="mini" onclick="A.sqiTarefa('${lista}', ${i})">Virar tarefa</button>${lista === 'top' ? `<button class="mini ghost" onclick="A.sqiArquivar(${i})">Arquivar</button>` : ''}</div></div>`;
}
function sqiEntrada() { // discreta, sem número nenhum
  if (!sqiIO.native() || S.viewingPast) return '';
  return `<button class="sqientry" onclick="A.tab('importa')">${svg('importa', 18)}<span class="grow">Só o que importa</span>${svg('back', 16)}</button>`;
}
async function sqiLoad() {
  if (!sqiIO.native()) return;
  const [status, itens] = await Promise.all([sqiIO.status(), sqiIO.listar(Date.now() - 3 * DAY)]);
  S.sqi = { carregado: true, status: status || {}, itens: Array.isArray(itens) ? itens : [] };
  if (S.tab === 'importa') render();
}
function sqiSetup() {
  return `<div class="card"><p style="margin:0 0 8px">Seu celular recebe dezenas de avisos por dia. Aqui eu leio as notificações dos outros apps e, quando <b>você</b> abrir esta tela, mostro só o que pede ação ou tem prazo. O resto some sozinho.</p>
    <p class="small" style="margin:0 0 8px"><b>O que é lido:</b> o nome do app, o título e o texto de cada notificação. <b>Para quê:</b> separar, no próprio celular, o que pede ação ou tem prazo. <b>Por quanto tempo:</b> até 3 dias, numa pasta fora do backup.</p>
    <p class="small" style="margin:0 0 12px">Nada sai do celular: não vai para a IA, para o Drive nem para ninguém. Esta função não manda aviso nem fica contando nada. Dá para desligar quando quiser. ${`<a href="${PRIVACIDADE_URL}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:700">Política de privacidade ↗</a>`}</p>
    <button style="width:100%" onclick="A.sqiPermissao()">Concordo, dar acesso às notificações</button>
    <p class="small" style="margin:12px 0 6px">Na lista, ligue <b>TDAH na Vida Real</b>. Se a opção estiver cinza (Android 13 ou mais novo): abra as informações do app, toque nos 3 pontinhos, em <b>Permitir configurações restritas</b>, e tente de novo.</p>
    <button class="ghost mini" onclick="A.sqiInfoApp()">Abrir informações do app</button></div>`;
}
function sqiApps() {
  const vistos = new Map();
  for (const it of (S.sqi && S.sqi.itens) || []) if (it.pkg && !vistos.has(it.pkg)) vistos.set(it.pkg, it.app || it.pkg);
  S.sqiAppList = [...vistos.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const rows = S.sqiAppList.map(([pkg, nome], i) => toggle(sqiIgnorado(pkg), h(nome), `A.sqiIgnorar(${i})`)).join('');
  return `<div class="card"><p class="small" style="margin:0 0 8px">Apps ligados aqui nunca entram no resumo. Instagram, Facebook, TikTok, YouTube e afins já começam ignorados.</p>
    ${rows || '<p class="hint" style="margin:0">Nenhum app capturado ainda.</p>'}</div>
    <button class="ghost" style="width:100%" onclick="A.sqiTela(null)">Voltar</button>`;
}
function scrImporta() {
  const title = 'Só o que importa', q = S.sqi;
  if (!sqiIO.native()) return [title, '', `<div class="card"><p class="hint" style="margin:0">Funciona no app Android: ele lê as notificações dos outros apps e mostra só o que pede ação ou tem prazo.</p></div>`];
  if (!q || !q.carregado) return [title, '', `<div class="card"><p class="hint" style="margin:0">Carregando…</p></div>`];
  if (!q.status.permitido) return [title, '', sqiSetup()];
  if (S.sqiTela === 'apps') return [title, 'Apps ignorados', sqiApps()];
  const m = sqiMontar(q.itens); S.sqiVista = m;
  if (S.sqiTela === 'arquivados') {
    const lista = m.arquivados.length ? m.arquivados.map((g, i) => sqiCard(g, 'arq', i)).join('') : `<div class="card"><p class="hint" style="margin:0">Nada aqui.</p></div>`;
    return [title, 'Arquivados', `<p class="small" style="margin:0 4px 10px">O que você arquivou e o que é só informação. Some sozinho em até 3 dias.</p>${lista}<button class="ghost" style="width:100%" onclick="A.sqiTela(null)">Voltar</button>`];
  }
  let b = m.top.length ? m.top.map((g, i) => sqiCard(g, 'top', i)).join('') : `<div class="card"><p style="margin:0">Nada importante agora.</p></div>`;
  if (m.resto > 0) b += `<p class="small" style="margin:2px 4px 12px">O resto foi arquivado.</p>`;
  b += `<div class="row" style="gap:8px;flex-wrap:wrap;margin:8px 0 10px"><button class="ghost mini" onclick="A.sqiTela('arquivados')">Arquivados</button><button class="ghost mini" onclick="A.sqiTela('apps')">Apps ignorados</button><button class="ghost mini" onclick="A.sqiApagar()">Apagar capturas</button></div>
    <p class="small" style="margin:0 4px">${q.status.ativa ? 'Captura ativa.' : 'Captura pausada: o Android às vezes pausa para poupar bateria, e ela volta sozinha.'} Tudo fica só no celular. Para desligar, tire o acesso em <button class="linkin" onclick="A.sqiPermissao()">Acesso a notificações</button>.</p>`;
  return [title, '', b];
}
const sqiPegar = (lista, i) => { const m = S.sqiVista; return m ? (lista === 'top' ? m.top : m.arquivados)[i] : null; };

// ---------------- Cuca, cenários, respiração e sons (2.7) ----------------
// Cuca é o personagem do app (cuca.js). Cresce com o nível, nunca fica triste e nunca cobra nada.
const cucaNome = () => String(S.settings.cucaNome || 'Cuca').trim() || 'Cuca';
const cucaNivelFase = () => cucaFase(S.xp ? xpLevel() : 1);
const FASES_CUCA = ['bebê', 'broto', 'cachecol', 'estrelas'], FASE_NIVEL = [1, 3, 6, 10];
function cucaNoite() {
  const w = sleepWindow(), m = new Date().getHours() * 60 + new Date().getMinutes();
  const a = hmToMin(w.from), b = hmToMin(w.to);
  return a > b ? (m >= a || m < b) : (m >= a && m < b);
}
const hmToMin = x => { const [hh, mm] = String(x || '0:0').split(':').map(Number); return (hh || 0) * 60 + (mm || 0); };

// Cenários atrás da Cuca: floresta é de graça; os outros custam as mesmas moedas das recompensas.
const CENARIOS = [['floresta', 'Floresta', 0], ['praia', 'Praia', 60], ['noite', 'Noite estrelada', 80], ['jardim', 'Jardim', 100], ['espaco', 'Espaço', 150]];
const cenariosMeus = () => ['floresta', ...(S.settings.cucaCenarios || [])];
function cenarioSvg(id, cls = 'cenario', limpo = false) { // limpo: sem árvores e flores (faixa do Hoje, com balão por cima)
  const st = (pts, c) => pts.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join('');
  const arv = (x, y, s, c) => `<rect x="${x - 3 * s}" y="${y - 4 * s}" width="${6 * s}" height="${14 * s}" rx="${2 * s}" fill="#8a6a4f"/><path d="M${x} ${y - 46 * s} l${22 * s} ${40 * s} h${-44 * s}z" fill="${c}" stroke="#4a3a40" stroke-width="2.5" stroke-linejoin="round"/>`;
  const flor = (x, y, c) => `<path d="M${x} ${y} v14" stroke="#5fa86a" stroke-width="3" stroke-linecap="round"/>${[0, 72, 144, 216, 288].map(a => `<circle cx="${x + 5 * Math.cos(a * Math.PI / 180)}" cy="${y + 5 * Math.sin(a * Math.PI / 180)}" r="4.5" fill="${c}"/>`).join('')}<circle cx="${x}" cy="${y}" r="3.5" fill="#f2b84b"/>`;
  const desenhos = {
    floresta: `<rect width="340" height="190" fill="#e3f3ea"/><circle cx="282" cy="40" r="20" fill="#fbe6a2"/><path d="M0 140 q80 -40 170 -6 q90 -40 170 4 v52 h-340z" fill="#a9d6a0"/>${limpo ? '' : `${arv(48, 140, 1, '#6fb27a')}${arv(86, 134, 0.8, '#5fa86a')}${arv(280, 138, 1, '#6fb27a')}${arv(312, 142, 0.75, '#5fa86a')}`}<path d="M0 162 q170 -26 340 0 v28 h-340z" fill="#8cc48a"/>`,
    praia: `<rect width="340" height="190" fill="#d6eef9"/><circle cx="276" cy="44" r="22" fill="#f9d25a"/><rect y="108" width="340" height="40" fill="#7fc4e0"/><path d="M20 120 q12 -6 24 0 M120 128 q12 -6 24 0 M230 118 q12 -6 24 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M0 146 q170 -14 340 0 v44 h-340z" fill="#f3dfb0"/><circle cx="54" cy="170" r="5" fill="#f2b6a0"/><circle cx="300" cy="166" r="4" fill="#fff"/>`,
    noite: `<rect width="340" height="190" fill="#2d3768"/>${st([[30, 30, 1.6], [70, 60, 1.2], [120, 24, 1.8], [190, 50, 1.2], [240, 22, 1.5], [310, 70, 1.3], [160, 80, 1], [90, 100, 1.1], [270, 96, 1.4]], '#fff6d6')}<circle cx="282" cy="42" r="18" fill="#f6e7a8"/><circle cx="291" cy="36" r="16" fill="#2d3768"/><path d="M0 150 q90 -30 180 0 q80 -26 160 -4 v44 h-340z" fill="#3e4c85"/><path d="M0 168 q170 -20 340 0 v22 h-340z" fill="#323f73"/>`,
    jardim: `<rect width="340" height="190" fill="#fcebf0"/><circle cx="60" cy="40" r="18" fill="#fff4c4"/><path d="M0 150 q170 -36 340 0 v40 h-340z" fill="#bfe3a6"/>${limpo ? '' : `${flor(40, 150, '#ff9fb2')}${flor(78, 160, '#8fb3ff')}`}${flor(262, 152, '#f2b84b')}${flor(300, 162, '#ff9fb2')}${flor(320, 146, '#c99be0')}`,
    espaco: `<rect width="340" height="190" fill="#1f1d3d"/>${st([[24, 20, 1.4], [60, 80, 1], [110, 30, 1.6], [150, 120, 1.1], [220, 26, 1.3], [300, 90, 1.5], [330, 30, 1], [80, 150, 1.2], [260, 150, 1]], '#fff')}<circle cx="64" cy="54" r="20" fill="#f2b84b"/><ellipse cx="64" cy="54" rx="32" ry="8" fill="none" stroke="#ffd98a" stroke-width="3"/><circle cx="292" cy="50" r="12" fill="#8fb3ff"/><path d="M0 172 q170 -30 340 0 v18 h-340z" fill="#3a3666"/><circle cx="120" cy="176" r="6" fill="#2c2952"/><circle cx="230" cy="172" r="4" fill="#2c2952"/>`,
  };
  return `<svg class="${cls}" viewBox="0 0 340 190" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${desenhos[id] || desenhos.floresta}</svg>`;
}
function cucaCard() {
  if (!S.xp) return '';
  const lv = xpLevel(), f = cucaFase(lv), coins = xpCoins();
  const hojePts = Object.values(S.xp.ev).filter(([d]) => d === todayKey()).reduce((s, [, p]) => s + p, 0);
  const pose = cucaNoite() ? 'dormindo' : hojePts >= 20 ? 'festa' : 'feliz';
  const meus = cenariosMeus(), cen = meus.includes(S.settings.cucaCenario) ? S.settings.cucaCenario : 'floresta';
  const prox = f < 4 ? `Próxima fase no nível ${FASE_NIVEL[f]}.` : 'Fase máxima.';
  const tiles = CENARIOS.map(([id, nome, preco], i) => {
    const tem = meus.includes(id), uso = cen === id;
    const acao = tem ? (uso ? '' : `onclick="A.cenarioUsar(${i})"`) : `onclick="A.cenarioComprar(${i})" ${coins < preco ? 'disabled' : ''}`;
    return `<button class="cena ${uso ? 'on' : ''}" ${acao} aria-label="${nome}${tem ? (uso ? ', em uso' : '') : `, ${preco} moedas`}">${cenarioSvg(id, 'cenamini')}<span><b>${nome}</b><span class="small">${uso ? 'Em uso' : tem ? 'Usar' : `${preco} moedas`}</span></span></button>`;
  }).join('');
  return `<div class="card cucacard"><div class="cucacena">${cenarioSvg(cen)}<div class="cucafig">${cucaSvg({ pose, fase: f, tam: 150 })}</div></div>
    <div class="row mt" style="gap:10px"><input class="grow cucanome" type="text" value="${h(cucaNome())}" maxlength="20" aria-label="Nome do personagem" onchange="A.cucaRenomear(this.value)"><span class="pill ro">Fase ${f}: ${FASES_CUCA[f - 1]}</span></div>
    <p class="small" style="margin:6px 0 0">${prox} ${h(cucaNome())} cresce com seus pontos e nunca fica triste: quando você descansa, descansa junto.</p>
    <h3 style="margin:14px 0 8px">Cenários</h3><div class="cenas">${tiles}</div></div>`;
}

// Topo do Hoje nos visuais novos: a Cuca no cenário (aconchego, noite) ou um resumo colorido por área (cores).
function hojeCena() {
  const v = visualAtual();
  if (v === 'cores') {
    const p = S.page, tk = p.doses || {}, dz = dosesForDay(), rem = dz.filter(d => d.kind !== 'agua');
    const tops = (p.top3 || []).filter(t => (t.t || '').trim()), evs = (S.events || []).filter(e => !e.allDay);
    const tile = (cls, ico, rot, val, act) => `<button class="atile ${cls}" onclick="${act}">${svg(ico, 18)}<b>${val}</b><span>${rot}</span></button>`;
    return `<div class="atiles">${tile('t-rem', 'remedios', 'Remédios', rem.length ? `${rem.filter(d => tk[d.key]).length}/${rem.length}` : '—', "A.tab('remedios')")}${tile('t-agua', 'agua', waterGoal() ? `Água · de ${fmtL(waterGoal())}` : 'Água', fmtL(waterToday()), "A.tab('agua')")}${tile('t-prio', 'tarefas', 'Prioridades', tops.length ? `${tops.filter(t => t.d).length}/${tops.length}` : '0', "A.tab('tarefas')")}${tile('t-agenda', 'agenda', 'Agenda', String(evs.length), "A.tab('agenda')")}</div>`;
  }
  if (v !== 'aconchego' && v !== 'noite') return '';
  const cen = v === 'noite' ? 'noite' : (cenariosMeus().includes(S.settings.cucaCenario) ? S.settings.cucaCenario : 'floresta');
  const dg = dayDigest(todayKey());
  const fala = cucaNoite() ? 'Hora de desacelerar. Amanhã a gente continua.' : (dg.title || 'Um passo de cada vez.');
  return `<div class="cenahoje" onclick="A.tab('pontos')" role="button" aria-label="${h(cucaNome())}: ${h(fala)}">${cenarioSvg(cen, 'cenario', true)}<div class="cenafig">${cucaSvg({ pose: cucaNoite() ? 'dormindo' : 'feliz', fase: cucaNivelFase(), tam: 104 })}</div><p class="cenafala">${h(fala)}</p></div>`;
}

// ----- Respiração guiada (com vibração) -----
const RESP = {
  acalmar: { nome: 'Acalmar', sub: 'Suspiro longo: puxa, completa e solta devagar', fases: [['Inspire', 3, 'in'], ['Mais um pouquinho', 1, 'in2'], ['Solte devagar', 6, 'out']] },
  focar: { nome: 'Focar', sub: 'Caixa: 4 tempos para cada lado', fases: [['Inspire', 4, 'in'], ['Segure', 4, 'hold'], ['Solte', 4, 'out'], ['Segure', 4, 'hold']] },
  dormir: { nome: 'Desacelerar', sub: '4-7-8, bom para a noite', fases: [['Inspire pelo nariz', 4, 'in'], ['Segure', 7, 'hold'], ['Solte pela boca', 8, 'out']] },
};
const RESP_ESCALA = { in: 1.12, in2: 1.2, out: 0.84 };
function vibrar(p) { if (S.settings.respVibrar === false) return; try { if (navigator.vibrate && p) navigator.vibrate(p); } catch (e) { /* sem vibração */ } }
function respProx() {
  const r = S.resp; if (!r) return;
  const fases = RESP[r.modo].fases;
  r.idx = (r.idx + 1) % fases.length;
  if (r.idx === 0 && r.ciclos > 0 && Date.now() >= r.fimEm) return respFim();
  if (r.idx === 0) r.ciclos++;
  const [txt, seg, tipo] = fases[r.idx];
  Object.assign(r, { txt, seg, tipo, ate: Date.now() + seg * 1000, dur: seg, ultSeg: seg });
  if (RESP_ESCALA[tipo]) r.escala = RESP_ESCALA[tipo];
  vibrar({ in: [35], in2: [18, 50, 18], out: [80] }[tipo]);
  respPintar(true);
}
function respPintar(trans) {
  const r = S.resp, el = document.getElementById('respCuca'), halo = document.getElementById('respHalo');
  if (!r || !el) return;
  for (const [x, k] of [[el, 1], [halo, 1.1]]) if (x) { if (trans) x.style.transition = `transform ${r.dur}s ease-in-out`; x.style.transform = `scale(${(r.escala * k).toFixed(3)})`; }
  const t = document.getElementById('respTxt'), s = document.getElementById('respSeg'), q = document.getElementById('respResta');
  const falta = Math.max(1, Math.ceil((r.ate - Date.now()) / 1000));
  if (t) t.textContent = r.txt;
  if (s) s.textContent = falta;
  if (q) { const ms = r.fimEm - Date.now(); q.textContent = ms > 0 ? `faltam ${fmtClock(ms)}` : 'último ciclo'; }
  if (r.tipo === 'in' && falta < r.ultSeg) { r.ultSeg = falta; vibrar([12]); }
}
function respTick() {
  const r = S.resp;
  if (!r || r.fase !== 'rodando') return clearInterval(A._riv);
  if (S.tab !== 'respirar') { clearInterval(A._riv); S.resp = null; return; }
  if (Date.now() >= r.ate) respProx(); else respPintar(false);
}
function respFim() {
  clearInterval(A._riv);
  const r = S.resp; if (!r) return;
  r.fase = 'fim'; vibrar([60, 80, 60]);
  xpSet(`resp:${todayKey()}`, 3); habitoAuto('respirar');
  render();
}
function scrRespirar() {
  const r = S.resp || (S.resp = { fase: 'pronto', modo: S.settings.respModo || 'acalmar', min: S.settings.respMin || 1 });
  const f = cucaNivelFase();
  if (r.fase === 'rodando') {
    return ['Respirar', RESP[r.modo].nome, `<div class="respstage"><div id="respHalo" class="resphalo" style="transform:scale(${(r.escala * 1.1).toFixed(3)})"></div><div id="respCuca" class="respcuca" style="transform:scale(${r.escala.toFixed(3)})">${cucaSvg({ pose: 'respira', fase: f, tam: 220 })}</div></div>
      <p id="respTxt" class="resptxt">${h(r.txt || '')}</p><p id="respSeg" class="respseg">${Math.max(1, Math.ceil(((r.ate || 0) - Date.now()) / 1000))}</p><p id="respResta" class="small" style="text-align:center;margin:0 0 16px"></p>
      <button class="outline" style="width:100%" onclick="A.respParar()">Parar</button>`, { back: 'A.respParar()' }];
  }
  if (r.fase === 'fim') {
    return ['Respirar', '', `<div class="card" style="text-align:center">${cucaSvg({ pose: 'feliz', fase: f, tam: 150 })}<p style="font-size:18px;font-weight:800;margin:6px 0 4px">Pronto.</p><p class="hint" style="margin:0 0 14px">Repare como o corpo está agora.</p>
      <div class="row" style="gap:8px;justify-content:center"><button onclick="A.respComecar()">De novo</button><button class="outline" onclick="A.back()">Voltar</button></div></div>`, { back: 'A.back()' }];
  }
  const modos = Object.entries(RESP).map(([k, m]) => `<button class="respop ${r.modo === k ? 'on' : ''}" onclick="A.respModo('${k}')"><b>${m.nome}</b><span class="small">${m.sub}</span></button>`).join('');
  return ['Respirar', 'Com a Cuca, no ritmo da vibração', `<div class="card"><div class="row" style="gap:12px">${cucaSvg({ pose: 'respira', fase: f, tam: 84 })}<p class="grow" style="margin:0">${h(cucaNome())} enche e esvazia junto com você. O celular vibra de leve quando é para puxar o ar.</p></div></div>
    <div class="card"><h2>Para quê</h2><div class="respops">${modos}</div>
      <h3 style="margin:14px 0 8px">Quanto tempo</h3><div class="pills">${[1, 3, 5].map(m => `<button class="pill ${r.min === m ? 'on' : ''}" onclick="A.respMin(${m})">${m} min</button>`).join('')}</div>
      <div class="setrow mt"><div class="lb">Vibrar</div>${sw(S.settings.respVibrar !== false, 'Vibrar', 'A.respVibrarTroca()')}</div>
      <button style="width:100%;margin-top:12px;min-height:52px" onclick="A.respComecar()">Começar</button></div>`, { back: 'A.back()' }];
}

// ----- Sons de fundo no Foco -----
const focoVolAtual = () => (S.settings.focoVol == null ? 0.5 : S.settings.focoVol);
function focoSomPills(ativo, acao) {
  return `<div class="pills mt">${[['', 'Nenhum'], ...SONS].map(([k, l]) => `<button class="pill ${ativo === k ? 'on' : ''}" onclick="${acao}('${k}')">${l}</button>`).join('')}</div>`;
}
const focoSomVol = () => `<label class="small somvol">Volume <input type="range" min="0" max="100" step="5" value="${Math.round(focoVolAtual() * 100)}" aria-label="Volume do som" oninput="A.focoVol(this.value)"></label>`;
function focoSomCard(rodando) {
  if (!rodando) return `<div class="fcard"><p class="eyebrow">Som de fundo</p>${focoSomPills(S.settings.focoSom || '', 'A.focoSomEscolher')}${S.settings.focoSom ? focoSomVol() : ''}<button class="linkbtn" style="margin-top:10px" onclick="A.tab('respirar')">Respirar 1 minuto antes</button></div>`;
  const agora = somAtual();
  return `<div class="fcard row" style="gap:12px;align-items:center">${cucaSvg({ pose: agora ? 'foco' : 'feliz', fase: cucaNivelFase(), tam: 92 })}<div class="grow"><p class="eyebrow">Som</p>${focoSomPills(agora, 'A.focoSomAgora')}${agora ? focoSomVol() : ''}</div></div>`;
}
function focoSomTocar() { const k = S.settings.focoSom; if (k) tocarSom(k, focoVolAtual()); }

// ----- Despejar a cabeça -----
const MESES_DIA = d => todayKey(d);
function despejoLocal(txt) {
  const hoje = new Date(), amanha = new Date(Date.now() + DAY);
  const partes = String(txt).split(/\n+|[.;!?]+\s+|\s+e depois\s+|\s+depois\s+/i).map(x => x.trim().replace(/^[-•*\d.)\s]+/, '')).filter(x => x.length >= 3);
  const vistos = new Set(), tarefas = [];
  for (const p of partes) {
    const k = norm(p); if (vistos.has(k)) continue; vistos.add(k);
    const n = norm(p);
    const data = /\bamanha\b/.test(n) ? MESES_DIA(amanha) : /\bhoje\b/.test(n) ? MESES_DIA(hoje) : '';
    const m = n.match(/\b(?:as|a partir das|ate as)\s+(\d{1,2})(?:h|:)?(\d{2})?\b/) || n.match(/\b(\d{1,2}):(\d{2})\b/);
    const hora = m && +m[1] < 24 ? `${String(+m[1]).padStart(2, '0')}:${m[2] || '00'}` : '';
    tarefas.push({ titulo: (p[0].toUpperCase() + p.slice(1)).slice(0, 90), data, hora, importante: false, urgente: false, passos: [] });
    if (tarefas.length >= 12) break;
  }
  return { tarefas, ideias: [] };
}
function despejoQuando(t) {
  const d = t.data ? (t.data === todayKey() ? 'hoje' : t.data === todayKey(new Date(Date.now() + DAY)) ? 'amanhã' : new Date(t.data + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'numeric' })) : '';
  return [d, t.hora ? `às ${t.hora}` : '', t.passos && t.passos.length ? `${t.passos.length} passos` : '', t.importante && t.urgente ? 'importante e urgente' : t.importante ? 'importante' : t.urgente ? 'urgente' : ''].filter(Boolean).join(' · ');
}
function scrDespejar() {
  const p = S.page, d = S.despejo || {}, f = cucaNivelFase();
  if (d.feito != null) {
    return ['Descarregar a cabeça', '', `<div class="card" style="text-align:center">${cucaSvg({ pose: 'festa', fase: f, tam: 140 })}<p style="font-size:18px;font-weight:800;margin:6px 0 4px">Cabeça mais leve.</p>
      <p class="hint" style="margin:0 0 14px">${d.feito} ${d.feito === 1 ? 'tarefa foi' : 'tarefas foram'} para Tarefas${d.ideias ? ` e ${d.ideias} ${d.ideias === 1 ? 'ideia' : 'ideias'} para Ideias` : ''}.</p>
      <div class="row" style="gap:8px;justify-content:center"><button onclick="A.tab('tarefas')">Ver tarefas</button><button class="outline" onclick="A.tab('hoje')">Hoje</button></div></div>`, { back: 'A.back()' }];
  }
  let b = `<div class="card"><div class="row" style="gap:12px">${cucaSvg({ pose: 'feliz', fase: f, tam: 76 })}<p class="grow" style="margin:0">Fala tudo que está rodando na cabeça, sem ordem e sem filtro. Depois eu separo em tarefas.</p></div>
    <button class="micbig" onclick="A.despejoFalar()" ${d.ouvindo ? 'disabled' : ''}>${MIC} ${d.ouvindo ? 'Ouvindo…' : 'Falar'}</button>
    <textarea id="dumpArea" rows="6" placeholder="Ou escreva aqui…" ${fieldAttr('pages', p.id, 'dump')}>${h(p.dump || '')}</textarea>
    <button style="width:100%;margin-top:10px;min-height:50px" onclick="A.despejoOrganizar()" ${d.carregando ? 'disabled' : ''}>${d.carregando ? 'Organizando…' : 'Organizar em tarefas'}</button>
    ${hasAI() ? '' : '<p class="small" style="margin:8px 0 0">Sem a IA ligada, eu separo frase por frase. Com a IA (Ajustes › Assistente), ela também acha dia, horário e fatia o que é grande.</p>'}</div>`;
  if (d.lista) {
    const marcadas = d.lista.filter(t => t.on).length;
    b += `<div class="card"><h2>${d.lista.length ? `Achei ${d.lista.length} ${d.lista.length === 1 ? 'tarefa' : 'tarefas'}` : 'Não achei tarefa'}</h2>${d.erro ? '<p class="small">A IA não respondeu, então separei frase por frase.</p>' : ''}
      <div class="despejolista">${d.lista.map((t, i) => toggle(t.on, `<b>${h(t.titulo)}</b>`, `A.despejoMarca(${i})`, h(despejoQuando(t)))).join('')}</div>
      ${(d.ideias || []).length ? `<h3 style="margin:12px 0 6px">Ideias</h3>${d.ideias.map(x => `<div class="small" style="padding:3px 0">• ${h(x)}</div>`).join('')}` : ''}
      ${d.lista.length || (d.ideias || []).length ? `<button style="width:100%;margin-top:12px" onclick="A.despejoAdicionar()" ${marcadas || (d.ideias || []).length ? '' : 'disabled'}>Adicionar ${marcadas} ${marcadas === 1 ? 'tarefa' : 'tarefas'}${(d.ideias || []).length ? ' e as ideias' : ''}</button>` : ''}</div>`;
  }
  return ['Descarregar a cabeça', '', b, { back: 'A.back()' }];
}

// ---------------- 2.8: hábito marcado sozinho, sugestão de hábito, dias da rotina ----------------
// Concluir algo (tarefa, rotina, prioridade, item do dia, lembrete, respiração) que bate com um hábito marca o hábito do dia.
// Cada hábito tem palavras-gatilho: as do nome e, se o nome é de um grupo conhecido, os sinônimos dele.
const HAB_GRUPOS = [
  { gatilho: ['academia', 'treino', 'treinar', 'malhar', 'musculacao', 'gym', 'crossfit'], termos: ['academia', 'treino', 'treinar', 'treinei', 'malhar', 'malhei', 'musculacao', 'gym', 'crossfit'] },
  { gatilho: ['ler', 'leitura', 'livro'], termos: ['leitura', 'livro', 'capitulo'] },
  { gatilho: ['meditar', 'meditacao', 'respirar', 'respiracao'], termos: ['meditar', 'meditacao', 'respirar', 'respiracao'] },
  { gatilho: ['caminhada', 'caminhar'], termos: ['caminhada', 'caminhar'] },
  { gatilho: ['correr', 'corrida'], termos: ['correr', 'corrida'] },
  { gatilho: ['alongar', 'alongamento', 'yoga', 'pilates'], termos: ['alongar', 'alongamento', 'yoga', 'pilates'] },
  { gatilho: ['ingles', 'duolingo'], termos: ['ingles', 'duolingo'] },
];
const HAB_PARADAS = new Set(['para', 'pra', 'com', 'sem', 'das', 'dos', 'uma', 'umas', 'uns', 'por', 'que', 'mais', 'todo', 'toda', 'dia', 'dias', 'vez', 'vezes', 'min', 'minutos', 'hora', 'horas']);
const habPalavras = x => norm(x).split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !HAB_PARADAS.has(w) && !/^\d+$/.test(w));
function habTermos(hb) {
  if (Array.isArray(hb.auto) && hb.auto.length) return hb.auto.map(norm).filter(Boolean);
  const t = norm(hb.t), ws = habPalavras(hb.t), out = new Set();
  let grupo = false;
  for (const g of HAB_GRUPOS) if (g.gatilho.some(x => ws.includes(x))) { grupo = true; g.termos.forEach(x => out.add(x)); }
  if (!grupo && t.trim()) out.add(t.trim()); // sem grupo conhecido: só o nome inteiro, para não marcar por engano
  return [...out];
}
const habBate = (hb, texto) => { const t = norm(texto); return habTermos(hb).some(x => new RegExp(`(^|[^a-z0-9])${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(t)); };
async function habitoAuto(texto, dk = todayKey()) {
  if (!texto || !S.habits.length) return;
  const marcados = [];
  for (const hb of S.habits) {
    if (hb.autoOff || hb.days[dk] || !habBate(hb, texto)) continue;
    hb.days[dk] = 1; await db.put('habits', hb); habXp(hb, dk); marcados.push(hb.t);
  }
  if (marcados.length) { toast(`Hábito marcado: ${marcados.join(', ')}`); render(); await syncHabits(); }
}

// Sugestão: algo feito em 4 ou mais dos últimos 7 dias, que ainda não é hábito, vira sugestão.
async function habSugCalc(forcar = false) {
  if (!forcar && S.habSugDia === todayKey()) return;
  S.habSugDia = todayKey();
  const hoje = todayKey(), dias = Array.from({ length: 7 }, (_, i) => addDaysKey(hoje, -i)), inicio = dias[6];
  const vez = new Map(); // chave -> { t, dias:Set }
  const conta = (titulo, dk) => {
    const t = String(titulo || '').trim(); if (t.length < 3 || dk < inicio || dk > hoje) return;
    const k = habPalavras(t).join(' '); if (!k) return;
    const x = vez.get(k) || { t, dias: new Set() }; x.dias.add(dk); vez.set(k, x);
  };
  for (const t of S.projects) if (t.done && !t.skipped && t.doneAt) conta(t.title, todayKey(new Date(t.doneAt)));
  for (const l of S.logs) { const r = S.routines.find(x => x.id === l.routineId); if (r) conta(r.title, todayKey(new Date(l.at))); }
  for (const dk of dias) {
    const p = dk === S.page.id ? S.page : await db.get('pages', dk);
    if (!p) continue;
    (p.top3 || []).forEach(x => { if (x.d) conta(x.t, dk); });
    (p.items || []).forEach(x => { if (x.d) conta(x.t, dk); });
    (p.done || []).forEach(x => conta(x, dk));
  }
  const nao = S.settings.habSugNao || {};
  S.habSug = [...vez.entries()].filter(([k, x]) => x.dias.size >= 4 && !((nao[k] || 0) > Date.now()) && !S.habits.some(hb => habBate(hb, x.t) || habPalavras(hb.t).join(' ') === k))
    .map(([k, x]) => ({ k, t: x.t, n: x.dias.size, dias: [...x.dias].sort() })).sort((a, b) => b.n - a.n).slice(0, 3);
  if (['hoje', 'habitos'].includes(S.tab)) render();
}
function habSugCard(max = 1) {
  const l = (S.habSug || []).slice(0, max);
  if (!l.length) return '';
  return `<div class="card habsug"><p class="eyebrow">Virar hábito?</p>${l.map((s, i) => `<div class="${i ? 'mt' : ''}"><p style="margin:2px 0 10px">Você fez <b>${h(s.t)}</b> em ${s.n} dos últimos 7 dias.</p>
    <div class="row" style="gap:8px"><button class="mini" onclick="A.habSugCriar(${i})">Criar hábito</button><button class="mini ghost" onclick="A.habSugNao(${i})">Agora não</button></div></div>`).join('')}</div>`;
}

// Dias do lembrete da rotina: todo dia, dias úteis, fim de semana ou um dia só. Dias no padrão do Android (1 = domingo).
const ROT_DIAS = [['0', 'Todo dia', null], ['uteis', 'Dias úteis', [2, 3, 4, 5, 6]], ['fds', 'Fim de semana', [1, 7]], ...WEEKDAYS.map((w, i) => [String(i + 1), w, [i + 1]])];
function rotDias(r) { if (Array.isArray(r.notifyDays) && r.notifyDays.length && r.notifyDays.length < 7) return r.notifyDays; return r.notifyWeekday ? [r.notifyWeekday] : null; }
function rotDiasValor(r) {
  const d = rotDias(r); if (!d) return '0';
  const k = ROT_DIAS.find(([, , ds]) => ds && ds.length === d.length && ds.every(x => d.includes(x)));
  return k ? k[0] : '0';
}
function rotDiasRotulo(r) {
  const d = rotDias(r); if (!d) return '';
  const v = rotDiasValor(r);
  return v === 'uteis' ? 'dias úteis' : v === 'fds' ? 'fim de semana' : d.map(x => WEEKDAYS[x - 1].slice(0, 3).toLowerCase()).join(', ');
}

// ----- Água: tamanhos de copo -----
function waterCopos() {
  const lista = (Array.isArray(S.settings.aguaCopos) && S.settings.aguaCopos.length ? S.settings.aguaCopos : [200, 300, 500, 750]).map(Number).filter(x => x > 0 && x <= 3000);
  return [...new Set([waterCopo(), ...lista])].sort((a, b) => a - b).slice(0, 6); // o copo dos lembretes sempre aparece
}

const SCREENS = {
  hoje: scrHoje, remedios: scrRemedios, rotinas: scrRotinas, assistente: scrAssistente, guia: scrGuia, ajustes: scrAjustes, foco: scrFoco,
  compras: scrCompras, semana: scrSemana, tarefas: scrTarefas, ideias: scrIdeias, habitos: scrHabitos, lembretes: scrLembretes, agenda: scrAgenda,
  rotina: scrRotinaPlay, pontos: scrPontos, busca: scrBusca, calendario: scrCalendario, importa: scrImporta, agua: scrAgua, respirar: scrRespirar, despejar: scrDespejar,
};
let lastBars = null;
function applyTheme() {
  const t = (S.settings && S.settings.theme) || 'auto';
  const root = document.documentElement;
  if (t === 'auto') delete root.dataset.theme; else root.dataset.theme = t;
  const v = visualAtual(); // visual: classico, aconchego (padrão desde a 2.8), cores, noite
  if (v === 'classico') delete root.dataset.visual; else root.dataset.visual = v;
  const sysDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const dark = S.tab === 'foco' || S.tab === 'rotina' || v === 'noite' || t === 'escuro' || (t === 'auto' && sysDark && v !== 'aconchego' && v !== 'cores');
  if (dark !== lastBars) { lastBars = dark; N.setBars(dark); }
}
// Fonte grande no celular: se o texto não cabe nos quadradinhos, eles viram linhas.
function fitText() {
  for (const el of document.querySelectorAll('.quick, .themes')) {
    el.classList.remove('tight');
    if ([...el.children].some(b => b.scrollWidth > b.clientWidth + 1)) el.classList.add('tight');
  }
}
function render() {
  const app = document.getElementById('app');
  queueMicrotask(fitText);
  applyTheme();
  later('pin', updatePinned, 700);
  later('widgets', syncWidgets, 800);
  if (S.onb) { document.body.className = 'nonav'; app.innerHTML = scrOnboarding(); return; }
  const out = (SCREENS[S.tab] || scrHoje)();
  if (out.raw) {
    document.body.className = S.tab === 'foco' || S.tab === 'rotina' ? 'focus-bg' : 'nonav';
    app.innerHTML = out.raw + drawer() + incomingSheet() + sharedSheet();
    return;
  }
  const [title, sub, body, opt = {}] = out;
  const lead = opt.back
    ? `<button class="iconbtn" onclick="${opt.back}" aria-label="Voltar">${svg('back')}</button>`
    : `<button class="iconbtn" onclick="A.menu(true)" aria-label="Abrir menu">${svg('menu', 24)}</button>`;
  document.body.className = opt.noNav ? 'nonav' : '';
  app.innerHTML = `<header class="appbar">${lead}<div class="ttl"><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${opt.right || ''}</header><main>${body}</main>${opt.noNav ? '' : nav()}${drawer()}${newTaskSheet()}${incomingSheet()}${sharedSheet()}`;
}

// ---------------- Ações ----------------
const A = {
  tab(t) {
    if (t === 'kit') return A.openKit();
    const over = ['assistente', 'foco', 'ajustes', 'pontos', 'busca', 'calendario'];
    if (over.includes(t) && !over.includes(S.tab)) S.prevTab = S.tab;
    S.tab = t; S.drawer = false;
    if (t === 'ajustes') refreshAlarmVol();
    if (t !== 'rotinas') { S.openRoutine = null; S.editRoutine = false; }
    if (t !== 'tarefas') S.openProject = null;
    if (t === 'importa') { S.sqi = null; S.sqiTela = null; sqiLoad(); }
    render(); window.scrollTo(0, 0);
  },
  back() { const t = S.prevTab && S.prevTab !== S.tab ? S.prevTab : 'hoje'; S.drawer = false; S.parkOpen = false; S.tab = t; render(); window.scrollTo(0, 0); },
  menu(open) { S.drawer = !!open; render(); },
  openAssistant() { A.tab('assistente'); setTimeout(() => window.scrollTo(0, document.body.scrollHeight), 0); },
  fab() { A.openAssistant(); if (keyStore.get() && N.isNative() && !S.sending) A.voiceSend(); },
  openKit() { S.guideFilter = 'kit'; S.guideQuery = ''; S.tab = 'guia'; S.drawer = false; render(); window.scrollTo(0, 0); },
  openGuide() { S.guideFilter = 'all'; A.tab('guia'); },
  async quickDump() {
    if (S.viewingPast || S.page.id !== todayKey()) { await loadPage(todayKey()); S.viewingPast = false; }
    S.despejo = null; A.tab('despejar');
  },
  toggleMedEdit() { S.medEdit = !S.medEdit; render(); },
  medAdd(tipo) { S.medEdit = true; const alvo = tipo === 'agua' ? 'agua' : 'remedios'; if (S.tab !== alvo) S.tab = alvo; render(); const el = document.getElementById('medInput'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); } },
  async snoozeNow(key) {
    const d = dosesForDay().find(x => x.key === key); if (!d) return;
    if (!N.isNative()) return toast('O lembrete de novo funciona no app Android');
    const title = d.kind === 'agua' ? `Água: beba ${d.ml} mL` : `Hora de: ${d.name}`;
    await N.snoozeDose({ kind: 'dose', key, title, body: 'Toque em Feito quando fizer.' }, 15);
    toast('Aviso de novo em 15 min');
  },
  // Aparência e foco
  setTheme(k) { S.settings.theme = k; persist('settings', S.settings, true); render(); },
  setVisual(k) { S.settings.visual = k; persist('settings', S.settings, true); render(); },
  setFocusOpt(k) {
    const s = S.settings;
    if (k === 'focusSound') s.focusSound = s.focusSound === false; else s[k] = !s[k];
    persist('settings', s, true); render();
    if (S.focus && S.focus.phase === 'run') scheduleFocusAlerts();
  },
  async testSound() {
    primeAudio();
    if (S.settings.focusSound === false) return toast('O som está desligado');
    if (N.isNative()) {
      const ok = await N.testFocusSound(focusSoundMode()).catch(() => false);
      S.notif = await N.notificationsAllowed(false);
      if (ok) return toast('O sino toca em 2 segundos');
    }
    chime();
  },
  focusMinSet(m) { S.focusMin = m; render(); },
  focusPickSet(i) { S.focusPick = S.focusPick === i ? null : i; render(); },
  focusDraftSet(v) { S.focusDraft = v; },
  focusPrep(i) {
    const f = S.focus;
    const arr = f ? (f.prep = f.prep || []) : (S.focusPrepDraft = S.focusPrepDraft || []);
    arr[i] = !arr[i]; if (f) saveFocus(); render();
  },
  focusGo() {
    const draft = (S.focusDraft || '').trim();
    const pick = S.focusPick;
    A.focusStart(S.focusMin || 25, draft ? null : (pick ?? null), draft);
  },
  // Primeiro passo de 5 min: o disco mostra o tempo e no fim você decide. Sem "terminou?", sem cobrança.
  passo5(topIdx = null, label = '', extra = {}) { return A.focusStart(5, topIdx, label, { ...extra, passo: true }); },
  passo5Go() { const draft = (S.focusDraft || '').trim(); return A.passo5(draft ? null : (S.focusPick ?? null), draft); },
  passoSeguir() { const f = S.focus || {}; return A.focusStart(S.focusMin || 25, f.top ?? null, f.top != null || f.taskId ? '' : (f.label || ''), { taskId: f.taskId, buddy: !!f.buddy }); },
  async focusStart(min, topIdx = null, label = '', extra = {}) {
    primeAudio();
    const t = topIdx !== null && topIdx !== undefined && S.page.id === todayKey() ? S.page.top3[topIdx] : null;
    const task = S.projects.find(x => x.id === (extra.taskId || (t && t.task)) && !x.done) || null;
    const st = task ? nextStep(task) : null;
    S.focus = {
      mode: 'foco', phase: 'run', total: min * 60000, end: Date.now() + min * 60000,
      label: label || (task ? task.title : t ? t.t : ''), step: st ? st.t : (t ? t.s : ''), top: t ? topIdx : null,
      taskId: task ? task.id : null, stepIdx: st ? task.steps.indexOf(st) : null, prep: S.focusPrepDraft || [], native: false,
      cycle: extra.cycle || 0, buddy: !!extra.buddy, passo: !!extra.passo,
    };
    if (!extra.passo) S.focusMin = min; S.focusDraft = ''; S.focusPick = null; S.focusPrepDraft = [];
    saveFocus();
    if (S.tab !== 'foco') { if (!['assistente', 'ajustes'].includes(S.tab)) S.prevTab = S.tab; S.tab = 'foco'; }
    S.drawer = false; render(); window.scrollTo(0, 0); focusTick();
    clearTimeout(A._somPrev); focoSomTocar();
    await scheduleFocusAlerts(); render();
  },
  async focusPause() { const f = S.focus; if (!f || f.phase !== 'run') return; pararSom(0.6); f.left = focusLeft(); f.phase = 'paused'; clearInterval(A._fiv); saveFocus(); await N.cancelFocus(); syncDnd(); render(); },
  async focusResume() { primeAudio(); const f = S.focus; if (!f || f.phase !== 'paused') return; focoSomTocar(); f.end = Date.now() + f.left; f.phase = 'run'; saveFocus(); render(); focusTick(); await scheduleFocusAlerts(); render(); },
  async focusPlus(min = 5) {
    primeAudio(); const f = S.focus; if (!f) return;
    if (f.phase === 'run') { f.end += min * 60000; f.total += min * 60000; }
    else if (f.phase === 'paused') { f.left += min * 60000; f.total += min * 60000; }
    else { f.mode = 'foco'; f.phase = 'run'; f.total = min * 60000; f.end = Date.now() + min * 60000; f.answered = ''; f.counted = false; }
    saveFocus(); render(); focusTick(); await scheduleFocusAlerts(); render();
  },
  async focusBreak(min = 5) { primeAudio(); pararSom(); S.focus = { ...(S.focus || {}), mode: 'pausa', phase: 'run', total: min * 60000, end: Date.now() + min * 60000 }; saveFocus(); render(); focusTick(); await scheduleFocusAlerts(); render(); },
  async focusAgain() { const f = S.focus || {}; await A.focusStart(S.focusMin || 25, f.top ?? null, f.top != null || f.taskId ? '' : (f.label || ''), { taskId: f.taskId, cycle: f.cycle || 0, buddy: !!f.buddy }); },
  async focusStop() { clearInterval(A._fiv); pararSom(); S.focus = null; S.parkOpen = false; saveFocus(); await N.cancelFocus(); syncDnd(); A.back(); },
  async focusDone(yes) {
    const f = S.focus; if (!f) return;
    f.answered = yes ? 'sim' : 'nao';
    if (yes) {
      if (S.page.id !== todayKey()) await loadPage(todayKey());
      const task = f.taskId ? S.projects.find(x => x.id === f.taskId) : null;
      if (task && f.stepIdx != null && task.steps[f.stepIdx]) {
        task.steps[f.stepIdx].d = true; stepXp(task, f.stepIdx);
        const ns = nextStep(task);
        f.nextText = ns ? ns.t : '';
        if (!ns) await finishTask(task);
        else { await db.put('projects', task); await syncTopForTask(task); }
        (S.page.done = S.page.done || []).push(`${task.title}: ${f.step}`);
      } else if (f.top != null && S.page.top3[f.top]) S.page.top3[f.top].d = true;
      else if (f.label) (S.page.done = S.page.done || []).push(f.label);
      await savePage();
    }
    saveFocus(); render();
  },
  parkToggle() { S.parkOpen = !S.parkOpen; render(); const el = document.getElementById('parkInput'); if (el) el.focus(); },
  async parkSave() {
    const el = document.getElementById('parkInput'); const v = el ? el.value.trim() : '';
    if (!v) return;
    const i = { id: uid(), t: v, when: '', at: Date.now(), done: false };
    S.ideas.unshift(i); await db.put('ideas', i);
    S.parkOpen = false; render(); toast('Ideia estacionada. Volta pro foco.');
  },
  field(store, id, path, value) {
    const obj = objFor(store, id);
    if (!obj) return;
    if (path === 't_title') path = 'title';
    if (store === 'routines' && path.startsWith('steps.')) { const i = Number(path.split('.')[1]); obj.steps[i] = value; }
    else setPath(obj, path, value);
    persist(store, obj);
    if (store === 'meds') later('dosesync', syncDoses, 1500);
  },

  // Hoje
  saveName() { const v = document.getElementById('nameInput').value.trim(); if (!v) return; S.settings.name = v; persist('settings', S.settings, true); render(); },
  setBad(v) { S.page.bad = v; savePage(); render(); },
  moodToggle() { S.moodOpen = !S.moodOpen; render(); },
  togglePer(k) { const el = document.querySelector(`.dper [onclick="A.togglePer('${k}')"]`); const open = el ? el.getAttribute('aria-expanded') === 'true' : true; S.perOpen[k] = !open; render(); },
  toggleMore(k) { S.moreOpen = S.moreOpen === k ? null : k; render(); },
  async doneCurrent() { const cur = currentAction(); if (!cur) return; await completeCurrent(cur); render(); },
  async toggleDayItem(id) { const x = (S.page.items || []).find(y => y.id === id); if (!x) return; x.d = !x.d; await savePage(); render(); if (x.d) habitoAuto(x.t, S.page.id); },
  editBlockNote(k) { const v = prompt(`Anotação da ${perName(k).toLowerCase()}:`, S.page.blocks[k] || ''); if (v === null) return; S.page.blocks[k] = v; savePage(); render(); },
  daySheetOpen(mode, arg) {
    const p = S.page;
    if (mode === 'prio') { const t = p.top3[arg]; S.daySheet = { mode: 'edit', prio: true, i: arg, t: t.t, s: t.s, per: t.per || null }; }
    else if (mode === 'item') { const x = (p.items || []).find(y => y.id === arg); if (!x) return; S.daySheet = { mode: 'edit', prio: false, id: x.id, t: x.t, per: x.per || null }; }
    else { const full = p.top3.filter(t => (t.t || '').trim()).length >= 3; S.daySheet = { mode: 'new', prio: arg === 'prio' ? !full : !full && !p.top3.some(t => (t.t || '').trim()), t: '', s: '', per: isTodayPage() ? perOfHour(new Date().getHours()) : null }; }
    render(); setTimeout(() => { const el = document.getElementById('dsTitle'); if (el && !el.value) el.focus(); }, 50);
  },
  _dsKeep() { const d = S.daySheet; if (!d) return; const a = document.getElementById('dsTitle'); const b = document.getElementById('dsStep'); if (a) d.t = a.value; if (b) d.s = b.value; },
  daySheetPer(k) { A._dsKeep(); S.daySheet.per = k; render(); },
  daySheetPrio() { A._dsKeep(); S.daySheet.prio = !S.daySheet.prio; render(); },
  daySheetClose() { S.daySheet = null; render(); },
  daySheetFromTask(id) { const t = objFor('projects', id); if (!t) return; A._dsKeep(); const st = nextStep(t); Object.assign(S.daySheet, { t: t.title, s: st ? st.t : '', task: t.id, prio: true }); render(); },
  async daySheetSave() {
    A._dsKeep(); const d = S.daySheet; const t = (d.t || '').trim(); if (!t) return toast('Escreva o que é');
    if (S.page.id !== todayKey() && !S.viewingPast) await loadPage(todayKey());
    const p = S.page;
    if (d.prio) {
      let i = d.mode === 'edit' && d.i != null ? d.i : p.top3.findIndex(x => !(x.t || '').trim());
      if (i < 0) return toast('Já tem 3 prioridades. Conclua ou tire uma antes.');
      const prev = p.top3[i] || {};
      p.top3[i] = { ...prev, t, s: (d.s || '').trim(), per: d.per || null, d: d.mode === 'edit' ? !!prev.d : false, task: d.task || (d.mode === 'edit' ? prev.task : undefined) };
    } else if (d.mode === 'edit') { const x = (p.items || []).find(y => y.id === d.id); if (x) Object.assign(x, { t, per: d.per || null }); }
    else { p.items = p.items || []; p.items.push({ id: uid(), t, per: d.per || null, d: false }); }
    await savePage(); S.daySheet = null; render(); updatePinned();
  },
  async daySheetRemove() {
    const d = S.daySheet, p = S.page;
    if (d.prio) { p.top3.splice(d.i, 1); p.top3.push({ t: '', s: '', d: false }); }
    else p.items = (p.items || []).filter(y => y.id !== d.id);
    await savePage(); S.daySheet = null; render(); updatePinned();
  },
  setEnergy(e) { S.page.energy = S.page.energy === e ? null : e; savePage(); render(); },
  moodPickDay(k) { S.moodPick = S.moodPick === k ? null : k; render(); },
  async setMoodFor(k, mood) {
    if (!k || k > todayKey()) return;
    let pg;
    if (S.page && S.page.id === k) { pg = S.page; pg.mood = mood; pg.moodAt = Date.now(); await savePage(); }
    else { pg = { ...newPage(k), ...((await db.get('pages', k)) || {}) }; pg.mood = mood; pg.moodAt = Date.now(); pg.updatedAt = Date.now(); await db.put('pages', pg); xpPage(pg, true); }
    S.weekPages[k] = pg; S.moodPick = null; S.pastList = null; S._pastLoading = false;
    render(); toast(`Humor de ${fmtDateKey(k)}: ${(moodOf(mood) || [0, mood])[1]}`);
  },
  async setMood(k) {
    if (S.viewingPast && S.page.id < todayKey()) return A.setMoodFor(S.page.id, k);
    if (S.page.id !== todayKey()) await loadPage(todayKey());
    S.page.mood = k; S.page.moodAt = Date.now(); await savePage(); S.weekPages[S.page.id] = S.page;
    S.moodJust = true; S.moodOpen = true; render(); setTimeout(() => { S.moodJust = false; }, 1200);
  },
  async moodReset() { S.page.mood = null; await savePage(); render(); },
  async updateLater() { const u = S.update; if (!u) return; S.settings.updateSnooze = { ...(S.settings.updateSnooze || {}), [u.version]: Date.now() + 3 * DAY }; await db.put('settings', S.settings); render(); toast('Aviso de novo em 3 dias. A versão também fica em Ajustes › Sobre o app.'); },
  checkUpdateNow() { return maybeCheckUpdate(true); },
  reportarIA(i) { S.reportando = i; S.reportMotivo = null; render(); },
  reportMotivo(k) { S.reportMotivo = k; render(); },
  async reportEnviar(i) {
    const m = S.chat.display[i]; if (!m || S.reportMotivo == null) return;
    try { await enviarReport(m.text, REPORT_MOTIVOS[S.reportMotivo]); m.reportado = true; S.reportando = null; render(); toast('Resposta reportada. Obrigado.'); }
    catch (e) { toast('Não consegui enviar agora. Tente de novo.'); }
  },
  async toggleUpdateCheck() { S.settings.updateCheck = S.settings.updateCheck === false; await db.put('settings', S.settings); render(); if (S.settings.updateCheck !== false) maybeCheckUpdate(); },
  async setTone(k) { S.settings.aiTone = k; await db.put('settings', S.settings); render(); toast(`Tom: ${TONES.find(x => x[0] === k)[1]}`); },
  async setWeekOpt() { S.settings.weekSummary = S.settings.weekSummary === false; await db.put('settings', S.settings); await scheduleWeekNotif(); render(); },
  async addCat() {
    const el = document.getElementById('catInput'); const name = (el && el.value || '').trim(); if (!name) return;
    if (catByName(name)) return toast('Já existe');
    const used = new Set(cats().map(c => c.color));
    S.settings.cats.push({ id: uid(), name, color: CAT_COLORS.find(c => !used.has(c)) || CAT_COLORS[cats().length % CAT_COLORS.length] });
    await db.put('settings', S.settings); render();
  },
  renameCat(i, v) { const c = cats()[i]; if (!c) return; c.name = v; persist('settings', S.settings); },
  async cycleCatColor(i) { const c = cats()[i]; if (!c) return; c.color = CAT_COLORS[(CAT_COLORS.indexOf(c.color) + 1) % CAT_COLORS.length]; await db.put('settings', S.settings); render(); },
  async removeCat(i) {
    const c = cats()[i]; if (!c) return;
    const n = S.projects.filter(t => t.cat === c.id).length;
    if (n && !confirm(`Tirar "${c.name}"? ${n} ${n === 1 ? 'tarefa fica' : 'tarefas ficam'} sem categoria.`)) return;
    S.settings.cats.splice(i, 1); await db.put('settings', S.settings);
    for (const t of S.projects.filter(t => t.cat === c.id)) { t.cat = null; await db.put('projects', t); }
    if (S.catFilter === c.id) S.catFilter = null; render();
  },
  async weekDismiss() { const d = new Date(); S.settings.weekSeen = d.getDay() === 1 ? todayKey(new Date(Date.now() - DAY)) : weekId(); await db.put('settings', S.settings); render(); },
  askWeek() { A.openAssistant(); setTimeout(() => A.send(QUICK[6]), 50); },
  toggleTop(i) {
    S.page.top3[i].d = !S.page.top3[i].d; savePage(); render();
    if (S.page.top3[i].d) habitoAuto(S.page.top3[i].t, S.page.id);
    const tops = S.page.top3.filter(t => (t.t || '').trim());
    if (S.page.top3[i].d && tops.length && tops.every(t => t.d)) { celebrate(); toast('As prioridades do dia estão feitas!'); }
  },
  toggleBody(i) { const c = S.settings.bodyChecks[i]; S.page.body[c] = !S.page.body[c]; savePage(); render(); },
  toggleBadCheck(i) { S.page.badChecks[i] = !S.page.badChecks[i]; savePage(); render(); },
  addDone() { const el = document.getElementById('doneInput'); const v = el.value.trim(); if (!v) return; S.page.done.push(v); savePage(); render(); document.getElementById('doneInput')?.focus(); habitoAuto(v, S.page.id); },
  removeDone(i) { S.page.done.splice(i, 1); savePage(); render(); },
  async loadPast() {
    const pages = await db.all('pages'), today = todayKey(), byId = {};
    for (const p of pages) byId[p.id] = p;
    // Qualquer marca conta: remédio, água, humor, hábito, rotina, foco, prioridade, anotação.
    const ids = new Set(pages.filter(pageHasContent).map(p => p.id));
    for (const hb of S.habits) for (const k of Object.keys(hb.days || {})) ids.add(k);
    for (const l of S.logs || []) if (l.at) ids.add(todayKey(new Date(l.at)));
    S.pastList = [...ids].filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k) && k <= today).sort().reverse().slice(0, 60);
    S.pastInfo = Object.fromEntries(S.pastList.map(k => [k, pastSummary(byId[k] || {}, k)]));
    S._pastLoading = false; render();
  },
  async openPage(k) { await loadPage(k); S.pastList = null; S._pastLoading = false; render(); window.scrollTo(0, 0); },
  async connectCalendar() {
    S.calPerm = await N.calendarPermission(true);
    if (S.calPerm === 'granted') { await loadEvents(); await syncDoses(); toast('Agenda conectada'); }
    else toast('Sem permissão para ler a agenda');
    render();
  },
  async refreshEvents() { await loadEvents(); render(); toast('Agenda atualizada'); },

  // 2.0: tocar no silencioso
  async setLoud(k) {
    const s = S.settings; s[k] = !s[k]; await db.put('settings', s); applyLoud(); render();
    if (k === 'loudDose') await syncDoses();
    else if (k === 'loudRem') await syncNotifications();
    else if (S.focus && S.focus.phase === 'run') await scheduleFocusAlerts();
    if (s[k]) { await refreshAlarmVol(); toast(S.alarmVol && S.alarmVol.vol === 0 ? 'Ligado, mas o volume de alarme está zerado' : 'Vai tocar mesmo no silencioso'); }
  },
  async setSleep(k, v) {
    if (!/^\d{2}:\d{2}$/.test(v || '')) return;
    S.settings[k] = v; await db.put('settings', S.settings); applyQuiet(); render(); await syncNotifications();
    const w = sleepWindow(); toast(`Horário de dormir: das ${w.from} às ${w.to}`);
  },
  async setQuietOn() { S.settings.quietOn = S.settings.quietOn === false; await db.put('settings', S.settings); applyQuiet(); render(); await syncNotifications(); },
  async aguaOutro() {
    const v = prompt('Quantos mL?', String(S.settings.aguaUltimo || waterCopo())); const ml = Math.round(Number(String(v || '').replace(',', '.')));
    if (!(ml > 0 && ml <= 3000)) return;
    const l = waterCopos(); if (!l.includes(ml)) { S.settings.aguaCopos = [...l, ml].sort((a, b) => a - b).slice(-6); }
    await A.aguaAdd(ml);
  },
  async aguaCoposSalvar(v) {
    const l = String(v || '').split(/[^0-9]+/).map(Number).filter(x => x > 0 && x <= 3000);
    S.settings.aguaCopos = l.length ? [...new Set(l)].sort((a, b) => a - b).slice(0, 6) : null; persist('settings', S.settings, true); render();
  },
  async aguaAdd(ml) {
    if (S.page.id !== todayKey()) await loadPage(todayKey());
    (S.page.aguaExtra = S.page.aguaExtra || []).push(Number(ml) || waterCopo());
    if (Number(ml) > 0) { S.settings.aguaUltimo = Number(ml); persist('settings', S.settings, true); }
    await savePage(); checkWaterGoal(S.page); render(); updatePinned();
  },
  async aguaUndo() {
    const p = S.page; if (!p.aguaExtra || !p.aguaExtra.length) return toast('Para tirar um copo dos lembretes, toque no círculo dele');
    p.aguaExtra.pop(); await savePage(); checkWaterGoal(p); render(); updatePinned();
  },
  waterEditToggle() { S.waterEdit = !S.waterEdit; render(); },
  waterEditOpen() { S.waterEdit = true; S.medEdit = false; S.tab = 'remedios'; render(); const el = document.getElementById('waterCard'); if (el) el.scrollIntoView({ block: 'start' }); },
  async setWater(k, v) {
    const n = Number(String(v).replace(',', '.'));
    S.settings[k] = n > 0 ? (k === 'pesoKg' ? Math.round(n * 10) / 10 : Math.round(n)) : null;
    await waterSaved();
  },
  async setWaterNivel(v) { S.settings.aguaNivel = v; await waterSaved(); },
  async treinoToggle() { const s = S.settings; s.treinoOn = !s.treinoOn; if (s.treinoOn && !s.treinoHora) { s.treinoHora = '18:00'; s.treinoMin = 60; } await waterSaved(); },
  async treinoDia(i) { const s = S.settings, d = new Set(s.treinoDias || []); d.has(i) ? d.delete(i) : d.add(i); s.treinoDias = [...d].sort(); await waterSaved(); },
  async setTreino(k, v) { if (k === 'treinoHora' && !/^\d{2}:\d{2}$/.test(v || '')) return; S.settings[k] = k === 'treinoMin' ? Number(v) : v; await waterSaved(); },
  async waterAutoOn(id) {
    const pl = waterPlan(); if (!pl) { S.waterEdit = true; render(); return toast('Diga seu peso primeiro'); }
    let m = id ? objFor('meds', id) : S.meds.find(x => x.kind === 'agua');
    if (!m) { m = { id: uid(), name: 'Água ao longo do dia', kind: 'agua', times: [], carry: false, order: S.meds.length }; S.meds.push(m); }
    for (const x of S.meds) if (x.kind === 'agua' && x.auto && x !== m) { x.auto = false; await db.put('meds', x); }
    m.auto = true; m.times = pl.times; await db.put('meds', m);
    if (N.isNative() && !S.notif) S.notif = await N.notificationsAllowed(true);
    render(); await syncDoses(); toast(`${pl.n} lembretes de ${pl.cup} mL`);
  },
  async toggleWaterAuto(id) {
    const m = objFor('meds', id);
    if (m.auto) { m.auto = false; await db.put('meds', m); render(); return toast('Agora os horários são seus: mude à vontade'); }
    await A.waterAutoOn(id);
  },
  alarmVolInput(n) {
    const v = S.alarmVol; if (!v || !v.max) return;
    const pct = Math.round(100 * Number(n) / v.max);
    const a = document.getElementById('volPct'), b = document.getElementById('volHint');
    if (a) a.textContent = pct + '%'; if (b) b.innerHTML = volHint(pct);
  },
  async alarmVolSet(n) {
    const v = S.alarmVol; if (!v || !v.max) return;
    n = Math.max(0, Math.min(v.max, Math.round(Number(n))));
    const r = await N.setAlarmVolume(n);
    if (N.isNative() && !r) toast('Não consegui mudar o volume');
    S.alarmVol = { ...v, ...(r || { vol: n }) }; render();
    if (S.alarmVol.vol > 0) await N.previewAlarm('alarme', 2000);
  },
  async alarmStep(d) { if (S.alarmVol) await A.alarmVolSet(S.alarmVol.vol + d); },
  async alarmPreview() {
    if (!N.isNative()) return toast('O som toca no app Android');
    if (!S.alarmVol || !S.alarmVol.vol) return toast('O volume de alarme está zerado');
    await N.previewAlarm('alarme', 4000); toast('Tocando o alarme por 4 segundos');
  },
  async raiseAlarm() {
    const v = await N.raiseAlarmVolume(0.7);
    if (v) { S.alarmVol = { ...(S.alarmVol || {}), ...v }; render(); toast('Volume de alarme ajustado'); } else toast('Não consegui mudar o volume');
  },
  async testLoud(kind) {
    if (!N.isNative()) return toast('O teste funciona no app Android');
    const ok = await N.testLoud(kind).catch(() => false);
    toast(ok ? 'Toca em 3 segundos. Pode bloquear a tela.' : 'Ative os lembretes primeiro');
  },
  // 2.0: Não perturbe no foco
  async setFocusDnd() {
    const s = S.settings;
    if (s.focusDnd) { s.focusDnd = false; await db.put('settings', s); await N.dndOff(); render(); return; }
    if (!N.isNative()) return toast('Funciona no app Android');
    if (await N.dndAccess()) { s.focusDnd = true; await db.put('settings', s); render(); await syncDnd(); return toast('O foco vai ligar o Não perturbe'); }
    S.dndPending = true;
    toast('Ative o TDAH na Vida Real na lista e volte para o app', 5000);
    await N.dndAskAccess();
  },
  // 2.0: foco acompanhado
  async focusInvite() {
    const f = S.focus; if (!f) return;
    const txt = `Bora focar junto? Vou fazer ${Math.round(f.total / 60000)} min${f.label ? ` de "${f.label}"` : ''}, até as ${hm(f.end)}. Me diz no que você vai focar, e no fim a gente conta como foi.`;
    f.buddy = true; saveFocus(); render(); scheduleFocusAlerts();
    try { const r = await N.shareText(txt, { title: 'Focar junto', dialogTitle: 'Chamar para focar junto' }); if (r === 'copied') toast('Mensagem copiada. Cole no WhatsApp.'); } catch (e) { /* cancelou */ }
  },
  async focusTell() {
    const f = S.focus; if (!f) return;
    const res = f.answered === 'sim' ? 'terminei ✅' : f.answered === 'nao' ? 'avancei, mas ainda não terminei' : 'fechei o bloco';
    const txt = `Fechei ${Math.round(f.total / 60000)} min de foco${f.label ? ` em "${f.label}"` : ''}: ${res}. E você?`;
    try { const r = await N.shareText(txt, { title: 'Como foi o foco', dialogTitle: 'Contar como foi' }); if (r === 'copied') toast('Mensagem copiada.'); } catch (e) { /* cancelou */ }
  },
  async focusVisual() { S.settings.focusVisual = discMode() ? 'anel' : 'disco'; await db.put('settings', S.settings); render(); },
  // Rotina guiada
  async rplayStart() {
    const r = A._r(); if (!r || !r.steps.length) return;
    primeAudio();
    const mins = stepMins(r);
    const run = runOf(r); run.checks = []; run.minimal = false; persist('routines', r, true);
    const list = r.steps.map((t, k) => ({ t, m: mins[k], o: k }));
    S.rplay = { rid: r.id, i: 0, phase: 'run', list, total: list[0].m * 60000, stepEnd: Date.now() + list[0].m * 60000, startedAt: Date.now(), skipped: [], doneN: 0 };
    S.rAdd = false; saveRplay(); S.prevTab = 'rotinas'; S.tab = 'rotina'; S.drawer = false;
    render(); window.scrollTo(0, 0); rpTick();
    rpSay(`${r.title}. Primeiro: ${list[0].t}. ${minTxt(list[0].m)}.`);
    await rpSchedule();
  },
  async rplayNext(done) {
    const p = S.rplay, r = p && S.routines.find(x => x.id === p.rid); if (!r || p.phase === 'done') return;
    const run = runOf(r), cur = p.list[p.i];
    if (done) { if (cur.o >= 0) run.checks[cur.o] = true; p.doneN++; } else p.skipped.push(p.i);
    persist('routines', r, true);
    if (p.i + 1 >= p.list.length) {
      p.phase = 'done'; p.doneAt = Date.now(); clearInterval(A._riv); saveRplay(); await N.cancelRoutineStep();
      rpSay('Rotina concluída. Boa!');
      await logRoutine(r, false); render(); return;
    }
    p.i++; p.total = p.list[p.i].m * 60000; p.stepEnd = Date.now() + p.total; p.rang = false; p.phase = 'run';
    S.rAdd = false; saveRplay(); render(); rpTick();
    rpSay(`${p.list[p.i].t}. ${minTxt(p.list[p.i].m)}.`);
    await rpSchedule();
  },
  rplayDone() { return A.rplayNext(true); },
  rplaySkip() { return A.rplayNext(false); },
  async rplayPlus() {
    const p = S.rplay; if (!p || p.phase === 'done') return;
    if (p.phase === 'paused') { p.left = Math.max(0, p.left) + 60000; p.total = Math.max(p.total, p.left); }
    else if (p.stepEnd < Date.now()) { p.stepEnd = Date.now() + 60000; p.total = 60000; }
    else { p.stepEnd += 60000; p.total += 60000; }
    p.rang = false; saveRplay(); render(); rpTick(); await rpSchedule();
  },
  async rplayPause() {
    const p = S.rplay; if (!p || p.phase !== 'run') return;
    p.left = p.stepEnd - Date.now(); p.phase = 'paused'; clearInterval(A._riv); saveRplay(); await N.cancelRoutineStep(); N.stopSpeak(); render();
  },
  async rplayResume() {
    const p = S.rplay; if (!p || p.phase !== 'paused') return;
    primeAudio(); p.stepEnd = Date.now() + p.left; p.phase = 'run'; saveRplay(); render(); rpTick(); await rpSchedule();
  },
  rplayAddToggle() { S.rAdd = !S.rAdd; render(); const el = document.getElementById('rAddT'); if (el) el.focus(); },
  async rplayAddStep() {
    const p = S.rplay; if (!p) return;
    const t = (document.getElementById('rAddT').value || '').trim(); if (!t) return toast('Escreva o passo');
    const m = Math.max(1, Number(document.getElementById('rAddM').value) || 2);
    p.list.splice(p.i + 1, 0, { t, m, o: -1 });
    S.rAdd = false; saveRplay(); render(); toast('Incluído só nesta vez'); await rpSchedule();
  },
  async rplayVoice() { S.settings.rVoice = !rpVoice(); await db.put('settings', S.settings); if (!rpVoice()) N.stopSpeak(); render(); },
  async rplayAuto() { S.settings.rAuto = !rpAuto(); await db.put('settings', S.settings); render(); if (S.rplay && S.rplay.phase === 'run') await rpSchedule(); },
  async rplayExit() { if (S.rplay && S.rplay.phase !== 'done' && !confirm('Sair da rotina guiada? O que você já fez fica marcado.')) return; await A.rplayClose(); },
  async rplayClose() {
    const rid = S.rplay && S.rplay.rid;
    clearInterval(A._riv); S.rplay = null; S.rAdd = false; saveRplay(); await N.cancelRoutineStep(); N.stopSpeak();
    S.tab = 'rotinas'; S.openRoutine = rid || null; S.editRoutine = false; render(); window.scrollTo(0, 0);
  },
  setStepMin(i, v) { const r = A._r(); r.stepMin = stepMins(r); r.stepMin[i] = Math.max(1, Math.min(180, Math.round(Number(v) || 1))); persist('routines', r, true); },
  // 2.0: pontos e recompensas
  async addReward() {
    const n = (document.getElementById('rwName').value || '').trim();
    const c = Math.max(1, Math.round(Number(document.getElementById('rwCost').value) || 0));
    if (!n) return toast('Escreva a recompensa');
    S.xp.rewards.push({ id: uid(), name: n, cost: c }); await db.put('misc', S.xp); render();
  },
  async removeReward(id) { S.xp.rewards = S.xp.rewards.filter(r => r.id !== id); await db.put('misc', S.xp); render(); },
  async redeem(id) {
    const r = S.xp.rewards.find(x => x.id === id); if (!r) return;
    if (xpCoins() < r.cost) return toast(`Faltam ${r.cost - xpCoins()} moedas`);
    if (!confirm(`Resgatar "${r.name}" por ${r.cost} moedas?`)) return;
    S.xp.spent.push({ name: r.name, cost: r.cost, at: Date.now() }); await db.put('misc', S.xp);
    celebrate(); render(); toast(`Aproveite: ${r.name}`);
  },
  async toggleXp() { S.settings.xpOn = !xpOn(); await db.put('settings', S.settings); render(); },
  // 2.0: busca
  openSearch() {
    S.search = { q: '', pages: null };
    A.tab('busca');
    setTimeout(() => { const el = document.getElementById('searchInput'); if (el) el.focus(); }, 60);
  },
  searchSet(v) {
    S.search.q = v;
    later('search', () => { const el = document.getElementById('sres'); if (el) el.innerHTML = v.trim() ? searchResults(v) : ''; }, 150);
  },
  async searchPage(k) { S.tab = 'hoje'; await A.openPage(k); },
  searchRoutine(id) { A.tab('rotinas'); A.openRoutine(id); },
  searchGuide() { S.guideQuery = (S.search && S.search.q || '').trim(); S.guideFilter = 'all'; S.tab = 'guia'; S.drawer = false; render(); window.scrollTo(0, 0); },
  async setLiveOpt(k) { S.settings[k] = S.settings[k] === false; await db.put('settings', S.settings); render(); syncLive(); },
  // Calendário da semana
  calMoveOpen(id) { S.calMove = id; render(); },
  async calMoveTo(k) {
    const t = S.projects.find(x => x.id === S.calMove); S.calMove = null;
    if (!t) return render();
    t.deadline = k || ''; await db.put('projects', t); await syncTaskAlarm(t); await tidyTasks(); await syncTopForTask(t);
    render(); toast(k ? `Movida para ${k === todayKey() ? 'hoje' : fmtDateKey(k)}` : 'Ficou sem data');
  },
  calAdd(k) { A.newTask(); S.newTask.day = k; render(); const el = document.getElementById('ntTitle'); if (el) el.focus(); },
  // Tutorial guiado (página no site)
  openTutorial() { A.tutorialSeen(); S.drawer = false; render(); window.open(TUTORIAL_URL, '_blank'); },
  async tutorialSeen(dismiss = false) {
    if (S.settings.tutorialSeen) return;
    S.settings.tutorialSeen = Date.now(); await db.put('settings', S.settings);
    setTimeout(render, 300);
    if (dismiss) toast('O tutorial fica no menu ☰ › Como usar');
  },
  // 2.0: assistente
  async aiNudgeLater() { S.settings.aiNudgeUntil = Date.now() + 14 * DAY; await db.put('settings', S.settings); render(); toast('Fica em Ajustes › Assistente de IA quando quiser'); },

  // Rotinas
  openRoutine(id) { S.openRoutine = id; S.editRoutine = false; render(); window.scrollTo(0, 0); },
  closeRoutine() { S.openRoutine = null; S.editRoutine = false; render(); },
  _r() { return S.routines.find(r => r.id === S.openRoutine); },
  toggleStep(i) { const r = A._r(); const run = runOf(r); run.checks[i] = !run.checks[i]; persist('routines', r, true); render(); },
  setMinimal(v) { const r = A._r(); const run = runOf(r); run.minimal = v; run.checks = []; persist('routines', r, true); render(); },
  async finishRoutine() {
    const r = A._r(); const run = runOf(r);
    await logRoutine(r, run.minimal);
    toast(run.minimal ? 'Versão mínima conta. Feito!' : 'Rotina concluída!');
    render();
  },
  editRoutine() { S.editRoutine = true; render(); },
  async doneEditing() {
    const r = A._r(); const mins = stepMins(r);
    const keep = r.steps.map((x, i) => [x.trim(), mins[i]]).filter(([x]) => x);
    r.steps = keep.map(x => x[0]); if (r.stepMin) r.stepMin = keep.map(x => x[1]);
    await db.put('routines', r); S.editRoutine = false; render();
  },
  addStep() { const r = A._r(); if (r.stepMin) r.stepMin = stepMins(r); r.steps.push(''); persist('routines', r, true); render(); },
  removeStep(i) { const r = A._r(); if (r.stepMin) r.stepMin.splice(i, 1); r.steps.splice(i, 1); persist('routines', r, true); render(); },
  async saveNotify() {
    const r = A._r(); const v = document.getElementById('notifyTime').value;
    if (!v) return;
    const sel = ROT_DIAS.find(([k]) => k === document.getElementById('notifyDay').value) || ROT_DIAS[0];
    r.notifyTime = v; r.notifyDays = sel[2]; r.notifyWeekday = sel[2] && sel[2].length === 1 ? sel[2][0] : 0; await db.put('routines', r);
    if (N.isNative()) {
      const ok = await N.notificationsAllowed(true); S.notif = ok;
      if (ok) { await N.syncRoutineReminders(S.routines); toast(rotDias(r) ? `Lembrete ${rotDiasRotulo(r)} às ${v}` : `Lembrete diário às ${v}`); } else toast('Permita as notificações para receber o lembrete');
    } else toast('Salvo. O aviso funciona no app Android.');
    render();
  },
  async clearNotify() { const r = A._r(); r.notifyTime = null; await db.put('routines', r); await N.syncRoutineReminders(S.routines); render(); },
  startTimer(min) { return A.focusStart(min); },

  // Guia
  guideSearch(v) { S.guideQuery = v; later('gsearch', () => { document.getElementById('glist').innerHTML = guideList(); }, 200); },
  guideFilter(k) { S.guideFilter = k; render(); },
  toggleFav(n) { const o = objFor('strategies', n); o.fav = !o.fav; persist('strategies', o, true); render(); },
  setStatus(n, v) { const o = objFor('strategies', n); o.status = v; persist('strategies', o, true); },

  // Ferramentas
  goTool(k) { A.tab(k); },
  toggleWeekCheck(i) { S.week.checks[i] = !S.week.checks[i]; persist('misc', S.week, true); render(); },
  toggleWeekTop(i) { S.week.top3[i].d = !S.week.top3[i].d; persist('misc', S.week, true); render(); },
  async newWeek() {
    if (!confirm('Começar uma nova semana? As 3 da semana, as marcações e as anotações voltam a ficar em branco.')) return;
    await db.put('misc', { ...S.week, id: 'week-' + Date.now(), archivedAt: Date.now() });
    S.week = { id: 'week', checks: {}, top3: [{ t: '', s: '', d: false }, { t: '', s: '', d: false }, { t: '', s: '', d: false }], notes: '' };
    await db.put('misc', S.week); render();
  },
  // Prioridades e tarefas
  newTask(cat) { S.newTask = { title: '', busy: false, plan: null, error: '', cat: cat || (S.tab === 'tarefas' && !S.openProject ? S.catFilter : null) || null }; S.drawer = false; render(); const el = document.getElementById('ntTitle'); if (el) el.focus(); },
  ntSet(v) {
    const n = S.newTask; if (!n) return; n.title = v;
    const el = document.getElementById('ntPreview'); if (!el) return;
    const pre = v.trim() ? captureChips({ ...mergeCapture(parseCapture(v), null, null), cat: null }) : '';
    el.innerHTML = pre; el.style.display = pre ? '' : 'none';
    const cb = document.getElementById('ntCats'); if (cb && n.cat === null) cb.innerHTML = ntCatPills(n);
  },
  ntCat(c) {
    const n = S.newTask; if (!n) return; const el = document.getElementById('ntTitle'); if (el) n.title = el.value;
    n.cat = ntEffCat(n) === c ? 'none' : c;
    const cb = document.getElementById('ntCats'); if (cb) cb.innerHTML = ntCatPills(n);
  },
  ntClose() { if (S.newTask && S.newTask.busy) return; S.newTask = null; render(); },
  async ntVoice() {
    try { const text = await N.listenOnce(); if (!text) return toast('Não entendi. Tente de novo.'); S.newTask.title = text; render(); await A.ntSubmit(); }
    catch (e) { const m = String(e.message || e); toast(/cancel|no match|nomatch/i.test(m) ? 'Não entendi. Tente de novo.' : m); }
  },
  async _addTask(t, open) {
    S.projects.unshift(t); await db.put('projects', t); await syncTaskAlarm(t); await tidyTasks(); S.newTask = null;
    if (open) { S.openProject = t.id; S.editWhat = null; S.tab = 'tarefas'; }
    render(); window.scrollTo(0, 0);
  },
  async ntSubmit() {
    const n = S.newTask; if (!n || n.busy) return;
    const el = document.getElementById('ntTitle'); if (el) n.title = el.value;
    const title = (n.title || '').trim(); if (!title) return toast('Escreva a tarefa');
    const local = parseCapture(title);
    if (!hasAI() || S.settings.autoSlice === false) {
      const c = withDay(mergeCapture(local, null, n.cat), n);
      const t = applyCapture(newTaskObj(c.title), c);
      return A._addTask(t, true).then(() => { if (c.date || c.time) toast(`Anotado: ${whenLabel(c.date, c.time)}`); });
    }
    n.busy = true; n.error = ''; render();
    try { n.plan = await A._plan(title, 'novo'); n.cap = withDay(mergeCapture(local, n.plan, n.cat), n); } catch (e) { n.error = 'A IA não respondeu: ' + (e.message || e); }
    n.busy = false; render();
  },
  async ntPlain() { const n = S.newTask; const title = ((n && n.title) || '').trim(); if (!title) return; const c = withDay(mergeCapture(parseCapture(title), null, n.cat), n); await A._addTask(applyCapture(newTaskObj(c.title), c), true); },
  async ntFiner() {
    const n = S.newTask; if (!n || !n.plan) return;
    n.busy = true; render();
    try { const prev = n.plan; const p2 = await A._plan(n.title.trim(), 'mais_fino', { pronto: prev.pronto_quando, passos: prev.passos }); n.plan = { ...prev, ...p2, grande: true }; }
    catch (e) { toast('Não deu para refatiar: ' + (e.message || e)); }
    n.busy = false; render();
  },
  async ntAccept(schedule) {
    const n = S.newTask; if (!n || !n.plan) return;
    const t = applyCapture(newTaskObj(n.title, n.plan), n.cap);
    t.ready = realSteps(t).length > 0 && !!(t.what || '').trim();
    const when = schedule && !t.time && n.plan.sugestao_quando ? new Date(n.plan.sugestao_quando) : null;
    let scheduled = false;
    if (when && !isNaN(when) && when > new Date()) {
      t.when = dueLabel(n.plan.sugestao_quando);
      const st = nextStep(t);
      const r = { id: uid(), title: `Passo 1: ${st ? st.t : t.title}`, at: n.plan.sugestao_quando, note: t.title, done: false };
      S.reminders.push(r); await db.put('reminders', r); await N.scheduleOnce(r.id, 'Lembrete', r.title, when); scheduled = true;
    }
    await A._addTask(t, false);
    toast(scheduled ? 'Tarefa na matriz e passo 1 agendado' : t.time ? `Tarefa na matriz, aviso ${dueLabel(localIso(taskAlarmAt(t) || new Date()))}` : t.rep ? `Tarefa na matriz, ${repLabel(t.rep)}` : 'Tarefa na matriz');
  },
  async ntEdit() { const n = S.newTask; if (!n || !n.plan) return; const t = applyCapture(newTaskObj(n.title, n.plan), n.cap); t.ready = false; await A._addTask(t, true); },
  async _plan(titulo, modo, extra = {}) { const c = buildContext(); return planTask({ provider: keyStore.provider(), apiKey: keyStore.get(), model: keyStore.model(), contextText: c.text, now: c.now, titulo, modo, cats: cats().map(x => x.name), ...extra }); },
  addProject() { A.newTask(); },
  openProject(id) { S.openProject = id; S.editWhat = null; S.newTask = null; if (S.tab !== 'tarefas') S.tab = 'tarefas'; S.drawer = false; render(); window.scrollTo(0, 0); },
  closeProject() { S.openProject = null; S.editWhat = null; render(); window.scrollTo(0, 0); },
  _p() { return S.projects.find(p => p.id === S.openProject); },
  addProjStep() { const p = A._p(); p.steps.push({ t: '', est: '', d: false }); persist('projects', p, true); render(); },
  async toggleProjStep(i) { const p = A._p(); p.steps[i].d = !p.steps[i].d; stepXp(p, i); await db.put('projects', p); await syncTopForTask(p); render(); },
  removeProjStep(i) { const p = A._p(); p.steps.splice(i, 1); persist('projects', p, true); render(); },
  async deleteProject() { if (!confirm(A._p().rep ? 'Apagar esta tarefa? A repetição para aqui.' : 'Apagar esta tarefa e os passos dela?')) return; const p = A._p(); S.projects = S.projects.filter(x => x !== p); await db.del('projects', p.id); p.done = true; await syncTaskAlarm(p); S.openProject = null; render(); },
  async setQuad(id, q) {
    const t = objFor('projects', id); if (!t) return;
    t.imp = q === 'q1' || q === 'q2'; t.urg = (q === 'q1' || q === 'q3') ? true : null;
    await db.put('projects', t); await tidyTasks(); render();
    if (quadOf(t) !== q) toast('Prazo até amanhã: ela fica como urgente. Dá para mudar em Ajustes.');
  },
  async setDeadline(id, v) { const t = objFor('projects', id); t.deadline = v || ''; await db.put('projects', t); await syncTaskAlarm(t); await tidyTasks(); S.whenOpen[id] = true; render(); },
  async setTaskTime(id, v) { const t = objFor('projects', id); t.time = v || ''; if (t.time && !/^\d{4}-\d{2}-\d{2}$/.test(t.deadline || '')) { const c = finalizeCapture({ time: t.time, rep: t.rep, date: '' }); t.deadline = c.date; } await db.put('projects', t); await syncTaskAlarm(t); await tidyTasks(); S.whenOpen[id] = true; render(); },
  async setTaskAlert(id, v) { const t = objFor('projects', id); t.alertMin = Number(v) || 0; await db.put('projects', t); await syncTaskAlarm(t); S.whenOpen[id] = true; render(); },
  setTaskPlace(id, v) { const t = objFor('projects', id); t.place = v; persist('projects', t); later('alarm:' + id, () => syncTaskAlarm(t), 800); },
  async setTaskCat(id, c) { const t = objFor('projects', id); t.cat = t.cat === c ? null : c; await db.put('projects', t); S.whenOpen[id] = true; render(); },
  async setRep(id, k) {
    const t = objFor('projects', id);
    const base = keyToDate(t.deadline) || new Date();
    t.rep = k === 'nao' ? null : k === 'dia' ? { kind: 'dia' } : k === 'semana' ? { kind: 'semana', days: [base.getDay()] } : { kind: 'mes', dom: base.getDate() };
    if (t.rep) { t.series = t.series || t.id; t.spawned = false; if (!/^\d{4}-\d{2}-\d{2}$/.test(t.deadline || '')) t.deadline = dateKey(nextOccurrence(t.rep, new Date(), true)); t.someday = false; t.soltaSince = null; }
    await db.put('projects', t); await syncTaskAlarm(t); await tidyTasks(); S.whenOpen[id] = true; render();
  },
  async toggleRepDay(id, d) {
    const t = objFor('projects', id); if (!t.rep || t.rep.kind !== 'semana') return;
    const days = t.rep.days.includes(d) ? t.rep.days.filter(x => x !== d) : [...t.rep.days, d].sort();
    if (!days.length) return toast('Deixe pelo menos um dia');
    t.rep = { kind: 'semana', days };
    const dl = keyToDate(t.deadline); if (dl && !days.includes(dl.getDay())) { t.deadline = dateKey(nextOccurrence(t.rep, new Date(), true)); }
    await db.put('projects', t); await syncTaskAlarm(t); S.whenOpen[id] = true; render();
  },
  async setRepDom(id, v) {
    const t = objFor('projects', id); const n = Math.round(Number(v)); if (!(n >= 1 && n <= 31)) return toast('Dia de 1 a 31');
    t.rep = { kind: 'mes', dom: n }; t.deadline = dateKey(nextOccurrence(t.rep, new Date(), true));
    await db.put('projects', t); await syncTaskAlarm(t); await tidyTasks(); S.whenOpen[id] = true; render();
  },
  whenToggle(id, open) { S.whenOpen[id] = open; },
  setCatFilter(c) { S.catFilter = c; render(); },
  async taskNext(id) {
    const t = objFor('projects', id);
    if (!(t.what || '').trim()) return toast('Escreva o "pronto quando" primeiro');
    if (!(t.steps || []).length) t.steps = [{ t: '', est: '', d: false }];
    t.whatDone = true; S.editWhat = null; await db.put('projects', t); render(); window.scrollTo(0, 0);
  },
  editWhat(id) { S.editWhat = id; render(); },
  async taskReady(id) {
    const t = objFor('projects', id);
    t.steps = (t.steps || []).filter(x => (x.t || '').trim());
    if (!t.steps.length) { t.steps = [{ t: '', est: '', d: false }]; return toast('Escreva pelo menos um passo'); }
    t.ready = true; await db.put('projects', t); await syncTopForTask(t); render(); window.scrollTo(0, 0);
  },
  async taskEdit(id) { const t = objFor('projects', id); t.ready = false; if (!(t.steps || []).length) t.steps = [{ t: '', est: '', d: false }]; await db.put('projects', t); render(); },
  async taskSlice(id) {
    const t = objFor('projects', id); if (!(t.title || '').trim()) return toast('Dê um nome à tarefa');
    S.taskBusy = id; render();
    try {
      const p = await A._plan(t.title, 'novo', { pronto: t.what || '' });
      applyPlan(t, { passos: p.passos, preciso_de: t.need ? '' : p.preciso_de, pronto_quando: t.what ? '' : p.pronto_quando }, false);
      if (t.imp !== true && t.imp !== false) { t.imp = !!p.importante; t.urg = p.urgente ? true : null; }
      await db.put('projects', t); await tidyTasks(); toast(`Fatiei em ${p.passos.length} passos. Revise.`);
    } catch (e) { toast('Não deu para fatiar: ' + (e.message || e)); }
    S.taskBusy = null; render();
  },
  async taskStuck(id) {
    const t = objFor('projects', id); const cur = t && nextStep(t); if (!cur) return;
    if (!hasAI()) { t.ready = false; await db.put('projects', t); S.openProject = id; S.tab = 'tarefas'; render(); return toast('Reescreva o passo em pedaços menores'); }
    S.taskBusy = id; render();
    try {
      const p = await A._plan(t.title, 'travei', { passo: cur.t, pronto: t.what || '' });
      t.steps.splice(t.steps.indexOf(cur), 1, ...p.passos.map(x => ({ t: x.texto, est: x.minutos, d: false })));
      await db.put('projects', t); await syncTopForTask(t);
      const f = S.focus;
      if (f && f.taskId === id) { const ns = nextStep(t); f.step = ns ? ns.t : ''; f.stepIdx = ns ? t.steps.indexOf(ns) : null; saveFocus(); }
      toast(`Quebrei em ${p.passos.length} pedaços menores`);
    } catch (e) { toast('Não deu: ' + (e.message || e)); }
    S.taskBusy = null; render();
  },
  taskFocus(id) { return A.focusStart(25, null, '', { taskId: id }); },
  async taskComplete(id) { const t = objFor('projects', id); const nx = await finishTask(t); render(); toast(nx ? `Tarefa concluída. ${nextLabel(nx)}` : 'Tarefa concluída'); },
  async taskSkip(id) { const t = objFor('projects', id); const nx = await finishTask(t, true); S.openProject = null; render(); toast(nx ? `Pulei esta. ${nextLabel(nx)}` : 'Pulei esta'); },
  async taskReopen(id) { const t = objFor('projects', id); t.done = false; t.doneAt = null; t.skipped = false; t.someday = false; if (!nextStep(t)) t.ready = false; await db.put('projects', t); await syncTaskAlarm(t); render(); },
  async taskSomeday(id) { const t = objFor('projects', id); t.someday = true; await db.put('projects', t); await syncTaskAlarm(t); S.openProject = null; render(); toast('Foi para Talvez um dia'); },
  async taskBack(id) { const t = objFor('projects', id); t.someday = false; t.soltaSince = null; if (quadOf(t) === 'q4') t.imp = null; await db.put('projects', t); render(); },
  async useThree() {
    const sug = suggestThree(); if (!sug.length) return;
    if (S.page.id !== todayKey()) await loadPage(todayKey());
    if (S.page.top3.some(x => (x.t || '').trim() && !x.d) && !confirm('Trocar as 3 do dia de hoje por estas?')) return;
    S.page.top3 = [0, 1, 2].map(i => { const t = sug[i]; if (!t) return { t: '', s: '', d: false }; const st = nextStep(t); return { t: t.title, s: st ? st.t : '', d: false, task: t.id }; });
    await savePage(); S.tab = 'hoje'; S.openProject = null; render(); window.scrollTo(0, 0); toast('As 3 do dia estão em Hoje');
  },
  async shareTask(id) {
    const t = objFor('projects', id); if (!t) return;
    try {
      const link = await shareLink(taskPayload(t));
      const text = taskShareText(t, link);
      const res = await N.shareText(text);
      if (res === 'copied') toast('Texto com o link copiado');
      else if (res === 'shown') prompt('Copie e mande:', text);
    } catch (e) { if (!/cancel|abort/i.test(String(e.message || e))) toast('Não deu para compartilhar: ' + (e.message || e)); }
  },
    incomingClose() { S.incoming = null; render(); },
  cucaRenomear(v) { S.settings.cucaNome = String(v || '').trim().slice(0, 20) || 'Cuca'; persist('settings', S.settings, true); render(); },
  cenarioUsar(i) { const c = CENARIOS[i]; if (!c || !cenariosMeus().includes(c[0])) return; S.settings.cucaCenario = c[0]; persist('settings', S.settings, true); render(); },
  async cenarioComprar(i) {
    const [id, nome, preco] = CENARIOS[i] || []; if (!id || cenariosMeus().includes(id)) return;
    if (xpCoins() < preco) return toast(`Faltam ${preco - xpCoins()} moedas`);
    if (!confirm(`Liberar o cenário ${nome} por ${preco} moedas?`)) return;
    S.xp.spent.push({ name: `Cenário: ${nome}`, cost: preco, at: Date.now() }); await db.put('misc', S.xp);
    S.settings.cucaCenarios = [...(S.settings.cucaCenarios || []), id]; S.settings.cucaCenario = id; persist('settings', S.settings, true);
    render(); celebrate();
  },
  respModo(k) { if (!RESP[k] || !S.resp) return; S.resp.modo = k; S.settings.respModo = k; persist('settings', S.settings, true); render(); },
  respMin(m) { if (!S.resp) return; S.resp.min = m; S.settings.respMin = m; persist('settings', S.settings, true); render(); },
  respVibrarTroca() { S.settings.respVibrar = S.settings.respVibrar === false; persist('settings', S.settings, true); render(); },
  respComecar() {
    const b = S.resp || {};
    S.resp = { fase: 'rodando', modo: b.modo || S.settings.respModo || 'acalmar', min: b.min || S.settings.respMin || 1, idx: -1, ciclos: 0, escala: 0.9, txt: '', dur: 1 };
    S.resp.fimEm = Date.now() + S.resp.min * 60000;
    if (S.tab !== 'respirar') { if (!['assistente', 'ajustes'].includes(S.tab)) S.prevTab = S.tab; S.tab = 'respirar'; }
    S.drawer = false; render(); window.scrollTo(0, 0);
    requestAnimationFrame(() => requestAnimationFrame(() => respProx()));
    clearInterval(A._riv); A._riv = setInterval(respTick, 200);
  },
  respParar() { clearInterval(A._riv); S.resp = null; A.back(); },
  focoSomEscolher(k) {
    S.settings.focoSom = k; persist('settings', S.settings, true); clearTimeout(A._somPrev);
    if (k) { tocarSom(k, focoVolAtual()); A._somPrev = setTimeout(() => { if (!focusRunning()) pararSom(); }, 5000); } else pararSom();
    render();
  },
  focoSomAgora(k) { S.settings.focoSom = k; persist('settings', S.settings, true); clearTimeout(A._somPrev); if (k) tocarSom(k, focoVolAtual()); else pararSom(); render(); },
  focoVol(v) { S.settings.focoVol = Math.max(0, Math.min(1, Number(v) / 100)); volumeSom(S.settings.focoVol); later('focoVol', () => persist('settings', S.settings, true), 500); },
  async despejoFalar() {
    S.despejo = { ...(S.despejo || {}), ouvindo: true }; render();
    try {
      const text = await N.listenOnce();
      if (text) { S.page.dump = (S.page.dump ? S.page.dump.replace(/\s+$/, '') + '\n' : '') + text; await savePage(); }
      else toast('Não entendi. Tente de novo.');
    } catch (e) { toast(e.message || String(e)); }
    S.despejo = { ...(S.despejo || {}), ouvindo: false }; render();
  },
  async despejoOrganizar() {
    const el = document.getElementById('dumpArea'), txt = String(el ? el.value : S.page.dump || '').trim();
    if (!txt) return toast('Fala ou escreve algo primeiro');
    S.page.dump = txt; await savePage();
    S.despejo = { carregando: true }; render();
    try {
      let r;
      if (hasAI()) { const c = buildContext(); r = await organizarDespejo({ provider: keyStore.provider(), apiKey: keyStore.get(), model: keyStore.model(), now: c.now, texto: txt, cats: cats().map(x => x.name) }); }
      else r = despejoLocal(txt);
      S.despejo = { lista: r.tarefas.map(t => ({ ...t, on: true })), ideias: r.ideias || [] };
    } catch (e) {
      S.despejo = { erro: e.message || String(e), lista: despejoLocal(txt).tarefas.map(t => ({ ...t, on: true })), ideias: [] };
    }
    render();
  },
  despejoMarca(i) { const t = S.despejo && S.despejo.lista && S.despejo.lista[i]; if (!t) return; t.on = !t.on; render(); },
  async despejoAdicionar() {
    const d = S.despejo; if (!d || !d.lista) return;
    const escolhidas = d.lista.filter(t => t.on);
    for (const t of escolhidas) await addTaskFromPayload({ title: t.titulo, deadline: t.data, time: t.hora, imp: t.importante ? true : null, urg: t.urgente ? true : null, steps: (t.passos || []).map(p => ({ t: p.texto, est: p.minutos })) }, '');
    for (const x of d.ideias || []) { const i = { id: uid(), t: x, when: '', at: Date.now(), done: false }; S.ideas.unshift(i); await db.put('ideas', i); }
    S.despejo = { feito: escolhidas.length, ideias: (d.ideias || []).length }; render(); window.scrollTo(0, 0); celebrate();
  },
  sqiTela(v) { S.sqiTela = v || null; render(); window.scrollTo(0, 0); },
  async sqiPermissao() { try { await sqiIO.permissao(); } catch (e) { toast('Abra Configurações › Apps › Acesso especial › Acesso a notificações.', 7000); } },
  async sqiInfoApp() { try { await sqiIO.infoApp(); } catch (e) { toast('Abra Configurações › Apps › TDAH na Vida Real.', 6000); } },
  async sqiAbrir(lista, i) { const g = sqiPegar(lista, i); if (!g) return; try { await sqiIO.abrirApp(g.pkg, g.itens[0].k); } catch (e) { toast('Não consegui abrir esse app.'); } },
  sqiArquivar(i) { const g = sqiPegar('top', i); if (!g) return; sqiArqSet(g.k, g.ultimo); render(); },
  async sqiTarefa(lista, i) {
    const g = sqiPegar(lista, i); if (!g) return;
    await addTaskFromPayload(sqiPayload(g), '');
    sqiArqSet(g.k, g.ultimo); render(); toast('Virou tarefa');
  },
  async sqiApagar() {
    if (!confirm('Apagar todas as notificações capturadas? Suas tarefas não mudam.')) return;
    try { await sqiIO.apagar(); } catch (e) { /* segue */ }
    try { localStorage.removeItem('sqi_arq'); } catch (e) { /* segue */ }
    if (S.sqi) S.sqi.itens = []; S.sqiTela = null; render(); toast('Capturas apagadas');
  },
  sqiIgnorar(i) {
    const x = (S.sqiAppList || [])[i]; if (!x) return;
    const o = { ...(S.settings.sqiIgn || {}) }; o[x[0]] = !sqiIgnorado(x[0]); S.settings.sqiIgn = o;
    persist('settings', S.settings, true); render();
  },
  async incomingAccept() {
    const inc = S.incoming; if (!inc) return;
    const t = await addTaskFromPayload(inc.task, inc.de);
    S.incoming = null; S.tab = 'tarefas'; S.openProject = t.id; S.editWhat = null; S.drawer = false;
    render(); window.scrollTo(0, 0); toast('Tarefa adicionada');
  },
    setPinOpt(k) { S.settings[k] = S.settings[k] === false; persist('settings', S.settings, true); render(); },
  setPrioOpt(k) { S.settings[k] = S.settings[k] === false; persist('settings', S.settings, true); tidyTasks().then(render); },
  async organizeDump() {
    const txt = (S.page.dump || '').trim();
    if (!txt) return toast('Descarregue algo primeiro');
    A.openAssistant();
    await A.send(`Organiza meu descarrego mental. Separe em tarefas (crie na matriz, já fatiadas se forem grandes), lembretes com data e ideias. Não mexa nas 3 do dia. Descarrego:\n${txt}`);
  },
  async addIdea() { const v = document.getElementById('ideaInput').value.trim(); if (!v) return; const i = { id: uid(), t: v, when: '', at: Date.now(), done: false }; S.ideas.unshift(i); await db.put('ideas', i); render(); document.getElementById('ideaInput')?.focus(); },
  toggleIdea(id) { const i = objFor('ideas', id); i.done = !i.done; persist('ideas', i, true); render(); },
  async removeIdea(id) { S.ideas = S.ideas.filter(i => i.id !== id); await db.del('ideas', id); render(); },
  async addHabit() {
    const el = document.getElementById('habitInput'), v = el && el.value.trim(); if (!v) return;
    const hb = habNorm({ id: uid(), t: v, goal: 7, days: {}, times: [], order: S.habits.length, createdAt: Date.now() });
    S.habits.push(hb); await db.put('habits', hb); S.habEdit = hb.id; render();
  },
  async habToggle(id, k) {
    const hb = objFor('habits', id); if (!hb || k > todayKey()) return;
    if (hb.days[k]) delete hb.days[k]; else hb.days[k] = 1;
    await db.put('habits', hb); habXp(hb, k); render(); await syncHabits();
  },
  habEdit(id) { S.habEdit = S.habEdit === id ? null : id; render(); },
  habMonthToggle(id) { S.habMonth = S.habMonth && S.habMonth.id === id ? null : { id, ym: todayKey().slice(0, 7) }; render(); },
  habMonthNav(id, d) {
    const cur = S.habMonth && S.habMonth.id === id ? S.habMonth.ym : todayKey().slice(0, 7);
    const [y, m] = cur.split('-').map(Number), ym = todayKey(new Date(y, m - 1 + d, 1)).slice(0, 7);
    if (ym > todayKey().slice(0, 7)) return;
    S.habMonth = { id, ym }; render();
  },
  async habAutoToggle(id) { const hb = objFor('habits', id); hb.autoOff = !hb.autoOff; await db.put('habits', hb); render(); },
  async habAutoTermos(id, v) {
    const hb = objFor('habits', id), l = String(v || '').split(',').map(x => norm(x).trim()).filter(x => x.length >= 2);
    hb.auto = l.length ? [...new Set(l)] : null; await db.put('habits', hb); render();
  },
  async habSugCriar(i) {
    const sg = (S.habSug || [])[i]; if (!sg) return;
    const nome = sg.t.charAt(0).toUpperCase() + sg.t.slice(1);
    const hb = habNorm({ id: uid(), t: nome, goal: sg.n >= 6 ? 7 : sg.n, days: Object.fromEntries(sg.dias.map(k => [k, 1])), times: [], order: S.habits.length, createdAt: Date.now() });
    S.habits.push(hb); await db.put('habits', hb);
    S.habSug.splice(i, 1); render(); toast(`Hábito criado: ${nome}`); await syncHabits();
  },
  habSugNao(i) {
    const sg = (S.habSug || [])[i]; if (!sg) return;
    S.settings.habSugNao = { ...(S.settings.habSugNao || {}), [sg.k]: Date.now() + 30 * DAY }; persist('settings', S.settings, true);
    S.habSug.splice(i, 1); render();
  },
  async habGoal(id, g) { const hb = objFor('habits', id); hb.goal = g; await db.put('habits', hb); render(); await syncHabits(); },
  async habTimeAdd(id) {
    const el = document.getElementById('ht-' + id), v = el && el.value;
    if (!v || !/^\d{2}:\d{2}$/.test(v)) return toast('Escolha um horário');
    const hb = objFor('habits', id); hb.times = [...new Set([...(hb.times || []), v])].sort();
    await db.put('habits', hb);
    if (N.isNative() && !S.notif) S.notif = await N.notificationsAllowed(true);
    render(); await syncHabits(); toast(`Aviso às ${v}`);
  },
  async habTimeDel(id, i) { const hb = objFor('habits', id); hb.times.splice(i, 1); await db.put('habits', hb); render(); await syncHabits(); },
  async removeHabit(id) { if (!confirm('Apagar este hábito e o histórico dele?')) return; S.habits = S.habits.filter(x => x.id !== id); S.habEdit = null; await db.del('habits', id); render(); await syncHabits(); },
  async addReminder() {
    const title = document.getElementById('remTitle').value.trim(); if (!title) return;
    const at = document.getElementById('remAt').value; const note = document.getElementById('remNote').value.trim();
    const r = { id: uid(), title, at, note, done: false };
    S.reminders.push(r); await db.put('reminders', r);
    if (at && N.isNative()) { const ok = await N.notificationsAllowed(true); S.notif = ok; if (ok) await N.scheduleOnce(r.id, 'Lembrete', title, new Date(at)); }
    toast('Lembrete adicionado'); render();
  },
  async toggleReminder(id) { const r = objFor('reminders', id); r.done = !r.done; await db.put('reminders', r); if (r.done) habitoAuto(r.title); if (r.done) await N.cancelOnce(id); render(); },
  async removeReminder(id) { S.reminders = S.reminders.filter(x => x.id !== id); await db.del('reminders', id); await N.cancelOnce(id); render(); },

  // Backup no Google Drive
  async connectDrive() {
    try {
      S.driveBusy = true; render();
      const res = await N.drive.create('TDAH-Vida-Real-backup.json', JSON.stringify(await backupPayload()));
      Object.assign(S.settings, { driveUri: res.uri, driveName: res.name, lastDriveBackup: Date.now(), lastBackup: Date.now(), driveError: null });
      await db.put('settings', S.settings);
      toast(`Drive conectado: ${res.name}`);
    } catch (e) { const m = String(e.message || e); if (!/cancel/i.test(m)) toast(m); }
    S.driveBusy = false; render();
  },
  async backupNow() { S.driveBusy = true; render(); S.driveBusy = false; await driveBackup(false); render(); },
  async disconnectDrive() {
    if (!confirm('Desconectar o arquivo do Google Drive? O backup que já está lá continua lá.')) return;
    DRIVE_KEYS.forEach(k => delete S.settings[k]); await db.put('settings', S.settings); render();
  },
  async restoreDrive() {
    try {
      const res = await N.drive.open();
      let data;
      try { data = JSON.parse(res.data); } catch (e) { throw new Error('Esse arquivo não é um backup do app.'); }
      if (!data || data.app !== 'tdah-vida-real') throw new Error('Esse arquivo não é um backup do app.');
      const when = data.exportedAt ? new Date(data.exportedAt).toLocaleString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'data desconhecida';
      if (!confirm(`Restaurar o backup de ${when}? Os dados deste celular serão substituídos pelos do backup.`)) return;
      const n = await importAll(data, 'replace');
      await loadAll();
      if (res.writable) Object.assign(S.settings, { driveUri: res.uri, driveName: res.name, lastDriveBackup: Date.now(), lastBackup: Date.now(), driveError: null });
      S.settings.onboarded = true;
      await db.put('settings', S.settings);
      await syncNotifications();
      if (S.onb) S.onb = newOnb('ia');
      toast(`Backup restaurado: ${n} registros${res.writable ? '. Drive conectado.' : ''}`);
      render();
    } catch (e) { const m = String(e.message || e); if (!/cancel/i.test(m)) toast(m); }
  },

  // Voz
  async voiceSend() {
    try {
      const text = await N.listenOnce();
      if (!text) return toast('Não entendi. Tente de novo.');
      await A.send(text);
    } catch (e) { const m = String(e.message || e); toast(/cancel|no match|nomatch/i.test(m) ? 'Não entendi. Tente de novo.' : m); }
  },
  async voiceDump() {
    try {
      const text = await N.listenOnce(); if (!text) return toast('Não entendi. Tente de novo.');
      if (S.page.id !== todayKey() && !S.viewingPast) await loadPage(todayKey());
      S.page.dump = (S.page.dump ? S.page.dump.replace(/\s+$/, '') + '\n' : '') + text;
      await savePage(); render(); toast('Anotado no descarrego');
    } catch (e) { toast(e.message || String(e)); }
  },

  // Agenda da casa
  async loadCalendars() {
    const perm = await N.requestCalendarWrite();
    if (perm !== 'granted') return toast('Permita o acesso à agenda para escolher');
    S.calPerm = 'granted';
    try { S.calendars = await N.listWritableCalendars(); } catch (e) { toast('Erro: ' + (e.message || e)); S.calendars = []; }
    render();
  },
  async setHouse(id) {
    const c = (S.calendars || []).find(x => x.id === id); if (!c) return;
    S.settings.houseCalendarId = c.id; S.settings.houseCalendarTitle = c.title; await db.put('settings', S.settings);
    await loadEvents(); toast(`Agenda da casa: ${c.title}`); render();
  },
  openHouseForm() { S.houseForm = true; render(); const t = document.getElementById('hTitle'); if (t) t.focus(); },
  closeHouseForm() { S.houseForm = false; render(); },
  async saveHouseEvent() {
    const title = document.getElementById('hTitle').value.trim(); if (!title) return toast('Escreva o compromisso');
    const start = new Date(document.getElementById('hStart').value);
    const durMin = Number(document.getElementById('hDur').value), location = document.getElementById('hLoc').value.trim();
    try {
      if ((await N.requestCalendarWrite()) !== 'granted') return toast('Permita editar a agenda');
      const msg = await createHouseEvent({ title, start, durMin, location });
      S.houseForm = false; toast(msg.replace('Compromisso criado na agenda da casa: ', 'Salvo: ')); render();
    } catch (e) { toast('Não deu para salvar: ' + (e.message || e)); }
  },

  // Configuração guiada
  startOnboarding() { S.onb = newOnb('voce'); render(); window.scrollTo(0, 0); },
  onbSet(k, v, rerender) { S.onb.d[k] = v; if (rerender) render(); },
  onbArea(k) { const a = S.onb.d.areas; const i = a.indexOf(k); if (i >= 0) a.splice(i, 1); else if (a.length < 3) a.push(k); else toast('Escolha no máximo 3'); render(); },
  onbAddMed() {
    const name = document.getElementById('onbMedName').value.trim(), t = document.getElementById('onbMedTime').value;
    if (!name || !t) return toast('Preencha o nome e o horário');
    const ex = S.onb.d.meds.find(m => m.name.toLowerCase() === name.toLowerCase());
    if (ex) { if (!ex.times.includes(t)) ex.times.push(t); ex.times.sort(); } else S.onb.d.meds.push({ name, times: [t] });
    render(); const el = document.getElementById('onbMedName'); if (el) el.value = name;
  },
  onbRemoveMed(k) { S.onb.d.meds.splice(k, 1); render(); },
  async onbNext() {
    const o = S.onb; const i = ONB_STEPS.indexOf(o.step);
    if (o.step === 'voce' && !o.d.name.trim()) return toast('Escreva como quer ser chamado');
    if (o.step === 'sobre') { await applyOnb(); toast('Salvo'); }
    o.step = ONB_STEPS[Math.min(i + 1, ONB_STEPS.length - 1)];
    if (o.step === 'permissoes' && N.isNative()) { S.notif = await N.notificationsAllowed(false); S.exact = await N.exactAlarmStatus(); }
    render(); window.scrollTo(0, 0);
  },
  onbBack() { const o = S.onb; const i = ONB_STEPS.indexOf(o.step); o.step = ONB_STEPS[Math.max(1, i - 1)]; render(); window.scrollTo(0, 0); },
  async onbFinish() {
    S.settings.onboarded = true; await db.put('settings', S.settings);
    S.onb = null; S.tab = 'hoje';
    await syncNotifications(); render(); window.scrollTo(0, 0);
  },

  // Remédios e água
  async toggleDose(key) { const has = !!(S.page.doses && S.page.doses[key]); await markDose(key, S.page.id, !has); render(); },
  async addMed() {
    const v = document.getElementById('medInput').value.trim(); if (!v) return;
    const m = { id: uid(), name: v, kind: /^\s*[áa]gua/i.test(v) || S.tab === 'agua' ? 'agua' : 'remedio', times: [], carry: true, order: S.meds.length };
    const pl = m.kind === 'agua' && !waterAuto() && waterPlan();
    if (pl) { m.auto = true; m.times = pl.times; }
    S.meds.push(m); S.medEdit = true; await db.put('meds', m); render();
    if (pl) { await syncDoses(); toast(`${pl.n} lembretes de ${pl.cup} mL`); }
    const t = document.getElementById('t-' + m.id); if (t) t.focus();
  },
  async removeMed(id) { if (!confirm('Remover este item e os avisos dele?')) return; S.meds = S.meds.filter(m => m.id !== id); await db.del('meds', id); await syncDoses(); render(); },
  async setMedKind(id, k) { const m = objFor('meds', id); m.kind = k; await db.put('meds', m); await syncDoses(); render(); },
  async toggleCarry(id) { const m = objFor('meds', id); m.carry = m.carry === false; await db.put('meds', m); await syncDoses(); render(); },
  async addTime(id) {
    const el = document.getElementById('t-' + id); const v = el && el.value;
    if (!v || !/^\d{2}:\d{2}$/.test(v)) return toast('Escolha um horário');
    const m = objFor('meds', id); m.times = [...new Set([...(m.times || []), v])].sort();
    await db.put('meds', m);
    if (N.isNative() && !S.notif) { S.notif = await N.notificationsAllowed(true); }
    await syncDoses(); toast(`Aviso diário às ${v}`); render();
  },
  async removeTime(id, i) { const m = objFor('meds', id); m.times.splice(i, 1); await db.put('meds', m); await syncDoses(); render(); },
  async bodyToMed(i) {
    const name = S.settings.bodyChecks[i]; if (!name) return;
    const m = { id: uid(), name, kind: /^\s*[áa]gua/i.test(name) ? 'agua' : 'remedio', times: [], carry: true, order: S.meds.length };
    S.meds.push(m); await db.put('meds', m);
    S.settings.bodyChecks.splice(i, 1); await db.put('settings', S.settings);
    toast('Agora adicione os horários'); render();
  },
  async setDoseSetting(k, v) { S.settings[k] = Number(v); await db.put('settings', S.settings); await syncDoses(); toast('Salvo'); },
  async openExact() { S.exact = await N.openExactAlarmSettings(); setTimeout(async () => { S.exact = await N.exactAlarmStatus(); await syncDoses(); render(); }, 1500); },

  // Assistente
  saveKey() {
    const v = document.getElementById('apiKey').value.trim();
    const P = PROVIDERS[keyStore.provider()];
    if (v.length < 20 || (P.keyPrefix && !v.startsWith(P.keyPrefix))) return toast('Essa chave não parece válida. Confira e cole de novo.');
    keyStore.set(v); toast('Chave salva'); render();
  },
  removeKey() { if (!confirm('Remover a chave da API deste celular?')) return; keyStore.set(''); render(); },
  setProvider(p) { keyStore.setProvider(p); render(); },
  setModel(v) { keyStore.setModel(v); toast('Modelo alterado'); },
  async loadModels() {
    try { const list = await listGeminiModels(keyStore.get()); keyStore.setExtraModels(list); toast(`${list.length} modelos disponíveis`); render(); }
    catch (e) { toast('Não consegui listar: ' + (e.message || e)); }
  },
  toggleShareBody() { S.settings.shareBody = !S.settings.shareBody; persist('settings', S.settings, true); render(); },
  // Compras
  async compraAdd() {
    const el = document.getElementById('compraInput'), v = el && el.value.trim(); if (!v) return;
    const novos = addCompras(v.split(/[,;\n]+/)); el.value = '';
    await db.put('misc', S.compras); render();
    const i = document.getElementById('compraInput'); if (i) i.focus();
    if (!novos.length) toast('Já estava na lista');
  },
  async compraToggle(id) { const it = S.compras.items.find(x => x.id === id); if (!it) return; it.done = !it.done; it.doneAt = it.done ? Date.now() : null; await db.put('misc', S.compras); render(); },
  async compraDel(id) { S.compras.items = S.compras.items.filter(x => x.id !== id); await db.put('misc', S.compras); render(); },
  async compraLimpar() { S.compras.items = S.compras.items.filter(x => !x.done); await db.put('misc', S.compras); render(); toast('Comprados tirados da lista'); },
  async compraShare() {
    if (!comprasAbertas().length) return;
    try { const r = await N.shareText(comprasTexto(), { title: 'Lista de compras', dialogTitle: 'Mandar a lista para' }); if (r === 'copied') toast('Lista copiada'); }
    catch (e) { if (e.message !== 'cancel') toast('Não consegui compartilhar'); }
  },
  // Foto para a IA
  fotoComida() {
    if (!hasAI()) { S.tab = 'ajustes'; render(); return toast('Para ler a foto, ligue o assistente de IA'); }
    A.pickPhoto('comida');
  },
  pickPhoto(mode) {
    S.photoMode = mode;
    let fi = document.getElementById('photoInput');
    if (!fi) {
      fi = document.createElement('input'); fi.type = 'file'; fi.accept = 'image/*'; fi.id = 'photoInput'; fi.style.display = 'none';
      fi.addEventListener('change', e => A.onPhoto(e.target.files && e.target.files[0]));
      document.body.appendChild(fi);
    }
    if (mode === 'comida') fi.setAttribute('capture', 'environment'); else fi.removeAttribute('capture');
    fi.value = ''; fi.click();
  },
  async onPhoto(file) {
    if (!file) return;
    try { S.chatImg = await shrinkImage(file); } catch (e) { return toast(e.message || 'Não consegui abrir a foto'); }
    S.tab = 'assistente'; S.drawer = false;
    if (S.photoMode === 'comida') return A.send('O que eu como? (foto da geladeira)', { ai: FOTO_COMIDA });
    render();
  },
  chatImgClear() { S.chatImg = null; render(); },
  // Recebido de outro app
  sharedClose() { S.shared = null; render(); },
  // WhatsApp não compartilha texto com outros apps: a pessoa copia a mensagem e cola aqui.
  async pasteShared(dest) {
    const txt = (await N.readClipboard() || '').trim();
    if (!txt) return toast('Nada copiado. No WhatsApp: segure a mensagem › Copiar, e volte aqui.', 4500);
    S.newTask = null; S.drawer = false;
    S.shared = { text: txt, image: null };
    if (dest === 'compras') return A.sharedTo('compras');
    render();
  },
  async sharedTo(kind) {
    const sh = S.shared; if (!sh) return; S.shared = null;
    const txt = sh.text || '', lines = txt.split(/\n+/).map(x => x.trim()).filter(Boolean);
    if (kind === 'compras') {
      const novos = addCompras(lines.length > 1 ? lines : txt.split(/[,;]+/));
      await db.put('misc', S.compras); S.tab = 'compras'; render();
      return toast(novos.length ? `${novos.length} ${novos.length === 1 ? 'item' : 'itens'} na lista de compras` : 'Já estava na lista');
    }
    if (kind === 'ideia') {
      const i = { id: uid(), t: txt.slice(0, 500), when: '', done: false };
      S.ideas.unshift(i); await db.put('ideas', i); S.tab = 'ideias'; render(); return toast('Guardado em Ideias');
    }
    A.newTask(); S.newTask.title = (lines[0] || txt).slice(0, 200); render();
  },
  sharedAI() {
    const sh = S.shared; if (!sh) return; S.shared = null; S.tab = 'assistente';
    A.send(`Recebido: «${sh.text.length > 160 ? sh.text.slice(0, 160) + '…' : sh.text}»`, { ai: `Recebi esta mensagem compartilhada de outro app (provavelmente o WhatsApp):\n«${sh.text}»\nTransforme no que fizer sentido usando as ferramentas: tarefa (com prazo se tiver data), lembrete com data e hora, itens na lista de compras ou compromisso na agenda da casa. Se não ficar claro o que fazer, pergunte em uma linha.` });
  },
  sharedFoto(mode) {
    const sh = S.shared; if (!sh || !sh.image) return; S.shared = null;
    S.chatImg = sh.image; S.tab = 'assistente';
    if (mode === 'comida') return A.send('O que eu como? (foto recebida)', { ai: FOTO_COMIDA });
    render(); setTimeout(() => { const el = document.getElementById('chatInput'); if (el) el.focus(); }, 60);
  },
  // Resumo da manhã
  async morningDismiss() { S.settings.morningSeen = todayKey(); await db.put('settings', S.settings); render(); },
  async morningAI() { S.settings.morningSeen = todayKey(); await db.put('settings', S.settings); S.tab = 'assistente'; A.send(QUICK[0]); },
  async setMorningOn() { S.settings.morningOn = S.settings.morningOn === false; await db.put('settings', S.settings); render(); await scheduleMorning(); },
  async setMorningAt(v) { if (!/^\d{2}:\d{2}$/.test(v || '')) return; S.settings.morningAt = v; await db.put('settings', S.settings); render(); await scheduleMorning(); toast(`Resumo da manhã às ${v}`); },
  async newChat() { S.chat = { id: 'chat', display: [] }; await db.put('misc', S.chat); render(); },
  retrySend() {
    const d = S.chat.display, m = d[d.length - 1];
    if (!m || !m.err || S.sending) return;
    d.pop();
    if (d.length && d[d.length - 1].role === 'user' && d[d.length - 1].text === m.retry) d.pop();
    A.send(m.retry);
  },
  async send(preset, opts = {}) {
    if (S.sending) return;
    const el = document.getElementById('chatInput');
    const img = S.chatImg;
    const text = (preset || (el && el.value) || '').trim() || (img ? 'O que você vê nesta foto?' : '');
    if (!text) return;
    const msg = { role: 'user', text, ...(opts.ai ? { ai: opts.ai } : {}), ...(img ? { img: img.thumb } : {}) };
    S.chat.display.push(msg); S.chatImg = null;
    S.sending = true; render(); window.scrollTo(0, document.body.scrollHeight);
    try {
      // Mensagens de erro não vão para a IA; mensagens seguidas da mesma pessoa viram uma só.
      const hist = [];
      for (const m of S.chat.display.slice(-20)) {
        if (m.err) continue;
        const last = hist[hist.length - 1], body = m.ai || m.text || '…';
        if (last && last.role === m.role) last.content += '\n\n' + body;
        else hist.push({ role: m.role, content: body });
        if (m === msg && img) hist[hist.length - 1].image = { mime: img.mime, data: img.data }; // só a foto desta mensagem vai junto
      }
      while (hist.length && hist[0].role !== 'user') hist.shift();
      const { text: reply, actions } = await runAgent({ provider: keyStore.provider(), apiKey: keyStore.get(), model: keyStore.model(), system: buildSystem(buildContext()), history: hist, execTool });
      S.chat.display.push({ role: 'assistant', text: reply || (actions.length ? 'Feito.' : '…'), actions });
    } catch (e) {
      S.chat.display.push({ role: 'assistant', text: 'Não consegui responder agora: ' + (e.message || e), err: true, retry: text });
    }
    S.chat.display = S.chat.display.slice(-60);
    await db.put('misc', S.chat);
    S.sending = false; render(); window.scrollTo(0, document.body.scrollHeight);
  },

  // Ajustes
  editBody(i, v) {
    const old = S.settings.bodyChecks[i]; S.settings.bodyChecks[i] = v;
    if (S.page.body[old] !== undefined) { S.page.body[v] = S.page.body[old]; delete S.page.body[old]; savePage(); }
    persist('settings', S.settings);
  },
  addBody() { S.settings.bodyChecks.push('Novo item'); persist('settings', S.settings, true); render(); },
  removeBody(i) { S.settings.bodyChecks.splice(i, 1); persist('settings', S.settings, true); render(); },
  async enableNotif() { const ok = await N.notificationsAllowed(true); S.notif = ok; if (ok) { await syncNotifications(); toast('Lembretes ativados'); } else toast('Permissão negada. Ative nas configurações do Android.'); render(); },
  async exportData() {
    try {
      const data = await backupPayload();
      const res = await N.saveAndShareJson(`tdah-backup-${todayKey()}.json`, data);
      S.settings.lastBackup = Date.now(); await db.put('settings', S.settings);
      toast(res === 'shared' ? 'Escolha onde salvar o backup' : 'Backup baixado');
      render();
    } catch (e) { if (!/cancel/i.test(String(e.message || e))) toast('Erro ao exportar: ' + (e.message || e)); }
  },
  setImportMode(m) { S.importMode = m; render(); },
  pickImport(mode) { if (mode) S.importMode = mode; const fi = document.getElementById('fileInput'); fi.value = ''; fi.click(); },
  async doImport(file) {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (S.importMode === 'replace' && !confirm('Substituir tudo? Os dados atuais das coleções do arquivo serão apagados.')) return;
      const keep = Object.fromEntries(DRIVE_KEYS.map(k => [k, S.settings[k]]));
      const n = await importAll(data, S.importMode);
      await loadAll();
      Object.assign(S.settings, keep); await db.put('settings', S.settings);
      await syncNotifications();
      if (S.onb) S.onb = newOnb('ia');
      toast(`Importado: ${n} registros`); render();
    } catch (e) { toast('Não deu para importar: ' + (e.message || e)); }
  },
  async wipe() {
    if (!confirm('Apagar TODOS os dados deste app? Faça um backup antes.')) return;
    if (!confirm('Tem certeza? Isso não pode ser desfeito.')) return;
    await wipeAll(); await loadAll(); await syncNotifications(); toast('Dados apagados'); S.tab = 'hoje'; render();
  },
};
window.A = A;
window.__tdah = { setVer: v => { S.currentVer = v; S.update = cachedUpdate(); }, checkUpdate: maybeCheckUpdate, S, xpTotal, xpLevel, xpStreak, xpCoins, stepMins, discPath, calItems, ageBonus, perfectDay, waterGoal, waterToday, sleepWindow, waterPlan, trainingFor, habStreak, habWeekCount, habNorm, syncHabits, habitPlan, pageHasContent, pastSummary, dayDigest, addCompras, comprasTexto, widgetState, runWidgetAction, dosePlan, doseNotifList: N.doseNotifList, setLoud: N.setLoud, carryPlan, dosesForDay, pinnedPlan, updatePinned, pinIO, sqiIO, sqiBalde, sqiMontar, sqiExpira, sqiLoad, sqiPayload, xpStreak, habStreak, despejoLocal, cucaFase, CENARIOS, somAtual, habTermos, habBate, habitoAuto, habSugCalc, rotDias, waterCopos, handleIncomingData, handleIncomingUri, taskPayload, taskShareText, shareLink }; // para testes

// ---------------- Início ----------------
async function start() {
  document.getElementById('fileInput').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (f) A.doImport(f); });
  await loadAll();
  applyLoud();
  await applyWaterPlan();
  loadFocus(); loadRplay();
  if (S.focus && S.focus.phase === 'done') countFocus(S.focus);
  xpPage(S.page, true);
  if (!S.settings.onboarded && !S.settings.name) S.onb = newOnb();
  if (S.focus && !S.onb) S.tab = 'foco';
  else if (S.rplay && !S.onb) S.tab = 'rotina';
  render();
  focusTick(); rpTick(); later('live', syncLive, 300);
  if (window.matchMedia) { const mq = window.matchMedia('(prefers-color-scheme: dark)'); const onChange = () => { if ((S.settings.theme || 'auto') === 'auto') applyTheme(); }; if (mq.addEventListener) mq.addEventListener('change', onChange); }
  if (N.isNative()) {
    N.onOpenUrl(handleIncomingUri);
    N.onCaptura(() => { if (S.tab === 'importa') later('sqi', sqiLoad, 700); });
    N.launchUrl().then(handleIncomingUri);
    await N.initFocusChannels();
    const info = await N.appInfo();
    if (info) { S.appVersion = `${info.version} (build ${info.build})`; S.currentVer = info.version; }
    S.daPlay = (await N.origemInstalacao()) === 'com.android.vending';
    maybeAutoBackup(24 * 3600000);
    await N.initDoseNotifications(onDoseAction);
    S.exact = await N.exactAlarmStatus();
    S.calPerm = await N.calendarPermission(false);
    if (S.calPerm === 'granted') await loadEvents();
    await syncNotifications();
    render();
    checkShared();
    checkWidgetAction();
    maybeCheckUpdate();
  }
  // Botão voltar: fecha telas internas antes de sair
  N.onBackButton(() => {
    if (S.onb) { if (ONB_STEPS.indexOf(S.onb.step) > 1) A.onbBack(); else N.minimizeApp(); }
    else if (S.drawer) A.menu(false);
    else if (S.parkOpen) { S.parkOpen = false; render(); }
    else if (S.tab === 'rotina') A.rplayExit();
    else if (S.calMove) A.calMoveOpen(null);
    else if (['assistente', 'foco', 'ajustes', 'pontos', 'busca', 'calendario'].includes(S.tab)) A.back();
    else if (S.editRoutine) { S.editRoutine = false; render(); }
    else if (S.openRoutine) A.closeRoutine();
    else if (S.openProject) A.closeProject();
    else if (S.viewingPast) A.openPage(todayKey());
    else if (S.tab !== 'hoje') A.tab('hoje');
    else N.minimizeApp();
  });
  // Ao voltar para o app: troca de dia e agenda atualizada
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') { maybeAutoBackup(); updatePinned(); syncWidgets(); return; }
    N.stopAlarm(); // abriu o app: o alarme já cumpriu o papel
    checkShared();
    checkWidgetAction();
    if (!S.viewingPast && S.page.id !== todayKey()) await loadPage(todayKey());
    S.pastList = null; S._pastLoading = false; // a lista de páginas anteriores se refaz
    if (S.calPerm === 'granted') await loadEvents();
    if (N.isNative()) { S.exact = await N.exactAlarmStatus(); later('dosesync', syncDoses, 500); later('habsync', syncHabits, 900); later('manha', scheduleMorning, 1400); later('update', maybeCheckUpdate, 3000); }
    if (S.focus && S.focus.phase === 'run') focusTick();
    if (S.rplay && S.rplay.phase === 'run') rpTick();
    if (S.tab === 'ajustes') refreshAlarmVol();
    if (S.tab === 'importa') sqiLoad();
    if (S.dndPending) {
      S.dndPending = false;
      if (await N.dndAccess()) { S.settings.focusDnd = true; await db.put('settings', S.settings); toast('Pronto: o foco vai ligar o Não perturbe'); syncDnd(); }
      else toast('Sem acesso ao Não perturbe. Dá para tentar de novo em Ajustes.');
    }
    const active = document.activeElement;
    if (!active || !['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)) render();
  });
}

start().catch(e => {
  document.getElementById('app').innerHTML = `<main><div class="card"><h2>Algo deu errado ao abrir</h2><p>${h(e.message || e)}</p></div></main>`;
});
