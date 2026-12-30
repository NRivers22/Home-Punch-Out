// Builds the punch list PDF. groups: [{trade, company, contact:[lines], open:[], done:[]}]; photo(p) resolves {data,w,h} or null.
// The built-in PDF fonts cover Latin text only, so other characters are swapped or dropped.
const pdfText = s => String(s ?? '').replace(/[\u2018\u2019\u2032]/g, "'").replace(/[\u201c\u201d\u2033]/g, '"')
  .replace(/[\u2013\u2014\u2212]/g, '-').replace(/\u2026/g, '...').replace(/\u2022/g, '-').replace(/\u00d7/g, 'x')
  .replace(/\u00bd/g, '1/2').replace(/\t/g, '  ').replace(/\r/g, '').replace(/[^\n\x20-\x7e\xa1-\xff]/g, '');

// Splits "Lot 14, Magnolia plan" into the lot number for beside the address ("#14") and whatever else was typed
function lotOf(detail) {
  const s = String(detail ?? '').trim(), m = s.match(/\blot\b\.?\s*(?:no\.?|number)?\s*#?\s*([a-z]?\d[\w-]*|[a-z]\b)/i) || s.match(/#\s*(\w[\w-]*)/) || s.match(/^(\d[\w-]*)(?=\s*(?:,|$))/);
  if (!m) return ['', s];
  return ['#' + m[1], (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).replace(/\s+/g, ' ').replace(/\s*,(\s*,)+/g, ',').replace(/^[\s,;-]+|[\s,;-]+$/g, '')];
}

async function buildReport({ home, me, groups, due, date2, message, photos, date, photo, onStep, color }) {
  const doc = new jspdf.jsPDF({ unit: 'pt', format: 'letter', compress: true });
  const L = 48, R = 564, W = R - L, BOTTOM = 738;
  const ink = [20, 32, 43], soft = [84, 97, 109], tape = color || [22, 104, 179], hot = [185, 50, 18];
  let y = 0, missing = 0, heading = '';
  const font = (size, bold, color = ink) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color); };
  const wrap = (s, w, size, bold) => { font(size, bold); return doc.splitTextToSize(pdfText(s), w); };
  const page = () => { doc.addPage(); font(9, false, soft); doc.text(wrap(`${home.name}  |  ${heading}`, W, 9)[0], L, 40); y = 62; };
  const need = h => { if (y + h > BOTTOM) page(); };
  const lines = (arr, x, size, bold, color, lh = size * 1.3) => { for (const l of arr) { need(lh); font(size, bold, color); doc.text(l, x, y + size * .8); y += lh; } };

  for (const [gi, g] of groups.entries()) {
    heading = g.trade;
    if (gi) { doc.addPage(); }
    const [lot, rest] = lotOf(home.detail), title = wrap(lot ? `${home.name} ${lot}` : home.name, W - 32, 25, true), sub = rest ? wrap(rest, W, 11) : [], h = 60 + title.length * 28 + (sub.length ? sub.length * 14 - 4 : 0);
    doc.setFillColor(...tape); doc.rect(0, 0, 612, h, 'F');
    font(11, true, [255, 255, 255]); doc.text('Punch list', L, 32);
    doc.text(date, R, 32, { align: 'right' });
    font(25, true, [255, 255, 255]); doc.text(title, L, 60, { lineHeightFactor: 1.12 });
    if (sub.length) { font(11, false, [255, 255, 255]); doc.text(sub, L, 52 + title.length * 28, { lineHeightFactor: 1.27 }); }
    y = h + 20;
    // Trade and its company on the left, the builder's own contact details on the right, dates below both
    const top = y, X = 330, block = (rows, x, w) => { for (const [i, v] of rows.entries()) lines(wrap(v, w, 11, !i), x, 11, !i, ink, 15); };
    lines(wrap(g.trade, 262, 18, true), L, 18, true, ink); y += 3;
    const theirs = [g.company, ...[].concat(g.contact || [])].filter(Boolean), mine = [me.name, me.company, me.phone, me.email].filter(Boolean), row = y;
    block(theirs, L, 262);
    const leftY = y; y = theirs.length ? row : top + 4;
    block(mine, X, R - X);
    y = Math.max(leftY, y) + 8;
    const dates = [date2, due && ['Complete by', due]].filter(Boolean);
    if (dates.length) {
      doc.setDrawColor(205, 210, 212); doc.setLineWidth(.7); doc.line(L, y, R, y); y += 8;
      dates.forEach(([k, v], i) => { const x = i ? X : L, b = k === 'Complete by'; font(11, false, soft); doc.text(k, x, y + 9); const w = doc.getTextWidth(k + '  '); font(11, b, ink); doc.text(pdfText(v), x + w, y + 9); });
      y += 22;
    }
    if (message) { lines(wrap(message, W, 11), L, 11, false, ink); y += 6; }

    for (const [name, items, isDone] of [['Outstanding', g.open, false], ['Completed', g.done, true]]) {
      if (!items.length) continue;
      need(90); y += 6; font(14, true, ink); doc.text(`${name} (${items.length})`, L, y + 12); y += 20;
      for (const it of items) {
        onStep?.();
        const shots = [];
        if (photos) for (const p of it.photos || []) { const im = await photo(p); im ? shots.push(im) : missing++; }
        const text = wrap(it.text || 'See photo', W - 74, 12, true);
        const meta = [it.area, isDone && it.doneAt && 'Completed ' + it.doneDate].filter(Boolean).join('  |  ');
        const size = im => { const k = Math.min(238 / im.w, 210 / im.h); return [im.w * k, im.h * k]; };
        const rows = []; for (let i = 0; i < shots.length; i += 2) { const s = shots.slice(i, i + 2); rows.push({ s, h: Math.max(...s.map(x => size(x)[1])) + 12 }); }
        const row1 = rows[0]?.h || 0;
        const est = 14 + text.length * 15.6 + (meta ? 14 : 0) + (it.urgent ? 14 : 0) + row1 + 8;
        need(Math.min(est, BOTTOM - 62));
        doc.setDrawColor(205, 210, 212); doc.setLineWidth(.7); doc.line(L, y, R, y); y += 9;
        doc.setDrawColor(...ink); doc.setLineWidth(1.1); doc.rect(L, y, 12, 12);
        if (isDone) { doc.setLineWidth(1.8); doc.line(L + 2.5, y + 6, L + 5, y + 9.5); doc.line(L + 5, y + 9.5, L + 10, y + 2.5); }
        font(12, true, tape); doc.text('#' + it.n, L + 20, y + 9.6);
        lines(text, L + 58, 12, true, ink);
        if (meta) lines(wrap(meta, W - 74, 10.5), L + 58, 10.5, false, soft);
        if (it.urgent && !isDone) lines(['Must be fixed before closing'], L + 58, 10.5, true, hot);
        for (const r of rows) {
          need(r.h); y += 6;
          r.s.forEach((s, i) => { const [w, h] = size(s), x = L + 20 + i * 254; doc.addImage(s.data, 'JPEG', x, y, w, h); });
          y += r.h - 6;
        }
        y += 8;
      }
    }
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); font(9, false, soft); doc.text(wrap([me.company, home.name].filter(Boolean).join('  |  '), W - 90, 9)[0] || '', L, 766); doc.text(`Page ${i} of ${n}`, R, 766, { align: 'right' }); }
  return { blob: doc.output('blob'), missing, pages: n };
}
