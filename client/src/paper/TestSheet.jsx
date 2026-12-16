// A two-sided sheet that shows what this printer does with the things the
// flyer depends on: solid black, fine lines, small type, QR codes near the
// edges, the edge of the printable area, and whether the two sides line up.
import React, { useEffect } from 'react';
import { PAPERS } from '@shared/blocks.js';
import { QRAt } from './Paper.jsx';

const URL = 'https://www.thrillerdelphia.com/events';
const Mark = ({ at, d }) => <div className="ts-mark" style={at}><span>{d}</span></div>;
const Cross = ({ style }) => <div className="ts-cross" style={style} />;
function Codes({ where }) {
  return (
    <div className="ts-codes">
      {[5, 6, 7, 8].map(n => <div key={n}><QRAt url={URL} dots={n} /><b>{where} {n}</b></div>)}
    </div>
  );
}
export default function TestSheet({ paper = 'letter' }) {
  const p = PAPERS[paper] || PAPERS.letter;
  useEffect(() => { (async () => { if (document.fonts?.ready) await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); window.__FLYER_READY = true; })(); }, []);
  const page = { width: p.w + 'in', height: p.h + 'in' };
  const corners = d => [{ top: d + 'in', left: d + 'in' }, { top: d + 'in', right: d + 'in' }, { bottom: d + 'in', left: d + 'in' }, { bottom: d + 'in', right: d + 'in' }];
  const sizes = [6, 7, 8, 8.5, 9, 9.5];
  return (
    <div className="paper ts" style={{ '--pw': p.w + 'in', '--ph': p.h + 'in' }}>
      <style>{`@page{size:${p.w}in ${p.h}in;margin:0}`}</style>
      <section className="page ts-page" style={page}>
        {[0.12, 0.2, 0.3].flatMap(d => corners(d).map((at, i) => <Mark key={d + '-' + i} at={at} d={d} />))}
        {['3in', '8in'].flatMap(y => [<Cross key={y + 'l'} style={{ top: y, left: '.25in' }} />, <Cross key={y + 'r'} style={{ top: y, right: '.25in' }} />])}
        <div className="ts-body">
          <Codes where="Top" />
          <h1>Printer test sheet · side A</h1>
          <p className="ts-how">Print this file double-sided at <b>Actual size (100%)</b>, flipping on the <b>long edge</b>, on the paper you use for the flyer, with the quality setting you normally use. Then answer the questions in Settings, under Printer.</p>
          <div className="ts-row">
            <div>
              <h2>1 · Is it actual size?</h2>
              <div className="ts-ruler">{Array.from({ length: 5 }, (_, i) => <i key={i} style={{ left: i + 'in' }}><span>{i}</span></i>)}</div>
              <p>The line should measure exactly 4 inches with a ruler. If it is shorter, the printer dialog is set to “Fit” and QR codes will be the wrong size.</p>
              <h2>2 · Edges</h2>
              <p>Each corner has marks at 0.12, 0.2 and 0.3 inch from the paper edge. The flyer keeps everything at least 0.22 inch in. If the 0.2 marks are cut off on any side, the printer dialog is scaling the page or the paper is feeding off-centre: check Actual size and the paper guides.</p>
            </div>
            <div>
              <h2>3 · Small type</h2>
              {sizes.map(s => <p key={s} className="ts-type" style={{ fontSize: s + 'pt' }}>{s} pt. The lights went out and nobody screamed.</p>)}
              {[7, 8.5, 9.5].map(s => <p key={'s' + s} className="ts-type serif" style={{ fontSize: s + 'pt' }}>{s} pt. The lights went out and nobody screamed.</p>)}
              <div className="ts-rev">{[6.5, 7, 8, 9].map(s => <p key={s} style={{ fontSize: s + 'pt' }}>{s} pt white on black. Nobody screamed.</p>)}</div>
              <p>Note the smallest size that is comfortable to read, in black on white and in white on black.</p>
            </div>
          </div>
          <h2>4 · Solid black, and what shows through</h2>
          <div className="ts-solid"><div /><p>Look at this block from the <b>other side</b> of the sheet, where side B has ordinary text behind it. If the black shows through or the paper ripples, large black panels (the Shocker look, black tags, reversed boxes) will do the same: answer “shows through” in Settings and use the Toner saver ink setting.</p></div>
          <h2>5 · QR codes</h2>
          <p>Scan every code on this side with a phone: the rows at the top, the middle and the bottom. Each is labelled with a number from 5 to 8, the size of its squares. Note the <b>smallest number that scans first time in all three places</b>. The top and bottom two inches of a sheet are where this printer’s manual says quality can drop.</p>
          <Codes where="Middle" />
          <div className="ts-push" />
          <Codes where="Bottom" />
        </div>
      </section>
      <section className="page ts-page" style={page}>
        {['3in', '8in'].flatMap(y => [<Cross key={y + 'l'} style={{ top: y, left: '.25in' }} />, <Cross key={y + 'r'} style={{ top: y, right: '.25in' }} />])}
        <div className="ts-body">
          <h1>Printer test sheet · side B</h1>
          <h2>6 · Do the two sides line up?</h2>
          <p>Hold the sheet up to a light. Each of the four crosses in the side margins should sit on top of the cross printed on the other side. Up to about a sixteenth of an inch apart is normal and the flyer allows for it.</p>
          <h2>7 · Fine lines</h2>
          {[0.25, 0.5, 0.75, 1, 1.25].map(w => <div className="ts-line" key={w}><i style={{ borderTopWidth: w + 'pt' }} /><span>{w} pt</span></div>)}
          <p>The flyer’s thinnest lines are 0.5 pt. They should be unbroken.</p>
          <h2>8 · Flat tints</h2>
          <div className="ts-tints">{[10, 20, 30, 50, 70].map(t => <div key={t}><i style={{ background: `rgb(${Math.round(255 - t * 2.55)},${Math.round(255 - t * 2.55)},${Math.round(255 - t * 2.55)})` }} /><span>{t}%</span></div>)}</div>
          <p>The flyer avoids grey tints, so nothing depends on this row. It only shows how evenly your printer lays down grey.</p>
          <h2>9 · Text behind the black block</h2>
          {Array.from({ length: p.h > 12 ? 30 : 16 }, (_, i) => <p key={i} className="ts-fill">The first time the lights went out in the shop, nobody screamed. That is the detail she keeps coming back to, three years on, standing behind the counter where it happened. It was a Friday in October, the busiest night the store had seen since it opened, and forty people were packed into a room built for twelve.</p>)}
        </div>
      </section>
    </div>
  );
}
