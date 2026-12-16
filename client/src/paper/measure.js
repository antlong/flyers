// Reads the real layout back out of the DOM: does each page fit, how much
// room is left, and by roughly how much it overflows. This is what the fit
// engine and the AI steer by.
export function measure(root, cols) {
  if (!root) return [];
  return [...root.querySelectorAll('.page')].map(pg => {
    // A page is one set of columns, or the stories' columns with a rail beside them.
    const parts = [...pg.querySelectorAll('.flow')].map(flow => flow.classList.contains('railcol') ? railFit(flow) : flowFit(flow, Number(flow.dataset.cols) || cols));
    const units = parts.reduce((n, p) => n + p.w, 0) || 1;
    const over = parts.some(p => p.over);
    const rail = parts.find(p => p.rail);
    return { over, overBy: Math.max(0, parts.reduce((n, p) => n + p.overBy * p.w, 0) / units),
      free: over ? 0 : Math.max(0, Math.min(1, parts.reduce((n, p) => n + p.free * p.w, 0) / units)),
      ...(rail ? { rail: { over: rail.over, free: rail.free } } : {}) };
  });
}
// The rail is one stack of blocks: it fits when their heights and the gaps between them do.
function railFit(flow) {
  const h = flow.getBoundingClientRect().height || 1;
  const gap = parseFloat(getComputedStyle(flow).rowGap) || 0;
  const kids = [...flow.children];
  const used = kids.reduce((n, k) => n + k.getBoundingClientRect().height, 0) + gap * Math.max(0, kids.length - 1);
  const over = used > h + 2;
  return { rail: true, w: 1, over, overBy: over ? (used - h) / h : 0, free: over ? 0 : Math.max(0, 1 - used / h) };
}
function flowFit(flow, N) {
    const fr = flow.getBoundingClientRect();
    const kids = [...flow.children];
    const pitch = fr.width / N;
    let over = false, overBy = 0, free = 1, lastSpan = -1, maxCol = 0, maxColBottom = fr.top, maxBottom = fr.top;
    kids.forEach((k, j) => {
      if (k.classList.contains('span')) lastSpan = j;
      for (const r of k.getClientRects()) {
        if (r.width === 0 && r.height === 0) continue;
        const col = Math.floor((r.left - fr.left + 2) / pitch);
        if (col > maxCol) { maxCol = col; maxColBottom = r.bottom; }
        else if (col === maxCol) maxColBottom = Math.max(maxColBottom, r.bottom);
        maxBottom = Math.max(maxBottom, r.bottom);
        if (r.right > fr.right + 2 || r.bottom > fr.bottom + 2) over = true;
      }
    });
    if (over) {
      overBy = maxCol >= N
        ? ((maxCol - N) * fr.height + (maxColBottom - fr.top)) / (N * fr.height)
        : (maxBottom - fr.bottom) / fr.height;
      free = 0;
    } else if (flow.classList.contains('even')) {
      // Balanced columns all end at about the same line: what is free is the band beneath them.
      free = kids.length ? (fr.bottom - maxBottom) / fr.height : 1;
    } else if (kids.length) {
      const rs = kids[kids.length - 1].getClientRects();
      const lr = rs[rs.length - 1];
      if (!lr) free = 1;
      else if (lastSpan === kids.length - 1) free = (fr.bottom - lr.bottom) / fr.height;
      else {
        const top = lastSpan >= 0 ? kids[lastSpan].getBoundingClientRect().bottom : fr.top;
        const col = Math.min(N - 1, Math.max(0, Math.floor((lr.left - fr.left + 2) / pitch)));
        free = ((N - 1 - col) * (fr.bottom - top) + (fr.bottom - lr.bottom)) / (N * fr.height);
      }
    }
    return { w: N, over, overBy: Math.max(0, overBy), free: Math.max(0, Math.min(1, free)) };
}

export const nextFrame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

// How much room each block takes, in "column pixels" (a block that spans all
// columns counts once per column), plus what each side can hold. The layout
// engine uses this to judge what to move, squeeze or hold back.
export function measureBlocks(root, cols) {
  const out = { area: {}, cap: [], railH: [], headArea: 0, bodyArea: 0 };
  if (!root) return out;
  for (const pg of root.querySelectorAll('.page')) {
    const flows = [...pg.querySelectorAll('.flow')];
    const n = f => f.classList.contains('railcol') ? 1 : Number(f.dataset.cols) || cols;
    out.cap.push(flows.reduce((sum, f) => sum + f.getBoundingClientRect().height * n(f), 0));
    const rail = flows.find(f => f.classList.contains('railcol'));
    out.railH.push(rail ? rail.getBoundingClientRect().height : 0);
    for (const el of pg.querySelectorAll('[data-bid]')) {
      const inBand = !!el.closest('.anchors');
      const flow = el.closest('.flow');
      const span = el.classList.contains('span');
      let h = 0;
      for (const r of el.getClientRects()) h += r.height;
      const a = inBand ? 0 : h * (Number(el.dataset.w) || (span && flow ? n(flow) : 1));
      out.area[el.dataset.bid] = (out.area[el.dataset.bid] || 0) + a;
      if (el.classList.contains('feat-head') || el.classList.contains('feat-pic')) out.headArea += a;
      if (el.classList.contains('feat-body')) out.bodyArea += a;
    }
  }
  return out;
}
