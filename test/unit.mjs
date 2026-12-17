import assert from 'node:assert/strict';
import { EVENTS_TEXT, bookFetch, calls, CATALOG_TEXT, CATALOG_HTML, CATALOG_NONE } from './fixtures.mjs';
process.env.FLYER_NO_BROWSER = '1';   // unit tests never open a browser
process.env.FLYER_DATA = process.env.FLYER_DATA || (await import('node:path')).join((await import('node:os')).tmpdir(), 'flyer-unit-data');
const { parseEvents, timeRange } = await import('../server/events.js');
const books = await import('../server/books.js');
const store = await import('../server/store.js');
const { linesFrom } = await import('../server/extract.js');
globalThis.fetch = bookFetch(globalThis.fetch);
(await import('../server/netguard.js')).setResolver(async () => [{ address: '93.184.216.34', family: 4 }]);
let n = 0; const ok = (name, fn) => Promise.resolve().then(fn).then(() => { n++; console.log('ok  ', name); }, e => { console.log('FAIL', name, '\n    ', e.message); process.exitCode = 1; });
const err = async p => { try { await p; return null; } catch (e) { return e; } };

await ok('events: real store page gives three dated events, no duplicates', () => {
  const ev = parseEvents(EVENTS_TEXT, new Date(2026, 10, 16));
  assert.deepEqual(ev.map(e => `${e.date} | ${e.title} | ${e.time}`), ['Sun Nov 22 | Kailey Tedesco Signing | 1–3 PM', 'Fri Nov 27 | Timothy Hedden Signing | 5–7 PM', 'Mon Nov 30 | Blitzkid In-Store Appearance | 7–8:30 PM']);
  assert.equal(ev[2].kind, 'Special Events');
});
await ok('events: time ranges', () => { assert.equal(timeRange('11:00 AM', '1:00 PM'), '11 AM–1 PM'); assert.equal(timeRange('7:30 PM'), '7:30 PM'); });
await ok('events: junk text gives nothing', () => assert.equal(parseEvents('Events\nNothing here\nNovember 2026\n1\n2\n3').length, 0));
await ok('isbn: edition record wins, with its cover', async () => {
  const r = await books.lookup('978-1-5266-8787-6');
  assert.equal(r.title, 'Femme Feral'); assert.equal(r.author, 'Sam Beckbessinger'); assert.match(r.image, /15138606-L/); assert.equal(r.source, 'Open Library');
});
await ok('isbn: edition title kept, cover borrowed from the work', async () => {
  const r = await books.lookup('9781035030880');
  assert.equal(r.title, 'Witches of Wellwood'); assert.match(r.image, /14833775-L\.jpg/);
});
await ok('isbn: found by search when there is no edition record', async () => { const r = await books.lookup('9781668016138'); assert.equal(r.title, 'Holly'); assert.equal(r.author, 'Stephen King'); });
await ok('isbn: 979 prefix works', async () => assert.equal((await books.lookup('9798892424011')).title, 'The Better Mother'));
await ok('isbn: mistyped digit is caught before any request', async () => { const c = calls.length; const e = await err(books.lookup('9781526687877')); assert.equal(e.status, 400); assert.match(e.message, /check digit/); assert.equal(calls.length, c); });
await ok('isbn: wrong length', async () => assert.match((await err(books.lookup('12345'))).message, /10 or 13 digits/));
await ok('isbn: not in Open Library, no Google key -> says to add a key', async () => { const e = await err(books.lookup('9781250874665')); assert.equal(e.status, 404); assert.match(e.message, /add a free Google key/); });
await ok('isbn: Google key is used and never leaks', async () => {
  await store.saveSettings({ googleKey: 'good-key' });
  const r = await books.lookup('9781250874665');
  assert.equal(r.title, 'Witchcraft for Wayward Girls'); assert.equal(r.source, 'Google Books'); assert.ok(!r.image.includes('edge=curl')); assert.ok(r.image.startsWith('https://'));
  assert.ok(!JSON.stringify(store.publicSettings(await store.getSettings())).includes('good-key'));
  assert.equal(store.publicSettings(await store.getSettings()).hasGoogleKey, true);
  assert.match((await books.testGoogleKey()).message, /Works/);
});
await ok('isbn: bad Google key is reported plainly', async () => {
  await store.saveSettings({ googleKey: 'bad-key' });
  const e = await err(books.testGoogleKey()); assert.match(e.message, /API key not valid/); assert.ok(!e.message.includes('bad-key'));
  const e2 = await err(books.lookup('9781250874665')); assert.match(e2.message, /refused your key/);
  await store.saveSettings({ clearGoogleKey: true }); assert.equal(store.publicSettings(await store.getSettings()).hasGoogleKey, false);
});
await ok('store catalog: real search page gives title, author, price and the product link', () => {
  const r = books.parseCatalog(CATALOG_TEXT, CATALOG_HTML, 'https://thrillerdelphia.com');
  assert.deepEqual([r.title, r.author, r.binding, r.published, r.price, r.availability], ['Witchcraft for Wayward Girls', 'Grady Hendrix', 'Hardcover', 'Jan 14, 2025', '$30.00', 'Available to order']);
  assert.equal(r.storeUrl, 'https://thrillerdelphia.com/item/wCIDqQu6pg-ba3IMwksIbQ'); assert.equal(r.image, 'https://cdn1.bookmanager.com/i/n?b=wCIDqQu6pg-ba3IMwksIbQ');
});
await ok('store catalog: no match and junk both give nothing', () => { assert.equal(books.parseCatalog(CATALOG_NONE, '', 'https://x.com'), null); assert.equal(books.parseCatalog('Home\nWelcome', '<a href="/item/abc">x</a>', 'https://x.com'), null); });
await ok('author watch: real results are filtered to the right author and recent years', async () => {
  const w = await import('../server/watch.js');
  await store.saveSettings({ profile: { authors: 'Grady Hendrix, T. Kingfisher; Paul Tremblay' } });
  const r = await w.watch({ refresh: true });
  assert.deepEqual(r.authors.map(a => a.name + ': ' + a.books.map(b => b.title + ' ' + b.year).join(', ')), ['Grady Hendrix: Unquiet Guests 2025', 'T. Kingfisher: Daggerbound 2026, Wolf Worm 2026, Hemlock and Silver 2025', 'Paul Tremblay: Another 2025']);
  assert.equal(r.fresh, 5); assert.equal(r.stale, false);
  assert.equal((await w.watch()).authors[1].books[1].cover, 'https://covers.openlibrary.org/b/id/15262589-L.jpg');
});
await ok('profile changes follow into issues, but not over hand edits', async () => {
  const B = await import('../shared/blocks.js');
  const was = { flyerName: 'Old Name', store: 'S', address: 'A', url: 'u.com', hours: 'H', club: 'Old perks', reviewUrl: 'https://old' };
  const now = { ...was, flyerName: 'New Name', hours: 'H2', club: 'New perks', reviewUrl: 'https://new' };
  const doc = { meta: { name: 'Old Name', footer: B.footerOf(was) }, blocks: [{ id: 'a', type: 'callout', body: 'Old perks', url: '' }, { id: 'b', type: 'callout', body: 'x', url: 'https://old' }, { id: 'c', type: 'callout', body: 'My own words', url: '' }] };
  const next = B.syncProfile(doc, was, now);
  assert.deepEqual([next.meta.name, next.meta.footer, next.blocks[0].body, next.blocks[1].url, next.blocks[2].body], ['New Name', 'S. A. u.com. H2.', 'New perks', 'https://new', 'My own words']);
  const edited = { ...doc, meta: { name: 'Custom', footer: 'Custom footer' } };
  assert.equal(B.syncProfile(edited, was, now).meta.name, 'Custom');
  assert.equal(B.syncProfile(doc, was, was), doc);
});
await ok('ratings keep halves', async () => { const B = await import('../shared/blocks.js'); assert.equal(B.makeBlock('review', { rating: '3.5' }).rating, '3.5'); assert.equal(B.makeBlock('review', { rating: '4.2' }).rating, '4'); assert.equal(B.makeBlock('review', { rating: '9' }).rating, '0'); });
await ok('smart punctuation and tidy', async () => { const T = await import('../shared/typo.js'); assert.equal(T.smarten('"It\'s the \'70s," she said -- then...'), '“It’s the ’70s,” she said — then…'); assert.equal(T.tidy('A  b ,c\n\n\n\nd 5 - 7'), 'A b,c\n\nd 5–7'); assert.equal(T.smarten('!! cap "x" | /a.jpg'), '!! cap "x" | /a.jpg'); });
await ok('keys are sealed on disk when the desktop program offers encryption', async () => {
  const { setBackend } = await import('../server/backend.js'); const fs = await import('node:fs'); const path = await import('node:path');
  const file = path.join(process.env.FLYER_DATA, 'settings.json');
  await store.saveSettings({ googleKey: 'PLAIN-KEY-1' });
  assert.ok(fs.readFileSync(file, 'utf8').includes('PLAIN-KEY-1'));
  setBackend({ secret: { enc: v => Buffer.from('x' + v).toString('hex'), dec: v => Buffer.from(v, 'hex').toString().slice(1) } });
  try {
    assert.equal((await store.getSettings()).googleKey, 'PLAIN-KEY-1');            // an old plain key still works
    assert.ok(!fs.readFileSync(file, 'utf8').includes('PLAIN-KEY-1'));               // and is sealed straight away
    await store.saveSettings({ apiKey: 'sk-secret-2' });
    assert.ok(!fs.readFileSync(file, 'utf8').includes('sk-secret-2'));
    const s = await store.getSettings(); assert.deepEqual([s.apiKey, s.googleKey], ['sk-secret-2', 'PLAIN-KEY-1']);
    assert.ok(!JSON.stringify(store.publicSettings(s)).includes('sk-secret-2'));
  } finally { setBackend(null); await store.saveSettings({ clearKey: true, clearGoogleKey: true }); }
});
await ok('update check compares versions and only trusts https links', async () => {
  const u = await import('../server/update.js');
  assert.ok(u.newer('9.1.0', '9.0.9')); assert.ok(u.newer('v10.0.0', '9.9.9')); assert.ok(!u.newer('9.0.0', '9.0.0')); assert.ok(!u.newer('8.9', '9.0.0'));
  assert.equal((await u.checkUpdate()).checked, false);
});
await ok('article pictures: caption, move, remove, insert', async () => {
  const A = await import('../shared/article.js');
  const body = 'One.\n\n!! First cap | /a.jpg\n\nTwo.\n\n!! Second cap\n\nThree.';
  assert.equal(A.removePhoto(body, 1), 'One.\n\nTwo.\n\n!! Second cap\n\nThree.');
  assert.equal(A.removePhoto(body, 0), body);                                   // never removes text
  assert.equal(A.photos(A.removePhoto(A.removePhoto(body, 3), 1)).length, 0);
  assert.equal(A.movePhoto(body, 1, 1), 'One.\n\nTwo.\n\n!! First cap | /a.jpg\n\n!! Second cap\n\nThree.');
  assert.equal(A.movePhoto(body, 1, -1).startsWith('!! First cap | /a.jpg\n\nOne.'), true);
  assert.deepEqual(A.photos(A.setCaption(body, 1, 'New | cap'))[0], { caption: 'New, cap', url: '/a.jpg', index: 1 });
  assert.deepEqual(A.photos(A.setCaption(body, 1, ''))[0], { caption: '', url: '/a.jpg', index: 1 });
  assert.equal(A.photos(A.setCaption(body, 3, '')).length, 2);                  // an empty slot stays a slot
  const ins = A.insertPhoto('One.\n\nTwo.\n\nThree.', '/n.jpg', '', 6);
  assert.equal(ins.body, 'One.\n\n!! | /n.jpg\n\nTwo.\n\nThree.'.replace('!! |', '!!  |'));
  assert.deepEqual(A.photos(ins.body)[0], { caption: '', url: '/n.jpg', index: 1 });
  const parsed = A.parseArticle('Head\n\n' + 'Word '.repeat(30) + 'end.\n\nPhotographed by Sam\n\n' + 'More '.repeat(30) + 'end.', { skip: { 'Photographed by Sam': true } });
  assert.equal(A.photos(parsed.body).length, 0);
});
await ok('before-you-print checks', async () => {
  const B = await import('../shared/blocks.js');
  const doc = { blocks: [
    { id: 'f', type: 'feature', body: 'Text.\n\n!! Cap without picture\n\n!! Fine | /a.jpg' },
    { id: 'a', type: 'art', image: '' }, { id: 'c', type: 'callout', url: 'thrillerdelphia.com' }, { id: 'c2', type: 'callout', url: 'https://x.co' },
    { id: 'e', type: 'events', items: 'Sun Nov 8 | Old Signing | 1 PM\nFri Nov 27 | New Signing | 5 PM\nSat Jan 9 | Next year | 2 PM' },
    { id: 'h', type: 'art', image: '', off: true }] };
  const r = B.preflight(doc, new Date(2026, 10, 16));
  assert.deepEqual(r.map(x => x.id), ['f', 'a', 'c', 'e']);
  assert.match(r[3].text, /Old Signing/);
});
await ok('news: old articles are screened out unless they bear on this issue', async () => {
  const ai = await import('../server/ai.js');
  const today = new Date(Date.UTC(2026, 10, 16, 12));
  const r = ai.screenNews([
    { headline: 'January story', date: '2026-01-12', why_now: '' },
    { headline: 'Old but relevant', date: '2026-04-02', why_now: 'Film opens Nov 27' },
    { headline: 'Ancient', date: '2024-10-01', why_now: 'Anniversary' },
    { headline: 'Undated', date: '' },
    { headline: 'Last week', date: '2026-11-10' }, { headline: 'Yesterday', date: 'November 15, 2026' }, { headline: 'Edge', date: '2026-10-17' }, { headline: 'Just out', date: '2026-10-16' }
  ], { days: 30, today });
  assert.deepEqual(r.items.map(i => i.headline), ['Yesterday', 'Last week', 'Edge', 'Old but relevant', 'Undated']);
  assert.equal(r.old, 3); assert.equal(r.items[0].age, 1); assert.equal(r.items[3].why, 'Film opens Nov 27'); assert.equal(r.items[4].undated, true);
  const rules = ai.recencyRules({ days: 30, issueDate: 'November 2026', today });
  assert.match(rules, /Monday, November 16, 2026/); assert.match(rules, /2026-10-17 to 2026-11-16/); assert.match(rules, /"November 2026", "October 2026"/);
});
await ok('free films: only old films, no rips, no repeats, a new handful each issue', async () => {
  const c = await import('../server/culture.js'); const { FILMS } = await import('./fixtures.mjs');
  const all = c.pickFilms(FILMS, { count: 99 });
  assert.ok(all.every(f => f.year <= 1968)); assert.ok(!all.some(f => /Deep Red|Hellhole|Driller|Snowbeast|Silent Hall|Naked Witch/.test(f.title)));
  assert.equal(all.filter(f => /House on Haunted Hill/i.test(f.title)).length, 1); assert.equal(all.filter(f => /Night of the Living Dead/.test(f.title)).length, 1);
  assert.ok(all.some(f => f.title === 'The Phantom Ship')); assert.ok(all.some(f => f.title === 'Das Kabinett des Doktor Caligari (The Cabinet of Dr. Caligari)'));
  assert.equal(all.find(f => /Night of the Living/.test(f.title)).url, 'https://archive.org/details/night_of_the_living_dead_dvd');
  const a = await c.freeFilms({ seed: '4|November 2026' }), b = await c.freeFilms({ seed: '5|December 2026' }), a2 = await c.freeFilms({ seed: '4|November 2026' });
  assert.equal(a.films.length, 5); assert.equal(a.lines, a2.lines); assert.notEqual(a.lines, b.lines);
  assert.match(a.lines.split('\n')[0], /^\*.+\* \| \d{4} \| Free at archive\.org \| $/); assert.match(a.url, /^https:\/\/archive\.org\/details\//);
  const skipAll = c.pickFilms(FILMS, { count: 99, skip: all.slice(0, 10).map(f => f.title) }); assert.equal(skipAll.length, all.length - 10);
});
await ok('new music: dated albums in the followed styles, newest first, no live albums', async () => {
  const c = await import('../server/culture.js');
  await store.saveSettings({ profile: { musicTags: 'doom metal, dark ambient; darkwave' } });
  const r = await c.newMusic({ today: new Date(Date.UTC(2026, 10, 16, 12)) });
  assert.deepEqual(r.albums.map(a => a.artist + ' / ' + a.title), ['Unveiling / In The Days Of Dust', 'Besotten / Eye of the Monolithicrypt', 'Lopsha / For Akira I', 'Jim O’Rourke / Steamroom 70', 'Iommi / From the Dark', 'Smoulder / Witch Wife in an Alien World']);
  assert.equal(r.lines.split('\n')[0], 'Unveiling | *In The Days Of Dust* | Out Nov 20 | doom metal'); assert.equal(r.lines.split('\n')[2], 'Lopsha | *For Akira I* | Oct 30 | darkwave');
  assert.deepEqual(c.tagList('Doom Metal, doom metal;\n Darkwave '), ['doom metal', 'darkwave']);
});
await ok('word search: every word is really in the grid, and the grid never changes', async () => {
  const P = await import('../shared/puzzle.js');
  const words = 'Vampire, werewolf, GHOUL, coffin, seance, Poltergeist, crypt, omen, shriek, grave, hex, wraith, ab, T. Kingfisher';
  const a = P.wordSearch(words, 'b1'), b = P.wordSearch(words, 'b1'), c = P.wordSearch(words, 'b2');
  assert.deepEqual(a.grid, b.grid); assert.notDeepEqual(a.grid, c.grid);
  assert.equal(a.placed.length + a.skipped.length, 13); assert.ok(a.placed.length >= 12); assert.ok(a.placed.some(w => w.word === 'TKINGFISHER')); assert.ok(!a.placed.some(w => w.word === 'AB'));
  for (const w of a.placed) assert.equal(w.cells.map(i => a.grid[Math.floor(i / a.size)][i % a.size]).join(''), w.word);
  assert.ok(a.grid.every(r => r.length === a.size && r.every(ch => /^[A-Z]$/.test(ch))));
  assert.equal(P.wordSearch('', 'x').size, 0);
});
await ok('responses file: submissions and poll counts', async () => {
  const C = await import('../shared/csv.js');
  const csv = 'Timestamp,Email Address,Your two-sentence horror story,Name to print,OK to print?\r\n11/2/2026 10:00,a@b.com,"I heard my mother call me downstairs. ""Don\'t go,"" she whispered from the closet, ""I heard it too.""",Dana R.,Yes\r\n11/3/2026,c@d.com,"The | last line\nhad a break.",,Yes\r\n11/4/2026,e@f.com,Do not run this one.,Sam,No\r\n';
  const r = C.readerRows(csv);
  assert.equal(r.textCol, 'Your two-sentence horror story'); assert.equal(r.nameCol, 'Name to print'); assert.equal(r.refused, 1);
  assert.deepEqual(r.lines, ['I heard my mother call me downstairs. "Don\'t go," she whispered from the closet, "I heard it too." | Dana R.', 'The, last line had a break.']);
  assert.ok(!r.lines.join().includes('@'));
  const p = C.pollCounts('Timestamp,Best King adaptation?,Comments\n1,The Shining,x\n2,Misery,y\n3,the shining,\n4,Carrie,z\n5,The Shining,', ['The Shining', 'Misery', 'It']);
  assert.equal(p.col, 'Best King adaptation?'); assert.equal(p.total, 5); assert.deepEqual(p.lines, ['The Shining | 3', 'Misery | 1', 'Carrie | 1', 'It | 0']);
  assert.equal(C.pollCounts('Timestamp,Pick one\n1,A\n2,B\n3,A', []).lines[0], 'A | 2');
});
await ok('new blocks are well formed, and the next issue clears last month', async () => {
  const B = await import('../shared/blocks.js');
  for (const t of ['films', 'music', 'voices', 'poll', 'puzzle', 'slip', 'ads']) { const b = B.makeBlock(t, B.SEED[t]); assert.equal(b.type, t); assert.deepEqual(Object.keys(b).sort(), ['id', 'type', ...B.TYPES[t].fields].sort()); assert.ok(B.GROUPS.some(g => g.types.includes(t)) && B.ABOUT[t]); }
  assert.equal(Object.keys(B.TYPES).length, B.GROUPS.flatMap(g => g.types).length);
  assert.equal(B.makeBlock('list', { items: 'a\nb', cap: 3 }).cap, 3); assert.equal(B.makeBlock('events', { cap: 3 }).cap, undefined); assert.equal(B.makeBlock('slip', { slipLines: '99' }).slipLines, '4');
  const src = { meta: { issue: '7', date: 'October 2026', name: 'N' }, design: {}, blocks: [
    B.makeBlock('feature', { headline: 'Old story', body: 'Old words.', split: 300 }, 'f'), B.makeBlock('break', {}, 'k'),
    B.makeBlock('events', { items: 'Sun Nov 8 | Past | 1 PM\nFri Nov 27 | Coming | 5 PM' }, 'e'), B.makeBlock('callout', { heading: 'Club', body: 'Perks', anchor: true }, 'c'),
    B.makeBlock('poll', { question: 'Best ghost?', items: 'Casper\nBanquo', url: 'https://x.co/f' }, 'p'), B.makeBlock('puzzle', { items: 'CRYPT, GHOUL, OMEN' }, 'z'),
    B.makeBlock('list', { heading: 'The ledger', numbered: true, items: 'A | B | C', off: true, cap: 3 }, 'l'), B.makeBlock('slip', B.SEED.slip, 's'), B.makeBlock('review', { title: 'T', author: 'A', rating: '4', body: 'Good.' }, 'r')] };
  const { doc, notes } = B.nextIssue(src, new Date(2026, 10, 16));
  const by = Object.fromEntries(doc.blocks.map(b => [b.id, b]));
  assert.deepEqual([doc.meta.issue, doc.meta.date], ['8', 'November 2026']);
  assert.equal(by.f.headline, 'Paste your article here'); assert.equal(by.f.split, undefined);
  assert.equal(by.e.items, 'Fri Nov 27 | Coming | 5 PM'); assert.equal(by.c.body, 'Perks'); assert.equal(by.c.anchor, true);
  assert.deepEqual([by.p.heading, by.p.question, by.p.url], ['Last issue you said', 'Best ghost?', '']);
  assert.deepEqual([by.z.key, by.z.items, by.z.heading], [true, 'CRYPT, GHOUL, OMEN', 'Last issue’s answers']);
  assert.equal(by.l.off, undefined); assert.equal(by.l.cap, undefined); assert.equal(by.l.heading, 'The ledger'); assert.ok(B.blockHasGap(by.l)); assert.ok(B.blockHasGap(by.r)); assert.equal(by.s.body, B.SEED.slip.body);
  assert.equal(notes.length, 3);
  assert.equal(B.nextIssue({ ...src, meta: { ...src.meta, date: 'November 2026' } }, new Date(2026, 10, 16)).doc.meta.date, 'December 2026');
});
await ok('more than two pages: article parts and page breaks', async () => {
  const A = await import('../shared/article.js'); const B = await import('../shared/blocks.js');
  const body = Array.from({ length: 12 }, (_, i) => `Paragraph ${i} ` + 'word '.repeat(48) + 'end.').join('\n\n');
  const parts = A.featureParts(body, 150, [200, 200]);
  assert.equal(parts.length, 4); assert.equal(parts.map(p => p.text).join('\n\n').split(/\s+/).length, body.split(/\s+/).length);
  assert.equal(A.featureParts(body, 150).length, 2); assert.equal(A.featureParts(body, 0).length, 1); assert.equal(A.featureParts(body, 5000, [100]).length, 1);
  const f = B.makeBlock('feature', { body, split: 150, more: [200, 'x', 200.4, -1] }); assert.deepEqual(f.more, [200, 200]); assert.equal(B.makeBlock('feature', { body, more: [200] }).more, undefined);
  const mk = n => ({ meta: {}, design: { ...B.DESIGN_DEFAULT, pages: n }, blocks: [B.makeBlock('article', {}, 'a'), B.makeBlock('break', {}, 'p1'), B.makeBlock('break', {}, 'p2'), B.makeBlock('article', {}, 'b'), B.makeBlock('break', {}, 'p3'), B.makeBlock('article', {}, 'c')] });
  const breaks = n => B.applyOps(mk(n), []).doc.blocks.filter(b => b.type === 'break').length;
  assert.deepEqual([breaks(1), breaks(2), breaks(4), breaks(8)], [0, 1, 3, 3]);
  assert.equal(B.normalizeDoc({ design: { pages: 6 }, blocks: [] }, {}).design.pages, 6); assert.equal(B.normalizeDoc({ design: { pages: 5 }, blocks: [] }, {}).design.pages, 2);
  assert.deepEqual([B.pageName(0), B.pageName(1, 2, true), B.pageName(2, 4), B.pageName(0, 4, true)], ['side one', 'Side two', 'page 3', 'Page 1']);
});
await ok('looks and paper sizes keep the design consistent', async () => {
  const B = await import('../shared/blocks.js');
  assert.deepEqual(B.LOOKS.map(l => l.id), ['deadletter', 'pulp', 'shocker', 'broadsheet', 'roughcut', 'classic', 'fearlit', 'dossier']);
  assert.deepEqual(Object.entries(B.PAPERS).map(([k, p]) => k + ' ' + p.w + 'x' + p.h), ['letter 8.5x11', 'legal 8.5x14', 'tabloid 11x17', 'digest 5.5x8.5']);
  const d = (design) => B.normalizeDoc({ design, blocks: [] }, {}).design;
  assert.equal(d({ paper: 'tabloid', cols: 3 }).cols, 3); assert.equal(d({ paper: 'tabloid', cols: 2 }).cols, 4); assert.equal(d({ paper: 'digest', cols: 3 }).cols, 2); assert.equal(d({ paper: 'legal', cols: 6 }).cols, 3);
  assert.deepEqual([d({ theme: 'gothic' }).theme, d({ theme: 'gothic' }).look], ['ink', 'broadsheet']);       // the old Gothic theme lives on as a look
  assert.equal(d({ look: 'nope', paper: 'a4' }).look, 'classic'); assert.equal(d({ paper: 'a4' }).paper, 'letter');
  const op = B.applyOps({ meta: {}, design: d({}), blocks: [] }, [{ op: 'design', fields: { paper: 'digest', look: 'dossier' } }]).doc.design;
  assert.deepEqual([op.paper, op.cols, op.look], ['digest', 2, 'dossier']);
  for (const t of ['facts', 'numbers', 'timeline']) { const b = B.makeBlock(t, B.SEED[t]); assert.ok(B.blockHasGap(b)); assert.ok(B.GROUPS.find(g => g.name === 'Research').types.includes(t)); }
  assert.ok(B.TYPES.feature.fields.includes('sources')); assert.equal(B.makeBlock('feature', { sources: 'Interviews.' }).sources, 'Interviews.');
});
await ok('automatic pull quote: real speech from the middle, never when one is set', async () => {
  const A = await import('../shared/article.js');
  const fill = 'The shop was quiet that night and nobody expected anything to happen at all in the back room where the old ledgers are kept. '.repeat(4);
  const body = [fill, '“Too early to count,” she said, and “this one opens the piece and should not be picked at all today.”', fill, '## Part two', fill, 'She looked up. “I never sold a book I would not read twice myself.” Then she laughed.', fill, '“Short.” he said. “It was, in the end, a rather long and winding thing to say about nothing much, you know, and it kept going on,”', fill, fill].join('\n\n');
  const pick = A.pickPull(body);
  assert.equal(pick.text, 'I never sold a book I would not read twice myself.');
  const out = A.withAutoPull(body).split('\n\n'), at = out.findIndex(p => p.startsWith('> '));
  assert.equal(out[at], '> “I never sold a book I would not read twice myself.”'); assert.ok(!out[at - 1].startsWith('## ') && !out[at + 1].startsWith('## '));
  assert.equal(A.bodyWords(A.withAutoPull(body)), A.bodyWords(body));                    // running text is untouched
  assert.equal(A.pickPull(body + '\n\n> Mine'), null); assert.equal(A.withAutoPull(fill), fill); assert.equal(A.pickPull([fill, fill, fill, fill].join('\n\n')), null);
});
await ok('booklet: fold order and true-size sheets', async () => {
  const I = await import('../server/impose.js'); const { PDFDocument } = await import('@cantoo/pdf-lib');
  assert.deepEqual(I.bookletOrder(8).sides, [[8, 1], [2, 7], [6, 3], [4, 5]]); assert.deepEqual(I.bookletOrder(4).sides, [[4, 1], [2, 3]]);
  assert.deepEqual(I.bookletOrder(6), { pages: 8, sides: [[8, 1], [2, 7], [6, 3], [4, 5]] }); assert.equal(I.bookletOrder(2).pages, 4);
  for (const n of [4, 8, 12, 16]) { const flat = I.bookletOrder(n).sides.flat(); assert.deepEqual([...flat].sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i + 1)); for (const [l, r] of I.bookletOrder(n).sides) assert.equal(l + r, n + 1); }
  const src = await PDFDocument.create(); for (let i = 0; i < 6; i++) src.addPage([396, 612]).drawText('page ' + (i + 1), { x: 40, y: 500, size: 24 });
  const out = await I.imposeBooklet(await src.save());
  assert.deepEqual([out.sheets, out.blanks], [2, 2]);
  const made = await PDFDocument.load(out.bytes); assert.equal(made.getPageCount(), 4); assert.deepEqual(made.getPage(0).getSize(), { width: 792, height: 612 });
});
await ok('museum art: only public-domain works, with a credit line, from the museum only', async () => {
  const A = await import('../server/art.js');
  const r = await A.searchArt('skeleton');
  assert.equal(r.total, 692); assert.equal(r.items.length, 1);
  assert.deepEqual([r.items[0].title, r.items[0].artist], ["Cupid's Skeleton", 'José Guadalupe Posada']);
  assert.equal(r.items[0].credit, "José Guadalupe Posada, Cupid's Skeleton, ca. 1892. The Metropolitan Museum of Art, public domain.");
  assert.equal(A.artItem({ isPublicDomain: true, primaryImageSmall: 'x', primaryImage: 'https://evil.example/a.jpg' }), null);
  const img = await A.artImage(r.items[0].image); assert.equal(img.type, 'image/png'); assert.ok(img.buf.length > 20);
  await assert.rejects(() => A.artImage('https://example.com/a.jpg'), /Not a museum picture/); await assert.rejects(() => A.artImage('https://images.metmuseum.org/../etc/passwd'), /Not a museum picture/);
  await assert.rejects(() => A.searchArt('x'), /Type what the picture/);
});
await ok('proofreading: real mistakes flagged; names, titles, gaps and accepted words left alone', async () => {
  const L = await import('../server/lint.js');
  const doc = { meta: { name: 'The Fearful Flyer' }, blocks: [
    { id: 'a', type: 'article', headline: 'The notebook', body: 'Their was forty people. Tananarive Due and Stephen Graham Jones blurbed it, alot of readers loved *The Buffalo Hunter Hunter*. Thrillerdelphia is open sunday. [Fill this in]. It could of been better.\n\n!! A caption with teh typo | /a.jpg' },
    { id: 'b', type: 'callout', heading: 'Clean', body: '“People do not come here to be safe,” said Marcus Hale. “They come to be scared with company.”', url: 'https://thrillerdelphia.com/arguement' },
    { id: 'c', type: 'article', headline: 'Held', body: 'Their is a mistake here.', off: true }] };
  const r = await L.proofDoc(doc, { authors: 'Tananarive Due, Stephen Graham Jones', store: 'Thrillerdelphia', dictionary: 'blurbed' });
  assert.deepEqual(r.flags.map(f => f.bad + '>' + f.fix), ['Their>There', 'alot>a lot', 'sunday>Sunday', 'could of>could have']);
  assert.ok(r.flags.every(f => f.id === 'a' && f.field === 'body' && doc.blocks[0].body.slice(f.start, f.end) === f.bad));
  assert.equal((await L.proofText('A arguement broke out.')).find(f => f.bad === 'A')?.fix, 'An');
});
await ok('earlier versions are kept, restored without loss, and deleted issues come back', async () => {
  const B = await import('../shared/blocks.js');
  const made = await store.createIssue('blank'); const id = made.id;
  const v1 = await store.saveIssue(id, { ...made, blocks: [B.makeBlock('article', { headline: 'First draft', body: 'One two three.' }, 'a')] });
  assert.equal((await store.listHistory(id)).length, 1);                                  // the blank issue, kept before the first overwrite
  await store.saveIssue(id, { ...v1, blocks: [B.makeBlock('article', { headline: 'Second draft', body: 'Four.' }, 'a')] });
  assert.equal((await store.listHistory(id)).length, 1);                                  // within a quarter hour: no second copy
  const before = (await store.listHistory(id))[0];
  const back = await store.restoreHistory(id, before.at);
  assert.equal(back.blocks.length, made.blocks.length); assert.ok(!back.blocks.some(b => b.headline === 'Second draft'));   // the first version is current again
  const hist = await store.listHistory(id);
  assert.equal(hist.length, 2); assert.ok(hist.some(h => h.words === 1));                 // and "Second draft" was kept on the way
  await assert.rejects(() => store.restoreHistory(id, '123'), /no longer kept/); await assert.rejects(() => store.restoreHistory('../x', before.at), /no longer kept/);
  await store.deleteIssue(id);
  assert.equal(await store.getIssue(id), null); assert.ok((await store.listDeleted()).some(d => d.id === id));
  await store.restoreDeleted(id);
  assert.ok(await store.getIssue(id)); assert.ok(!(await store.listDeleted()).some(d => d.id === id));
});
await ok('design check: long article without subheads, and a page of nothing but text', async () => {
  const B = await import('../shared/blocks.js');
  const long = Array.from({ length: 12 }, () => 'word '.repeat(60).trim() + '.').join('\n\n');
  const doc = { design: { pages: 2, autoPull: false }, blocks: [B.makeBlock('feature', { headline: 'H', body: long }, 'f'), B.makeBlock('break', {}, 'k'), B.makeBlock('article', { headline: 'A', body: 'word '.repeat(200) }, 'a'), B.makeBlock('briefs', { heading: 'B', items: 'x: ' + 'word '.repeat(150) }, 'b')] };
  const r = B.preflight(doc).map(x => x.text);
  assert.ok(r.some(t => /720 words with no subheads/.test(t))); assert.ok(r.some(t => /^Side one is all running text/.test(t))); assert.ok(r.some(t => /^Side two is all running text/.test(t)));
  const fixed = { ...doc, design: { pages: 2 }, blocks: [B.makeBlock('feature', { headline: 'H', body: long.replace('\n\n', '\n\n## Part two\n\n') }, 'f'), doc.blocks[1], doc.blocks[2], B.makeBlock('numbers', { heading: 'N', items: '11 | minutes' }, 'n')] };
  assert.deepEqual(B.preflight(fixed), []);
  assert.equal(B.normalizeDoc({ design: {}, blocks: [] }, { qrDots: 6 }).design.qrDots, 6); assert.equal(B.normalizeDoc({ design: { qrDots: 5 }, blocks: [] }, {}).design.qrDots, 5);
});
await ok('isbn-10 converts to 13 for the store link', () => { assert.equal(books.isbn13('0593548981'), '9780593548981'); assert.ok(books.validIsbn('0593548981')); assert.ok(books.validIsbn('080442957X')); });
await ok('offline: says the databases were not reachable', async () => {
  const keep = globalThis.fetch; globalThis.fetch = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); };
  const e = await err(books.lookup('9781526687876')); globalThis.fetch = keep;
  assert.equal(e.status, 502); assert.match(e.message, /does not use the Anthropic key/);
});
await ok('article: rendered store-style markup gives paragraphs in order', () => {
  const { lines } = linesFrom('<main><div><h4>Blitzkid In-Store Appearance</h4><div><span>Monday</span></div><p>A Corpse With No Name Productions and <strong>Thrillerdelphia</strong> present BLITZKID.</p><p>Fans will have the chance to meet the band &amp; get <em>autographs</em>.</p><img src="/i/poster.jpg" width="800" alt="Poster"></div></main>', 'https://www.thrillerdelphia.com/events/1');
  assert.deepEqual(lines.map(l => l.kind), ['h', 'p', 'p', 'img']); assert.equal(lines[2].text, 'Fans will have the chance to meet the band & get *autographs*.'); assert.equal(lines[3].src, 'https://www.thrillerdelphia.com/i/poster.jpg');
});
await ok('big sheet: Tabloid by default, a rail beside wider columns, stories as modules', async () => {
  const B = await import('../shared/blocks.js');
  const fresh = B.blankDoc({}).design;
  assert.deepEqual([fresh.paper, fresh.pages, fresh.cols, fresh.rail], ['tabloid', 2, 4, 'auto']);
  // an issue saved before paper sizes existed is still a Letter issue
  assert.deepEqual([B.normalizeDoc({ design: { bodyPt: 9.5 }, blocks: [] }, {}).design.paper, B.normalizeDoc({ design: { bodyPt: 9.5 }, blocks: [] }, {}).design.cols], ['letter', 3]);
  const r = B.railOf({ paper: 'tabloid', cols: 4 });
  assert.ok(r.w > 1.6 && r.w <= 2 && r.cols === 3);
  assert.equal(B.railOf({ paper: 'tabloid', cols: 4, rail: 'off' }), null); assert.equal(B.railOf({ paper: 'tabloid', cols: 3 }), null); assert.equal(B.railOf({ paper: 'letter', cols: 4 }), null);
  const story = n => B.makeBlock('article', { headline: 'H', body: Array(n).fill('word').join(' ') });
  const tab = { paper: 'tabloid', cols: 4 }, let_ = { paper: 'letter', cols: 3 };
  assert.deepEqual([60, 150, 300, 500].map(n => B.storyCols(story(n), 4, tab)), [0, 2, 3, 4]);       // a short note stays in a column; longer stories take more columns
  assert.deepEqual([150, 300, 500].map(n => B.storyCols(story(n), 3, tab)), [2, 2, 3]);
  assert.equal(B.storyCols(story(300), 3, let_), 0);                                                 // Letter keeps its column articles
  assert.equal(B.storyCols({ ...story(300), shape: 'wide' }, 3, let_), 2); assert.equal(B.storyCols({ ...story(300), shape: 'column' }, 4, tab), 0);
  assert.ok(B.storyHalf(story(150), 4, tab)); assert.ok(!B.storyHalf(story(300), 4, tab)); assert.ok(!B.storyHalf(story(150), 3, tab));
  // the rail: the fullest set that fits, never over, and nothing if the short items cannot fill it
  const c = (id, h, first) => ({ id, h, first });
  assert.deepEqual(B.pickRail([c('a', 400), c('b', 300), c('c', 250), c('d', 120)], 1000, 10), ['a', 'b', 'c']);
  assert.deepEqual(B.pickRail([c('a', 400), c('b', 300)], 1000, 10), ['a', 'b']);
  assert.deepEqual(B.pickRail([c('a', 300), c('b', 200)], 1000, 10), []);                             // half a rail is no rail
  assert.deepEqual(B.pickRail([c('a', 1200), c('b', 100)], 1000, 10), []);
  assert.deepEqual(B.pickRail([c('a', 480), c('b', 480, true), c('c', 480, true)], 1000, 10), ['b', 'c']);   // side-one blocks preferred at equal fill
  // layout state survives a save: rail, shape, and the story budget fields
  const kept = B.makeBlock('article', { headline: 'H', body: 'x', shape: 'wide', status: 'draft', target: 240, brief: 'Ask about the swap', checked: ['name:dana reyes', 'name:dana reyes'] });
  assert.deepEqual([kept.shape, kept.status, kept.target, kept.brief, kept.checked], ['wide', 'draft', 240, 'Ask about the swap', ['name:dana reyes']]);
  assert.equal(B.makeBlock('list', { rail: true }).rail, true); assert.equal(B.makeBlock('article', { rail: true }).rail, undefined); assert.equal(B.makeBlock('list', { status: 'draft' }).status, undefined);
  assert.equal(B.targetOf(kept), 240); assert.equal(B.targetOf(B.makeBlock('lead', {})), 320);
  assert.deepEqual(B.normalizeDoc({ design: { paper: 'tabloid', headUp: [1, 1.3, 9], even: true, rail: 'on', maxPt: 11, edgeQr: 'ok' }, blocks: [] }, {}).design.headUp, [1, 1.3, 1]);
  assert.equal(B.normalizeDoc({ design: { paper: 'tabloid' }, blocks: [] }, { edgeQr: 'weak' }).design.edgeQr, 'weak');
});
await ok('writers’ desk: facts found without AI, assignment sheet, sheet capacity, ink cost', async () => {
  const D = await import('../shared/desk.js'); const B = await import('../shared/blocks.js');
  const text = 'The first time the lights went out, nobody screamed. That is the detail Dana Reyes keeps coming back to, three years on.\n\nIt was a Friday in October, and forty people were packed into a room built for twelve.\n\n“I never believed a room could hold its breath until that night,” Reyes said.\n\n## What the ledger shows\n\nSales doubled. The list passed a thousand by Christmas. Stephen Graham Jones signed *The Buffalo Hunter Hunter* on December 12, 2026 for $28.99 and 15% of the room left early, said Marcus Hale, who has worked the floor since 2023.';
  const f = D.facts(text), of = k => f.filter(x => x.kind === k).map(x => x.text);
  assert.deepEqual(of('name').filter(n => n !== 'Christmas'), ['Dana Reyes', 'Stephen Graham Jones', 'Marcus Hale']);       // "Reyes" alone and sentence openers are not listed
  assert.deepEqual(of('title'), ['The Buffalo Hunter Hunter']);
  assert.deepEqual(of('date'), ['Friday in October', 'December 12, 2026', '2023']);
  for (const n of ['three years', 'forty people', 'twelve', 'doubled', '$28.99', '15%']) assert.ok(of('number').includes(n), n);
  assert.ok(!of('number').includes('12') && !of('number').includes('2026'));                                               // a date's own figures are not listed twice
  assert.deepEqual(of('quote'), ['I never believed a room could hold its breath until that night']);
  assert.ok(f.every(x => x.key === x.kind + ':' + x.text.toLowerCase() && x.context.length > 10));
  assert.deepEqual(D.facts(''), []); assert.deepEqual(D.facts('!! /assets-user/a.jpg | A caption with Dana Reyes'), []);
  const b = B.makeBlock('feature', { headline: 'Eleven Minutes', body: text, checked: ['name:dana reyes', 'gone:x'] });
  assert.deepEqual(D.factCount(b), { total: D.blockFacts(b).length, checked: 1 });
  const doc = { meta: { name: 'The Fearful Flyer', issue: '10', date: 'December 2026' }, design: { pages: 2 }, blocks: [b,
    B.makeBlock('article', { headline: 'The Swap', byline: 'By Priya Nand', body: 'x '.repeat(90), status: 'draft', target: 250, brief: 'Two quotes from regulars.' }),
    B.makeBlock('list', { heading: 'Best sellers', items: 'A | B | C' }), B.makeBlock('article', { headline: '', body: '' })] };
  const sheet = D.assignmentSheet(doc);
  assert.ok(sheet.startsWith('The Fearful Flyer, No. 10 (December 2026)\nStory assignments'));
  assert.ok(sheet.includes('2. Article: The Swap\n   Writer: Priya Nand   Length: about 250 words   Status: Draft in   Written so far: 90 words\n   Brief: Two quotes from regulars.'));
  assert.ok(sheet.includes('3. Article: (no working title yet)\n   Writer: not assigned   Length: about 180 words   Status: Not set') && !sheet.includes('Best sellers'));
  // what the sheet holds, worked back from how full it measured: larger type means the same words would take less room at 10 pt
  const words = doc.blocks.reduce((n, x) => n + B.blockWords(x), 0);
  assert.equal(D.sheetWords(doc, { pages: 2, fill: [100, 50], pt: 10 }).holds, Math.round(words / 0.75 / 10) * 10);
  assert.ok(D.sheetWords(doc, { pages: 2, fill: [100, 100], pt: 11, roomy: true }).room > words * 0.2);
  assert.equal(D.sheetWords(doc, { pages: 2, fill: [100, 100], pt: 9.5 }).room, 0); assert.equal(D.sheetWords(doc, null).holds, 0);
  // ink: rated pages are Letter pages at 5% cover, so Tabloid at 10% on both sides is eight rated pages a copy
  const c = D.inkCost([10, 10], B.PAPERS.tabloid, { inkPrice: 44, inkYield: 1100, copies: 150 });
  assert.deepEqual([c.rated, Math.round(c.each * 100), Math.round(c.run), Math.round(c.cartridges * 100) / 100], [8, 32, 48, 1.09]);
  assert.equal(D.inkCost([10], B.PAPERS.letter, { inkPrice: 0, inkYield: 1100 }), null);
});
await ok('editor’s read: only the writer’s own sentences come back', async () => {
  const { ownSentences } = await import('../server/ai.js');
  const draft = 'The lights went out.  Nobody\nscreamed. “Forty people,” she said.';
  assert.deepEqual(ownSentences([{ sentence: 'Nobody screamed.', why: 'Repeats.' }, { sentence: 'Nobody shouted at all.', why: 'x' }, { sentence: 'short', why: 'x' }, null], draft), [{ sentence: 'Nobody screamed.', why: 'Repeats.' }]);
  assert.deepEqual(ownSentences('nope', draft), []);
});
await ok('export: nothing see-through is left in the PDF, and grey pictures are stored as grey', async () => {
  const zlib = await import('node:zlib');
  const { PDFDocument, PDFName, PDFRawStream } = await import('@cantoo/pdf-lib');
  const { cleanPDF, inspectPDF } = await import('../server/pdfclean.js');
  // a small PNG writer, so the test owns its pictures
  const crc = buf => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body)); return Buffer.concat([len, body, sum]); };
  const png = (w, h, at) => { const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(at(x, y), y * (w * 4 + 1) + 1 + x * 4);
    const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); };
  const W = 40, H = 30;
  const framed = png(W, H, (x, y) => { const inside = x >= 3 && x < W - 2 && y >= 4 && y < H - 1, v = 10 + x * 5; return inside ? [v, v, v, 255] : [0, 0, 0, 0]; });   // what the browser makes of a filtered picture
  const holed = png(W, H, (x, y) => Math.hypot(x - 20, y - 15) < 6 ? [0, 0, 0, 0] : [200, 20, 0, 255]);                                                             // a logo with a see-through middle
  const solid = png(W, H, (x, y) => [x * 6, 40, 200, 255]);
  const doc = await PDFDocument.create(); const page = doc.addPage([400, 300]);
  let y = 200; for (const p of [framed, holed, solid]) { page.drawImage(await doc.embedPng(p), { x: 20, y, width: 80, height: 60 }); y -= 80; }
  page.drawText('The Fearful Flyer', { x: 150, y: 250, size: 18 });
  const before = Buffer.from(await doc.save({ useObjectStreams: false }));
  assert.ok((await inspectPDF(before)).issues.includes('a transparency mask'));
  const { bytes, report } = await cleanPDF(before);
  assert.deepEqual([report.images, report.masksRemoved, report.flattened, report.onWhite, report.toGrey, report.issues], [3, 2, 2, 1, 1, []]);
  const after = await inspectPDF(bytes);
  assert.deepEqual([after.pages, after.issues, after.images.map(i => i.mask), after.images.map(i => i.space).sort()], [1, [], [false, false, false], ['DeviceGray', 'DeviceRGB', 'DeviceRGB']]);
  // the pixels: the empty frame took the picture's own edge colour; the see-through middle of the logo became white paper
  const out = await PDFDocument.load(bytes), N = s => PDFName.of(s), imgs = [];
  for (const [, o] of out.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream && o.dict.lookup(N('Subtype')) === N('Image')) imgs.push({ grey: o.dict.lookup(N('ColorSpace')) === N('DeviceGray'), px: zlib.inflateSync(Buffer.from(o.contents)) });
  const g = imgs.find(i => i.grey).px;
  assert.equal(g.length, W * H);
  assert.deepEqual([g[0], g[5 * W + 0], g[10 * W + 10], g[0 * W + 20], g[(H - 1) * W + (W - 1)]], [10 + 3 * 5, 10 + 3 * 5, 10 + 10 * 5, 10 + 20 * 5, 10 + (W - 3) * 5]);
  const logo = imgs.find(i => !i.grey && i.px[0] === 200).px;
  assert.deepEqual([[...logo.subarray(0, 3)], [...logo.subarray((15 * W + 20) * 3, (15 * W + 20) * 3 + 3)]], [[200, 20, 0], [255, 255, 255]]);
  // cleaning a clean file changes nothing, and other kinds of transparency are reported, not hidden
  assert.deepEqual((await cleanPDF(bytes)).report, { images: 3, masksRemoved: 0, flattened: 0, toGrey: 0, issues: [] });
  const faint = await PDFDocument.create(); faint.addPage([200, 200]).drawRectangle({ x: 10, y: 10, width: 50, height: 50, opacity: 0.5 });
  assert.deepEqual((await cleanPDF(Buffer.from(await faint.save()))).report.issues, ['see-through ink (opacity under 100%)']);
});
await ok('next issue: dated the month after the one copied, never in the past, numbered after the highest', async () => {
  const B = await import('../shared/blocks.js');
  const mk = (issue, date) => ({ meta: { name: 'T', issue, date }, design: {}, blocks: [] });
  const dec = new Date(2026, 11, 16);
  const nx = (src, hi) => { const m = B.nextIssue(src, dec, hi).doc.meta; return m.issue + ' ' + m.date; };
  assert.equal(nx(mk('1', 'December 2026'), 1), '2 January 2027');
  assert.equal(nx(mk('2', 'January 2027'), 2), '3 February 2027');           // used to fall back to December
  assert.equal(nx(mk('1', 'December 2026'), 3), '4 January 2027');           // copying an old issue still takes the next free number
  assert.equal(nx(mk('5', 'June 2026'), 5), '6 December 2026');              // an old issue: this month, not last July
  assert.equal(nx(mk('7', 'Dec 2027'), 7), '8 January 2028');
  assert.equal(nx(mk('2', 'Winter special'), 2), '3 December 2026');         // a date line that is not a month
  assert.deepEqual([B.monthOf('January 2027'), B.monthOf('sept. 2026'), B.monthOf('2027')], [2027 * 12, 2026 * 12 + 8, null]);
});
await ok('fit to the page: sentences split safely, cuts only remove, the full text is kept', async () => {
  const T = await import('../shared/trim.js'), B = await import('../shared/blocks.js');
  const body = 'Dr. Seward arrived at 4 p.m. Friday with 3.5 litres of coffee. “It was cold. It was very cold,” she said. Nobody argued! Was it over? It was not.\n\n## After\n\nThe U.S. edition sold out. He left.\n\n> A pull quote here.\n\n!! shop.jpg | The shop\n\nLast paragraph stays short.';
  const us = T.units(body);
  assert.deepEqual(us.map(u => u.kind), ['text', 'text', 'text', 'text', 'text', 'sub', 'text', 'text', 'pull', 'pic', 'text']);
  assert.equal(us[0].text, 'Dr. Seward arrived at 4 p.m. Friday with 3.5 litres of coffee.');      // abbreviations and decimals do not end a sentence
  assert.equal(us[1].text, '“It was cold. It was very cold,” she said.');                              // a quotation is one piece
  assert.equal(T.rebuild(us, new Set()), body);                                                        // nothing cut: the text comes back unchanged
  assert.equal(us[9].words, 0); assert.equal(T.wordsLeft(us, new Set()), T.wordCount(body) - 7);       // picture lines and marks are not counted as copy
  const end = T.cutFromEnd(us, 32); assert.ok(T.wordsLeft(us, end) <= 32); assert.ok(!end.has(0));     // from the bottom, never the opening
  assert.ok(!T.cutFromEnd(us, 1).has(4));
  const out = T.rebuild(us, new Set([6, 7, 8, 9, 10]));
  assert.ok(!out.includes('## After')); assert.ok(out.endsWith('It was not.'));                        // a subhead with nothing under it goes too
  for (const w of T.rebuild(us, new Set([2, 3])).split(/\s+/)) assert.ok(body.includes(w));            // what stays is what was written
  const b = B.makeBlock('article', { headline: 'H', body: 'Short now.', uncut: 'The long original text.' });
  assert.equal(b.uncut, 'The long original text.');
  assert.equal(B.makeBlock('article', { ...b, uncut: undefined }).uncut, undefined);
  assert.equal(B.makeBlock('article', { ...b, body: b.uncut }).uncut, undefined);                      // restored: nothing left to keep
});
await ok('site: owner setup, writers by invite, sign-in lockout, sessions end on sign-out', async () => {
  const A = await import('../server/auth.js'), fsx = await import('node:fs'), pth = await import('node:path');
  for (const f of ['users.json', 'sessions.json', 'first-start.json']) fsx.rmSync(pth.join(process.env.FLYER_DATA, f), { force: true });
  assert.equal(await A.setupState(), 'open');                                                                          // a new site: no code for the first half hour
  process.env.SETUP_CODE = 'code-for-tests';
  assert.equal(await A.setupState(), 'code');
  assert.equal(await A.setupNeeded(), 'code-for-tests');
  assert.equal((await err(A.createOwner({ code: 'wrong', name: 'Anthony', password: 'long enough password' }))).status, 403);
  assert.match((await err(A.createOwner({ code: 'code-for-tests', name: 'Anthony', password: 'short' }))).message, /10 characters/);
  const owner = await A.createOwner({ code: 'code-for-tests', name: ' Anthony ', password: 'long enough password' });
  assert.deepEqual([owner.name, owner.role], ['anthony', 'owner']);
  assert.equal(await A.setupState(), ''); assert.equal(await A.setupNeeded(), ''); assert.equal((await err(A.createOwner({ code: 'code-for-tests', name: 'x2', password: 'long enough password' }))).status, 409);
  const raw = fsx.readFileSync(pth.join(process.env.FLYER_DATA, 'users.json'), 'utf8'); assert.ok(!raw.includes('long enough password'));
  const inv = await A.addUser({ name: 'Dana' });
  assert.equal(inv.user.pending, true); assert.equal((await err(A.addUser({ name: 'dana' }))).status, 409);
  assert.equal((await err(A.login({ name: 'dana', password: 'anything at all', ip: '9.9.9.9' }))).status, 401);       // no password yet
  assert.equal((await A.inviteInfo(inv.invite)).name, 'dana');
  const w = await A.acceptInvite({ token: inv.invite, password: 'writer password 1' });
  assert.equal((await err(A.acceptInvite({ token: inv.invite, password: 'writer password 2' }))).status, 404);         // one use
  assert.equal((await A.sessionUser(w.token)).role, 'writer'); assert.equal(await A.sessionUser('made-up'), null);
  await A.logout(w.token); assert.equal(await A.sessionUser(w.token), null);
  const s1 = await A.login({ name: 'DANA', password: 'writer password 1', ip: '1.1.1.1' });
  const re = await A.resetUser(inv.user.id); assert.equal(await A.sessionUser(s1.token), null);                         // a new link signs them out
  assert.equal((await err(A.login({ name: 'dana', password: 'writer password 1', ip: '1.1.1.1' }))).status, 401); assert.ok(re.invite);
  for (let i = 0; i < 5; i++) await err(A.login({ name: 'anthony', password: 'wrong wrong wrong', ip: '2.2.2.2' }));
  assert.equal((await err(A.login({ name: 'anthony', password: 'long enough password', ip: '2.2.2.2' }))).status, 429);  // locked even with the right one
  assert.ok((await A.login({ name: 'anthony', password: 'long enough password', ip: '3.3.3.3' })).token);
  assert.equal((await err(A.removeUser(owner.id))).status, 400); await A.removeUser(inv.user.id); assert.equal((await A.listUsers()).length, 1);
  const sealed = A.vault.enc('sk-secret-value'); assert.ok(!sealed.includes('sk-secret')); assert.equal(A.vault.dec(sealed), 'sk-secret-value');
});
await ok('team: roles, pausing, invite links kept, password links by email only', async () => {
  const A = await import('../server/auth.js');
  const owner = (await A.listUsers()).find(u => u.role === 'owner');
  assert.match((await err(A.addUser({ name: 'Sam', email: 'not an email' }))).message, /email/);
  assert.match((await err(A.addUser({ name: 'Sam', role: 'owner' }))).message, /editor, writer or viewer/);
  const a = await A.addUser({ name: 'Sam', email: 'Sam@Example.com', role: 'editor' });
  assert.deepEqual([a.user.email, a.user.role, a.user.pending], ['sam@example.com', 'editor', true]);
  assert.equal((await A.inviteLink(a.user.id)).invite, a.invite);                                                      // the same link can be shown again
  assert.equal((await err(A.addUser({ name: 'Sam2', email: 'sam@example.com' }))).status, 409);
  const s = await A.acceptInvite({ token: a.invite, password: 'sam password 12' });
  assert.equal((await err(A.inviteLink(a.user.id))).status, 400);
  assert.ok(A.canManage(s.user)); assert.ok(!A.canManage({ role: 'writer' })); assert.ok(!A.canManage({ role: 'viewer' }));
  assert.ok((await A.login({ name: 'sam@example.com', password: 'sam password 12', ip: '5.5.5.5' })).token);           // name or email
  assert.equal((await err(A.updateUser(owner.id, { role: 'viewer' }, s.user))).status, 400);                           // nobody demotes the owner
  assert.equal((await err(A.updateUser(a.user.id, { role: 'viewer' }, s.user))).status, 400);                          // or changes their own access
  assert.equal((await A.updateUser(a.user.id, { role: 'viewer' }, owner)).role, 'viewer');
  assert.equal((await A.updateUser(a.user.id, { paused: true }, owner)).paused, true);
  assert.equal(await A.sessionUser(s.token), null);                                                                    // pausing signs them out
  assert.equal((await err(A.login({ name: 'sam', password: 'sam password 12', ip: '6.6.6.6' }))).status, 401);
  assert.equal(await A.startReset('sam'), null);                                                                       // no link for a paused account
  await A.updateUser(a.user.id, { paused: false }, owner);
  assert.equal(await A.startReset('nobody'), null); assert.equal(await A.startReset('anthony'), null);                 // no email on the account, no link
  const r = await A.startReset('SAM@example.com'); assert.equal(r.user.email, 'sam@example.com');
  assert.ok((await A.login({ name: 'sam', password: 'sam password 12', ip: '6.6.6.6' })).token);                       // the old password works until the link is used
  assert.equal((await A.inviteInfo(r.token)).reset, true);
  await A.acceptInvite({ token: r.token, password: 'a brand new password' });
  assert.equal((await err(A.login({ name: 'sam', password: 'sam password 12', ip: '7.7.7.7' }))).status, 401);
  assert.equal((await err(A.setOwnEmail(owner.id, { email: 'me@example.com', current: 'wrong' }))).status, 403);
  assert.equal((await A.setOwnEmail(owner.id, { email: 'me@example.com', current: 'long enough password' })).email, 'me@example.com');
  await A.removeUser(a.user.id, owner);
});
await ok('site: lookups refuse addresses on the server or its private network', async () => {
  const G = await import('../server/netguard.js');
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1']) assert.ok(G.privateIp(ip), ip);
  for (const ip of ['8.8.8.8', '93.184.216.34', '172.32.0.1', '2606:4700::1111']) assert.ok(!G.privateIp(ip), ip);
  for (const u of ['http://127.0.0.1:4747/api/state', 'http://localhost/', 'http://[::1]/', 'http://169.254.169.254/latest/', 'file:///etc/passwd', 'http://intranet/', 'http://user:pw@example.com/', 'http://printer.local/']) assert.ok(await err(G.assertPublic(u)), u);
  assert.equal((await G.assertPublic('https://example.com/a')).hostname, 'example.com');
  G.setResolver(async () => [{ address: '10.0.0.5', family: 4 }]);                                                      // a public-looking name that points inside
  assert.ok(await err(G.assertPublic('https://sneaky.example.com/')));
  G.setResolver(async () => [{ address: '93.184.216.34', family: 4 }]);
});
await ok('two people: a save made from an older version is refused unless told to go ahead', async () => {
  const S = await import('../server/store.js');
  const d = await S.createIssue('blank');
  const a = await S.saveIssue(d.id, d, { name: 'dana', base: d.updatedAt });
  assert.equal(a.editedBy, 'dana');
  const e = await err(S.saveIssue(d.id, d, { name: 'anthony', base: d.updatedAt }));
  assert.deepEqual([e.status, e.code], [409, 'CONFLICT']); assert.match(e.message, /dana saved this issue/);
  assert.equal((await S.saveIssue(d.id, d, { name: 'anthony', base: d.updatedAt, force: true })).editedBy, 'anthony');
  assert.ok((await S.saveIssue(d.id, d, { name: 'anthony', base: (await S.getIssue(d.id)).updatedAt })).updatedAt);
});
console.log(`\n${n} passed` + (process.exitCode ? ', SOME FAILED' : ''));
