// Task 45: optional Balance check-in. Voluntary and off by default.
// Everything stays on this phone (its own storage key). Nothing here is sent to Ticker's server, used in the Pulse,
// the coach, briefings or any report, and there is no score. The owner can skip any question, switch it off and delete
// one entry or all of them at any time.
export const BALANCE_KEY = 'ticker.balance.v1';
export const WORKLOAD = ['Light', 'About right', 'Heavy', 'Too much'];

export function createBalance(store) {
  const read = () => { try { return JSON.parse(store.getItem(BALANCE_KEY)) || { enabled: false, entries: [] }; } catch { return { enabled: false, entries: [] }; } };
  const write = s => { try { store.setItem(BALANCE_KEY, JSON.stringify(s)); return true; } catch { return false; } };
  return {
    state: read,
    enable() { const s = read(); s.enabled = true; return write(s); },
    optOut({ deleteNotes = false } = {}) { const s = read(); s.enabled = false; if (deleteNotes) s.entries = []; return write(s); },
    add({ week, workload = '', hours = '', note = '' }, now = new Date()) {
      const s = read();
      if (!s.enabled) throw new Error('Balance check-in is switched off.');
      const w = WORKLOAD.includes(workload) ? workload : '';
      const h = hours === '' || hours == null ? '' : Math.round(Number(hours));
      if (h !== '' && (!Number.isFinite(h) || h < 0 || h > 120)) throw new Error('Enter hours between 0 and 120, or leave it blank.');
      const n = String(note || '').trim().slice(0, 500);
      if (!w && h === '' && !n) return null; // skipping everything is allowed and saves nothing
      const entry = { id: `${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`, week: String(week || now.toISOString().slice(0, 10)), workload: w, hours: h, note: n, saved: now.toISOString() };
      s.entries = [entry, ...s.entries.filter(e => e.week !== entry.week)].slice(0, 52);
      write(s); return entry;
    },
    remove(id) { const s = read(); s.entries = s.entries.filter(e => e.id !== id); return write(s); },
    removeAll() { const s = read(); s.entries = []; return write(s); },
    // A gentle, factual reflection only: no score, no diagnosis.
    reflect(maxHours) {
      const [a, b] = read().entries;
      if (!a) return '';
      if (maxHours && a.hours !== '' && a.hours > maxHours) return `Last week was about ${a.hours} hours, above the ${maxHours} you set. Worth raising at Monday's coaching if you want to.`;
      if (b && ['Heavy', 'Too much'].includes(a.workload) && ['Heavy', 'Too much'].includes(b.workload)) return 'Two heavy weeks in a row. Worth raising at Monday\'s coaching if you want to.';
      return '';
    }
  };
}
