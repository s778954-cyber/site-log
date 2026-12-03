const pad = (n) => String(n).padStart(2, '0');

export function toISO(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function today() { return toISO(new Date()); }
export function parseISO(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(s, n) { const d = parseISO(s); d.setDate(d.getDate() + n); return toISO(d); }

const W = ['日', '一', '二', '三', '四', '五', '六'];
export function weekday(s) { return W[parseISO(s).getDay()]; }
export function fmtDate(s) { const d = parseISO(s); return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}（${W[d.getDay()]}）`; }
export function fmtShort(s) { const d = parseISO(s); return `${d.getMonth() + 1}/${d.getDate()}（${W[d.getDay()]}）`; }
export function fmtTime(ts) { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }

// 週一到週日
export function weekRange(s) {
  const d = parseISO(s);
  const diff = (d.getDay() + 6) % 7;
  const start = addDays(s, -diff);
  return { start, end: addDays(start, 6) };
}
