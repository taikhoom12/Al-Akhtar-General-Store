// Excel report builder for the dashboard export.
// Layout, styling and charts only: every figure is passed in from app.js, which
// computes it with the existing dashboard calculations. Nothing is recalculated here
// except simple groupings (payment method, day) of the same order rows.
//
// ExcelJS writes the styled workbook; native Excel charts are then added by editing
// the saved package with JSZip, because ExcelJS cannot draw charts itself.

const C = {
  band: "FF0C4A6E", band2: "FF0369A1", accent: "FF0EA5E9", soft: "FFE0F5FD", pale: "FFF0F8FD",
  zebra: "FFF3F8FC", line: "FFD6E4EE", text: "FF1F2937", muted: "FF64748B", white: "FFFFFFFF",
  amberBg: "FFFFF4D6", amberTx: "FF9A6700", red: "FFB91C1C",
};
const FONT = "Calibri";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FMT = { pkr: '"PKR "#,##0.00', num: "#,##0.00", int: "#,##0", dash: '#,##0;-#,##0;"–"', pct: "0.0%", date: "dd mmm yyyy" };

const pad = (n) => String(n).padStart(2, "0");
const parseDay = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const fmtDay = (s) => { const [y, m, d] = String(s).split("-").map(Number); return `${pad(d)} ${MON[m - 1]} ${y}`; };
const periodLabel = (from, to) => (from === to ? fmtDay(from) : `${fmtDay(from)} – ${fmtDay(to)}`);
const money = (n) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n0 = (n) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
const pct = (n) => `${(n * 100).toFixed(1)}%`;
const colPx = (w) => Math.round(w * 7 + 5);
const ymdOf = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const daysBetween = (from, to) => Math.round((parseDay(to) - parseDay(from)) / 86400000) + 1;
const truncate = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const solid = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb }, bgColor: { argb } });
const side = (style, argb) => ({ style, color: { argb } });
const font = (o = {}) => ({ name: FONT, size: 10, color: { argb: C.text }, ...o });

// Merge (when more than one cell) and style a rectangular range; value goes in the top-left cell.
function putRange(ws, r1, c1, r2, c2, { value, f, fill, align, numFmt, border, merge = true } = {}) {
  if (merge && (r1 !== r2 || c1 !== c2)) ws.mergeCells(r1, c1, r2, c2);
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
    const cell = ws.getCell(r, c);
    if (r === r1 && c === c1 && value !== undefined) cell.value = value;
    if (f) cell.font = f;
    if (fill) cell.fill = fill;
    if (align) cell.alignment = align;
    if (numFmt) cell.numFmt = numFmt;
    if (border) {
      const b = {};
      if (r === r1 && border.top) b.top = border.top;
      if (r === r2 && border.bottom) b.bottom = border.bottom;
      if (c === c1 && border.left) b.left = border.left;
      if (c === c2 && border.right) b.right = border.right;
      if (Object.keys(b).length) cell.border = b;
    }
  }
}

function pageSetup(ws, { titlesRow, fitHeight = 0 } = {}) {
  ws.pageSetup = {
    paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: fitHeight,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 },
    ...(titlesRow ? { printTitlesRow: titlesRow } : {}),
  };
  ws.headerFooter.oddFooter = "&L&8Al Akhtar General Store – Sales && Performance Report&R&8Page &P of &N";
}

function band(ws, lastCol, title, subtitle, rightText) {
  ws.getRow(1).height = 30; ws.getRow(2).height = 20;
  putRange(ws, 1, 1, 1, lastCol, { fill: solid(C.band), merge: false });
  putRange(ws, 2, 1, 2, lastCol, { fill: solid(C.band2), merge: false });
  const t = ws.getCell(1, 1); t.value = title; t.font = font({ size: 18, bold: true, color: { argb: C.white } });
  t.alignment = { vertical: "middle", indent: 1 };
  const s = ws.getCell(2, 1); s.value = subtitle; s.font = font({ size: 11, color: { argb: "FFD6EEFB" } });
  s.alignment = { vertical: "middle", indent: 1 };
  if (rightText) {
    const r = ws.getCell(2, lastCol); r.value = rightText; r.font = font({ size: 9, color: { argb: "FFD6EEFB" } });
    r.alignment = { vertical: "middle", horizontal: "right", indent: 1 };
  }
}

function sectionHead(ws, row, c1, c2, text) {
  putRange(ws, row, c1, row, c2, {
    value: text, f: font({ size: 10, bold: true, color: { argb: C.band2 } }),
    align: { vertical: "middle" }, border: { bottom: side("medium", C.accent) },
  });
  ws.getRow(row).height = 20;
}

// ---- Data prep (groupings of the rows already passed in) ----
function groupBy(rows, keyFn) {
  const m = new Map();
  rows.forEach((o) => {
    const k = keyFn(o);
    if (!m.has(k)) m.set(k, { key: k, orders: 0, sales: 0, qty: 0 });
    const g = m.get(k);
    g.orders += 1; g.sales += Number(o.grandTotal) || 0; g.qty += Number(o.totalQty) || 0;
  });
  return [...m.values()];
}
const itemLabel = (it) => truncate(`${it.name}${it.pack ? ` (${it.pack})` : ""}`, 30);

// ---- Summary sheet ----
function buildSummary(wb, d) {
  const { totals, rows, itemRows, from, to } = d;
  const ws = wb.addWorksheet("Summary", { views: [{ showGridLines: false }], properties: { tabColor: { argb: C.band2 } } });
  const widths = [2, 10.5, 10.5, 10.5, 10.5, 10.5, 10.5, 2.5, 10.5, 10.5, 10.5, 10.5, 10.5, 10.5, 2];
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  const LAST = 15;
  const missing = totals.missingCostLines > 0;
  const star = missing ? " *" : "";

  band(ws, LAST, "Al Akhtar General Store", "Sales & Performance Report");
  putRange(ws, 3, 1, 3, LAST, { fill: solid(C.pale), merge: false });
  ws.getRow(3).height = 20;
  const p = ws.getCell(3, 2); p.value = `Reporting period:  ${periodLabel(from, to)}`; p.font = font({ bold: true, color: { argb: C.band } }); p.alignment = { vertical: "middle" };
  const g = ws.getCell(3, 14); g.value = `Report generated:  ${fmtDay(ymdOf(new Date(Date.UTC(d.generatedAt.getFullYear(), d.generatedAt.getMonth(), d.generatedAt.getDate()))))}`;
  g.font = font({ color: { argb: C.muted } }); g.alignment = { vertical: "middle", horizontal: "right" };
  ws.getRow(4).height = 8;

  sectionHead(ws, 5, 2, 14, "KEY PERFORMANCE INDICATORS");
  const margin = totals.subtotal ? totals.profit / totals.subtotal : null;
  const aov = totals.orders ? totals.sales / totals.orders : null;
  const cards = [
    ["TOTAL SALES", totals.sales, FMT.pkr], ["TOTAL ORDERS", totals.orders, FMT.int],
    ["UNITS SOLD", totals.qty, FMT.int], ["DISTINCT PRODUCTS SOLD", itemRows.length, FMT.int],
    [`KNOWN PRODUCT COST${star}`, totals.cost, FMT.pkr], [`KNOWN PROFIT${star}`, totals.profit, FMT.pkr],
    [`PROFIT MARGIN${star}`, margin, FMT.pct], ["AVERAGE ORDER VALUE", aov, FMT.pkr],
  ];
  const spans = [[2, 4], [5, 7], [9, 11], [12, 14]];
  cards.forEach(([label, value, fmt], i) => {
    const rowLabel = i < 4 ? 6 : 9; const [c1, c2] = spans[i % 4];
    const white = side("medium", C.white);
    putRange(ws, rowLabel, c1, rowLabel, c2, {
      value: label, f: font({ size: 8, bold: true, color: { argb: C.muted } }), fill: solid(C.pale),
      align: { vertical: "bottom", horizontal: "left", indent: 1 }, border: { top: side("medium", C.accent), left: white, right: white },
    });
    putRange(ws, rowLabel + 1, c1, rowLabel + 1, c2, {
      value: value === null ? "n/a" : value, f: font({ size: 17, bold: true, color: { argb: C.band } }), fill: solid(C.pale),
      numFmt: fmt, align: { vertical: "middle", horizontal: "left", indent: 1 }, border: { left: white, right: white },
    });
    ws.getRow(rowLabel).height = 18; ws.getRow(rowLabel + 1).height = 30;
  });
  ws.getRow(8).height = 6;
  ws.getRow(11).height = 10;

  // Payment methods (left) and top products (right)
  sectionHead(ws, 12, 2, 7, "SALES BY PAYMENT METHOD (PKR)");
  sectionHead(ws, 12, 9, 14, "TOP PRODUCTS BY SALES (PKR)");
  const head = (r, c1, c2, text, right) => putRange(ws, r, c1, r, c2, {
    value: text, f: font({ size: 9, bold: true, color: { argb: C.band2 } }), fill: solid(C.soft),
    align: { vertical: "middle", horizontal: right ? "right" : "left", indent: right ? 0 : 1 },
  });
  const cell = (r, c1, c2, value, o = {}) => putRange(ws, r, c1, r, c2, {
    value, f: font(o.f), align: { vertical: "middle", horizontal: o.right ? "right" : "left", indent: o.right ? 0 : 1 },
    numFmt: o.fmt, fill: o.fill, border: { bottom: side("hair", C.line), ...(o.border || {}) },
  });
  let r = 13;
  head(r, 2, 3, "Payment method"); head(r, 4, 4, "Orders", true); head(r, 5, 6, "Sales", true); head(r, 7, 7, "Share", true);
  const pays = groupBy(rows, (o) => o.payment || "Unspecified").sort((a, b) => b.sales - a.sales);
  const totalPaySales = pays.reduce((s, x) => s + x.sales, 0);
  r++;
  if (!pays.length) { cell(r, 2, 7, "No orders in this period.", { f: { color: { argb: C.muted }, italic: true } }); r++; }
  pays.forEach((x) => {
    cell(r, 2, 3, x.key); cell(r, 4, 4, x.orders, { right: true, fmt: FMT.int });
    cell(r, 5, 6, x.sales, { right: true, fmt: FMT.num }); cell(r, 7, 7, totalPaySales ? x.sales / totalPaySales : 0, { right: true, fmt: FMT.pct });
    r++;
  });
  if (pays.length) {
    const tb = { top: side("thin", C.band2) }; const tf = { bold: true }; const fl = solid(C.soft);
    cell(r, 2, 3, "Total", { f: tf, fill: fl, border: tb }); cell(r, 4, 4, totals.orders, { f: tf, fill: fl, border: tb, right: true, fmt: FMT.int });
    cell(r, 5, 6, totalPaySales, { f: tf, fill: fl, border: tb, right: true, fmt: FMT.num }); cell(r, 7, 7, 1, { f: tf, fill: fl, border: tb, right: true, fmt: FMT.pct });
  }

  let rr = 13;
  head(rr, 9, 11, "Product"); head(rr, 12, 12, "Qty", true); head(rr, 13, 13, "Sales", true); head(rr, 14, 14, `Profit${star}`, true);
  rr++;
  const top = itemRows.slice(0, 5);
  if (!top.length) { cell(rr, 9, 14, "No products sold in this period.", { f: { color: { argb: C.muted }, italic: true } }); rr++; }
  top.forEach((it) => {
    cell(rr, 9, 11, itemLabel(it)); cell(rr, 12, 12, it.qty, { right: true, fmt: FMT.int });
    cell(rr, 13, 13, it.sales, { right: true, fmt: FMT.num });
    cell(rr, 14, 14, it.missingCostLines && !it.cost ? "n/a" : it.profit, { right: true, fmt: FMT.num });
    rr++;
  });
  r = Math.max(r, rr) + 2;

  // Performance overview
  sectionHead(ws, r, 2, 14, "PERFORMANCE OVERVIEW"); r++;
  const lines = [];
  if (!totals.orders) lines.push("No sales orders were found for the selected period.");
  else {
    const days = groupBy(rows, (o) => o.day).sort((a, b) => b.sales - a.sales);
    lines.push(`${n0(totals.orders)} order(s) worth PKR ${money(totals.sales)} across ${days.length} trading day(s); ${n0(totals.qty)} unit(s) of ${itemRows.length} distinct product(s) sold. Average order value: PKR ${money(aov)}.`);
    if (days.length > 1) lines.push(`Highest sales day: ${fmtDay(days[0].key)} with PKR ${money(days[0].sales)} from ${days[0].orders} order(s).`);
    if (itemRows.length) {
      const itemSales = itemRows.reduce((s, x) => s + x.sales, 0);
      const t = itemRows[0];
      lines.push(`Top product by sales: ${t.name}${t.pack ? ` (${t.pack})` : ""} – PKR ${money(t.sales)}${itemSales ? ` (${pct(t.sales / itemSales)} of item sales)` : ""}, ${n0(t.qty)} unit(s) sold.`);
    }
    if (pays.length) lines.push(`Payment mix (share of total sales): ${pays.map((x) => `${x.key} ${pct(totalPaySales ? x.sales / totalPaySales : 0)}`).join("  ·  ")}.`);
    lines.push(`Known profit: PKR ${money(totals.profit)} on known cost of PKR ${money(totals.cost)}${margin === null ? "" : ` (${pct(margin)} of subtotal before charges/tax)`}${missing ? " – partial, see note below" : ""}.`);
  }
  lines.forEach((t) => {
    putRange(ws, r, 2, r, 14, { value: `•  ${t}`, f: font(), align: { vertical: "middle", wrapText: true, indent: 1 }, border: { bottom: side("hair", C.line) } });
    ws.getRow(r).height = Math.max(18, 15 * Math.ceil(t.length / 120)); r++;
  });
  r++;

  // Notes
  sectionHead(ws, r, 2, 14, "HOW KNOWN PROFIT IS CALCULATED"); r++;
  const note = "Profit is (unit price − current product cost) × quantity. It uses the product cost as it is today, so past profit changes if a cost is edited later. " +
    "Charges and tax are excluded from profit and from profit margin (margin = known profit ÷ subtotal before charges/tax); Total sales does include them. " +
    "Order lines with no product cost are left out of known cost and known profit – they are not treated as zero cost.";
  putRange(ws, r, 2, r, 14, { value: note, f: font({ color: { argb: C.muted } }), align: { vertical: "top", wrapText: true, indent: 1 } });
  ws.getRow(r).height = 48; r++;
  if (missing) {
    putRange(ws, r, 2, r, 14, {
      value: `*  ${n0(totals.missingCostLines)} order line(s) (${n0(totals.missingCostQty)} unit(s)) in this period have no product cost. Known cost, known profit and margin are partial and exclude them. Add the missing costs in Products to complete the figures.`,
      f: font({ bold: true, color: { argb: C.amberTx } }), fill: solid(C.amberBg), align: { vertical: "middle", wrapText: true, indent: 1 },
    });
    ws.getRow(r).height = 32; r++;
  }
  pageSetup(ws, { fitHeight: 1 });
  return ws;
}

// ---- Items sheet ----
const ITEM_COLS = [
  ["SKU", 13, "left"], ["Product", 26, "left"], ["Pack / variant", 16, "left"], ["Qty sold", 10, "right"],
  ["Sales (PKR)", 14, "right"], ["Known cost (PKR)", 14, "right"], ["Known profit (PKR)", 14, "right"],
  ["Margin on sales", 10, "right"], ["Lines missing cost", 11, "right"], ["Qty missing cost", 11, "right"],
];
const ORDER_COLS = [
  ["SO number", 18, "left"], ["Date", 12, "center"], ["Staff member", 20, "left"], ["Payment", 10, "left"], ["Qty", 8, "right"],
  ["Subtotal (PKR)", 13, "right"], ["Charges / tax (PKR)", 12, "right"], ["Total (PKR)", 13, "right"],
  ["Known cost (PKR)", 13, "right"], ["Known profit (PKR)", 13, "right"], ["Lines missing cost", 11, "right"], ["Qty missing cost", 11, "right"],
];

function tableHeaderStyle(ws, row, cols) {
  ws.getRow(row).height = 34;
  cols.forEach(([, , al], i) => {
    const c = ws.getCell(row, i + 1);
    c.font = font({ bold: true, color: { argb: C.white } }); c.fill = solid(C.band2);
    c.alignment = { vertical: "middle", horizontal: al, wrapText: true, indent: al === "left" ? 1 : 0 };
  });
}
function styleDataRows(ws, firstRow, lastRow, cols, fmts) {
  for (let r = firstRow; r <= lastRow; r++) {
    ws.getRow(r).height = 17;
    cols.forEach(([, , al], i) => {
      const c = ws.getCell(r, i + 1);
      c.font = font(); c.border = { bottom: side("hair", C.line) };
      c.alignment = { vertical: "middle", horizontal: al, indent: al === "left" ? 1 : 0 };
      if (fmts[i]) c.numFmt = fmts[i];
    });
  }
}
function conditional(ws, ref, rules) { ws.addConditionalFormatting({ ref, rules }); }
const zebraRule = { type: "expression", formulae: ["MOD(ROW(),2)=0"], style: { fill: solid(C.zebra) } };
const amberRule = { type: "cellIs", operator: "greaterThan", formulae: [0], style: { fill: solid(C.amberBg), font: { color: { argb: C.amberTx }, bold: true } } };
const negRule = { type: "cellIs", operator: "lessThan", formulae: [0], style: { font: { color: { argb: C.red } } } };

function totalsRow(ws, row, cols, values, fmts) {
  ws.getRow(row).height = 20;
  cols.forEach(([, , al], i) => {
    const c = ws.getCell(row, i + 1);
    c.font = font({ bold: true }); c.fill = solid(C.soft);
    c.border = { top: side("thin", C.band2) };
    c.alignment = { vertical: "middle", horizontal: al, indent: al === "left" ? 1 : 0 };
    if (values[i] !== undefined) c.value = values[i];
    if (fmts[i]) c.numFmt = fmts[i];
  });
}
function noteRow(ws, row, lastCol, text, height = 30) {
  putRange(ws, row, 1, row, lastCol, { value: text, f: font({ size: 9, italic: true, color: { argb: C.muted } }), align: { vertical: "top", wrapText: true, indent: 1 } });
  ws.getRow(row).height = height;
}

function buildItems(wb, d, charts) {
  const { itemRows, totals, from, to } = d;
  const ws = wb.addWorksheet("Items", { views: [{ showGridLines: false, zoomScale: 100 }], properties: { tabColor: { argb: C.accent } } });
  ITEM_COLS.forEach(([, w], i) => (ws.getColumn(i + 1).width = w));
  const LAST = ITEM_COLS.length;
  band(ws, LAST, "Product Performance", `${periodLabel(from, to)}  ·  sorted by sales, highest first`);
  noteRow(ws, 3, LAST, "Use the filter arrows in the table header to sort or filter. Item sales are line totals (before charges/tax), so their total can differ from Total sales on the Summary sheet. Known cost and profit use the current product cost. Margin is shown only where every line of the product has a cost.", 28);
  ws.getRow(4).height = 6;
  const CH_ROWS = 12, CH_TOP = 5, HEAD = CH_TOP + CH_ROWS + 1; // header row
  for (let r = CH_TOP; r < HEAD; r++) ws.getRow(r).height = 18;
  const totalPx = ITEM_COLS.reduce((s, [, w]) => s + colPx(w), 0);

  if (!itemRows.length) {
    noteRow(ws, 5, LAST, "No products were sold in the selected period.", 20);
    pageSetup(ws);
    return ws;
  }

  // Header + table
  const known = (x) => x.qty - x.missingCostQty > 0;
  const rowsOut = itemRows.map((x) => [
    x.sku || "—", x.name, x.pack, x.qty, x.sales, x.cost, x.profit,
    x.missingCostLines ? "n/a" : (x.sales ? x.profit / x.sales : "n/a"), x.missingCostLines, x.missingCostQty,
  ]);
  ws.addTable({
    name: "ItemsTable", ref: `A${HEAD}`, headerRow: true, totalsRow: false,
    style: { theme: "TableStyleLight1", showRowStripes: false }, columns: ITEM_COLS.map(([name]) => ({ name, filterButton: true })), rows: rowsOut,
  });
  const first = HEAD + 1, last = HEAD + rowsOut.length;
  tableHeaderStyle(ws, HEAD, ITEM_COLS);
  styleDataRows(ws, first, last, ITEM_COLS, [null, null, null, FMT.int, FMT.num, FMT.num, FMT.num, FMT.pct, FMT.dash, FMT.dash]);
  conditional(ws, `A${first}:J${last}`, [zebraRule]);
  conditional(ws, `I${first}:J${last}`, [amberRule]);
  conditional(ws, `G${first}:H${last}`, [negRule]);
  const tot = itemRows.reduce((a, x) => ({ qty: a.qty + x.qty, sales: a.sales + x.sales, cost: a.cost + x.cost, profit: a.profit + x.profit }), { qty: 0, sales: 0, cost: 0, profit: 0 });
  totalsRow(ws, last + 1, ITEM_COLS, ["TOTAL (all items)", undefined, undefined, tot.qty, tot.sales, tot.cost, tot.profit, undefined, totals.missingCostLines, totals.missingCostQty],
    [null, null, null, FMT.int, FMT.num, FMT.num, FMT.num, null, FMT.dash, FMT.dash]);
  noteRow(ws, last + 2, LAST, totals.missingCostLines
    ? `Highlighted cells: ${n0(totals.missingCostLines)} line(s) have no product cost and are excluded from known cost and known profit (not treated as zero). Known profit totals are therefore partial.`
    : "Every sold line has a product cost, so known cost and known profit are complete for this period.", 24);
  pageSetup(ws, { titlesRow: `${HEAD}:${HEAD}` });

  // Chart data (hidden sheet) and chart placement
  const gap = 8, w = Math.floor((totalPx - 2 * gap) / 3), h = CH_ROWS * 24;
  const byQty = [...itemRows].sort((a, b) => b.qty - a.qty || b.sales - a.sales).slice(0, 8);
  const bySales = itemRows.slice(0, 8);
  const byProfit = itemRows.filter((x) => known(x) && x.profit > 0).sort((a, b) => b.profit - a.profit).slice(0, 8);
  const specs = [
    { title: "Best sellers – units sold", head: "Units sold", list: byQty, val: (x) => x.qty, color: C.accent, fmt: "#,##0" },
    { title: "Top products – sales (PKR)", head: "Sales (PKR)", list: bySales, val: (x) => x.sales, color: C.band2, fmt: "#,##0" },
    { title: "Top products – known profit (PKR)", head: "Known profit (PKR)", list: byProfit, val: (x) => x.profit, color: "FF0891B2", fmt: "#,##0" },
  ];
  specs.forEach((s, i) => {
    const x = i * (w + gap);
    if (!s.list.length) {
      const msgCell = ws.getCell(CH_TOP + 1, colAt(ITEM_COLS, x).col + 1);
      msgCell.value = "No product cost data – profit chart not available."; msgCell.font = font({ italic: true, color: { argb: C.muted } });
      return;
    }
    charts.push({ sheet: "Items", kind: "bar", title: s.title, seriesName: s.head, cats: s.list.map(itemLabel), vals: s.list.map(s.val), color: s.color.slice(2), fmt: s.fmt, horizontal: true, x, y: 0, w, h, row: CH_TOP - 1, cols: ITEM_COLS });
  });
  return ws;
}

// Convert a pixel offset from the left of column A into a column index + EMU offset.
function colAt(cols, px) {
  let acc = 0;
  for (let i = 0; i < cols.length; i++) {
    const wpx = colPx(cols[i][1]);
    if (px < acc + wpx) return { col: i, off: px - acc };
    acc += wpx;
  }
  return { col: cols.length - 1, off: 0 };
}

// ---- Orders sheet ----
function buildOrders(wb, d, charts) {
  const { rows, totals, from, to, orderProfit } = d;
  const ws = wb.addWorksheet("Orders", { views: [{ showGridLines: false, zoomScale: 100 }], properties: { tabColor: { argb: "FF7DD3FC" } } });
  ORDER_COLS.forEach(([, w], i) => (ws.getColumn(i + 1).width = w));
  const LAST = ORDER_COLS.length;
  band(ws, LAST, "Sales Transactions", `${periodLabel(from, to)}  ·  ${n0(totals.orders)} order(s)`);
  noteRow(ws, 3, LAST, "One row per sales order. Use the filter arrows in the table header to sort or filter. Known cost and profit use the current product cost; charges/tax are excluded from profit.", 18);
  ws.getRow(4).height = 6;

  // Compact summary cards
  const cardDefs = [
    [1, 2, "ORDERS", totals.orders, FMT.int], [3, 4, "TOTAL SALES (PKR)", totals.sales, FMT.num],
    [5, 7, "UNITS SOLD", totals.qty, FMT.int], [8, 10, "AVG ORDER VALUE (PKR)", totals.orders ? totals.sales / totals.orders : "n/a", FMT.num],
  ];
  const white = side("medium", C.white);
  cardDefs.forEach(([c1, c2, label, value, fmt]) => {
    putRange(ws, 5, c1, 5, c2, { value: label, f: font({ size: 8, bold: true, color: { argb: C.muted } }), fill: solid(C.pale), align: { vertical: "bottom", indent: 1 }, border: { top: side("medium", C.accent), left: white, right: white } });
    putRange(ws, 6, c1, 6, c2, { value, f: font({ size: 15, bold: true, color: { argb: C.band } }), fill: solid(C.pale), numFmt: fmt, align: { vertical: "middle", horizontal: "left", indent: 1 }, border: { left: white, right: white } });
  });
  ws.getRow(5).height = 18; ws.getRow(6).height = 28; ws.getRow(7).height = 8;

  const CH_ROWS = 12, CH_TOP = 8, HEAD = CH_TOP + CH_ROWS + 1;
  for (let r = CH_TOP; r < HEAD; r++) ws.getRow(r).height = 18;
  if (!rows.length) {
    noteRow(ws, 9, LAST, "No orders were found for the selected period.", 20);
    pageSetup(ws);
    return ws;
  }

  const orderRows = rows.map((o) => {
    const p = orderProfit(o);
    return [o.soNo || "", o.day ? parseDay(o.day) : "", `${o.createdByInitial || ""} (${o.createdByName || ""})`, o.payment || "",
      p.qty || Number(o.totalQty) || 0, Number(o.subtotal) || 0, Number(o.chargeAmount) || 0, Number(o.grandTotal) || 0,
      p.costTotal, p.profit, p.missingCostLines, p.missingCostQty];
  });
  ws.addTable({
    name: "OrdersTable", ref: `A${HEAD}`, headerRow: true, totalsRow: false,
    style: { theme: "TableStyleLight1", showRowStripes: false }, columns: ORDER_COLS.map(([name]) => ({ name, filterButton: true })), rows: orderRows,
  });
  const first = HEAD + 1, last = HEAD + orderRows.length;
  tableHeaderStyle(ws, HEAD, ORDER_COLS);
  styleDataRows(ws, first, last, ORDER_COLS, [null, FMT.date, null, null, FMT.int, FMT.num, FMT.num, FMT.num, FMT.num, FMT.num, FMT.dash, FMT.dash]);
  conditional(ws, `A${first}:L${last}`, [zebraRule]);
  conditional(ws, `K${first}:L${last}`, [amberRule]);
  conditional(ws, `J${first}:J${last}`, [negRule]);
  const sum = (i) => orderRows.reduce((s, r) => s + (Number(r[i]) || 0), 0);
  totalsRow(ws, last + 1, ORDER_COLS, [`TOTAL (${n0(orderRows.length)} orders)`, undefined, undefined, undefined, sum(4), sum(5), sum(6), sum(7), sum(8), sum(9), sum(10), sum(11)],
    [null, null, null, null, FMT.int, FMT.num, FMT.num, FMT.num, FMT.num, FMT.num, FMT.dash, FMT.dash]);
  noteRow(ws, last + 2, LAST, totals.missingCostLines
    ? `Highlighted cells: ${n0(totals.missingCostLines)} line(s) have no product cost and are excluded from known cost and known profit for those orders.`
    : "Every sold line has a product cost, so known cost and known profit are complete for this period.", 18);
  pageSetup(ws, { titlesRow: `${HEAD}:${HEAD}` });

  // Chart: sales over time for longer periods, otherwise payment-method distribution
  const span = daysBetween(from, to);
  const dayGroups = groupBy(rows, (o) => o.day);
  const totalPx = ORDER_COLS.reduce((s, [, w]) => s + colPx(w), 0);
  const h = CH_ROWS * 24;
  if (span >= 7 && dayGroups.length >= 2) {
    const monthly = span > 45;
    const buckets = new Map();
    if (monthly) {
      const s = parseDay(from), e = parseDay(to);
      for (let y = s.getUTCFullYear(), m = s.getUTCMonth(); y < e.getUTCFullYear() || (y === e.getUTCFullYear() && m <= e.getUTCMonth()); m++) {
        if (m > 11) { m = 0; y++; if (y > e.getUTCFullYear()) break; }
        buckets.set(`${y}-${pad(m + 1)}`, { label: `${MON[m]} ${y}`, sales: 0 });
        if (y === e.getUTCFullYear() && m === e.getUTCMonth()) break;
      }
      rows.forEach((o) => { const b = buckets.get(String(o.day).slice(0, 7)); if (b) b.sales += Number(o.grandTotal) || 0; });
    } else {
      for (let t = parseDay(from); t <= parseDay(to); t = new Date(t.getTime() + 86400000)) {
        const key = ymdOf(t); buckets.set(key, { label: `${pad(t.getUTCDate())} ${MON[t.getUTCMonth()]}`, sales: 0 });
      }
      rows.forEach((o) => { const b = buckets.get(o.day); if (b) b.sales += Number(o.grandTotal) || 0; });
    }
    const list = [...buckets.values()];
    charts.push({ sheet: "Orders", kind: "bar", title: monthly ? "Total sales by month (PKR)" : "Total sales by day (PKR)", seriesName: "Total sales (PKR)", cats: list.map((b) => b.label), vals: list.map((b) => b.sales), color: C.band2.slice(2), fmt: "#,##0", horizontal: false, labels: list.length <= 12, x: 0, y: 0, w: Math.min(totalPx, 780), h, row: CH_TOP - 1, cols: ORDER_COLS });
  } else {
    const pays = groupBy(rows, (o) => o.payment || "Unspecified").sort((a, b) => b.sales - a.sales);
    charts.push({ sheet: "Orders", kind: "pie", title: "Sales by payment method", seriesName: "Total sales (PKR)", cats: pays.map((x) => x.key), vals: pays.map((x) => x.sales), x: 0, y: 0, w: 420, h, row: CH_TOP - 1, cols: ORDER_COLS });
  }
  return ws;
}

// ---- Chart data sheet (hidden) ----
function buildChartData(wb, charts) {
  const ws = wb.addWorksheet("ChartData", { state: "hidden" });
  charts.forEach((ch, i) => {
    const c = i * 3 + 1; // two columns per chart plus a spacer
    ws.getCell(1, c).value = "Label"; ws.getCell(1, c + 1).value = ch.seriesName;
    ch.cats.forEach((t, k) => { ws.getCell(k + 2, c).value = t; ws.getCell(k + 2, c + 1).value = ch.vals[k]; });
    const L = (n) => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
    const n = ch.cats.length + 1;
    ch.refs = { name: `ChartData!$${L(c + 1)}$1`, cats: `ChartData!$${L(c)}$2:$${L(c)}$${n}`, vals: `ChartData!$${L(c + 1)}$2:$${L(c + 1)}$${n}` };
  });
}

// ---- Chart XML ----
const xe = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const rpr = (sz, color, bold) => `<a:defRPr sz="${sz}" b="${bold ? 1 : 0}"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr>`;
const txPr = (sz, color, bold = false) => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr>${rpr(sz, color, bold)}</a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`;
const strRef = (f, arr) => `<c:strRef><c:f>${f}</c:f><c:strCache><c:ptCount val="${arr.length}"/>${arr.map((v, i) => `<c:pt idx="${i}"><c:v>${xe(v)}</c:v></c:pt>`).join("")}</c:strCache></c:strRef>`;
const numRef = (f, arr) => `<c:numRef><c:f>${f}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${arr.length}"/>${arr.map((v, i) => `<c:pt idx="${i}"><c:v>${Number(v) || 0}</c:v></c:pt>`).join("")}</c:numCache></c:numRef>`;
const titleXml = (t) => `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr>${rpr(1100, "0C4A6E", true)}</a:pPr><a:r><a:rPr lang="en-US" sz="1100" b="1"><a:solidFill><a:srgbClr val="0C4A6E"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>${xe(t)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;
const noLine = `<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>`;
const axLine = `<c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln></c:spPr>`;

function wrapChart(inner, title) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart>${titleXml(title)}<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${inner}</c:plotArea><c:plotVisOnly val="0"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="D6E4EE"/></a:solidFill></a:ln></c:spPr>${txPr(900, "475569")}</c:chartSpace>`;
}

function barChartXml(ch) {
  const h = ch.horizontal;
  const labels = h || ch.labels;
  const dl = labels
    ? `<c:dLbls><c:numFmt formatCode="${xe(ch.fmt)}" sourceLinked="0"/>${noLine}${txPr(900, "334155")}<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`
    : "";
  const ser = `<c:ser><c:idx val="0"/><c:order val="0"/><c:tx>${strRef(ch.refs.name, [ch.seriesName])}</c:tx><c:spPr><a:solidFill><a:srgbClr val="${ch.color}"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/>${dl}<c:cat>${strRef(ch.refs.cats, ch.cats)}</c:cat><c:val>${numRef(ch.refs.vals, ch.vals)}</c:val></c:ser>`;
  const catAx = `<c:catAx><c:axId val="50010"/><c:scaling><c:orientation val="${h ? "maxMin" : "minMax"}"/></c:scaling><c:delete val="0"/><c:axPos val="${h ? "l" : "b"}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${axLine}${txPr(900, "334155")}<c:crossAx val="50020"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`;
  const valAx = `<c:valAx><c:axId val="50020"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="${h ? 1 : 0}"/><c:axPos val="${h ? "b" : "l"}"/>${h ? "" : `<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E5EAF0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>`}<c:numFmt formatCode="${xe(ch.fmt)}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${noLine}${txPr(900, "64748B")}<c:crossAx val="50010"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
  const inner = `<c:barChart><c:barDir val="${h ? "bar" : "col"}"/><c:grouping val="clustered"/><c:varyColors val="0"/>${ser}<c:gapWidth val="${h ? 45 : 40}"/><c:axId val="50010"/><c:axId val="50020"/></c:barChart>${catAx}${valAx}`;
  return wrapChart(inner, ch.title);
}

function pieChartXml(ch) {
  const pal = ["0369A1", "0EA5E9", "7DD3FC", "64748B", "0C4A6E", "94A3B8"];
  const dpts = ch.cats.map((_, i) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${pal[i % pal.length]}"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>`).join("");
  const dl = `<c:dLbls><c:numFmt formatCode="0.0%" sourceLinked="0"/>${noLine}${txPr(1000, "1F2937", true)}<c:dLblPos val="bestFit"/><c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="1"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/><c:separator>\n</c:separator><c:showLeaderLines val="1"/></c:dLbls>`;
  const ser = `<c:ser><c:idx val="0"/><c:order val="0"/><c:tx>${strRef(ch.refs.name, [ch.seriesName])}</c:tx>${dpts}${dl}<c:cat>${strRef(ch.refs.cats, ch.cats)}</c:cat><c:val>${numRef(ch.refs.vals, ch.vals)}</c:val></c:ser>`;
  return wrapChart(`<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>`, ch.title);
}

// ---- Package editing: add drawings and charts ----
const attr = (tag, name) => { const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag); return m ? m[1] : null; };

async function injectCharts(JSZip, buffer, charts) {
  const zip = await JSZip.loadAsync(buffer);
  const wbXml = await zip.file("xl/workbook.xml").async("string");
  const relsXml = await zip.file("xl/_rels/workbook.xml.rels").async("string");
  const targets = {};
  (relsXml.match(/<Relationship\b[^>]*>/g) || []).forEach((t) => { targets[attr(t, "Id")] = attr(t, "Target"); });
  const sheetPath = {};
  (wbXml.match(/<sheet\b[^>]*>/g) || []).forEach((t) => {
    const rid = attr(t, "r:id"); const target = targets[rid];
    sheetPath[attr(t, "name")] = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  });

  let ct = await zip.file("[Content_Types].xml").async("string");
  let chartNo = 0, drawingNo = 0;
  const bySheet = new Map();
  charts.forEach((c) => { if (!bySheet.has(c.sheet)) bySheet.set(c.sheet, []); bySheet.get(c.sheet).push(c); });

  for (const [sheet, list] of bySheet) {
    const path = sheetPath[sheet]; if (!path) continue;
    drawingNo++;
    const base = path.split("/").pop();
    let anchors = "", drels = "";
    list.forEach((ch, i) => {
      chartNo++;
      zip.file(`xl/charts/chart${chartNo}.xml`, ch.kind === "pie" ? pieChartXml(ch) : barChartXml(ch));
      ct = ct.replace("</Types>", `<Override PartName="/xl/charts/chart${chartNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>`);
      drels += `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${chartNo}.xml"/>`;
      const at = colAt(ch.cols, ch.x);
      anchors += `<xdr:oneCellAnchor><xdr:from><xdr:col>${at.col}</xdr:col><xdr:colOff>${at.off * 9525}</xdr:colOff><xdr:row>${ch.row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="${ch.w * 9525}" cy="${ch.h * 9525}"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Chart ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`;
    });
    zip.file(`xl/drawings/drawing${drawingNo}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${anchors}</xdr:wsDr>`);
    zip.file(`xl/drawings/_rels/drawing${drawingNo}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${drels}</Relationships>`);
    ct = ct.replace("</Types>", `<Override PartName="/xl/drawings/drawing${drawingNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`);

    // sheet -> drawing relationship
    const relPath = `xl/worksheets/_rels/${base}.rels`;
    const rel = `<Relationship Id="rIdDrawing1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${drawingNo}.xml"/>`;
    const existing = zip.file(relPath);
    if (existing) zip.file(relPath, (await existing.async("string")).replace("</Relationships>", `${rel}</Relationships>`));
    else zip.file(relPath, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel}</Relationships>`);

    // <drawing> element must come before legacyDrawing / tableParts / extLst
    let sx = await zip.file(path).async("string");
    if (!/<worksheet\b[^>]*xmlns:r=/.test(sx)) sx = sx.replace(/<worksheet\b/, '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"');
    const tag = `<drawing r:id="rIdDrawing1"/>`;
    const m = /<(legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b/.exec(sx);
    sx = m ? sx.slice(0, m.index) + tag + sx.slice(m.index) : sx.replace("</worksheet>", `${tag}</worksheet>`);
    zip.file(path, sx);
  }
  zip.file("[Content_Types].xml", ct);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

// ---- Public entry point ----
export async function buildReportWorkbook({ ExcelJS, JSZip, from, to, generatedAt = new Date(), totals, rows, itemRows, orderProfit }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Al Akhtar General Store ERP"; wb.title = "Sales & Performance Report"; wb.created = generatedAt;
  const d = { from, to, generatedAt, totals, rows, itemRows, orderProfit };
  const charts = [];
  buildSummary(wb, d);
  buildItems(wb, d, charts);
  buildOrders(wb, d, charts);
  buildChartData(wb, charts);
  wb.views = [{ activeTab: 0, firstSheet: 0, visibility: "visible", x: 0, y: 0, width: 20000, height: 20000 }];
  const buffer = await wb.xlsx.writeBuffer();
  return charts.length ? injectCharts(JSZip, buffer, charts) : new Uint8Array(buffer);
}
