// Date maths for the challenge. A "day" ends at the person's day-end time
// (midnight to 3 AM), so 1:30 AM with a 2 AM end still counts as the day before.
export const d0 = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export const parse = s => { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c); };
export const diffDays = (a, b) => Math.round((d0(b) - d0(a)) / 864e5);
export const endHour = end => parseInt(end, 10) || 0;

// The calendar date whose "day" is happening right now.
export function logicalDate(now, end) {
  const h = endHour(end);
  const x = new Date(now);
  if (x.getHours() < h) x.setDate(x.getDate() - 1);
  return d0(x);
}
export const dayNumber = (start, end, now = new Date()) => diffDays(parse(start), logicalDate(now, end)) + 1;

// When a logical day ends (the next calendar day at the end hour).
export function dayEnd(date, end) { const x = add(d0(date), 1); x.setHours(endHour(end), 0, 0, 0); return x; }

// When a reminder "HH:MM" fires for a logical day: times before the end hour belong to the next calendar day.
export function reminderAt(date, hhmm, end) {
  const [h, m] = hhmm.split(':').map(Number);
  const x = d0(date);
  if (h < endHour(end)) x.setDate(x.getDate() + 1);
  x.setHours(h, m, 0, 0);
  return x;
}

export const fmt = (d, o) => d.toLocaleDateString('en-US', o || { month: 'short', day: 'numeric', year: 'numeric' });
export const t12 = t => {
  if (!t) return '';
  let [h, m] = t.split(':').map(Number);
  const ap = h < 12 ? 'AM' : 'PM'; h = h % 12 || 12;
  return h + ':' + String(m).padStart(2, '0') + ' ' + ap;
};
