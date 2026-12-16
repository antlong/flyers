// The layout engine. No AI: it renders trial copies of the issue off screen,
// measures them, and searches for the arrangement that prints the most
// content at the most readable size.
//
// Order of preference:
//   1. everything fits as arranged, at the largest text;
//   2. the feature takes side one and carries over, the rest goes behind it,
//      reordered if that packs the columns better;
//   3. space-saving steps, mildest first (tighter spacing, compact masthead,
//      smaller photos, fewer pull quotes, smaller text down to the limit);
//   4. lists that can spare rows (book lists, films, music, reader lines) are
//      shortened before anything is dropped;
//   5. only then are blocks held back: unfilled placeholders first, then by
//      priority; afterwards every held block is tried again in case it fits.
import { makeBlock, blockHasGap, blockWords, blockTitle, TYPES, SHEDS, rowCount, railOf, RAILS, paperOf, pickRail } from '@shared/blocks.js';
import { bodyWords, photos } from '@shared/article.js';

const HOLD_ORDER = ['filler', 'music', 'films', 'briefs', 'list', 'puzzle', 'article', 'review', 'timeline', 'overheard', 'voices', 'art', 'numbers', 'facts', 'poll', 'events', 'lead', 'slip', 'callout', 'ads'];
const SPLITTABLE = new Set(['article', 'briefs', 'lead']);
const ABORT = Symbol('abort');
const STEPS = [
  { bodyPt: 10 }, { bodyPt: 9.75 }, { bodyPt: 9.5 }, { bodyPt: 9.25 },
  { density: 'compact' }, { heads: 'plain', need: 'headFit' }, { bodyPt: 9 },
  { mast: 'compact', need: 'mayMast' }, { photos: 'small', need: 'mayPhotos' }, { bodyPt: 8.75 },
  { pulls: 'one', need: 'mayPulls' }, { bodyPt: 8.5 },
  { pulls: 'none', need: 'mayPulls' }, { lead: 'tight' }, { bodyPt: 8.25 }, { bodyPt: 8 }
];

// The list of designs to try, roomiest first.
export function ladder(design) {
  const min = design.minPt || 8.5;
  let cur = { density: 'regular', lead: 'normal', heads: design.headFit === false ? 'plain' : 'fit',
    mast: design.mayMast === false ? design.mast : 'large',
    photos: design.mayPhotos === false ? design.photos || 'large' : 'large',
    pulls: design.mayPulls === false ? design.pulls || 'all' : 'all' };
  const out = [];
  for (const { need, ...s } of STEPS) {
    if (need && design[need] === false) continue;
    if (s.bodyPt && s.bodyPt < min) continue;
    cur = { ...cur, ...s };
    if (cur.bodyPt) out.push({ ...cur });
  }
  return out;
}
const keyOf = c => [c.bodyPt, c.density, c.mast, c.photos, c.pulls, c.lead, c.heads].join('/');
// When an issue runs short the same steps are taken the other way: more air, then larger text.
export function growLadder(design, top) {
  const out = [{ ...top, density: 'roomy' }];
  for (let pt = top.bodyPt + 0.25; pt <= (design.maxPt || 11) + 0.001; pt += 0.25) out.push({ ...top, density: 'roomy', bodyPt: pt });
  return out;
}

export async function runLayout(src, trial, alive = () => true) {
  const design = src.design;
  const P = design.pages || 2;
  const fits = st => st.length > 0 && st.length <= P && st.every(p => !p.over);
  const badness = st => st.reduce((n, p) => n + (p.over ? 1 + p.overBy : 0), 0) + Math.max(0, st.length - P) * 5;
  const cfgs = ladder(design);
  const cache = new Map(), splits = new Map(), rails = new Map();
  const rail = railOf(design), big = paperOf(design).w > 9;
  let trials = 0;
  const run = async d => { if (!alive()) throw ABORT; trials++; return trial(d); };
  const withCfg = (d, c) => ({ ...d, design: { ...d.design, ...c } });

  // Start from the content alone: forget earlier holds and splits.
  let blocks = src.blocks.map(b => { const c = { ...b }; delete c.off; delete c.split; delete c.more; delete c.cap; delete c.rail; return c; });
  if (!blocks.some(b => b.type === 'feature')) {
    const long = blocks.find(b => b.type === 'lead' && bodyWords(b.body) > 450);
    if (long) blocks = [makeBlock('feature', { ...long, format: 'story' }, long.id), ...blocks.filter(b => b.id !== long.id)];
  }
  const brk = blocks.find(b => b.type === 'break') || makeBlock('break');
  const brkAt = blocks.findIndex(b => b.type === 'break');
  const sideOne = new Set(blocks.slice(0, brkAt < 0 ? blocks.length : brkAt).map(b => b.id));
  const T0 = { ...src, design: { ...design, even: false, headUp: [] }, blocks };
  const inOne = b => b.rail || sideOne.has(b.id);

  // ---- the rail ----
  // On a big sheet page one carries a narrow rail of short items beside the
  // stories. Which items: measured at the rail's own width, then the set that
  // fills it best. They are fixed to page one; the rest is arranged as usual.
  async function railFor(T, cfg) {
    const live = T.blocks.filter(b => !b.off);
    const cands = live.filter(b => RAILS.has(b.type) && !b.anchor && !b.wide && !(b.type === 'events' && rowCount(b) > 5));
    if (cands.length < 2) return [];
    const pins = live.filter(b => b.anchor && b.type !== 'feature' && sideOne.has(b.id) && brkAt >= 0);
    const key = keyOf(cfg) + '|' + cands.map(b => b.id + (b.cap ? '~' + b.cap : '')).join() + '|' + pins.map(b => b.id).join();
    if (rails.has(key)) return rails.get(key);
    const probe = ids => run({ ...T, design: { ...T.design, ...cfg, skyHold: true }, blocks: [...pins, ...cands.filter(b => ids.has(b.id)).map(b => ({ ...b, rail: true }))] });
    const m = await probe(new Set(cands.map(b => b.id)));
    const H = m.sizes.railH[0] || 0, gap = { compact: 0.09, regular: 0.13, roomy: 0.17 }[cfg.density] * 96;
    let ids = H ? pickRail(cands.map(b => ({ id: b.id, h: m.sizes.area[b.id] || 0, first: brkAt >= 0 && sideOne.has(b.id) })).filter(c => c.h > 0), H, gap) : [];
    // Confirmed by measuring: if the chosen set runs over after all, the last block steps out.
    for (let guard = 0; ids.length > 1 && guard < 3; guard++) {
      const t = await probe(new Set(ids));
      if (!t.st[0]?.rail?.over) break;
      ids = ids.slice(0, -1);
    }
    if (ids.length < 2) ids = [];
    rails.set(key, ids);
    return ids;
  }
  // Rail blocks are marked and brought to side one, just ahead of the page break.
  const withRail = (T, ids) => {
    const set = new Set(ids);
    const picked = T.blocks.filter(b => set.has(b.id)).map(b => ({ ...b, rail: true })), rest = T.blocks.filter(b => !set.has(b.id));
    const at = rest.findIndex(b => b.type === 'break');
    return { ...T, blocks: at < 0 ? [...rest, ...picked] : [...rest.slice(0, at), ...picked, ...rest.slice(at)] };
  };

  // Different running orders for a side: wide strips first, then boxes that
  // cannot break across columns (tallest first), with breakable copy used as fill.
  const orders = (list, sizes) => {
    const h = b => sizes.area[b.id] || 0;
    const wide = list.filter(b => b.wide && !b.anchor), pinned = list.filter(b => b.anchor);
    const rest = list.filter(b => !b.anchor && !(b.wide));
    const solid = rest.filter(b => !SPLITTABLE.has(b.type)), soft = rest.filter(b => SPLITTABLE.has(b.type));
    const desc = [...solid].sort((a, b) => h(b) - h(a)), asc = [...solid].sort((a, b) => h(a) - h(b));
    const all = [[...wide, ...desc, ...soft, ...pinned], [...wide, ...soft, ...desc, ...pinned], [...wide, ...asc, ...soft, ...pinned], [...soft, ...desc, ...wide, ...pinned]];
    const seen = new Set([list.map(b => b.id).join()]);
    return all.filter(o => { const k = o.map(b => b.id).join(); if (seen.has(k)) return false; seen.add(k); return true; });
  };

  // ---- more than two pages ----
  // The feature opens the issue and runs on, a page-sized part at a time, for
  // as many pages as it needs. Everything else follows in the order given,
  // each page filled before the next is started. Blocks pinned to the foot of
  // page one stay there; other pinned blocks go to the foot of the last page.
  const pageBreak = i => makeBlock('break', {}, 'pb' + i);
  async function paginate(d0, cfg) {
    const feat = d0.blocks.find(b => b.type === 'feature');
    const others = d0.blocks.filter(b => b.type !== 'feature' && b.type !== 'break');
    // With no page break in the issue yet, pinned blocks belong on the back page.
    const first = b => brkAt >= 0 && sideOne.has(b.id);
    const pin1 = others.filter(b => b.rail || (b.anchor && first(b))), pinEnd = others.filter(b => !b.rail && b.anchor && !first(b));
    const flowing = others.filter(b => !b.anchor && !b.rail);
    const assemble = (cuts, groups) => {
      const f = feat ? [cuts.length ? { ...feat, split: cuts[0], more: cuts.slice(1) } : feat] : [];
      const g = groups.map(x => x.slice());
      while (g.length > 1 && !g[g.length - 1].length) g.pop();
      g[g.length - 1] = [...g[g.length - 1], ...pinEnd];
      return { ...d0, blocks: g.flatMap((x, i) => i ? [pageBreak(i), ...x] : [...f, ...pin1, ...x]) };
    };
    const fail = (doc, m) => ({ ok: false, doc, cfg, ...m });

    // 1. Cut the feature into pages.
    let cuts = [], last = 0, lastFree = 1;
    if (feat) {
      const sk = 'multi|' + keyOf(cfg) + '|' + pin1.filter(b => !b.off).map(b => b.id + (b.rail ? 'r' : '')).join();
      // Measured with room kept for the teasers the finished page one will carry.
      const alone = c => ({ ...d0, design: { ...d0.design, skyHold: true }, blocks: [c.length ? { ...feat, split: c[0], more: c.slice(1) } : feat, ...pin1] });
      if (splits.has(sk)) cuts = splits.get(sk);
      else {
        const total = bodyWords(feat.body);
        let used = 0;
        for (let page = 0; ; page++) {
          const m = await run(alone(cuts));
          if (!m.st[page] || !m.st[page].over) break;
          if (page >= P - 1) return fail(alone(cuts), m);                       // the article alone is longer than the issue
          const left = total - used;
          const ok = async k => { const t = await run(alone([...cuts, k])); return !t.st[page].over; };
          const est = Math.max(60, Math.min(left - 1, Math.round(left / (1 + m.st[page].overBy) * 0.94)));
          let lo = 40, hi = left - 1, best = 0;
          if (await ok(est)) { best = est; lo = est + 1; const up = Math.min(hi, Math.round(est * 1.08)); if (up > est && await ok(up)) { best = up; lo = up + 1; } else hi = up - 1; } else hi = est - 1;
          while (lo <= hi) { const mid = (lo + hi + 1) >> 1; if (await ok(mid)) { best = mid; lo = mid + 1; } else hi = mid - 1; }
          if (!best) return fail(alone(cuts), m);
          cuts = [...cuts, best]; used += best;
        }
        splits.set(sk, cuts);
      }
      const m = await run(alone(cuts));
      last = cuts.length; lastFree = m.st[last] ? m.st[last].free : 1;
      if (m.st.some(p => p.over) || m.st.length > P) return fail(alone(cuts), m);
    }

    // 2. Measure every other block and the room on each kind of page.
    const probe = await run({ ...d0, blocks: [...pin1, pageBreak(1), ...flowing, pageBreak(2), ...pinEnd] });
    const area = b => b.off ? 0 : probe.sizes.area[b.id] || 0;
    const capFirst = probe.sizes.cap[0] || 1, capPage = probe.sizes.cap[1] || capFirst;
    // The feature has page one to itself; what follows starts where the feature ends.
    const start = !feat ? 0 : last > 0 ? last : lastFree > 0.3 ? 0 : 1;
    const room = i => (i === 0 ? capFirst : capPage) * (feat && i === last ? lastFree : 1) * 0.92;
    const groups = Array.from({ length: start + 1 }, () => []);
    let at = start, usedArea = 0;
    for (const b of flowing) {
      const a = area(b);
      if (usedArea > 0 && usedArea + a > room(at)) { at++; groups.push([]); usedArea = 0; }
      groups[at].push(b); usedArea += a;
    }

    // 3. Check by measuring. A page that runs over hands its last block to the next page.
    let doc = assemble(cuts, groups), m = await run(doc), best = { doc, m }, trims = 0;
    for (let guard = 0; guard < flowing.length + 4; guard++) {
      if (fits(m.st)) return { ok: true, doc, cfg, ...m };
      if (badness(m.st) < badness(best.m.st)) best = { doc, m };
      const i = m.st.findIndex(p => p.over);
      if (i >= 0 && i < cuts.length && trims++ < 6) {                           // a page of the feature runs over: end that part sooner
        cuts = cuts.map((c, k) => k === i ? Math.max(40, Math.floor(c * 0.94)) : c);
        doc = assemble(cuts, groups); m = await run(doc);
        continue;
      }
      if (i < 0 || i < start) break;                                           // too many pages, or the feature's own pages
      const live = (groups[i] || []).filter(b => !b.off);
      if (live.length < 2 && !(i === groups.length - 1 && pinEnd.length && live.length)) break;   // one block alone does not fit a page
      const moved = groups[i].splice(groups[i].lastIndexOf(live[live.length - 1]), 1)[0];
      if (!groups[i + 1]) groups.push([]);
      groups[i + 1].unshift(moved);
      doc = assemble(cuts, groups); m = await run(doc);
    }
    if (fits(m.st)) return { ok: true, doc, cfg, ...m };
    if (badness(m.st) < badness(best.m.st)) best = { doc, m };
    return fail(best.doc, best.m);
  }

  // With a rail if this paper takes one and it works out; otherwise as plain columns.
  const railTry = new Map();
  const akey = (T, cfg) => keyOf(cfg) + '|' + T.blocks.map(b => b.id + (b.off ? '-' : '') + (b.cap ? '~' + b.cap : '')).join();
  async function arrangeRail(T, cfg) {
    if (!rail) return null;
    const key = akey(T, cfg);
    if (railTry.has(key)) return railTry.get(key);
    let r = null;
    const ids = await railFor(T, cfg);
    if (ids.length) { const x = await arrangeAs(withRail(T, ids), cfg); if (x.ok) r = x; }
    railTry.set(key, r);
    return r;
  }
  async function arrange(T, cfg) {
    const key = akey(T, cfg);
    if (cache.has(key)) return cache.get(key);
    const r = (await arrangeRail(T, cfg)) || (await arrangeAs(T, cfg));
    cache.set(key, r);
    return r;
  }
  async function arrangeAs(T, cfg) {
    const done = r => r;
    if (P > 2) return done(await paginate(withCfg(T, cfg), cfg));
    const d0 = withCfg(T, cfg);
    let m = await run(d0);
    if (fits(m.st)) return done({ ok: true, doc: d0, cfg, ...m });
    let best = { ok: false, doc: d0, cfg, ...m };
    const better = (doc, mm, extra) => { if (badness(mm.st) < badness(best.st)) best = { ok: false, doc, cfg, ...mm, ...extra }; };
    const reorder = design.mayReorder !== false;
    const feat = d0.blocks.find(b => b.type === 'feature');
    const others = d0.blocks.filter(b => b.type !== 'feature' && b.type !== 'break');

    if (!feat) {
      // No feature: keep each block on its side, try better running orders.
      if (!reorder) return done(best);
      const one = others.filter(inOne), two = others.filter(b => !inOne(b));
      for (const o1 of [one, ...orders(one, m.sizes)]) for (const o2 of [two, ...orders(two, m.sizes)]) {
        if (o1 === one && o2 === two) continue;
        const d = { ...d0, blocks: two.length ? [...o1, brk, ...o2] : o1 };
        const mm = await run(d);
        if (fits(mm.st)) return done({ ok: true, doc: d, cfg, ...mm, reordered: true });
        better(d, mm, { reordered: true });
      }
      return done(best);
    }

    // The feature gets side one to itself (plus anything pinned to its foot).
    const pin1 = others.filter(b => b.rail || (b.anchor && sideOne.has(b.id)));
    const rest0 = others.filter(b => !pin1.includes(b));
    const total = bodyWords(feat.body);
    const build = (rest, n, lead = []) => ({ ...d0, blocks: [n >= total ? feat : { ...feat, split: n }, ...pin1, ...lead, brk, ...rest] });
    m = await run(build(rest0, total));
    let n = total;
    if (m.st[0].over) {
      const sk = keyOf(cfg) + '|' + pin1.filter(b => !b.off).map(b => b.id + (b.rail ? 'r' : '')).join();
      if (splits.has(sk)) n = splits.get(sk);
      else {
        // Estimate where side one ends from the measured sizes, then confirm by measuring.
        const room = (m.sizes.cap[0] || 0) - m.sizes.headArea - (m.sizes.railH?.[0] || 0);
        const est = Math.max(60, Math.min(total - 1, Math.round(total * room / Math.max(1, m.sizes.bodyArea))));
        const ok = async k => !(await run(build(rest0, k))).st[0].over;
        let lo = 40, hi = total - 1;
        const a = Math.max(lo, Math.round(est * 0.9)), b = Math.min(hi, Math.round(est * 1.07));
        if (await ok(a)) { lo = a; if (b > a && !(await ok(b))) hi = b - 1; else if (b > a) lo = b; } else hi = a - 1;
        let bestN = lo === a || lo === b ? lo : 0;
        if (!bestN && await ok(lo)) bestN = lo;
        if (bestN) while (lo <= hi) { const mid = (lo + hi + 1) >> 1; if (mid === bestN) { lo = mid + 1; continue; } if (await ok(mid)) { bestN = mid; lo = mid + 1; } else hi = mid - 1; }
        n = bestN; splits.set(sk, n);
      }
      if (!n) return done(best);
      m = await run(build(rest0, n));
    }
    let d = build(rest0, n);
    // A big sheet fills its front page first: each following block that still fits under the feature comes forward.
    const frontFill = async (doc0, m0) => {
      let lead = [], cur = { doc: doc0, ...m0 }, room = m0.st[0].free * (m0.sizes.cap[0] || 0);
      for (const b of rest0) {
        if (b.off || b.anchor) continue;
        if ((m0.sizes.area[b.id] || 0) > room * 1.2) continue;
        const tryLead = [...lead, b];
        const dd = build(rest0.filter(x => !tryLead.includes(x)), n, tryLead);
        const mm = await run(dd);
        if (mm.st[0].over) continue;
        lead = tryLead; cur = { doc: dd, ...mm };
        room = mm.st[0].free * (mm.sizes.cap[0] || 0);
        if (mm.st[0].free < 0.04) break;
      }
      return cur;
    };
    if (fits(m.st)) {
      // A short feature that leaves much of side one empty shares it: blocks
      // come forward, in order, until the two sides are about evenly filled.
      let good = { ok: true, doc: d, cfg, ...m };
      const gap = st => st.length < 2 ? 1 : st[0].free - st[1].free;
      if (big && n >= total && m.st[0].free > 0.08) return done({ ok: true, cfg, ...(await frontFill(d, m)) });
      if (n >= total && m.st[0].free > 0.3) {
        for (let k = 1; k < rest0.length && gap(good.st) > 0.15; k++) {
          if (rest0[k - 1].off) continue;
          const dd = build(rest0.slice(k), n, rest0.slice(0, k));
          const mm = await run(dd);
          if (!fits(mm.st) || Math.abs(gap(mm.st)) > Math.abs(gap(good.st))) break;
          good = { ok: true, doc: dd, cfg, ...mm };
        }
      }
      return done(good);
    }
    better(d, m);
    if (big && n >= total && !m.st[0].over && m.st[1]?.over) {
      const r = await frontFill(d, m);
      if (fits(r.st)) return done({ ok: true, cfg, ...r });
      better(r.doc, r);
    }
    // A short feature leaves room on side one: bring blocks forward to fill it.
    if (n >= total && !m.st[0].over && m.st[1]?.over) {
      for (let k = 1; k <= rest0.length; k++) {
        const dd = build(rest0.slice(k), n, rest0.slice(0, k));
        const mm = await run(dd);
        if (mm.st[0].over) break;
        if (fits(mm.st)) return done({ ok: true, doc: dd, cfg, ...mm });
        better(dd, mm);
      }
    }
    if (reorder && m.st.some(p => p.over)) for (const o of orders(rest0, m.sizes)) {
      const dd = build(o, n);
      const mm = await run(dd);
      if (fits(mm.st)) return done({ ok: true, doc: dd, cfg, ...mm, reordered: true });
      better(dd, mm, { reordered: true });
    }
    return done(best);
  }

  // The roomiest design at which this set of blocks fits.
  async function roomiest(T) {
    let lo = 0, hi = cfgs.length - 1, best = null, at = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; const r = await arrange(T, cfgs[mid]); if (r.ok) { best = r; at = mid; hi = mid - 1; } else lo = mid + 1; }
    // A rail is worth a small step in text size: if it works out one or two steps on, that arrangement is used.
    if (best && rail && !best.doc.blocks.some(b => b.rail)) {
      const reach = design.rail === 'on' ? cfgs.length : 2;
      for (let k = 1; k <= reach && at + k < cfgs.length; k++) { const r = await arrangeRail(T, cfgs[at + k]); if (r) return r; }
    }
    return best;
  }

  try {
    let caps = new Map();
    const setOff = (T, ids) => ({ ...T, blocks: T.blocks.map(b => { const { off, cap, ...x } = b; return ids.has(b.id) ? { ...x, off: true } : caps.has(b.id) ? { ...x, cap: caps.get(b.id) } : x; }) });
    const tight = cfgs[cfgs.length - 1];
    let res = await roomiest(T0);
    let held = new Set();
    const blanks = T0.blocks.filter(b => b.type !== 'feature' && b.type !== 'break' && b.rank !== 'keep' && blockHasGap(b));
    // Unfilled placeholders are not worth small type: drop them before squeezing hard.
    const easy = cfgs.findIndex(c => c.bodyPt <= 9.25);   // anything past this is a real squeeze
    if (blanks.length && !(res && cfgs.indexOf(res.cfg) <= easy)) {
      const ids = new Set(blanks.map(b => b.id));
      const lean = await roomiest(setOff(T0, ids));
      if (lean && (!res || cfgs.indexOf(lean.cfg) < cfgs.indexOf(res.cfg))) { res = lean; held = ids; }
      else if (!res) held = ids;
    }
    let sizesTight = null;
    if (!res) {
      // Even the tightest design is too small. Hold blocks back, least important first.
      sizesTight = (await arrange(T0, tight)).sizes;
      let r = await arrange(setOff(T0, held), tight);
      // Shorten the lists that can spare rows before dropping any block whole.
      const long = T0.blocks.filter(b => SHEDS.has(b.type) && b.rank !== 'keep' && !held.has(b.id) && !blockHasGap(b) && rowCount(b) > 3);
      const part = b => Math.max(3, Math.ceil(rowCount(b) * 0.6));
      if (!r.ok && long.length) {
        for (const b of long) caps.set(b.id, part(b));
        r = await arrange(setOff(T0, held), tight);
        // Still too much: down to three lines each. A short list beats a missing one.
        if (!r.ok) { for (const b of long) caps.set(b.id, 3); r = await arrange(setOff(T0, held), tight); }
      }
      const weight = b => (b.rank === 'low' ? 0 : 100) + HOLD_ORDER.indexOf(b.type) * 5;
      const queue = T0.blocks.filter(b => b.type !== 'feature' && b.type !== 'break' && b.rank !== 'keep' && !held.has(b.id))
        .map((b, i) => ({ b, w: weight(b), i })).sort((x, y) => x.w - y.w || y.i - x.i).map(x => x.b);
      while (!r.ok && queue.length) { held.add(queue.shift().id); r = await arrange(setOff(T0, held), tight); }
      // Second chance: anything held that fits after all goes back in, most important first.
      if (r.ok) {
        const back = T0.blocks.filter(b => held.has(b.id)).sort((x, y) => (blockHasGap(x) ? -1000 : weight(y)) - (blockHasGap(y) ? -1000 : weight(x)) || weight(y) - weight(x));
        for (const b of back) {
          const tryIds = new Set(held); tryIds.delete(b.id);
          const t = await arrange(setOff(T0, tryIds), tight);
          if (t.ok) { held = tryIds; r = t; }
        }
        // And any shortened list that fits at full length after all gets its rows back.
        for (const b of long.filter(x => caps.has(x.id) && !held.has(x.id)).sort((x, y) => weight(y) - weight(x))) {
          const n = caps.get(b.id);
          let won = false;
          for (const want of [0, part(b)]) {
            if (want && want <= n) break;
            want ? caps.set(b.id, want) : caps.delete(b.id);
            const t = await arrange(setOff(T0, held), tight);
            if (t.ok) { r = t; won = true; break; }
          }
          if (!won) caps.set(b.id, n);
        }
        for (const id of [...caps.keys()]) if (held.has(id)) caps.delete(id);
        res = (await roomiest(setOff(T0, held))) || r;
      } else res = r;
    }
    // An issue with room to spare: more air and larger text, as far as still fits.
    const spare = r => r.st.reduce((n, p) => n + p.free, 0) / Math.max(1, P > 2 ? r.st.length : P) + (P <= 2 ? Math.max(0, P - r.st.length) / P : 0);
    let grown = false;
    // (One sheet only: a longer issue takes up its slack by using fewer pages.)
    if (P <= 2 && res.ok && design.mayGrow !== false && !held.size && !caps.size && res.cfg === cfgs[0] && spare(res) > 0.1) {
      for (const c of growLadder(design, cfgs[0])) {
        const r = await arrange(T0, c);
        if (!r.ok) break;
        // Larger text is not worth losing the rail for, unless the sheet fills noticeably better without it.
        const hadRail = res.doc.blocks.some(b => b.rail), hasRail = r.doc.blocks.some(b => b.rail);
        if (hadRail && !hasRail && (design.rail === 'on' || spare(res) - spare(r) < 0.05)) break;
        res = r; grown = true;
        if (spare(r) < 0.05) break;
      }
    }
    // What room is still left is shared out: columns end level instead of the right-hand ones standing empty.
    if (res.ok && res.st.some(p => p.free > 0.06)) {
      const d = { ...res.doc, design: { ...res.doc.design, even: true } };
      const m = await run(d);
      if (fits(m.st)) res = { ...res, doc: d, ...m };
    }
    // A page with room left over gets larger headlines, a step at a time.
    if (P <= 2 && res.ok && design.mayGrow !== false) {
      for (let i = 0; i < res.st.length; i++) for (const u of [1.15, 1.3, 1.45]) {
        if (res.st[i].free < 0.08) break;
        const up = res.st.map((_, k) => k === i ? u : res.doc.design.headUp?.[k] || 1);
        const d = { ...res.doc, design: { ...res.doc.design, headUp: up } };
        const m = await run(d);
        if (!fits(m.st)) break;
        res = { ...res, doc: d, ...m };
      }
    }
    return { ...res, held: [...held], trials, grown, sizesTight: sizesTight || res.sizes };
  } catch (e) { if (e === ABORT) return null; throw e; }
}

// Plain-language account of what the engine did and what would fit more.
export function fitReport(src, out) {
  const d = out.doc.design, list = out.doc.blocks;
  const feat = list.find(b => b.type === 'feature');
  const squeezes = [];
  if (d.density === 'compact') squeezes.push('tighter spacing');
  if (d.mast === 'compact' && src.design.mayMast !== false) squeezes.push('compact masthead');
  if (d.photos === 'small') squeezes.push('smaller photos');
  if (d.pulls === 'one') squeezes.push('one pull quote'); if (d.pulls === 'none') squeezes.push('no pull quotes');
  if (d.lead === 'tight') squeezes.push('tighter lines');
  if (d.heads === 'plain' && src.design.headFit !== false) squeezes.push('standard headline sizes');
  for (const b of list) if (!b.off && b.cap > 0 && b.cap < rowCount(b)) squeezes.push(`${TYPES[b.type].label.toLowerCase()} cut to ${b.cap} of ${rowCount(b)} lines`);
  const held = list.filter(b => b.off).map(b => ({ id: b.id, label: TYPES[b.type].label, title: blockTitle(b), words: blockWords(b), blank: blockHasGap(b) }));
  const room = held.filter(h => !h.blank);
  const need = room.reduce((n, h) => n + h.words + 18, 0);
  const total = list.filter(b => !b.off).reduce((n, b) => n + blockWords(b), 0);
  const tips = [];
  const fw = feat ? bodyWords(feat.body) : 0, pics = feat ? photos(feat.body).filter(p => p.url).length + (feat.image ? 1 : 0) : 0;
  const perPic = Math.round(60 * Math.pow(9.5 / d.bodyPt, 2) * (d.photos === 'small' ? 1 : 1.5) / 5) * 5;
  let tooLong = 0;
  if (!out.ok) { const pg = [...out.st].sort((a, b) => (b.overBy || 0) - (a.overBy || 0))[0]; tooLong = Math.ceil(Math.max(0.03, pg?.overBy || 0.05) * total * 0.6 / 10) * 10; tips.push(`It still does not fit. Cut about ${tooLong} words, or remove a block or a photo.`); }
  if (room.length) {
    tips.push(`To print ${room.length === 1 ? 'the held block' : 'all ' + room.length + ' held blocks'} you need room for about ${need} more words.`);
    if (feat && fw > 750) tips.push(`The feature is ${fw} words. Cutting it toward 750 would free about ${fw - 750}.`);
    if (pics) tips.push(`Each photo in the article takes the room of about ${perPic} words${d.photos === 'small' ? ' (already at the small size)' : ''}.`);
    const smallest = [...room].sort((a, b) => a.words - b.words)[0];
    if (room.length > 1) tips.push(`The smallest held block is ${smallest.label}${smallest.title ? ' “' + smallest.title.slice(0, 30) + '”' : ''} at ${smallest.words} words.`);
  }
  const P = src.design.pages || 2;
  if ((room.length || !out.ok) && P < 8) tips.unshift(`More pages would make room: Design, Length (now ${P}).`);
  if (out.ok && P > 2 && out.st.length < P) tips.push(`Only ${out.st.length} of the ${P} pages are used, so ${P - out.st.length === 1 ? 'one side prints' : P - out.st.length + ' sides print'} blank. Add content or set fewer pages.`);
  if (out.ok && P > 2 && out.st.length === P && out.st[P - 1].free > 0.6) tips.push(`The last page is ${Math.round(out.st[P - 1].free * 100)}% empty.`);
  if (room.length || !out.ok) {
    if (src.design.mayMast === false) tips.push('Allowing a compact masthead would free the room of about 60 words.');
    if (src.design.mayPhotos === false && pics) tips.push('Allowing smaller photos would free room.');
    if (src.design.mayPulls === false) tips.push('Allowing pull quotes to be dropped would free the room of about 40 words each.');
    if ((src.design.minPt || 8.5) > 8.25) tips.push(`Text is at ${d.bodyPt} pt, the smallest you allow. One size smaller holds about 6% more.`);
  } else if (d.bodyPt < 9) tips.push(`Text is ${d.bodyPt} pt, which is small. Cutting about ${Math.round(total * 0.06 / 10) * 10} words would let it grow a size.`);
  for (const b of list) { const t = TYPES[b.type]; const w = blockWords(b); if (b.type !== 'feature' && t.budget && w > t.budget * 1.15) tips.push(`${t.label}${blockTitle(b) ? ' “' + blockTitle(b).slice(0, 30) + '”' : ''} runs ${w - t.budget} words over its usual length.`); }
  const legible = d.bodyPt >= 9.5 ? 'comfortable' : d.bodyPt >= 9 ? 'good' : d.bodyPt >= 8.5 ? 'small' : 'very small';
  const filled = [];
  if (d.density === 'roomy') filled.push('more air between blocks');
  if (d.bodyPt > 10) filled.push(`text at ${d.bodyPt} pt`);
  if ((d.headUp || []).some(u => u > 1)) filled.push('larger headlines');
  if (d.even) filled.push('columns ended level');
  return { ok: out.ok, pt: d.bodyPt, legible, squeezes, held, filled: d.density === 'roomy' || d.bodyPt > 10 || (d.headUp || []).some(u => u > 1) ? filled : [], roomy: d.density === 'roomy', rail: list.some(b => b.rail), split: feat?.split || 0, reordered: !!out.reordered, tooLong, tips, trials: out.trials,
    fill: out.st.map(p => p.over ? 100 : Math.round((1 - p.free) * 100)), pages: src.design.pages || 2, used: out.st.length,
    featurePages: feat?.split ? 1 + 1 + (feat.more?.length || 0) : 1 };
}
