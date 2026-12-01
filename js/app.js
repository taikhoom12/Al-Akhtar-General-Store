import { firebaseConfig } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.4/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.4/firebase-auth.js";
import { getFirestore, doc, getDoc, getDocs, setDoc, updateDoc, collection, query, where, runTransaction, serverTimestamp, Timestamp, deleteDoc } from "https://www.gstatic.com/firebasejs/10.12.4/firebase-firestore.js";

const mainApp = initializeApp(firebaseConfig);
const auth = getAuth(mainApp);
// A second Auth instance is used only for creating staff accounts. It signs in
// the new account on this instance, not on the admin's main session.
const userCreationApp = initializeApp(firebaseConfig, "userCreationApp");
const userCreationAuth = getAuth(userCreationApp);
const db = getFirestore(mainApp);
const EMAIL_DOMAIN = "akhtari.local";
const WORKBOOK = [
  ["Pepsi", "Soft Drink", "345 ml", 100, 78], ["Pond's Face Wash", "Cosmetics", "Face wash", 520, 410],
  ["Surf Excel", "Laundry Detergent", "1 kg", 620, 570], ["Basmati Rice", "Rice", "Best quality", 380, 330],
  ["Daal Chana", "Lentils (Daal)", "1 kg; best quality", 300, 260], ["Toothpicks", "Small Items", "100 pieces", 100, 60],
  ["Cotton Buds", "Small Items", "100 sticks", 130, 90], ["Locks", "Small Items", "Medium size", 300, 220],
  ["Tomato Sauce", "Sauces", "1 kg", 420, 370], ["Delite Room Spray", "Room Sprays", "300 ml", 260, 220],
  ["Bona Papa Diaper", "Baby Diapers", "Size XL", 1300, 1200], ["TUX Soft Pack", "Tissues", "550 sheets", 460, 360],
];

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 }); // international grouping
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dmy = (s) => (s ? s.split("-").reverse().join("/") : "");

let me = null;                // signed-in staff profile
let products = [];            // active catalogue: id, name, category, pack, retail
let costs = {};               // productId -> cost (Reviewer and Admin only)
let draft = { lines: [], payment: "Cash" };
let recordsCache = [];
let importPreview = [];

const isAdmin = () => me?.role === "admin";
const isReviewer = () => me?.role === "reviewer" || me?.role === "admin";

const ROUTES = {
  dashboard: { label: "Dashboard",       show: () => isReviewer(), render: renderDashboard },
  order:     { label: "New Sales Order", show: () => true,         render: renderOrder },
  records:   { label: "Sales Records",   show: () => true,         render: renderRecords },
  products:  { label: "Products",        show: () => isReviewer(), render: renderProducts },
  users:     { label: "User Management", show: () => isAdmin(),    render: renderUsers },
};
const defaultRoute = () => (isReviewer() ? "dashboard" : "order");
const currentRoute = () => { const r = location.hash.slice(1); return ROUTES[r]?.show() ? r : defaultRoute(); };

function notify(message, type = "info") {
  if (type === "info") {
    const m = String(message).toLowerCase();
    if (/could not|failed|failure|error|invalid|wrong|missing/.test(m)) type = "error";
    else if (/saved|added|updated|imported|loaded|generated|created|removed|activated|deactivated|unblocked|blocked/.test(m)) type = "success";
  }
  const region = $("#toastRegion");
  if (!region) { console[type === "error" ? "error" : "log"](message); return; }
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.setAttribute("role", type === "error" ? "alert" : "status");
  toast.textContent = String(message);
  region.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add("show"));
  setTimeout(() => { toast.classList.remove("show"); setTimeout(() => toast.remove(), 220); }, 3800);
}
function confirmAction(message, confirmLabel = "Confirm") {
  const dialog = $("#confirmDialog");
  if (!dialog || typeof dialog.showModal !== "function") return Promise.resolve(window.confirm(message));
  $("#confirmMessage").textContent = message;
  $("#confirmAccept").textContent = confirmLabel;
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true });
    dialog.showModal();
  });
}

function render() {
  if (!me) return;
  const r = currentRoute();
  $("#nav").innerHTML = Object.entries(ROUTES).filter(([, v]) => v.show())
    .map(([k, v]) => `<a href="#${k}" class="${k === r ? "on" : ""}">${v.label}</a>`).join("");
  const view = $("#view");
  view.classList.remove("view-enter");
  ROUTES[r].render();
  requestAnimationFrame(() => view.classList.add("view-enter"));
}
$("#nav").addEventListener("click", (event) => {
  const link = event.target.closest("a[href^=\"#\"]");
  if (!link) return;
  event.preventDefault();
  if (location.hash !== link.getAttribute("href")) history.pushState(null, "", link.getAttribute("href"));
  render();
});
window.addEventListener("hashchange", render);
window.addEventListener("popstate", render);

// ---------- Login ----------
function showLogin(msg = "") {
  $("#app").classList.add("hidden");
  $("#login").classList.remove("hidden");
  $("#loginMsg").textContent = msg;
}
$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const user = $("#username").value.trim().toLowerCase();
  try { await signInWithEmailAndPassword(auth, `${user}@${EMAIL_DOMAIN}`, $("#password").value); }
  catch { $("#loginMsg").textContent = "Username or password is wrong."; }
});
$("#logout").onclick = () => signOut(auth);

onAuthStateChanged(auth, async (user) => {
  if (!user) return showLogin();
  const snap = await getDoc(doc(db, "users", user.uid));
  const p = snap.exists() ? snap.data() : null;
  const until = p?.blockedUntil?.toDate();
  if (!p || p.active !== true) { await signOut(auth); return showLogin("This account is not set up or was removed. Ask the admin."); }
  if (until && until > new Date()) { await signOut(auth); return showLogin(`This account is blocked until ${until.toLocaleDateString("en-GB")}.`); }
  me = { uid: user.uid, ...p };
  $("#who").textContent = `${me.name} (${me.initial}), ${me.role}`;
  await loadCatalogue();
  $("#login").classList.add("hidden");
  $("#app").classList.remove("hidden");
  if (!location.hash) history.replaceState(null, "", `#${defaultRoute()}`);
  render();
});

// ---------- Data loading ----------
async function loadCatalogue() {
  const snap = await getDocs(collection(db, "products"));
  products = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.active !== false)
    .sort((a, b) => a.name.localeCompare(b.name));
  await loadCosts();
}
async function loadCosts() {
  costs = {};
  if (!isReviewer()) return;                 // Entry users never read costs
  (await getDocs(collection(db, "productCosts"))).forEach((d) => (costs[d.id] = d.data().cost));
}

// ---------- New Sales Order ----------
function renderOrder() {
  const today = ymd();
  const enteredBy = `${me.initial} (${me.name})`;
  const preservedPayment = draft.payment || "Cash";
  $("#view").innerHTML = `
    <h1>New Sales Order</h1>
    <section class="card grid3 order-meta">
      <label>Date<input value="${dmy(today)}" disabled></label>
      <label>Entered by<input value="${esc(enteredBy)}" disabled></label>
      <label>Payment
        <select id="paySel"><option value="Cash" ${preservedPayment === "Cash" ? "selected" : ""}>Cash</option><option value="Bank" ${preservedPayment === "Bank" ? "selected" : ""}>Bank</option></select>
      </label>
    </section>
    <section class="card">
      <h2>Add product</h2>
      <div class="addrow">
        <label class="grow">Product<select id="pSel"><option value="">Select product and pack</option>
          ${products.map((p) => `<option value="${esc(p.id)}">${esc(p.sku || "No SKU")} · ${esc(p.name)} (${esc(p.pack)})</option>`).join("")}
        </select></label>
        <label>Quantity<div class="quantity-control"><button id="qtyMinus" class="btn small" type="button" aria-label="Decrease quantity">−</button><input id="pQty" type="number" min="1" step="1" value="1"><button id="qtyPlus" class="btn small" type="button" aria-label="Increase quantity">+</button></div></label>
        <div class="fixed"><span class="muted">Fixed price (PKR)</span><strong id="pPrice">0</strong></div>
        <button id="addLine" class="btn primary" type="button">+ Add</button>
      </div>
    </section>
    <section class="card"><h2>Order lines</h2><div class="tablewrap" id="lines"></div></section>
    <section class="card grid2">
      <div><h2>Charges / tax (optional)</h2>
        <label class="inline"><input type="checkbox" id="chkCharge"> Add charge or tax</label>
        <div id="chargeBox" class="hidden">
          <label>Label<input id="chLabel" placeholder="e.g. GST, Delivery"></label>
          <label>Amount (PKR)<input id="chAmount" type="number" min="0" step="0.01"></label>
        </div>
      </div>
      <div><h2>Totals</h2><div id="totals"></div></div>
    </section>
    <div class="actions">
      <button id="clearOrder" class="btn" type="button">Clear form</button>
      <button id="saveOrder" class="btn primary" type="button">Save SO</button>
      <button id="savePrint" class="btn" type="button">Save and print</button>
    </div>`;

  $("#pSel").onchange = () => { const p = products.find((x) => x.id === $("#pSel").value); $("#pPrice").textContent = money(p?.retail); };
  $("#addLine").onclick = addLine;
  $("#qtyMinus").onclick = () => setQuantity(Math.max(1, Number($("#pQty").value || 1) - 1));
  $("#qtyPlus").onclick = () => setQuantity(Math.max(1, Number($("#pQty").value || 0) + 1));
  $("#pQty").oninput = () => { if ($("#pQty").value !== "") setQuantity(Math.max(1, Math.floor(Number($("#pQty").value) || 1))); };
  $("#paySel").onchange = () => { draft.payment = $("#paySel").value; };
  $("#chkCharge").onchange = (e) => { $("#chargeBox").classList.toggle("hidden", !e.target.checked); paint(); };
  $("#chLabel").oninput = paint; $("#chAmount").oninput = paint;
  $("#clearOrder").onclick = () => { draft = { lines: [], payment: "Cash" }; renderOrder(); };
  $("#saveOrder").onclick = () => saveOrder(false);
  $("#savePrint").onclick = () => saveOrder(true);
  $("#lines").onclick = (e) => { const i = e.target.dataset.rm; if (i !== undefined) { draft.lines.splice(Number(i), 1); paint(); } };
  paint();
}

function setQuantity(value) {
  const qty = Math.max(1, Math.floor(Number(value) || 1));
  if ($("#pQty")) $("#pQty").value = qty;
}

function addLine() {
  const p = products.find((x) => x.id === $("#pSel").value);
  const qty = Math.floor(Number($("#pQty").value));
  if (!p) return notify("Select a product.");
  if (!(qty > 0)) return notify("Enter a quantity of 1 or more.");
  draft.lines.push({ productId: p.id, sku: p.sku || "", name: p.name, pack: p.pack, qty, unitPrice: p.retail, lineTotal: qty * p.retail });
  $("#pSel").value = ""; $("#pQty").value = 1; $("#pPrice").textContent = "0";
  paint();
}

function totals() {
  const subtotal = draft.lines.reduce((s, l) => s + l.lineTotal, 0);
  const qty = draft.lines.reduce((s, l) => s + l.qty, 0);
  const on = $("#chkCharge")?.checked;
  const chargeAmount = on ? Number($("#chAmount").value) || 0 : 0;
  const chargeLabel = on ? $("#chLabel").value.trim() : "";
  return { subtotal, qty, chargeAmount, chargeLabel, grandTotal: subtotal + chargeAmount };
}

function paint() {
  const t = totals();
  $("#lines").innerHTML = draft.lines.length
    ? `<table><thead><tr><th>#</th><th>SKU</th><th>Product</th><th>Pack</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">Subtotal</th><th></th></tr></thead><tbody>
       ${draft.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.sku || "—")}</td><td>${esc(l.name)}</td><td>${esc(l.pack)}</td><td class="r">${l.qty}</td><td class="r">${money(l.unitPrice)}</td><td class="r">${money(l.lineTotal)}</td><td><button class="btn small danger" data-rm="${i}">Remove</button></td></tr>`).join("")}
       </tbody></table>`
    : `<p class="muted">No products added yet.</p>`;
  $("#totals").innerHTML = `<table>
    <tr><td>Total quantity</td><td class="r">${t.qty}</td></tr>
    <tr><td>Subtotal</td><td class="r">${money(t.subtotal)}</td></tr>
    ${t.chargeAmount ? `<tr><td>${esc(t.chargeLabel || "Charge / tax")}</td><td class="r">${money(t.chargeAmount)}</td></tr>` : ""}
    <tr class="grand"><td>Grand total (PKR)</td><td class="r">${money(t.grandTotal)}</td></tr></table>`;
}

async function saveOrder(print) {
  if (!draft.lines.length) return notify("Add at least one product before saving.");
  if (draft.lines.some((l) => !Number.isInteger(l.qty) || l.qty < 1 || !Number.isFinite(l.unitPrice) || l.unitPrice < 0)) return notify("Check product quantities and prices.");
  const t = totals();
  if (!Number.isFinite(t.chargeAmount) || t.chargeAmount < 0) return notify("Enter a valid non-negative charge or tax amount.");
  const saveButtons = [$("#saveOrder"), $("#savePrint")].filter(Boolean);
  saveButtons.forEach((b) => { b.disabled = true; b.textContent = b.id === "savePrint" ? "Saving…" : "Saving…"; });
  const linesSnapshot = draft.lines.map((l) => ({ ...l, lineTotal: l.qty * l.unitPrice }));
  const day = ymd();
  let order;
  try {
    const counterRef = doc(db, "counters", `so_${me.uid}`);
    await runTransaction(db, async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const next = (counterSnap.exists() ? Number(counterSnap.data().last) || 0 : 0) + 1;
      const orderId = `${me.uid}_${String(next).padStart(6, "0")}`;
      const orderRef = doc(db, "orders", orderId);
      const loginTag = String(me.username || me.uid).toUpperCase();
      const soNo = `${String(me.initial || "U").toUpperCase()}-${loginTag}-${String(next).padStart(3, "0")}`;
      order = {
        orderId, soNo, day, month: day.slice(0, 7), year: day.slice(0, 4),
        createdBy: me.uid, createdByInitial: me.initial, createdByName: me.name,
        payment: draft.payment, lines: linesSnapshot, totalQty: t.qty, subtotal: t.subtotal,
        chargeLabel: t.chargeLabel, chargeAmount: t.chargeAmount, grandTotal: t.grandTotal,
        createdAt: serverTimestamp(),
      };
      tx.set(counterRef, { last: next });
      tx.set(orderRef, order);
      return next;
    });
    const saved = { ...order, createdAt: new Date() };
    draft = { lines: [], payment: "Cash" };
    notify(`Saved ${order.soNo}.`);
    renderOrder();
    if (print) printOrder(saved);
  } catch (err) {
    notify("Could not save the order. No order was confirmed as saved. " + (err?.message || "Please try again."));
  } finally {
    saveButtons.forEach((b) => { b.disabled = false; b.textContent = b.id === "savePrint" ? "Save and print" : "Save SO"; });
  }
}

// ---------- Printable Sales Order (no cost or profit) ----------
function orderDocHtml(o) {
  return `<div class="doc">
    <div class="doc-head"><strong>AL AKHTAR GENERAL STORE</strong><div>SALES ORDER</div></div>
    <div class="doc-meta">
      <span><b>SO no.:</b> ${esc(o.soNo)}</span><span><b>Date:</b> ${dmy(o.day)}</span>
      <span><b>Entered by:</b> ${esc(o.createdByInitial)} (${esc(o.createdByName)})</span>
      <span><b>Payment:</b> ${esc(o.payment)}</span></div>
    <table><thead><tr><th>#</th><th>SKU</th><th>Product</th><th>Pack / variant</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">Line total</th></tr></thead>
    <tbody>${o.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.sku || "—")}</td><td>${esc(l.name)}</td><td>${esc(l.pack)}</td><td class="r">${l.qty}</td><td class="r">${money(l.unitPrice)}</td><td class="r">${money(l.lineTotal)}</td></tr>`).join("")}</tbody></table>
    <table class="totals" style="margin-top:10px">
      <tr><td>Total quantity</td><td class="r">${o.totalQty}</td></tr>
      <tr><td>Subtotal</td><td class="r">${money(o.subtotal)}</td></tr>
      ${o.chargeAmount ? `<tr><td>${esc(o.chargeLabel) || "Charge / tax"}</td><td class="r">${money(o.chargeAmount)}</td></tr>` : ""}
      <tr class="grand"><td>Grand total (PKR)</td><td class="r">${money(o.grandTotal)}</td></tr></table></div>`;
}
function printOrder(o) { $("#print").innerHTML = orderDocHtml(o); window.print(); }

// ---------- Sales Records ----------
async function renderRecords() {
  $("#view").innerHTML = `
    <h1>Sales Records</h1>
    <section class="card filters">
      <label>Date<input type="date" id="rDate" value="${ymd()}"></label>
      <label>Search SO number<input id="rSearch" placeholder="e.g. SO-0003"></label>
    </section>
    <section class="card tablewrap" id="rList"><p class="muted">Loading...</p></section>
    <section class="card" id="rDetail"><p class="muted">Select an order to see its details.</p></section>`;
  $("#rDate").onchange = loadRecords;
  $("#rSearch").oninput = showRecords;
  await loadRecords();
}

async function loadRecords() {
  const cons = [where("day", "==", $("#rDate").value)];
  if (!isReviewer()) cons.push(where("createdBy", "==", me.uid));   // Entry: own orders only
  recordsCache = (await getDocs(query(collection(db, "orders"), ...cons))).docs.map((d) => ({ orderId: d.id, ...d.data() }))
    .sort((a, b) => a.soNo.localeCompare(b.soNo));
  showRecords();
}

function showRecords() {
  const q = $("#rSearch").value.trim().toUpperCase();
  const rows = recordsCache.filter((o) => !q || o.soNo.includes(q));
  $("#rList").innerHTML = rows.length
    ? `<table><thead><tr><th>SO no.</th><th>Entered by</th><th>Payment</th><th class="r">Total (PKR)</th><th></th></tr></thead><tbody>
       ${rows.map((o) => `<tr><td>${esc(o.soNo)}</td><td>${esc(o.createdByInitial)} (${esc(o.createdByName)})</td><td>${esc(o.payment)}</td><td class="r">${money(o.grandTotal)}</td><td><button class="btn small" data-so="${esc(o.orderId || o.soNo)}">View</button></td></tr>`).join("")}
       </tbody></table>
       <p class="muted">${rows.length} order(s). Total: PKR ${money(rows.reduce((s, o) => s + o.grandTotal, 0))}</p>`
    : `<p class="muted">No orders for this date.</p>`;
  $("#rList").onclick = (e) => {
    const so = e.target.dataset.so;
    if (so) { const o = recordsCache.find((x) => (x.orderId || x.soNo) === so); $("#rDetail").innerHTML = orderDocHtml(o) + `<div class="actions"><button id="printSo" class="btn primary">Print SO</button></div>`; $("#printSo").onclick = () => printOrder(o); }
  };
}

// ---------- Dashboard (Reviewer and Admin) ----------
let dashboardOrders = [];
let dashboardMetric = "sales";
let dashboardSelectedDay = ymd();
let dashboardCostsLoaded = false;

function dashboardProductId(line) {
  if (line.productId) return line.productId;
  const match = products.find((p) =>
    (line.sku && p.sku && String(p.sku) === String(line.sku)) ||
    (!line.sku && p.name === line.name && p.pack === line.pack)
  );
  return match?.id || "";
}
function dashboardOrderProfit(order) {
  let profit = 0, costTotal = 0, missingCostLines = 0, missingCostQty = 0;
  let lineSales = 0, qty = 0;
  (order.lines || []).forEach((line) => {
    const lineQty = Number(line.qty) || 0;
    const unitPrice = Number(line.unitPrice);
    const lineSalesValue = Number.isFinite(Number(line.lineTotal))
      ? Number(line.lineTotal) : (Number.isFinite(unitPrice) ? unitPrice * lineQty : 0);
    lineSales += lineSalesValue;
    qty += lineQty;
    const productId = dashboardProductId(line);
    const rawCost = productId ? costs[productId] : undefined;
    const unitCost = rawCost === undefined || rawCost === null || rawCost === ""
      ? NaN : Number(rawCost);
    if (!Number.isFinite(unitCost) || !Number.isFinite(unitPrice)) {
      missingCostLines++;
      missingCostQty += lineQty;
      return;
    }
    const lineCost = unitCost * lineQty;
    costTotal += lineCost;
    profit += (unitPrice - unitCost) * lineQty;
  });
  return { profit, costTotal, missingCostLines, missingCostQty, lineSales, qty };
}

function dashboardDateOrder(a, b) {
  return String(a.day || "").localeCompare(String(b.day || ""));
}
function dashboardOrdersInRange(from, to) {
  return dashboardOrders.filter((o) => o.day && o.day >= from && o.day <= to);
}
function dashboardTotals(rows) {
  const result = { sales: 0, subtotal: 0, profit: 0, cost: 0, qty: 0, orders: rows.length, missingCostLines: 0, missingCostQty: 0 };
  rows.forEach((o) => {
    const p = dashboardOrderProfit(o);
    result.sales += Number(o.grandTotal) || 0;
    result.subtotal += Number(o.subtotal) || 0;
    result.profit += p.profit;
    result.cost += p.costTotal;
    result.qty += p.qty || Number(o.totalQty) || 0;
    result.missingCostLines += p.missingCostLines;
    result.missingCostQty += p.missingCostQty;
  });
  return result;
}
function dashboardProfitText(value, missingLines) {
  return `PKR ${money(value)}${missingLines ? " *" : ""}`;
}
function dashboardPeriodDates(period, from, to) {
  const today = ymd();
  if (period === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  if (period === "year") return { from: `${today.slice(0, 4)}-01-01`, to: today };
  if (period === "custom") return { from, to };
  return { from: today, to: today };
}
function dashboardExportDateLabel(from, to) {
  return from === to ? from : `${from} to ${to}`;
}
function dashboardItemRows(rows) {
  const items = new Map();
  rows.forEach((order) => {
    (order.lines || []).forEach((line) => {
      const id = line.productId || `${line.sku || ""}|${line.name || ""}|${line.pack || ""}`;
      if (!items.has(id)) items.set(id, {
        sku: line.sku || "", name: line.name || "", pack: line.pack || "",
        qty: 0, sales: 0, cost: 0, profit: 0, missingCostLines: 0, missingCostQty: 0,
      });
      const item = items.get(id);
      const qty = Number(line.qty) || 0;
      const unitPrice = Number(line.unitPrice);
      const sales = Number.isFinite(Number(line.lineTotal)) ? Number(line.lineTotal) : (Number.isFinite(unitPrice) ? unitPrice * qty : 0);
      const productId = dashboardProductId(line);
      const rawCost = productId ? costs[productId] : undefined;
      const unitCost = rawCost === undefined || rawCost === null || rawCost === "" ? NaN : Number(rawCost);
      item.qty += qty;
      item.sales += sales;
      if (Number.isFinite(unitCost) && Number.isFinite(unitPrice)) {
        item.cost += unitCost * qty;
        item.profit += (unitPrice - unitCost) * qty;
      } else {
        item.missingCostLines++;
        item.missingCostQty += qty;
      }
      if (!item.sku && line.sku) item.sku = line.sku;
    });
  });
  return [...items.values()].sort((a, b) => b.sales - a.sales);
}
async function dashboardExport() {
  try {
    await ensureExcelReader();
  } catch (err) {
    notify("Excel export could not load. Check your internet connection and try again.");
    return;
  }
  const XLSX = window.XLSX;
  const period = $("#dashPeriod").value;
  const dates = dashboardPeriodDates(period, $("#dashFrom").value, $("#dashTo").value);
  if (!dates.from || !dates.to || dates.from > dates.to) {
    notify("Please select a valid date range. The From date must be on or before the To date.");
    return;
  }
  const rows = dashboardOrdersInRange(dates.from, dates.to).sort(dashboardDateOrder);
  const totals = dashboardTotals(rows);
  const itemRows = dashboardItemRows(rows);
  const summary = [
    ["Al Akhtar General Store — Dashboard Report"],
    ["Period", dashboardExportDateLabel(dates.from, dates.to)],
    [],
    ["Metric", "Value"],
    ["Total sales (PKR)", totals.sales],
    ["Subtotal before charges/tax (PKR)", totals.subtotal],
    ["Known cost (PKR)", totals.cost],
    ["Estimated Profit (PKR)", totals.profit],
    ["Profit margin on subtotal (%)", totals.subtotal ? totals.profit / totals.subtotal * 100 : 0],
    ["Orders", totals.orders],
    ["Total quantity", totals.qty],
    ["Lines missing cost", totals.missingCostLines],
    ["Quantity with missing cost", totals.missingCostQty],
    ["Profit note", "Profit is (unit price − current product cost) × quantity. Charges and tax are excluded. Asterisk/Estimated Profit indicates missing costs; past profit changes when current product cost changes."],
  ];
  const items = [
    ["SKU", "Product", "Pack / variant", "Qty sold", "Sales (PKR)", "Known cost (PKR)", "Estimated Profit (PKR)", "Margin on sales (%)", "Lines missing cost", "Qty missing cost"],
    ...itemRows.map((x) => [x.sku, x.name, x.pack, x.qty, x.sales, x.cost, x.profit, x.sales ? x.profit / x.sales * 100 : 0, x.missingCostLines, x.missingCostQty]),
  ];
  const orders = [
    ["SO number", "Date", "Entered by", "Payment", "Qty", "Subtotal (PKR)", "Charges / tax (PKR)", "Total (PKR)", "Known cost (PKR)", "Estimated Profit (PKR)", "Lines missing cost", "Qty missing cost"],
    ...rows.map((o) => {
      const p = dashboardOrderProfit(o);
      return [o.soNo || "", o.day || "", `${o.createdByInitial || ""} (${o.createdByName || ""})`, o.payment || "", p.qty || Number(o.totalQty) || 0, Number(o.subtotal) || 0, Number(o.chargeAmount) || 0, Number(o.grandTotal) || 0, p.costTotal, p.profit, p.missingCostLines, p.missingCostQty];
    }),
  ];
  const wb = XLSX.utils.book_new();
  const addSheet = (name, data, widths) => {
    const ws = XLSX.utils.aoa_to_sheet(data);
    if (widths) ws["!cols"] = widths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  addSheet("Summary", summary, [42, 24]);
  addSheet("Items", items, [16, 30, 22, 12, 18, 20, 20, 20, 18, 18]);
  addSheet("Orders", orders, [22, 14, 28, 14, 10, 20, 20, 18, 18, 18, 18, 18]);
  const filename = `Al-Akhtari-ERP-${dates.from}${dates.to !== dates.from ? "-to-" + dates.to : ""}.xlsx`;
  XLSX.writeFile(wb, filename);
}
function dashboardChartData() {
  const end = new Date();
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - i);
    days.push(ymd(d));
  }
  const grouped = new Map(days.map((day) => [day, { day, sales: 0, profit: 0, qty: 0, orders: 0, missingCostLines: 0, missingCostQty: 0 }]));
  dashboardOrders.filter((o) => grouped.has(o.day)).forEach((o) => {
    const row = grouped.get(o.day);
    const p = dashboardOrderProfit(o);
    row.sales += Number(o.grandTotal) || 0;
    row.profit += p.profit;
    row.qty += p.qty || Number(o.totalQty) || 0;
    row.orders++;
    row.missingCostLines += p.missingCostLines;
    row.missingCostQty += p.missingCostQty;
  });
  return days.map((day) => grouped.get(day));
}
function dashboardMetricLabel() {
  return dashboardMetric === "sales" ? "Sales (PKR)" : dashboardMetric === "profit" ? "Profit (PKR)" : "Quantity";
}
function dashboardRenderChart() {
  const data = dashboardChartData();
  const metric = dashboardMetric;
  const values = data.map((d) => Number(d[metric]) || 0);
  const min = Math.min(0, ...values), max = Math.max(0, ...values);
  const range = max - min || 1;
  const left = 40, right = 12, top = 18, bottom = 36, width = 720, height = 230;
  const plotW = width - left - right, plotH = height - top - bottom;
  const step = plotW / data.length, barW = Math.max(8, step * 0.55);
  const zeroY = top + (max / range) * plotH;
  const y = (v) => top + ((max - v) / range) * plotH;
  const bars = data.map((d, i) => {
    const value = Number(d[metric]) || 0;
    const valueY = y(value);
    const rectY = Math.min(zeroY, valueY);
    const rectH = Math.max(2, Math.abs(zeroY - valueY));
    const x = left + i * step + (step - barW) / 2;
    const selected = d.day === dashboardSelectedDay ? " selected" : "";
    const label = d.day.slice(5);
    return `<g class="dash-bar-group${selected}" data-chart-day="${d.day}" tabindex="0" role="button" aria-label="${d.day}, ${dashboardMetricLabel()}: ${money(value)}">
      <title>${d.day}: ${dashboardMetricLabel()} ${money(value)}</title>
      <rect class="dash-bar" x="${x.toFixed(2)}" y="${rectY.toFixed(2)}" width="${barW.toFixed(2)}" height="${rectH.toFixed(2)}" rx="4"></rect>
      <text class="dash-xlabel" x="${(x + barW / 2).toFixed(2)}" y="${height - 12}">${i % 2 === 0 || i === data.length - 1 ? label : ""}</text>
    </g>`;
  }).join("");
  const grid = [0, .25, .5, .75, 1].map((f) => {
    const gy = top + plotH * f;
    return `<line class="dash-gridline" x1="${left}" y1="${gy}" x2="${width - right}" y2="${gy}"></line>`;
  }).join("");
  $("#dashChart").innerHTML = `<svg class="dashboard-svg" viewBox="0 0 ${width} ${height}" role="group" aria-label="Daily ${dashboardMetricLabel()} for the last 14 days">
    ${grid}<line class="dash-zero" x1="${left}" y1="${zeroY}" x2="${width-right}" y2="${zeroY}"></line>${bars}</svg>`;
  $("#dashChartCaption").textContent = `Last 14 days · ${dashboardMetricLabel()}. Select a bar to view that day's figures.`;
  dashboardShowSelectedDay();
}
function dashboardShowSelectedDay() {
  const row = dashboardChartData().find((d) => d.day === dashboardSelectedDay);
  if (!row) {
    $("#dashSelected").innerHTML = `<p class="muted">Select a day to view its details.</p>`;
    return;
  }
  $("#dashSelected").innerHTML = `<div class="dash-selected-head"><strong>${dmy(row.day)}</strong><span>${row.orders} order(s)</span></div>
    <div class="dash-selected-stats">
      <div><span>Sales</span><strong>PKR ${money(row.sales)}</strong></div>
      <div><span>Estimated Profit</span><strong>PKR ${money(row.profit)}${row.missingCostLines ? " *" : ""}</strong></div>
      <div><span>Quantity</span><strong>${money(row.qty)}</strong></div>
    </div>
    ${row.missingCostLines ? `<p class="dash-warning">* ${row.missingCostLines} line(s), ${row.missingCostQty} unit(s) have no product cost. Profit shown is partial.</p>` : ""}`;
}
function dashboardSelectDay(day) {
  dashboardSelectedDay = day;
  dashboardRenderChart();
  const selected = $("#dashChart [data-chart-day].selected");
  if (selected) selected.classList.add("dash-bounce");
  if (navigator.vibrate) navigator.vibrate(18);
}
async function renderDashboard() {
  $("#view").innerHTML = `<h1>Dashboard</h1>
    <div class="cards" id="cards"><p class="muted">Loading dashboard data…</p></div>
    <section class="card dashboard-chart-card">
      <div class="dashboard-section-head">
        <div><h2>Sales &amp; Profit Trend</h2><p class="muted">Daily performance · last 14 days</p></div>
        <div class="dashboard-toggle" id="dashMetricToggle" aria-label="Chart metric">
          <button class="btn small" type="button" data-metric="sales">Sales</button>
          <button class="btn small" type="button" data-metric="profit">Profit</button>
          <button class="btn small" type="button" data-metric="qty">Quantity</button>
        </div>
      </div>
      <div class="chart-placeholder"><div id="dashChart"><p class="muted">Loading chart…</p></div><p class="muted" id="dashChartCaption"></p></div>
      <div class="dash-selected" id="dashSelected"></div>
    </section>
    <section class="card dashboard-export-card">
      <div class="dashboard-section-head"><div><h2>Export to Excel</h2><p class="muted">Summary, item sales and order details</p></div></div>
      <div class="dashboard-export-controls">
        <label>Period<select id="dashPeriod">
          <option value="today">Today</option><option value="month">This month</option><option value="year">This year</option><option value="custom">Custom date range</option>
        </select></label>
        <label id="dashFromWrap" class="hidden">From<input type="date" id="dashFrom" value="${ymd()}"></label>
        <label id="dashToWrap" class="hidden">To<input type="date" id="dashTo" value="${ymd()}"></label>
        <button class="btn primary" type="button" id="dashExport">Export to Excel</button>
      </div>
      <p class="muted">Profit uses current product cost. Charges and tax are excluded from profit.</p>
      <p class="dash-warning hidden" id="dashMissingNotice"></p>
    </section>
    <section class="card"><h2>Top-selling products (this month)</h2><div id="top"><p class="muted">Loading…</p></div></section>`;
  try {
    await loadCosts();
    dashboardCostsLoaded = true;
    const snap = await getDocs(collection(db, "orders"));
    dashboardOrders = snap.docs.map((d) => ({ orderId: d.id, ...d.data() })).sort(dashboardDateOrder);
    const today = ymd(), month = today.slice(0, 7), year = today.slice(0, 4);
    const todayRows = dashboardOrders.filter((o) => o.day === today);
    const monthRows = dashboardOrders.filter((o) => String(o.day || "").slice(0, 7) === month);
    const yearRows = dashboardOrders.filter((o) => String(o.day || "").slice(0, 4) === year);
    const t = dashboardTotals(todayRows), m = dashboardTotals(monthRows), y = dashboardTotals(yearRows);
    const stats = [
      ["Today's sales", `PKR ${money(t.sales)}`],
      ["Orders today", t.orders],
      ["Today's Estimated Profit", dashboardProfitText(t.profit, t.missingCostLines)],
      ["Monthly sales", `PKR ${money(m.sales)}`],
      ["Monthly Estimated Profit", dashboardProfitText(m.profit, m.missingCostLines)],
      ["Yearly sales", `PKR ${money(y.sales)}`],
      ["Yearly Estimated Profit", dashboardProfitText(y.profit, y.missingCostLines)],
    ];
    $("#cards").innerHTML = stats.map(([label, value]) => `<div class="stat"><span class="label">${label}</span><strong>${value}</strong></div>`).join("");
    const allMissing = dashboardOrders.reduce((sum, o) => sum + dashboardOrderProfit(o).missingCostLines, 0);
    if (allMissing) {
      $("#dashMissingNotice").classList.remove("hidden");
      $("#dashMissingNotice").textContent = `${allMissing} order line(s) across all records have no product cost. Profit values marked * are partial and exclude those lines.`;
    }
    const qty = {};
    monthRows.forEach((o) => (o.lines || []).forEach((line) => {
      const key = `${line.name} (${line.pack})`;
      qty[key] = (qty[key] || 0) + (Number(line.qty) || 0);
    }));
    const top = Object.entries(qty).sort((a, b) => b[1] - a[1]).slice(0, 5);
    $("#top").innerHTML = top.length
      ? `<table><thead><tr><th>Product</th><th class="r">Qty sold</th></tr></thead><tbody>${top.map(([name, value]) => `<tr><td>${esc(name)}</td><td class="r">${value}</td></tr>`).join("")}</tbody></table>`
      : `<p class="muted">No sales this month yet.</p>`;
    $("#dashMetricToggle").onclick = (e) => {
      const button = e.target.closest("[data-metric]");
      if (!button) return;
      dashboardMetric = button.dataset.metric;
      $("#dashMetricToggle").querySelectorAll("button").forEach((b) => b.classList.toggle("active", b === button));
      dashboardRenderChart();
    };
    $("#dashChart").onclick = (e) => {
      const group = e.target.closest("[data-chart-day]");
      if (group) dashboardSelectDay(group.dataset.chartDay);
    };
    $("#dashChart").onkeydown = (e) => {
      const group = e.target.closest("[data-chart-day]");
      if (group && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); dashboardSelectDay(group.dataset.chartDay); }
    };
    $("#dashPeriod").onchange = () => {
      const custom = $("#dashPeriod").value === "custom";
      $("#dashFromWrap").classList.toggle("hidden", !custom);
      $("#dashToWrap").classList.toggle("hidden", !custom);
    };
    $("#dashExport").onclick = dashboardExport;
    $("#dashMetricToggle").querySelector('[data-metric="sales"]').classList.add("active");
    dashboardSelectedDay = today;
    dashboardRenderChart();
  } catch (err) {
    $("#cards").innerHTML = `<div class="stat"><span class="label">Dashboard data unavailable</span><strong>${esc(err?.message || "Could not load orders or product costs.")}</strong></div>`;
    $("#dashChart").innerHTML = `<p class="error">Could not load chart data. Check Firebase access and try refreshing.</p>`;
    $("#top").innerHTML = `<p class="error">Could not load top-selling products.</p>`;
  }
}

// ---------- Products (Reviewer sees cost and profit; Admin manages) ----------

// ---------- Products (Reviewer sees cost and profit; Admin manages) ----------
async function renderProducts() {
  await loadCosts();
  const all = (await getDocs(collection(db, "products"))).docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const rows = all.map((p) => {
    const rawCost = costs[p.id];
    const hasCost = rawCost !== undefined && rawCost !== null && rawCost !== "" && Number.isFinite(Number(rawCost));
    const cost = hasCost ? Number(rawCost) : NaN;
    return `<tr class="${p.active === false ? "inactive" : ""}"><td class="sku-cell">${esc(p.sku || "—")}${isAdmin() && !p.sku ? ` <button class="btn small sku-generate" type="button" title="Generate SKU" aria-label="Generate SKU for ${esc(p.name)}" data-generate-sku="${esc(p.id)}">↻</button>` : ""}</td><td>${esc(p.name)}</td><td>${esc(p.category)}</td><td>${esc(p.pack)}</td>
      <td class="r">${money(p.retail)}</td><td class="r">${hasCost ? money(cost) : `<span class="missing-cost">Missing</span>`}</td><td class="r">${hasCost ? money(p.retail - cost) : `<span class="missing-cost">—</span>`}</td>
      <td>${p.active === false ? "Inactive" : "Active"}</td>
      ${isAdmin() ? `<td><button class="btn small" data-toggle="${esc(p.id)}">${p.active === false ? "Activate" : "Deactivate"}</button></td>` : ""}</tr>`;
  }).join("");
  $("#view").innerHTML = `
    <h1>Products</h1>
    ${isAdmin() ? `<section class="card"><h2>Add product</h2>
      <div class="addrow">
        <label class="grow">Product name<input id="nName" autocomplete="off"></label>
        <label>Category<input id="nCat"></label>
        <label>Pack / variant<input id="nPack"></label>
        <label>Retail price (PKR)<input id="nRetail" type="number" min="0" step="0.01"></label>
        <label>Cost price (PKR)<input id="nCost" type="number" min="0" step="0.01"></label>
        <button id="addProduct" class="btn primary" type="button">Add product</button>
      </div>
      <div class="import-tools">
        <button id="importToggle" class="btn" type="button">Import Products (CSV / Excel)</button>
        <button id="sampleCsv" class="btn" type="button">Download sample CSV</button>
      </div>
      <section id="importPanel" class="import-panel hidden">
        <label>Choose CSV or Excel file<input id="productFile" type="file" accept=".csv,.xlsx,.xls"></label>
        <p class="muted">Required columns: Product name, Retail price. Optional: Category, Pack / variant, Cost price. Existing products are not overwritten.</p>
        <div id="importPreview"></div>
        <div class="actions"><button id="confirmImport" class="btn primary" type="button" disabled>Import valid products</button></div>
      </section>
      ${all.length ? "" : `<button id="seed" class="btn" type="button">Load the 12 products from the workbook</button>`}
    </section>` : ""}
    <section class="card tablewrap" id="pList"><table>
      <thead><tr><th>SKU</th><th>Product</th><th>Category</th><th>Pack / variant</th><th class="r">Retail (PKR)</th><th class="r">Cost (PKR)</th><th class="r">Profit (PKR)</th><th>Status</th>${isAdmin() ? "<th></th>" : ""}</tr></thead>
      <tbody>${rows}</tbody></table></section>`;

  if (isAdmin()) {
    $("#addProduct").onclick = addProduct;
    $("#seed")?.addEventListener("click", seedCatalogue);
    $("#importToggle").onclick = () => $("#importPanel").classList.toggle("hidden");
    $("#productFile").onchange = previewProductImport;
    $("#confirmImport").onclick = importProducts;
    $("#sampleCsv").onclick = downloadSampleCsv;
    $("#pList").onclick = async (e) => {
      const generateId = e.target.closest("[data-generate-sku]")?.dataset.generateSku;
      if (generateId) {
        const button = e.target.closest("[data-generate-sku]");
        button.disabled = true; button.classList.add("spinning");
        try {
          const highest = all.reduce((max, p) => { const m = /^AGS-(\d+)$/.exec(String(p.sku || "")); return m ? Math.max(max, Number(m[1])) : max; }, 0);
          const sku = await generateSkuForProduct(generateId, highest);
          notify(`SKU ${sku} generated.`, "success");
          await loadCatalogue(); renderProducts();
        } catch (err) { notify(`SKU could not be generated: ${err.message}`, "error"); button.disabled = false; button.classList.remove("spinning"); }
        return;
      }
      const id = e.target.dataset.toggle;
      if (!id) return;
      const p = all.find((x) => x.id === id);
      try {
        await updateDoc(doc(db, "products", id), { active: p.active === false });
        await loadCatalogue(); renderProducts();
        notify(p.active === false ? "Product activated." : "Product deactivated.", "success");
      } catch (err) { notify(`Product status could not be updated: ${err.message}`, "error"); }
    };
  }
}

async function nextSku(tx, floor = 0) {
  const ref = doc(db, "counters", "skuSequence");
  const snap = await tx.get(ref);
  const next = Math.max(snap.exists() ? Number(snap.data().last) || 0 : 0, floor) + 1;
  tx.set(ref, { last: next });
  return `AGS-${String(next).padStart(6, "0")}`;
}

async function addProduct() {
  const name = $("#nName").value.trim(), category = $("#nCat").value.trim(), pack = $("#nPack").value.trim();
  const retail = Number($("#nRetail").value), cost = Number($("#nCost").value);
  if (!name || $("#nRetail").value === "" || !Number.isFinite(retail) || retail < 0 || $("#nCost").value === "" || !Number.isFinite(cost) || cost < 0) return notify("Enter a product name and valid non-negative retail and cost prices.");
  const id = `P${crypto.randomUUID().replaceAll("-", "")}`;
  try {
    const existing = (await getDocs(collection(db, "products"))).docs.map((d) => d.data());
    const skuFloor = existing.reduce((max, p) => { const m = /^AGS-(\d+)$/.exec(String(p.sku || "")); return m ? Math.max(max, Number(m[1])) : max; }, 0);
    await runTransaction(db, async (tx) => {
      const sku = await nextSku(tx, skuFloor);
      tx.set(doc(db, "products", id), { sku, name, category, pack, retail, active: true });
      tx.set(doc(db, "productCosts", id), { cost });
    });
    await loadCatalogue(); renderProducts();
  } catch (err) { notify("Product could not be added: " + err.message); }
}

async function seedCatalogue() {
  if (!await confirmAction("Load the 12 products from the workbook? Existing products will not be overwritten.", "Load products")) return;
  try {
    const existing = (await getDocs(collection(db, "products"))).docs.map((d) => d.data());
    const seen = new Set(existing.map((p) => `${String(p.name).toLowerCase().trim()}|${String(p.pack || "").toLowerCase().trim()}`));
    const newRows = WORKBOOK.filter(([name, , pack]) => !seen.has(`${name.toLowerCase().trim()}|${pack.toLowerCase().trim()}`));
    if (!newRows.length) return notify("All workbook products already exist.");
    await createImportedProducts(newRows.map(([name, category, pack, retail, cost]) => ({ name, category, pack, retail, cost })));
    await loadCatalogue(); renderProducts(); notify(`Loaded ${newRows.length} new products.`);
  } catch (err) { notify("Catalogue could not be loaded: " + err.message); }
}

function normalizeHeader(v) { return String(v || "").trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " "); }
function mapImportRow(row) {
  const o = {};
  Object.entries(row).forEach(([k, v]) => { const key = normalizeHeader(k); if (["product", "product name", "name", "item"].includes(key)) o.name = String(v ?? "").trim();
    else if (["category", "type"].includes(key)) o.category = String(v ?? "").trim();
    else if (["pack", "variant", "pack variant", "pack / variant", "size"].includes(key)) o.pack = String(v ?? "").trim();
    else if (["retail", "retail price", "price", "selling price"].includes(key)) o.retail = v;
    else if (["cost", "cost price", "purchase price"].includes(key)) o.cost = v; });
  o.retail = o.retail === "" || o.retail == null ? NaN : Number(o.retail);
  o.cost = o.cost === "" || o.cost == null ? null : Number(o.cost);
  return o;
}
function parseCsv(text) {
  const rows = []; let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (c === '"' && quoted && text[i + 1] === '"') { field += '"'; i++; }
    else if (c === '"') quoted = !quoted;
    else if (c === "," && !quoted) { row.push(field); field = ""; }
    else if ((c === "\n" || c === "\r") && !quoted) { if (c === "\r" && text[i + 1] === "\n") i++; row.push(field); if (row.some((x) => String(x).trim())) rows.push(row); row = []; field = ""; }
    else field += c;
  }
  row.push(field); if (row.some((x) => String(x).trim())) rows.push(row);
  if (!rows.length) return [];
  const headers = rows.shift().map((h) => String(h).replace(/^\uFEFF/, "").trim());
  return rows.map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ""])));
}
async function ensureExcelReader() {
  if (window.XLSX) return;
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Could not load the Excel reader. Use CSV or check your internet connection."));
    document.head.appendChild(script);
  });
}
async function previewProductImport() {
  importPreview = []; $("#importPreview").innerHTML = ""; $("#confirmImport").disabled = true;
  const file = $("#productFile").files[0]; if (!file) return;
  try {
    let rows;
    if (/\.csv$/i.test(file.name)) rows = parseCsv(await file.text());
    else {
      await ensureExcelReader();
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
    }
    const existing = (await getDocs(collection(db, "products"))).docs.map((d) => d.data());
    const keys = new Set(existing.map((p) => `${String(p.name).toLowerCase().trim()}|${String(p.pack || "").toLowerCase().trim()}`));
    importPreview = rows.map((r, i) => { const p = mapImportRow(r); const errs = [];
      if (!p.name) errs.push("Missing product name"); if (!Number.isFinite(p.retail) || p.retail < 0) errs.push("Invalid retail price");
      if (p.cost !== null && (!Number.isFinite(p.cost) || p.cost < 0)) errs.push("Invalid cost price");
      const key = `${(p.name || "").toLowerCase().trim()}|${(p.pack || "").toLowerCase().trim()}`;
      if (keys.has(key)) errs.push("Possible duplicate (name + pack)"); else keys.add(key);
      return { ...p, row: i + 2, errors: errs, valid: errs.length === 0 }; });
    const good = importPreview.filter((r) => r.valid).length;
    $("#importPreview").innerHTML = `<p><strong>${good}</strong> valid · <strong>${importPreview.length - good}</strong> skipped / invalid</p><div class="tablewrap"><table><thead><tr><th>Row</th><th>Product</th><th>Pack</th><th>Retail</th><th>Cost</th><th>Validation</th></tr></thead><tbody>${importPreview.slice(0, 100).map((r) => `<tr class="${r.valid ? "" : "import-invalid"}"><td>${r.row}</td><td>${esc(r.name)}</td><td>${esc(r.pack)}</td><td>${Number.isFinite(r.retail) ? money(r.retail) : "—"}</td><td>${Number.isFinite(r.cost) ? money(r.cost) : "—"}</td><td>${r.valid ? "Ready" : esc(r.errors.join("; "))}</td></tr>`).join("")}</tbody></table></div>${importPreview.length > 100 ? `<p class="muted">Preview limited to first 100 rows.</p>` : ""}`;
    $("#confirmImport").disabled = good === 0 || good > 249;
    if (good > 249) $("#importPreview").insertAdjacentHTML("beforeend", `<p class="error">Please import no more than 249 products per batch.</p>`);
  } catch (err) { $("#importPreview").innerHTML = `<p class="error">${esc(err.message)}</p>`; }
}
async function createImportedProducts(rows) {
  if (!rows.length) return 0;
  if (rows.length > 249) throw new Error("Import batches are limited to 249 products to stay within Firestore transaction limits.");
  const existing = (await getDocs(collection(db, "products"))).docs.map((d) => d.data());
  const skuFloor = existing.reduce((max, p) => { const m = /^AGS-(\d+)$/.exec(String(p.sku || "")); return m ? Math.max(max, Number(m[1])) : max; }, 0);
  await runTransaction(db, async (tx) => {
    const counterRef = doc(db, "counters", "skuSequence");
    const counterSnap = await tx.get(counterRef);
    let next = Math.max(counterSnap.exists() ? Number(counterSnap.data().last) || 0 : 0, skuFloor);
    rows.forEach((p) => {
      next++;
      const id = `P${crypto.randomUUID().replaceAll("-", "")}`;
      tx.set(doc(db, "products", id), { sku: `AGS-${String(next).padStart(6, "0")}`, name: p.name, category: p.category || "", pack: p.pack || "", retail: Number(p.retail), active: true });
      if (p.cost !== null && p.cost !== undefined && Number.isFinite(Number(p.cost))) {
        tx.set(doc(db, "productCosts", id), { cost: Number(p.cost) });
      }
    });
    tx.set(counterRef, { last: next });
  });
  return rows.length;
}
async function importProducts() {
  const rows = importPreview.filter((r) => r.valid).map(({ name, category, pack, retail, cost }) => ({ name, category, pack, retail, cost }));
  if (!rows.length) return;
  const button = $("#confirmImport"); button.disabled = true; button.textContent = "Importing…";
  try { const n = await createImportedProducts(rows); importPreview = []; await loadCatalogue(); renderProducts(); notify(`Imported ${n} products. Existing products were not changed.`); }
  catch (err) { notify("Import failed: " + err.message); button.disabled = false; button.textContent = "Import valid products"; }
}
function downloadSampleCsv() {
  const csv = "Product name,Category,Pack / variant,Retail price,Cost price\nExample Tea,Groceries,250 g,500,420\n";
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" }); const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = "product-import-template.csv"; a.click(); URL.revokeObjectURL(url);
}
async function generateSkuForProduct(productId, existingFloor = 0) {
  const productRef = doc(db, "products", productId);
  const counterRef = doc(db, "counters", "skuSequence");
  return runTransaction(db, async (tx) => {
    const [productSnap, counterSnap] = await Promise.all([tx.get(productRef), tx.get(counterRef)]);
    if (!productSnap.exists()) throw new Error("Product no longer exists.");
    const currentSku = productSnap.data().sku;
    if (currentSku) return currentSku;
    const current = counterSnap.exists() ? Number(counterSnap.data().last) || 0 : 0;
    const next = Math.max(current, existingFloor) + 1;
    const sku = `AGS-${String(next).padStart(6, "0")}`;
    tx.set(counterRef, { last: next });
    tx.update(productRef, { sku });
    return sku;
  });
}

// ---------- User Management (Admin only) ----------
const userStatus = (u) => {
  const until = u.blockedUntil?.toDate();
  if (u.active !== true) return "Access removed";
  if (until && until > new Date()) return `Blocked until ${until.toLocaleDateString("en-GB")}`;
  return "Active";
};

async function renderUsers() {
  const users = (await getDocs(collection(db, "users"))).docs.map((d) => ({ uid: d.id, ...d.data() }))
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  const rows = users.map((u) => `<tr class="${u.active === false ? "inactive" : ""}">
      <td>${esc(u.name)}</td><td>${esc(u.username)}</td><td>${esc(u.initial)}</td>
      <td><select data-role="${esc(u.uid)}" ${u.uid === me.uid ? "disabled title=\"You cannot change your own admin role here\"" : ""}>${["entry", "reviewer", "admin"].map((r) => `<option value="${r}" ${u.role === r ? "selected" : ""}>${r}</option>`).join("")}</select></td>
      <td>${userStatus(u)}</td>
      <td class="user-actions"><input type="number" min="1" value="1" id="days-${esc(u.uid)}" aria-label="Block days" class="block-days"> days
        <button class="btn small" type="button" data-block="${esc(u.uid)}">Block</button>
        <button class="btn small" type="button" data-unblock="${esc(u.uid)}">Unblock</button>
        <button class="btn small danger" type="button" data-remove="${esc(u.uid)}" ${u.uid === me.uid ? "disabled title=\"You cannot remove your own account\"" : ""}>Remove access</button></td></tr>`).join("");
  $("#view").innerHTML = `
    <h1>User Management</h1>
    <section class="card"><h2>Create staff account</h2>
      <p class="muted">Create login accounts here. The username becomes <strong>username@${EMAIL_DOMAIN}</strong>. Removing a user removes their website profile and preserves their sales history.</p>
      <form id="userCreateForm" class="addrow user-create-form">
        <label>Username (login)<input id="uName" autocomplete="off" required pattern="[a-zA-Z0-9._-]{2,30}" title="2–30 letters, numbers, dots, underscores or hyphens"></label>
        <label class="grow">Full name<input id="uFull" autocomplete="name" required></label>
        <label>Initial<input id="uInit" maxlength="2" required></label>
        <label>Temporary password<input id="uPassword" type="password" minlength="6" autocomplete="new-password" required></label>
        <label>Role<select id="uRole"><option value="entry">Entry</option><option value="reviewer">Reviewer</option><option value="admin">Admin</option></select></label>
        <button id="addUser" class="btn primary" type="submit">Create user</button>
      </form>
    </section>
    <section class="card tablewrap" id="uList"><table>
      <thead><tr><th>Name</th><th>Username</th><th>Initial</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>${rows}</tbody></table></section>`;

  $("#userCreateForm").onsubmit = async (e) => {
    e.preventDefault();
    const button = $("#addUser");
    const username = $("#uName").value.trim().toLowerCase();
    const name = $("#uFull").value.trim();
    const initial = $("#uInit").value.trim().toUpperCase();
    const password = $("#uPassword").value;
    const role = $("#uRole").value;
    if (!/^[a-z0-9._-]{2,30}$/.test(username)) return notify("Username must be 2–30 letters, numbers, dots, underscores or hyphens.", "error");
    if (!name || !initial || password.length < 6) return notify("Enter a name, initial and password of at least 6 characters.", "error");
    button.disabled = true; button.textContent = "Creating…";
    let createdAuthUser = false;
    try {
      const duplicate = await getDocs(query(collection(db, "users"), where("username", "==", username)));
      if (!duplicate.empty) throw new Error("That username is already in use.");
      const email = `${username}@${EMAIL_DOMAIN}`;
      const credential = await createUserWithEmailAndPassword(userCreationAuth, email, password);
      createdAuthUser = true;
      await setDoc(doc(db, "users", credential.user.uid), {
        username, email, name, initial, role, active: true, blockedUntil: null, createdAt: serverTimestamp(),
      });
      try { await signOut(userCreationAuth); } catch {}
      notify(`User ${username} created successfully.`, "success");
      await renderUsers();
    } catch (err) {
      if (createdAuthUser) {
        try { await signOut(userCreationAuth); } catch {}
        notify(`Login account was created, but its profile could not be saved. Check Firestore rules. Details: ${err.message}`, "error");
      } else {
        const friendly = err.code === "auth/email-already-in-use" ? "That username already exists in Firebase Authentication." : err.code === "auth/weak-password" ? "Use a password of at least 6 characters." : err.message;
        notify(`User could not be created: ${friendly}`, "error");
      }
    } finally { button.disabled = false; button.textContent = "Create user"; }
  };

  $("#uList").onchange = async (e) => {
    const uid = e.target.dataset.role;
    if (!uid || uid === me.uid) return;
    try { await updateDoc(doc(db, "users", uid), { role: e.target.value }); notify("User role updated.", "success"); await renderUsers(); }
    catch (err) { notify(`Role could not be updated: ${err.message}`, "error"); }
  };
  $("#uList").onclick = async (e) => {
    const t = e.target.dataset;
    try {
      if (t.block) {
        const days = Number($(`#days-${t.block}`).value);
        if (!(days > 0)) return notify("Enter a number of days greater than zero.", "error");
        await updateDoc(doc(db, "users", t.block), { blockedUntil: Timestamp.fromDate(new Date(Date.now() + days * 86400000)) });
        notify("User access temporarily blocked.", "success");
      } else if (t.unblock) {
        await updateDoc(doc(db, "users", t.unblock), { blockedUntil: null });
        notify("User unblocked.", "success");
      } else if (t.remove) {
        if (t.remove === me.uid) return notify("You cannot remove your own account.", "error");
        if (!await confirmAction("Remove this user's access to the store? Their Firebase login and past orders will remain, but Firestore rules will block the removed profile.", "Remove access")) return;
        await deleteDoc(doc(db, "users", t.remove));
        notify("User profile removed from the website. Their Firebase login remains, and past orders were kept.", "success");
      } else return;
      await renderUsers();
    } catch (err) { notify(`User action failed: ${err.message}`, "error"); }
  };
}
