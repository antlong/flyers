// Reads the store's own events page and turns it into calendar lines.
// No AI: the page is loaded, and dates, times and titles are matched by pattern.
import { loadPage, webError } from './web.js';
import { getSettings } from './store.js';

const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const cap = s => s[0].toUpperCase() + s.slice(1).toLowerCase();
const TIME = '(\\d{1,2}(?::\\d{2})?\\s?[AaPp]\\.?[Mm]\\.?)';

// "7:00 PM" + "8:30 PM" -> "7–8:30 PM"; "11:00 AM" + "1:00 PM" -> "11 AM–1 PM"
export function timeRange(a, b) {
  const one = t => { const m = /(\d{1,2})(?::(\d{2}))?\s?([ap])/i.exec(t || ''); return m ? { h: m[1], min: m[2] && m[2] !== '00' ? ':' + m[2] : '', ap: m[3].toUpperCase() + 'M' } : null; };
  const s = one(a), e = one(b);
  if (!s) return '';
  if (!e) return `${s.h}${s.min} ${s.ap}`;
  return s.ap === e.ap ? `${s.h}${s.min}–${e.h}${e.min} ${e.ap}` : `${s.h}${s.min} ${s.ap}–${e.h}${e.min} ${e.ap}`;
}

export function parseEvents(text, today = new Date()) {
  const t = String(text || '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n');
  const found = new Map();
  const add = (title, month, day, year, start, end, kind) => {
    const mi = MON.indexOf(String(month).slice(0, 3).toLowerCase());
    if (mi < 0) return;
    let y = Number(year) || today.getFullYear();
    let when = new Date(y, mi, Number(day));
    if (!year && when < new Date(today.getFullYear(), today.getMonth(), today.getDate() - 60)) when = new Date(++y, mi, Number(day));
    title = title.trim();
    if (!title || /^(read more|buy books|rsvp|all events|events)\b/i.test(title)) return;
    const key = when.toDateString() + '|' + title.toLowerCase();
    if (!found.has(key)) found.set(key, { title, when, date: `${DAYS[when.getDay()]} ${cap(MON[mi])} ${Number(day)}`, time: timeRange(start, end), kind: /^(read more|buy|rsvp|purchase)/i.test(kind || '') ? '' : (kind || '').trim() });
  };
  // Title / "Sunday Nov 22nd, 2026" / "1:00 PM" / "-" / "3:00 PM" / kind
  const a = new RegExp(`(?:^|\\n)([^\\n]{3,140})\\n(?:Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day,? ([A-Z][a-z]{2,8})\\.? (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?\\s*\\n${TIME}(?:\\s*\\n?\\s*[-–—]\\s*\\n?\\s*${TIME})?(?:\\n([^\\n]{3,40}))?`, 'g');
  for (const m of t.matchAll(a)) add(m[1], m[2], m[3], m[4], m[5], m[6], m[7]);
  // "NOV" / "22" / "2026" / Title / "1:00 PM" / "-" / "3:00 PM" / kind
  const b = new RegExp(`(?:^|\\n)(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\\n(\\d{1,2})\\n(\\d{4})\\n([^\\n]{3,140})\\n${TIME}(?:\\s*\\n?\\s*[-–—]\\s*\\n?\\s*${TIME})?(?:\\n([^\\n]{3,40}))?`, 'g');
  for (const m of t.matchAll(b)) add(m[4], m[1], m[2], m[3], m[5], m[6], m[7]);
  return [...found.values()].sort((x, y) => x.when - y.when).map(({ when, ...e }) => ({ ...e, iso: when.toISOString().slice(0, 10) }));
}

export async function storeEvents() {
  const { profile } = await getSettings();
  const url = (profile.eventsUrl || '').trim() || 'https://www.' + String(profile.url || '').replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '') + '/events';
  const page = await loadPage(url, { minText: 600 });
  const events = parseEvents(page.text);
  if (!events.length) throw webError(page.thin
    ? `The events page at ${url} is built in the browser, and no Chrome or Edge was found on this computer to open it.`
    : `No dated events were found at ${url}. Check the events page address in Settings.`, 404, 'EVENTS');
  return { url, events, lines: events.map(e => `${e.date} | ${e.title} | ${e.time}`).join('\n') };
}
