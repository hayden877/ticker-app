// Ticker mobile API client.
// One contract for both modes so the screens never know where data comes from:
//   sample mode – fictional data held in memory, no network
//   live mode   – the owner-only Ticker API (n8n webhooks today, a proper backend later)
// The tenant is never sent by the phone. The server works it out from the device token.

export const API_VERSION = 'v1';

const clone = value => JSON.parse(JSON.stringify(value));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export function sampleData(now = new Date()) {
  const day = 86400000;
  const iso = offset => new Date(now.getTime() + offset).toISOString();
  return {
    business: { name: 'DC Profiling (sample)', timezone: 'Africa/Johannesburg' },
    today: {
      date: iso(0).slice(0, 10),
      greeting: 'Three things need you today.',
      priorities: [
        { id: 'P1', title: 'Check the workshop equipment stoppage', detail: 'Confirm the press brake status and which jobs it affects.', source: 'MSG-CLASS-006' },
        { id: 'P2', title: 'Chase the delayed delivery', detail: "Today's installation depends on it. A reply to the supplier is waiting for approval.", source: 'MSG-CLASS-010' },
        { id: 'P3', title: 'Review the overdue invoice', detail: 'INV-089 for R2,800 is past due.', source: 'MSG-CLASS-005' }
      ],
      numbers: [
        { label: 'Overdue', value: 'R3,700', note: '2 invoices' },
        { label: 'Quotes to review', value: '2', note: 'from suppliers' },
        { label: 'Follow-ups due', value: '1', note: 'today' }
      ],
      gaps: ['Full build cost is still missing for 3 products, so margins are estimates.'],
      generated_at: iso(-2 * 3600000)
    },
    approvals: [
      { id: 'APR-S-001', action: 'Ask the supplier to confirm the revised delivery date.', recipient: 'quotes@example.invalid', evidence: 'MSG-CLASS-010', expires_at: iso(day), status: 'pending' },
      { id: 'APR-S-002', action: 'Send the quotation for six stainless blanks (R1,642.86).', recipient: 'repair@example.invalid', evidence: 'RFQ-TEST-002', expires_at: iso(2 * day), status: 'pending' }
    ],
    enquiries: [
      { ref: 'DEMO-101', contact: 'Nora Example', job: 'Aluminium hatch frame', notes: 'Confirm opening size and target date.', follow_up: iso(day).slice(0, 10), status: 'New' }
    ],
    pulse: { pulse: { overall: 'watch', headline: 'Mostly fine, with a few things to watch.', metrics: [
      { id: 'cash', label: 'Cash', status: 'healthy', value: 'R20,000.00', detail: 'Stays above your R15,000.00 buffer for the next 14 days.', source: 'Sample', as_of: iso(0).slice(0, 10), notes: [] },
      { id: 'pipeline', label: 'Enquiries', status: 'watch', value: '1 open', detail: '1 follow-up overdue (DEMO-101).', source: 'Sample', as_of: iso(0).slice(0, 10), notes: [] }] },
      forecast: { from: iso(0).slice(0, 10), to: iso(13 * day).slice(0, 10), days: 14, opening: 20000, opening_as_of: iso(0).slice(0, 10), money_in: 0, money_out: 0, closing: 20000, lowest: { amount: 20000, date: iso(0).slice(0, 10) }, buffer: 15000, below_buffer_from: null, upside: 0, closing_with_upside: 20000, events: [], assumptions: ['Sample data.'], gaps: [] } },
    alerts: [],
    drafts: [
      { id: 'DRAFT-DEMO-1', kind: 'Quotation', recipient: 'nora@example.invalid', subject: 'Quotation for aluminium hatch frame', price: 'R 2,150.00', review: 'Waiting for review', reviewed_on: '', note: '', body: 'Hi Nora,\n\nThank you for your enquiry. Sample quotation text.\n\nRegards,\nDC Profiling', evidence: 'Sample cost sheet', source: 'DEMO-101' }
    ]
  };
}

export class TickerApi {
  constructor({ mode = 'sample', baseUrl = '', deviceToken = '', fetchImpl = globalThis.fetch?.bind(globalThis), now = () => new Date() } = {}) {
    this.mode = mode;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.deviceToken = deviceToken;
    this.fetchImpl = fetchImpl;
    this.now = now;
    this.store = sampleData(now());
  }

  get isLive() { return this.mode === 'live'; }

  async request(method, path, body) {
    if (!this.isLive) return this.sample(method, path, body);
    if (!/^https:\/\//.test(this.baseUrl)) throw new ApiError('setup', 'The Ticker address must start with https://');
    if (!this.deviceToken) throw new ApiError('auth', 'This phone is not signed in.');
    let response;
    try {
      const route = liveRoute(method, path, body);
      response = await this.fetchImpl(`${this.baseUrl}/ticker/${API_VERSION}${route.path}`, {
        method,
        headers: { 'Content-Type': 'application/json', 'X-Ticker-Device': this.deviceToken },
        body: route.body === undefined ? undefined : JSON.stringify(route.body),
        cache: 'no-store'
      });
    } catch {
      throw new ApiError('network', 'Ticker could not be reached. Check your signal and try again.');
    }
    if (response.status === 401 || response.status === 403) throw new ApiError('auth', 'This phone is no longer signed in. Sign in again in Settings.');
    if (!response.ok) throw new ApiError('server', `Ticker returned an error (${response.status}). Nothing was changed.`);
    return response.json();
  }

  async sample(method, path, body) {
    await wait(120);
    const s = this.store;
    if (method === 'GET' && path === 'today') return clone({ business: s.business, ...s.today });
    if (method === 'GET' && path === 'approvals') return clone(s.approvals.filter(a => a.status === 'pending'));
    if (method === 'GET' && path === 'enquiries') return clone(s.enquiries);
    if (method === 'GET' && path === 'drafts') return clone(s.drafts);
    if (method === 'GET' && path === 'pulse') return clone(s.pulse);
    if (method === 'GET' && path === 'alerts') return clone(s.alerts);
    if (method === 'GET' && path.startsWith('scenario?')) {
      const q = Object.fromEntries(new URLSearchParams(path.split('?')[1]));
      const cost = Number(q.cost);
      if (!(cost > 0)) throw new ApiError('input', 'Enter what it will cost (in rand).');
      const after = 20000 - cost;
      const verdict = after < 0 ? 'risky' : after < 15000 ? 'tight' : 'safe';
      const day0 = this.now().toISOString().slice(0, 10);
      const c = { closing: after, lowest: { amount: after, date: q.cost_date || day0 }, below_buffer_from: after < 15000 ? (q.cost_date || day0) : null };
      return { ok: true, label: q.label || 'Sample plan', kind: q.kind, verdict, summary: 'Sample data only.', buffer: 15000, opening: 20000, opening_as_of: day0,
        cases: { worst: c, base: c, best: c }, margin: null, alternatives: [], flags: [], assumptions: ['Sample data: R20,000 in the bank, nothing else due.'], gaps: [], note: 'Planning only. Nothing has been ordered, committed or sent.' };
    }
    if (method === 'POST' && path === 'enquiries') {
      const enquiry = validateEnquiry(body);
      if (s.enquiries.some(e => e.ref === enquiry.ref)) throw new ApiError('conflict', 'That reference is already in the register.');
      s.enquiries.push({ ...enquiry, status: 'New' });
      return clone(enquiry);
    }
    const decision = path.match(/^approvals\/([A-Za-z0-9_-]+)\/decision$/);
    if (method === 'POST' && decision) {
      const item = s.approvals.find(a => a.id === decision[1]);
      if (!item || item.status !== 'pending') throw new ApiError('conflict', 'That approval is no longer waiting.');
      if (!['approve', 'hold', 'reject'].includes(body?.decision)) throw new ApiError('input', 'Choose approve, hold or reject.');
      if (body.action_hash !== await actionHash(item)) throw new ApiError('conflict', 'The proposal changed after you opened it. Review it again.');
      if (Date.parse(item.expires_at) <= this.now().getTime()) throw new ApiError('conflict', 'This approval has expired.');
      item.status = body.decision === 'approve' ? 'approved_simulated' : body.decision;
      return { id: item.id, status: item.status, released: false };
    }
    throw new ApiError('input', `Unknown request ${method} ${path}`);
  }

  today() { return this.request('GET', 'today'); }
  approvals() { return this.request('GET', 'approvals'); }
  enquiries() { return this.request('GET', 'enquiries'); }
  drafts() { return this.request('GET', 'drafts'); }
  pulse() { return this.request('GET', 'pulse'); }
  alerts() { return this.request('GET', 'alerts'); }
  scenario(plan) {
    const q = new URLSearchParams();
    for (const k of ['kind', 'label', 'cost', 'price', 'deposit_pct', 'cost_date', 'deposit_date', 'pay_date']) if (plan[k] !== undefined && plan[k] !== '') q.set(k, String(plan[k]).slice(0, 80));
    return this.request('GET', `scenario?${q.toString()}`);
  }
  addEnquiry(enquiry) { return this.request('POST', 'enquiries', validateEnquiry(enquiry)); }
  async decide(item, decision) {
    return this.request('POST', `approvals/${encodeURIComponent(item.id)}/decision`, { decision, action_hash: await actionHash(item) });
  }
}

// n8n only gives webhooks a stable public address when the path has no parameters,
// so the live API uses fixed paths: GET /v1?resource=…, POST /v1/enquiries, POST /v1/decision (id in the body).
export function liveRoute(method, path, body) {
  const decision = path.match(/^approvals\/([A-Za-z0-9_-]+)\/decision$/);
  if (method === 'POST' && decision) return { path: '/decision', body: { id: decodeURIComponent(decision[1]), ...body } };
  if (method === 'GET') { const [res, query] = path.split('?'); return { path: `?resource=${encodeURIComponent(res)}${query ? '&' + query : ''}` }; }
  return { path: `/${path}`, body };
}

export class ApiError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

export function validateEnquiry(raw = {}) {
  const e = Object.fromEntries(['contact', 'ref', 'job', 'notes', 'follow_up'].map(k => [k, String(raw[k] ?? '').trim()]));
  e.ref = e.ref.toUpperCase();
  if (!e.contact || e.contact.length > 70) throw new ApiError('input', 'Enter a contact name (up to 70 characters).');
  if (!/^[A-Z0-9-]{3,30}$/.test(e.ref)) throw new ApiError('input', 'Use a job reference of 3–30 letters, numbers or hyphens.');
  if (!e.job || e.job.length > 95) throw new ApiError('input', 'Describe the job (up to 95 characters).');
  if (e.notes.length > 400) throw new ApiError('input', 'Keep notes under 400 characters.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.follow_up)) throw new ApiError('input', 'Choose a follow-up date.');
  return e;
}

// The approval is bound to exactly what the owner saw. If the action, recipient,
// evidence or expiry change on the server, the hash no longer matches and nothing is released.
export async function actionHash(item) {
  const text = JSON.stringify([item.id, item.action, item.recipient, item.evidence, item.expires_at]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
