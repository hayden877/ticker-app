import { TickerApi, ApiError, API_VERSION } from './api.js';
import { voiceSupport, dictate, speak, stopSpeaking, briefingScript } from './voice.js';
import { createBalance } from './balance.js';

const $ = s => document.querySelector(s);
const el = (tag, text = '', cls = '') => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
const tz = 'Africa/Johannesburg';
const fmtDate = iso => new Intl.DateTimeFormat('en-ZA', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso));
const fmtTime = iso => new Intl.DateTimeFormat('en-ZA', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
const localDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);

const SETTINGS_KEY = 'ticker.settings.v1';
function loadSettings() { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch { return {}; } }
function saveSettings(s) { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); return true; } catch { return false; } }

// When n8n serves the app itself (…/webhook/ticker/app), the API is on the same address,
// so the owner only has to paste the device key.
// The GitHub Pages copy knows its Ticker address too.
const TICKER_BASE = 'https://tavo-dev.app.n8n.cloud/webhook';
const servedBase = /\/webhook\/ticker\//.test(location.pathname) ? location.origin + '/webhook'
  : location.hostname.endsWith('.github.io') ? TICKER_BASE : '';
let settings = loadSettings();
if (servedBase && settings.mode !== 'live') settings = { mode: 'setup', baseUrl: servedBase };
let api = makeApi(settings);
let todayData = null;

function makeApi(s) {
  return s.mode === 'live' ? new TickerApi({ mode: 'live', baseUrl: s.baseUrl, deviceToken: s.deviceToken }) : new TickerApi({ mode: 'sample' });
}

function say(text, isError = false) { const m = $('#message'); m.textContent = text; m.classList.toggle('error', isError); }
function fail(err) {
  say(err instanceof ApiError ? err.message : 'Something went wrong. Nothing was changed.', true);
  if (err?.kind === 'auth') show('settings');
}

function show(name, focus = true) {
  document.querySelectorAll('.page').forEach(p => { p.hidden = p.id !== name; });
  document.querySelectorAll('[data-page]').forEach(t => t.dataset.page === name ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current'));
  say('');
  if (focus) $(`#${name} h1`)?.focus();
  if (name === 'approvals') loadApprovals();
  if (name === 'enquiries') loadEnquiries();
  if (name === 'drafts') loadDrafts();
  if (name === 'settings') renderBalance();
}

function renderMode() {
  const live = api.isLive;
  $('#mode-badge').textContent = live ? 'Connected · test data' : settings.mode === 'setup' ? 'Not connected' : 'Sample data';
  $('#mode-badge').classList.toggle('live', live);
  $('#api-version').textContent = API_VERSION;
  $('#voice-support').textContent = `voice dictation ${voiceSupport.dictation ? 'available' : 'not available in this browser'}, read-aloud ${voiceSupport.speech ? 'available' : 'not available'}`;
}

async function loadToday() {
  try {
    const t = todayData = await api.today();
    $('#today-date').textContent = fmtDate(t.date + 'T12:00:00+02:00');
    $('#today-greeting').textContent = t.greeting;
    $('#priorities').replaceChildren(...t.priorities.map(p => {
      const li = el('li'); li.append(el('h2', p.title), el('p', p.detail), el('span', `Source: ${p.source}`, 'source')); return li;
    }));
    $('#numbers').replaceChildren(...(t.numbers || []).map(n => {
      const d = el('div', '', 'number'); d.append(el('strong', n.value), el('span', `${n.label} · ${n.note}`)); return d;
    }));
    $('#gaps').hidden = !t.gaps?.length;
    $('#gap-list').replaceChildren(...(t.gaps || []).map(g => el('li', g)));
    $('#today-source').textContent = `Prepared ${fmtTime(t.generated_at)} for ${t.business?.name ?? 'your business'}.`;
    $('#read-aloud').hidden = !voiceSupport.speech;
  } catch (e) { fail(e); }
  refreshApprovalCount();
  loadPulse();
  loadAlerts();
}

const money = n => (n < 0 ? '-R' : 'R') + Math.abs(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const STATUS_WORD = { healthy: 'Healthy', watch: 'Watch', critical: 'Act now', unknown: 'Check data', check: 'Check data' };

async function loadPulse() {
  try {
    const { pulse, forecast } = await api.pulse();
    $('#pulse').hidden = false;
    const o = $('#pulse-overall'); o.textContent = STATUS_WORD[pulse.overall] || pulse.overall; o.dataset.status = pulse.overall;
    $('#pulse-headline').textContent = pulse.headline;
    $('#pulse-list').replaceChildren(...pulse.metrics.map(m => {
      const li = el('li'); li.dataset.status = m.status;
      const top = el('div', '', 'row'); top.append(el('strong', `${m.label} · ${m.value}`), el('span', STATUS_WORD[m.status] || m.status, 'pill'));
      li.append(top, el('p', m.detail));
      for (const n of m.notes || []) li.append(el('p', n, 'fineprint'));
      li.append(el('span', `Source: ${m.source}${m.as_of ? ` · as of ${m.as_of}` : ''}`, 'source'));
      return li;
    }));
    const f = forecast;
    if (f && f.opening != null) {
      const meta = $('#forecast-meta'); meta.replaceChildren();
      for (const [k, v] of [['Start', `${money(f.opening)} (bank, ${f.opening_as_of})`], ['Money in', money(f.money_in)], ['Bills out', money(f.money_out)], [`End ${f.to}`, money(f.closing)],
        ['Lowest', `${money(f.lowest.amount)} on ${f.lowest.date}`], ['Buffer', f.buffer == null ? 'Not set' : money(f.buffer)], ['If overdue invoices are paid', money(f.closing_with_upside)]]) meta.append(el('dt', k), el('dd', v));
      $('#forecast-events').replaceChildren(...f.events.map(e => el('li', `${e.date}: ${e.amount > 0 ? '+' : ''}${money(e.amount)} ${e.label} (${e.basis}) → ${money(e.balance)}`)));
      $('#forecast-notes').textContent = [...f.assumptions, ...f.gaps].join(' ');
      $('#forecast').hidden = false;
    } else $('#forecast').hidden = true;
  } catch (e) { $('#pulse').hidden = true; if (e?.kind === 'auth') fail(e); }
}

async function loadAlerts() {
  const box = $('#alerts-box');
  try {
    const list = await api.alerts();
    box.hidden = !list.length;
    box.replaceChildren(...list.slice(0, 6).map(a => {
      const c = el('article', '', `card alert ${a.level}`);
      const top = el('div', '', 'row'); top.append(el('strong', a.title), el('span', a.level === 'urgent' ? 'Urgent' : 'Morning summary', 'pill'));
      c.append(top, el('p', a.detail));
      return c;
    }));
  } catch { box.hidden = true; }
}

async function refreshApprovalCount() {
  try { const list = await api.approvals(); $('#approval-count').textContent = list.length ? String(list.length) : ''; } catch { /* count is optional */ }
}

async function loadApprovals() {
  const box = $('#approval-list');
  try {
    const list = await api.approvals();
    $('#approval-count').textContent = list.length ? String(list.length) : '';
    if (!list.length) { box.replaceChildren(el('p', 'Nothing is waiting for you.', 'card empty')); return; }
    box.replaceChildren(...list.map(renderApproval));
  } catch (e) { fail(e); }
}

function renderApproval(item) {
  const card = el('article', '', 'card approval');
  card.append(el('h2', item.action));
  const meta = el('dl', '', 'meta');
  for (const [k, v] of [['To', item.recipient], ['Based on', item.evidence], ['Expires', fmtTime(item.expires_at)]]) meta.append(el('dt', k), el('dd', v));
  card.append(meta);
  const buttons = el('div', '', 'buttons');
  const choose = (decision, label, cls) => {
    const b = el('button', label, cls); b.type = 'button';
    b.addEventListener('click', () => confirmDecision(card, item, decision));
    return b;
  };
  buttons.append(choose('approve', 'Approve', 'primary'), choose('hold', 'Not yet', 'secondary'), choose('reject', 'Reject', 'danger'));
  card.append(buttons);
  return card;
}

function confirmDecision(card, item, decision) {
  card.querySelector('.confirm')?.remove();
  const words = { approve: 'Approve this action?', hold: 'Put this on hold?', reject: 'Reject this action?' }[decision];
  const box = el('div', '', 'confirm');
  box.append(el('p', `${words} ${decision === 'approve' ? 'In this trial it is recorded, not sent.' : ''}`.trim()));
  const row = el('div', '', 'buttons');
  const yes = el('button', 'Yes, confirm', 'primary'); yes.type = 'button';
  const no = el('button', 'Cancel', 'text-button'); no.type = 'button';
  yes.addEventListener('click', async () => {
    yes.disabled = true;
    try { await api.decide(item, decision); say(`Recorded: ${decision === 'approve' ? 'approved' : decision === 'hold' ? 'on hold' : 'rejected'}.`); loadApprovals(); }
    catch (e) { fail(e); yes.disabled = false; }
  });
  no.addEventListener('click', () => box.remove());
  row.append(yes, no); box.append(row); card.append(box); yes.focus();
}

async function loadEnquiries() {
  try {
    const list = await api.enquiries();
    $('#enquiry-list').replaceChildren(...list.slice().reverse().map(e => {
      const c = el('article', '', 'card');
      const top = el('div', '', 'row'); top.append(el('h2', e.job), el('span', e.status, 'pill'));
      c.append(top, el('p', `${e.contact} · ${e.ref} · follow up ${e.follow_up}`));
      if (e.notes) c.append(el('p', e.notes));
      return c;
    }));
  } catch (e) { fail(e); }
}

async function loadDrafts() {
  const box = $('#draft-list');
  try {
    const list = await api.drafts();
    if (!list.length) { box.replaceChildren(el('p', 'No drafts yet.', 'card empty')); return; }
    box.replaceChildren(...list.map(d => {
      const c = el('article', '', 'card');
      const top = el('div', '', 'row'); top.append(el('h2', d.subject || d.id), el('span', d.review || 'Not reviewed', 'pill'));
      c.append(top);
      const meta = el('dl', '', 'meta');
      for (const [k, v] of [['Type', d.kind], ['To', d.recipient], ['Price', d.price], ['Reviewed', [d.reviewed_on, d.note].filter(Boolean).join(' · ')], ['Based on', d.evidence]]) if (v) meta.append(el('dt', k), el('dd', v));
      c.append(meta);
      const body = el('details'); body.append(el('summary', 'Show the draft'), el('pre', d.body, 'draft-body'));
      c.append(body);
      const row = el('div', '', 'buttons');
      const copy = el('button', 'Copy text', 'secondary'); copy.type = 'button';
      copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(`${d.subject}\n\n${d.body}`); say('Copied. Paste it into your email to send it yourself.'); }
        catch { say('Could not copy. Open the draft and select the text instead.', true); }
      });
      row.append(copy); c.append(row);
      return c;
    }));
  } catch (e) { fail(e); }
}

// --- Plan: scenario check (task 46) ---
const planForm = $('#plan-form');
const syncPlanKind = () => planForm.querySelectorAll('.job-only').forEach(l => { l.hidden = planForm.elements.kind.value !== 'job'; });
planForm.elements.kind.addEventListener('change', syncPlanKind); syncPlanKind();
const VERDICT = { safe: 'Affordable', tight: 'Tight', risky: 'Risky' };
planForm.addEventListener('submit', async event => {
  event.preventDefault();
  const plan = Object.fromEntries(new FormData(planForm));
  if (plan.kind !== 'job') for (const k of ['price', 'deposit_pct', 'deposit_date', 'pay_date']) delete plan[k];
  const box = $('#plan-result');
  try {
    const r = await api.scenario(plan);
    const c = el('article', '', 'card'); c.dataset.status = { safe: 'healthy', tight: 'watch', risky: 'critical' }[r.verdict];
    const top = el('div', '', 'row'); top.append(el('h2', r.label), el('span', VERDICT[r.verdict] || r.verdict, 'pill'));
    c.append(top, el('p', r.summary));
    const meta = el('dl', '', 'meta');
    const line = x => `lowest ${money(x.lowest.amount)} on ${x.lowest.date}; ${money(x.closing)} by ${r.to || 'the end'}`;
    for (const [k, v] of [['Worst case', line(r.cases.worst)], ['Expected', line(r.cases.base)], ['Best case', line(r.cases.best)], ['Your buffer', r.buffer == null ? 'Not set' : money(r.buffer)],
      ...(r.margin ? [['Margin', `${r.margin.base}% expected, ${r.margin.worst}% if costs overrun (target ${r.margin.target ?? '—'}%)`]] : [])]) meta.append(el('dt', k), el('dd', v));
    c.append(meta);
    if (r.alternatives.length) { c.append(el('p', 'OPTIONS', 'label')); const ul = el('ul'); r.alternatives.forEach(a => ul.append(el('li', a))); c.append(ul); }
    if (r.flags.length) { const ul = el('ul'); r.flags.forEach(a => ul.append(el('li', a))); c.append(el('p', 'CHECK', 'label'), ul); }
    c.append(el('p', [...r.assumptions, r.note].join(' '), 'fineprint'));
    box.replaceChildren(c); say('');
  } catch (e) { fail(e); }
});

// --- Balance check-in (task 45): phone only, optional ---
const balance = createBalance(globalThis.localStorage ?? { getItem: () => null, setItem: () => { throw new Error('no storage'); } });
function renderBalance() {
  const s = balance.state();
  $('#balance-off').hidden = s.enabled; $('#balance-on').hidden = !s.enabled;
  $('#balance-reflect').textContent = balance.reflect(60);
  $('#balance-list').replaceChildren(...s.entries.map(e => {
    const li = el('li', '', 'card');
    li.append(el('strong', `Week of ${e.week}`), el('p', [e.workload, e.hours !== '' ? `${e.hours} hours` : ''].filter(Boolean).join(' · ') || 'Note only'));
    if (e.note) li.append(el('p', e.note));
    const del = el('button', 'Delete', 'text-button'); del.type = 'button';
    del.addEventListener('click', () => { balance.remove(e.id); renderBalance(); say('Deleted.'); });
    li.append(del); return li;
  }));
}
$('#balance-enable').addEventListener('click', () => { if (!balance.enable()) say('This phone could not save the setting.', true); renderBalance(); });
$('#balance-off-btn').addEventListener('click', () => {
  const wipe = confirm('Switch off the check-in. Also delete the notes saved on this phone?');
  balance.optOut({ deleteNotes: wipe }); renderBalance(); say(wipe ? 'Switched off and notes deleted.' : 'Switched off. Your notes stay on this phone until you delete them.');
});
$('#balance-delete-all').addEventListener('click', () => { if (confirm('Delete all Balance notes on this phone?')) { balance.removeAll(); renderBalance(); say('All notes deleted.'); } });
$('#balance-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    const f = Object.fromEntries(new FormData(event.target));
    const saved = balance.add({ ...f, week: localDate() });
    event.target.reset(); renderBalance(); say(saved ? 'Saved on this phone.' : 'Nothing to save. That\'s fine.');
  } catch (e) { say(e.message, true); }
});

// --- Enquiry form with press-to-talk ---
const form = $('#entry');
let stopDictation = null;
function setMic(on) { $('#mic').setAttribute('aria-pressed', String(on)); }
$('#mic').addEventListener('click', () => {
  if (stopDictation) { stopDictation(); stopDictation = null; setMic(false); return; }
  if (!voiceSupport.dictation) { $('#mic-state').textContent = 'Voice dictation is not available in this browser. Use the keyboard microphone instead.'; return; }
  const before = form.elements.notes.value.trim();
  stopDictation = dictate({
    onText: text => { form.elements.notes.value = (before ? before + ' ' : '') + text; },
    onState: state => {
      const msg = { listening: 'Listening… tap again to stop.', idle: 'Check the words before saving.', blocked: 'Microphone permission is off for this site.', error: 'Could not hear that. Try again.', unsupported: 'Voice is not available here.' }[state];
      if (msg) $('#mic-state').textContent = msg;
      if (state !== 'listening') { setMic(false); stopDictation = null; } else setMic(true);
    }
  });
});
$('#new-enquiry').addEventListener('click', () => {
  form.reset(); form.hidden = false;
  form.elements.follow_up.value = localDate(new Date(Date.now() + 2 * 86400000));
  form.elements.contact.focus();
});
$('#cancel-entry').addEventListener('click', () => { stopDictation?.(); form.hidden = true; say(''); });
form.addEventListener('submit', async event => {
  event.preventDefault();
  stopDictation?.();
  try {
    const saved = await api.addEnquiry(Object.fromEntries(new FormData(form)));
    form.hidden = true; say(`Saved enquiry ${saved.ref}.`); loadEnquiries();
  } catch (e) { fail(e); }
});

// --- Read the briefing aloud ---
$('#read-aloud').addEventListener('click', () => {
  const btn = $('#read-aloud');
  if (btn.getAttribute('aria-pressed') === 'true') { stopSpeaking(); btn.setAttribute('aria-pressed', 'false'); btn.textContent = 'Read it to me'; return; }
  if (!todayData) return;
  speak(briefingScript(todayData));
  btn.setAttribute('aria-pressed', 'true'); btn.textContent = 'Stop reading';
  const poll = setInterval(() => { if (!speechSynthesis.speaking) { clearInterval(poll); btn.setAttribute('aria-pressed', 'false'); btn.textContent = 'Read it to me'; } }, 500);
});

// --- Settings / connection ---
const connect = $('#connect');
connect.elements.baseUrl.value = settings.baseUrl || '';
connect.addEventListener('submit', async event => {
  event.preventDefault();
  const next = { mode: 'live', baseUrl: connect.elements.baseUrl.value.trim(), deviceToken: connect.elements.deviceToken.value.trim() };
  const trial = makeApi(next);
  try {
    await trial.today();
    settings = next; api = trial;
    if (!saveSettings(settings)) say('Connected, but this phone could not remember the key. You will need to enter it again next time.', true);
    else say('Connected to your Ticker.');
    connect.elements.deviceToken.value = '';
    renderMode(); loadToday();
  } catch (e) {
    if (e?.kind === 'auth') { say('That key wasn\'t accepted. Check you pasted the whole key, with no spaces.', true); return; }
    fail(e);
  }
});
$('#use-sample').addEventListener('click', () => {
  settings = { mode: 'sample' }; saveSettings(settings); api = makeApi(settings);
  say('Using sample data. Nothing here is real.'); renderMode(); loadToday();
});

document.querySelectorAll('[data-page]').forEach(t => t.addEventListener('click', () => show(t.dataset.page)));

if ('serviceWorker' in navigator && location.protocol === 'https:' && !location.hostname.endsWith('claude.ai')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
renderMode();
if (settings.mode === 'setup') {
  show('settings', false);
  say('Welcome to Ticker. Paste this phone\'s device key below and tap Connect.');
  connect.elements.deviceToken.focus();
} else loadToday();
