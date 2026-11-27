/* app.js — UI, cart, checkout, receipts, export */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const db = new DB();
const STORED_CFG = JSON.parse(localStorage.getItem('pos-cfg') || '{}');
if (STORED_CFG.store == 'Offline POS') STORED_CFG.store = 'RayPOS';
const CFG = { store: 'RayPOS', tax: 15, zig: 27, ...STORED_CFG }; // editable in Settings
const S = { products: [], product_uoms: [], suppliers: [], sales: [], stockins: [], cart: [], cat: 'All', q: '', tax: false, disc: 0, cust: '', customers: [], expenses: [], users: [], held: [] };
const money = n => '$' + (+n).toFixed(2);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const find = id => S.products.find(p => p.id == id);
const sname = id => S.suppliers.find(s => s.id == id)?.name || '—';
const when = d => new Date(d).toLocaleString();
const status = p => p.stock_quantity <= 0 ? ['Out of Stock', 'out'] : p.stock_quantity <= p.low_stock_threshold ? ['Low Stock', 'low'] : ['In Stock', 'ok'];
const productUoms = id => S.product_uoms.filter(u => u.product_id == id);
function formatStock(p) {
  const quantity = p.stock_quantity, pack = productUoms(p.id).filter(u => u.conversion_factor > 1).sort((a, b) => b.conversion_factor - a.conversion_factor)[0];
  if (!pack) return `${quantity} Units (${quantity} total)`;
  const cases = Math.floor(quantity / pack.conversion_factor), units = quantity % pack.conversion_factor;
  const label = (pack.uom_name.match(/^(.+?)\s+of\s+\d+/i)?.[1] || pack.uom_name).replace(/s$/i, '');
  const plural = /(?:s|x|z|ch|sh)$/i.test(label) ? `${label}es` : `${label}s`;
  return `${cases} ${cases == 1 ? label : plural}, ${units} Units (${quantity} total)`;
}
const dlg = $('#dlg');
const modal = h => { dlg.innerHTML = h; if (!dlg.open) dlg.showModal(); };
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 1800); }

/* Lucide-style flat SVG icons (24x24, stroke). Products store one of these keys. */
const ICONS = {
  package: '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  bread: '<path d="M5 10a3 3 0 0 1 2-5.2c1.2-1 2.8-1.3 5-1.3s3.8.3 5 1.3A3 3 0 0 1 19 10v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/>',
  milk: '<path d="M8 2h8"/><path d="M9 2v2.8a4 4 0 0 1-.7 2.2l-.6 1A4 4 0 0 0 7 10.2V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9.8a4 4 0 0 0-.7-2.2l-.6-1A4 4 0 0 1 15 4.8V2"/><path d="M7 15a6.5 6.5 0 0 1 5 0 6.5 6.5 0 0 0 5 0"/>',
  egg: '<path d="M12 2C8 2 4 8 4 14a8 8 0 0 0 16 0c0-6-4-12-8-12"/>',
  oil: '<path d="M10 2h4"/><path d="M10 2v3l-2 3v12a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V8l-2-3V2"/><path d="M8 13h8"/>',
  wheat: '<path d="M2 22 16 8"/><path d="M3.5 12.5 5 11l1.5 1.5a3.5 3.5 0 0 1 0 5L5 19l-1.5-1.5a3.5 3.5 0 0 1 0-5Z"/><path d="M7.5 8.5 9 7l1.500 1.500a3.500 3.500 0 0 1 0 5L9 15l-1.500-1.500a3.500 3.500 0 0 1 0-5Z"/><path d="M11.5 4.5 13 3l1.500 1.500a3.500 3.500 0 0 1 0 5L13 11l-1.500-1.500a3.500 3.500 0 0 1 0-5Z"/>',
  cup: '<path d="m6 8 1.750 12.300a2 2 0 0 0 2 1.700h4.500a2 2 0 0 0 2-1.700L18 8"/><path d="M5 8h14"/><path d="M7 15a6.500 6.500 0 0 1 5 0 6.500 6.500 0 0 0 5 0"/><path d="m12 8 1-6h2"/>',
  droplet: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.900-3-5.500s-3.500-4-4-6.500c-.5 2.500-2 4.900-4 6.500C6 11.100 5 13 5 15a7 7 0 0 0 7 7z"/>',
  soap: '<rect x="3" y="9" width="18" height="10" rx="3"/><circle cx="9" cy="5" r="1.500"/><circle cx="14" cy="4" r="1"/>',
  basket: '<path d="m15 11-1 9"/><path d="m19 11-4-7"/><path d="M2 11h20"/><path d="m3.500 11 1.600 7.400a2 2 0 0 0 2 1.600h9.800a2 2 0 0 0 2-1.600l1.700-7.400"/><path d="m5 11 4-7"/><path d="m9 11 1 9"/>',
  pos: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.500v-11"/>',
  truck: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.700a1 1 0 0 0-.2-.6l-3.500-4.400A1 1 0 0 0 17.500 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.300-4.300"/>',
  scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M8 7v10"/><path d="M12 7v10"/><path d="M16 7v10"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  percent: '<path d="M19 5 5 19"/><circle cx="6.500" cy="6.500" r="2.500"/><circle cx="17.500" cy="17.500" r="2.500"/>',
};
Object.assign(ICONS, {
  dash: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  customers: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.900"/><path d="M16 3.100a4 4 0 0 1 0 7.800"/>',
  wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  staff: '<path d="M20 13c0 5-3.500 7.500-7.700 9a1 1 0 0 1-.7 0C7.500 20.500 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.500-1.200 6.200-2.700a1.200 1.200 0 0 1 1.500 0C14.500 3.800 17 5 19 5a1 1 0 0 1 1 1z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.900 4.900 7 7M17 17l2.100 2.100M2 12h3M19 12h3M4.900 19.100 7 17M17 7l2.100-2.100"/>',
  pause: '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>',
  alert: '<path d="m21.700 18-8-14a2 2 0 0 0-3.500 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.700-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
});
// soft category tints for product icon badges
const TINT = { food: ['#fef3c7', '#b45309'], grains: ['#fef3c7', '#b45309'], drinks: ['#e0f2fe', '#0369a1'], groceries: ['#d1fae5', '#047857'], household: ['#ede9fe', '#6d28d9'] };
const tint = p => { const t = TINT[String(p.category).toLowerCase()] || ['#eef1f4', '#475569']; return `background:${t[0]};color:${t[1]}`; };
const PROD_ICONS = ['package', 'bread', 'milk', 'egg', 'oil', 'wheat', 'cup', 'droplet', 'soap'];
const EMOJI = { '🍞': 'bread', '🥛': 'milk', '🥚': 'egg', '🛢️': 'oil', '🌽': 'wheat', '🥤': 'cup', '💧': 'droplet', '🧼': 'soap' }; // legacy data
const iconKey = p => ICONS[p.icon] ? p.icon : EMOJI[p.icon] || 'package';
const ic = (k, s) => `<svg class="ic" viewBox="0 0 24 24" ${s ? `style="width:${s}px;height:${s}px"` : ''}>${ICONS[k] || ICONS.package}</svg>`;

async function refresh() {
  for (const k of ['products', 'product_uoms', 'suppliers', 'sales', 'stockins', 'customers', 'expenses', 'users', 'held']) S[k] = await db.all(k);
  S.held = S.held.map(h => ({ ...h, cart: h.cart.map(l => {
    if (l.price != null && l.conversion_factor) return l;
    const p = find(l.id);
    return { ...l, uom_id: null, uom_name: 'Unit', conversion_factor: 1, price: p?.selling_price ?? 0, cost: p?.average_unit_cost ?? 0 };
  }) }));
  renderPills(); renderGrid(); renderCart(); renderInv(); renderSup(); renderHist(); renderMore();
}

/* ---------- POS terminal ---------- */
function renderPills() {
  const cats = ['All', ...new Set(S.products.map(p => p.category).filter(Boolean))];
  $('#pills').innerHTML = cats.map(c => `<button class="pill ${c == S.cat ? 'on' : ''}" data-a="cat" data-v="${esc(c)}">${esc(c)} (${S.products.filter(p => c == 'All' || p.category == c).length})</button>`).join('');
}
function renderGrid() {
  const top = topIds();
  const q = S.q.toLowerCase();
  const L = S.products.filter(p => (S.cat == 'All' || p.category == S.cat) && (!q || (p.name + ' ' + p.sku).toLowerCase().includes(q)));
  $('#grid').innerHTML = L.map(p => { const c = status(p)[1];
    return `<button class="card ${c}" data-a="add" data-id="${p.id}" ${p.stock_quantity <= 0 ? 'disabled' : ''}><span class="pillst ${c}">${formatStock(p)}</span>${top.has(p.id) ? '<span class="star">★ Top</span>' : ''}<div class="th" style="${tint(p)}">${p.img ? `<img src="${p.img}" alt="">` : ic(iconKey(p))}</div><b>${esc(p.name)}</b><span class="pr">${money(p.selling_price)}</span></button>`;
  }).join('') || '<p class="muted">No products found.</p>';
}
function add(id, uomId = null) {
  const p = find(id);
  if (!p) return toast('Product not found');
  const uom = uomId ? S.product_uoms.find(u => u.id == uomId && u.product_id == p.id) : null;
  if (uomId && !uom) return toast('Product pack not found');
  const factor = uom?.conversion_factor || 1, line = S.cart.find(l => l.id == p.id && l.uom_id == (uom?.id || null));
  const reserved = S.cart.filter(l => l.id == p.id).reduce((sum, l) => sum + l.qty * l.conversion_factor, 0);
  if (reserved + factor > p.stock_quantity) { toast('Not enough stock for that unit or pack'); return false; }
  if (line) line.qty++;
  else S.cart.push({
    id: p.id, uom_id: uom?.id || null, uom_name: uom?.uom_name || 'Unit',
    conversion_factor: factor, qty: 1, price: uom?.selling_price ?? p.selling_price,
    cost: p.average_unit_cost,
  });
  renderCart();
  return true;
}
function totals() {
  const sub = S.cart.reduce((a, l) => a + l.price * l.qty, 0), disc = sub * S.disc / 100, tax = S.tax ? (sub - disc) * CFG.tax / 100 : 0;
  return { sub, disc, tax, total: sub - disc + tax };
}
function renderCart() {
  S.cart = S.cart.filter(l => find(l.id));
  $('#lines').innerHTML = S.cart.map(l => { const p = find(l.id);
    return `<div class="line"><div class="n"><b>${esc(p.name)}</b><br><small class="muted">${esc(l.uom_name)} · ${money(l.price)} each</small></div>
      <button data-a="dec" data-id="${p.id}" data-uom="${l.uom_id || 0}">−</button><b>${l.qty}</b><button data-a="inc" data-id="${p.id}" data-uom="${l.uom_id || 0}">+</button>
      <b style="width:60px;text-align:right">${money(l.price * l.qty)}</b><button data-a="rm" data-id="${p.id}" data-uom="${l.uom_id || 0}">✕</button></div>`;
  }).join('') || `<div class="empty">${ic('basket')}<b>Your cart is empty</b><span>Tap a product to add it</span></div>`;
  const t = totals();
  $('#sub').textContent = money(t.sub); $('#disc').textContent = '−' + money(t.disc); $('#discRow').hidden = !t.disc; $('#payBtn').textContent = 'Checkout • ' + money(t.total); $('#taxLbl').textContent = CFG.tax; $('#zigPrev').textContent = '≈ ZiG ' + (t.total * CFG.zig).toFixed(2); $('#tax').textContent = money(t.tax); $('#tot').textContent = money(t.total);
  $('#cartMini').textContent = money(t.total); $('#cartCount').textContent = S.cart.reduce((a, l) => a + l.qty, 0);
}
function checkout() {
  if (!S.cart.length) return toast('Cart is empty');
  const t = totals();
  modal(`<h3>Checkout</h3><div class="big">${money(t.total)}</div>
    <label>Payment method<select id="pm"><option>Cash USD</option><option>ZiG</option><option>EcoCash</option><option>Card</option></select></label>
    <label>Amount tendered <b id="cur"></b><input id="tend" type="number" step="0.01" min="0"></label>
    <p>Amount due: <b id="due"></b> &nbsp; Change: <b id="chg">0.00</b></p>
    <div class="row"><button class="btn" data-a="close">Cancel</button><button class="btn pri" id="fin" disabled>Finalize sale</button></div>`);
  let due = 0, cash = true;
  const upd = () => {
    const m = $('#pm').value, z = m == 'ZiG'; cash = m == 'Cash USD' || z;
    due = t.total * (z ? CFG.zig : 1); const cur = z ? 'ZiG ' : '$';
    $('#cur').textContent = `(${z ? 'ZiG' : 'USD'})`; $('#due').textContent = cur + due.toFixed(2);
    $('#tend').disabled = !cash; if (!cash) $('#tend').value = due.toFixed(2);
    const tend = +$('#tend').value || 0;
    $('#chg').textContent = cur + Math.max(0, tend - due).toFixed(2); $('#fin').disabled = tend < due - .005;
  };
  $('#pm').onchange = () => { $('#tend').value = ''; upd(); }; $('#tend').oninput = upd; upd();
  $('#fin').onclick = async () => {
    const m = $('#pm').value, tend = +$('#tend').value;
    const sale = { rid: 'R' + Date.now().toString(36).toUpperCase(), date: new Date().toISOString(), method: m, cashier: S.user?.name || '', customerId: S.cust, customer: S.customers.find(c => c.id == S.cust)?.name || '',
      items: S.cart.map(l => { const p = find(l.id); return {
        pid: p.id, name: p.name, sku: p.sku, qty: l.qty, uom_id: l.uom_id,
        uom_name: l.uom_name, conversion_factor: l.conversion_factor,
        base_quantity: l.qty * l.conversion_factor, price: l.price, cost: l.cost, cat: p.category,
      }; }),
      ...t, tendered: tend, change: Math.max(0, tend - due), due, cur: m == 'ZiG' ? 'ZiG ' : '$' };
    try {
      await db.completeSale(sale); S.cart = []; S.disc = 0; S.cust = ''; await refresh(); showReceipt(sale);
    } catch (error) {
      console.error('Could not complete sale', error); toast(error.message || 'Could not complete sale');
    }
  };
}
function discountForm() {
  modal(`<h3>Discount</h3><label>Percent off (0–100)<input id="dp" type="number" min="0" max="100" step="0.5" value="${S.disc || ''}"></label>
    <div class="row"><button class="btn" data-a="close">Cancel</button><button class="btn pri" id="da">Apply</button></div>`);
  $('#da').onclick = () => { S.disc = Math.min(100, Math.max(0, +$('#dp').value || 0)); dlg.close(); renderCart(); };
}
function receiptHTML(s) {
  return `<div class="rc"><center><b>${esc(CFG.store)}</b><br>Receipt ${s.rid}<br>${when(s.date)}</center><hr>
  ${s.items.map(i => `<div><span>${i.qty} × ${esc(i.uom_name || 'Unit')} ${esc(i.name)}</span><span>${money(i.qty * i.price)}</span></div>`).join('')}<hr>
  <div><span>Subtotal</span><span>${money(s.sub)}</span></div>${s.disc ? `<div><span>Discount</span><span>−${money(s.disc)}</span></div>` : ''}<div><span>Tax</span><span>${money(s.tax)}</span></div>
  <div><b>TOTAL (USD)</b><b>${money(s.total)}</b></div><hr>
  ${s.cashier ? `<div><span>Cashier</span><span>${esc(s.cashier)}</span></div>` : ''}<div><span>Paid by</span><span>${esc(s.method)}</span></div><div><span>Due</span><span>${s.cur}${(+s.due).toFixed(2)}</span></div>
  <div><span>Tendered</span><span>${s.cur}${(+s.tendered).toFixed(2)}</span></div><div><span>Change</span><span>${s.cur}${(+s.change).toFixed(2)}</span></div>
  <hr><center>Thank you!</center></div>`;
}
function showReceipt(s) {
  $('#receipt').innerHTML = receiptHTML(s);
  modal(`<h3>Sale complete ✅</h3>${receiptHTML(s)}<div class="row"><button class="btn" data-a="close">Close</button><button class="btn pri" data-a="print">🖨 Print</button></div>`);
}

/* ---------- Inventory ---------- */
function renderInv() {
  const q = $('#iq').value.toLowerCase(), [k, d] = $('#isort').value.split(':');
  const L = S.products.filter(p => !q || (p.name + p.sku + p.category).toLowerCase().includes(q))
    .sort((a, b) => (a[k] > b[k] ? 1 : -1) * (d == 'd' ? -1 : 1));
  $('#invT').innerHTML = `<tr><th>Product</th><th>SKU</th><th>Category</th><th>Average unit cost</th><th>Unit price</th><th>Stock</th><th>Status</th><th>Supplier</th><th></th></tr>` +
    L.map(p => { const [s, c] = status(p);
      return `<tr><td>${p.img ? `<img class="mini" src="${p.img}" alt="">` : ic(iconKey(p), 18)} ${esc(p.name)}</td><td>${esc(p.sku)}</td><td>${esc(p.category)}</td><td>${money(p.average_unit_cost)}</td><td>${money(p.selling_price)}</td><td>${formatStock(p)}</td>
      <td><span class="tag ${c}">${s}</span></td><td>${esc(sname(p.supplierId))}</td>
      <td style="white-space:nowrap"><button class="btn" data-a="editProd" data-id="${p.id}">Edit</button> <button class="btn danger" data-a="delProd" data-id="${p.id}">Delete</button></td></tr>`;
    }).join('');
}
const uomFields = u => `<div class="uom-row" data-uom-row>
  <label>Pack name<input data-uom-field="uom_name" value="${esc(u.uom_name || '')}" placeholder="Case of 12" required></label>
  <label>Pack barcode<input data-uom-field="barcode" value="${esc(u.barcode || '')}" required></label>
  <label>Units per pack<input data-uom-field="conversion_factor" type="number" min="2" step="1" value="${esc(u.conversion_factor || '')}" required></label>
  <label>Pack selling price ($)<input data-uom-field="selling_price" type="number" min="0" step="0.01" value="${esc(u.selling_price ?? '')}" required></label>
  <button type="button" class="btn danger" data-a="removeUom">Remove pack</button>
</div>`;
function prodForm(id) {
  const p = find(id) || { name: '', sku: '', barcode: '', category: '', average_unit_cost: 0, selling_price: 0, stock_quantity: 0, low_stock_threshold: 5, supplierId: '', icon: 'package' };
  const f = (l, n, type = 'text', req = 'required', step = '') => `<label>${l}<input name="${n}" type="${type}" ${step} ${req} value="${esc(p[n])}"></label>`;
  const uoms = productUoms(id);
  modal(`<h3>${id ? 'Edit' : 'Add'} product</h3><form id="pf" class="fg">
    ${f('Name', 'name')}${f('SKU', 'sku')}${f('Base-unit barcode', 'barcode', 'text', '', '')}${f('Category', 'category')}<label>Icon<select name="icon">${PROD_ICONS.map(k => `<option ${k == iconKey(p) ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
    ${f('Average cost per base unit ($)', 'average_unit_cost', 'number', 'required', 'step="0.000001" min="0"')}${f('Selling price per base unit ($)', 'selling_price', 'number', 'required', 'step="0.01" min="0"')}
    ${f('Expiry (optional)', 'expiry', 'date', '')}<label>Photo<input name="photo" type="file" accept="image/*"></label>${f('Current stock (base units)', 'stock_quantity', 'number', 'required', 'min="0" step="1"')}${f('Low-stock alert level (base units)', 'low_stock_threshold', 'number', 'required', 'min="0" step="1"')}
    <label>Supplier<select name="supplierId"><option value="">— none —</option>${S.suppliers.map(s => `<option value="${s.id}" ${s.id == p.supplierId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
    <div class="uom-section"><div class="bar"><b>Pack / case units</b><button type="button" class="btn" data-a="addUom">+ Add pack</button></div>
      <p class="muted">Each pack converts to an integer number of base units. Its barcode and selling price are for the whole pack.</p>
      <div id="uomRows">${uoms.map(uomFields).join('')}</div>
    </div>
    <div class="row" style="grid-column:1/-1"><button type="button" class="btn" data-a="close">Cancel</button><button class="btn pri">Save</button></div></form>`);
  $('#pf').onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target));
    const photo = e.target.querySelector('input[name="photo"]')?.files?.[0];
    const newUoms = [...e.target.querySelectorAll('[data-uom-row]')].map(row => Object.fromEntries(
      [...row.querySelectorAll('[data-uom-field]')].map(input => [input.dataset.uomField, input.value.trim()])
    )).map(u => ({ ...u, conversion_factor: Number(u.conversion_factor), selling_price: Number(u.selling_price) }));
    const codes = [v.barcode.trim(), ...newUoms.map(u => u.barcode)].filter(Boolean);
    const existingCodes = S.products.filter(x => x.id != p.id).flatMap(x => [x.barcode, x.sku, ...productUoms(x.id).map(u => u.barcode)]).filter(Boolean);
    if (new Set(codes).size != codes.length || codes.some(code => existingCodes.includes(code)) ||
      newUoms.some(u => u.barcode == v.sku.trim())) return toast('Each barcode must be unique and different from the product SKU.');
    try {
      await db.saveProduct({
        ...p, name: v.name.trim(), sku: v.sku.trim(), barcode: v.barcode.trim(), category: v.category.trim(),
        icon: v.icon, img: photo ? await shrink(photo) : p.img || '',
        average_unit_cost: Number(v.average_unit_cost), selling_price: Number(v.selling_price),
        stock_quantity: Number(v.stock_quantity), low_stock_threshold: Number(v.low_stock_threshold),
        expiry: v.expiry || '', supplierId: v.supplierId ? Number(v.supplierId) : '',
      }, newUoms, p.stock_quantity);
      dlg.close(); await refresh();
    } catch (error) {
      console.error('Could not save product', error); toast(error.message || 'Could not save product');
    }
  };
}

/* ---------- Suppliers & stock-in ---------- */
function renderSup() {
  $('#supT').innerHTML = `<tr><th>Company</th><th>Contact</th><th>Phone</th><th>Email</th><th>Notes</th><th></th></tr>` +
    S.suppliers.map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.contact)}</td><td>${esc(s.phone)}</td><td>${esc(s.email)}</td><td>${esc(s.notes)}</td>
    <td style="white-space:nowrap"><button class="btn" data-a="editSup" data-id="${s.id}">Edit</button> <button class="btn danger" data-a="delSup" data-id="${s.id}">Delete</button></td></tr>`).join('');
  $('#rsid').innerHTML = S.suppliers.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  $('#rpid').innerHTML = S.products.map(p => `<option value="${p.id}">${esc(p.name)} (${formatStock(p)})</option>`).join('');
  renderRestockUoms();
}
function renderRestockUoms() {
  const p = find(+$('#rpid').value);
  if (!p) { $('#ruom').innerHTML = '<option value="">Base unit</option>'; return; }
  $('#ruom').innerHTML = `<option value="">Base unit (1 ${esc(p.name)})</option>` + productUoms(p.id)
    .map(u => `<option value="${u.id}">${esc(u.uom_name)} (${u.conversion_factor} units)</option>`).join('');
}
function supForm(id) {
  const s = S.suppliers.find(x => x.id == id) || { name: '', contact: '', phone: '', email: '', notes: '' };
  const f = (l, n, t = 'text', r = '') => `<label>${l}<input name="${n}" type="${t}" ${r} value="${esc(s[n])}"></label>`;
  modal(`<h3>${id ? 'Edit' : 'Add'} supplier</h3><form id="sf" class="fg">${f('Company name', 'name', 'text', 'required')}${f('Contact person', 'contact')}${f('Phone', 'phone', 'tel')}${f('Email', 'email', 'email')}${f('Notes', 'notes')}
    <div class="row" style="grid-column:1/-1"><button type="button" class="btn" data-a="close">Cancel</button><button class="btn pri">Save</button></div></form>`);
  $('#sf').onsubmit = async e => { e.preventDefault(); await db.put('suppliers', { ...s, ...Object.fromEntries(new FormData(e.target)) }); dlg.close(); refresh(); };
}
$('#rf').onsubmit = async e => {
  e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), p = find(+f.pid);
  const uom = f.uomId ? S.product_uoms.find(x => x.id == +f.uomId && x.product_id == p?.id) : null;
  const quantity = Number(f.qty), conversionFactor = uom?.conversion_factor || 1, packCost = Number(f.cost);
  if (!p || (f.uomId && !uom) || !Number.isInteger(quantity) || quantity <= 0 || !Number.isInteger(conversionFactor) || conversionFactor <= 0)
    return toast('Enter a valid whole-number quantity and pack size.');
  try {
    await db.restock({
      date: new Date().toISOString(), supplierId: Number(f.sid), pid: p.id, name: p.name,
      quantity_received: quantity, conversion_factor: conversionFactor, base_quantity: quantity * conversionFactor,
      uom_id: uom?.id || null, uom_name: uom?.uom_name || 'Unit', pack_cost: packCost,
      unit_cost: packCost / conversionFactor,
    });
    e.target.reset(); renderRestockUoms(); toast('Stock received'); await refresh();
  } catch (error) {
    console.error('Could not receive stock', error); toast(error.message || 'Could not receive stock');
  }
};

/* ---------- History & export ---------- */
function renderHist() {
  $('#saleT').innerHTML = `<tr><th>Receipt</th><th>Date</th><th>Items</th><th>Payment</th><th>Total</th><th></th></tr>` +
    [...S.sales].reverse().map(s => `<tr class="${s.voided ? 'void' : ''}"><td>${s.rid}</td><td>${when(s.date)}</td><td>${esc(s.items.map(i => `${i.qty}× ${i.uom_name || 'Unit'} ${i.name}`).join(', '))}</td><td>${esc(s.method)}</td><td>${money(s.total)}</td>
    <td style="white-space:nowrap"><button class="btn" data-a="reprint" data-id="${s.id}">Receipt</button> ${s.voided ? '<span class="tag out">Voided</span>' : `<button class="btn danger" data-a="voidSale" data-id="${s.id}">Void</button>`}</td></tr>`).join('');
  $('#stockT').innerHTML = `<tr><th>Date</th><th>Supplier</th><th>Product</th><th>Received</th><th>Base units</th><th>Unit cost</th><th>Total cost</th></tr>` +
    [...S.stockins].reverse().map(r => {
      const received = r.quantity_received ?? r.qty, factor = r.conversion_factor || 1, base = r.base_quantity ?? received * factor;
      const unitCost = r.unit_cost ?? r.cost ?? 0, total = received * (r.pack_cost ?? unitCost * factor);
      return `<tr><td>${when(r.date)}</td><td>${esc(sname(r.supplierId))}</td><td>${esc(r.name)}</td><td>${received} ${esc(r.uom_name || 'Units')}</td><td>${base}</td><td>${money(unitCost)}</td><td>${money(total)}</td></tr>`;
    }).join('');
}
const csv = rows => rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 500);
}

/* ---------- Customers / staff / cash drawer (generic lists) ---------- */
const LISTS = {
  customers: { t: 'Customer', F: [['name', 'Name', 'text'], ['phone', 'Phone', 'tel'], ['email', 'Email', 'email']] },
  users: { t: 'Staff member', F: [['name', 'Name', 'text'], ['role', 'Role', ['Admin', 'Manager', 'Cashier']], ['pin', 'PIN (4+ digits)', 'password']] },
  expenses: { t: 'Entry', F: [['date', 'Date', 'date'], ['kind', 'Type', ['Expense', 'Cash in']], ['note', 'Description', 'text'], ['amount', 'Amount (USD)', 'number']] },
};
function listForm(s, id) {
  const L = LISTS[s], o = S[s].find(x => x.id == id) || (s == 'expenses' ? { date: new Date().toISOString().slice(0, 10) } : {});
  modal(`<h3>${id ? 'Edit' : 'Add'} ${L.t}</h3><form id="lf" class="fg">${L.F.map(([k, l, t]) => `<label>${l}${Array.isArray(t)
    ? `<select name="${k}">${t.map(x => `<option ${x == o[k] ? 'selected' : ''}>${x}</option>`).join('')}</select>`
    : `<input name="${k}" type="${t}" ${k == 'pin' ? `minlength="4" inputmode="numeric" autocomplete="new-password" ${id ? '' : 'required'}` : ''} ${t == 'number' ? 'step="0.01" min="0"' : ''} ${['name', 'note', 'amount', 'date'].includes(k) ? 'required' : ''} value="${esc(o[k])}">`}</label>`).join('')}
    <div class="row" style="grid-column:1/-1"><button type="button" class="btn" data-a="close">Cancel</button><button class="btn pri">Save</button></div></form>`);
  $('#lf').onsubmit = async e => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); if (v.amount) v.amount = +v.amount; if (s == 'users') { if (v.pin) v.pinHash = await hashPin(v.pin); delete v.pin; } await db.put(s, { ...o, ...v }); dlg.close(); refresh(); };
}
function renderList(s) {
  const L = LISTS[s], ex = s == 'customers' ? ['Orders', 'Spent'] : [];
  $('#T_' + s).innerHTML = `<tr>${L.F.map(f => `<th>${f[1]}</th>`).join('')}${ex.map(x => `<th>${x}</th>`).join('')}<th></th></tr>` + S[s].map(o => {
    let x = ''; if (s == 'customers') { const m = S.sales.filter(z => z.customerId == o.id && !z.voided); x = `<td>${m.length}</td><td>${money(m.reduce((a, z) => a + z.total, 0))}</td>`; }
    return `<tr>${L.F.map(([k]) => `<td>${k == 'amount' ? money(o[k]) : k == 'pin' ? (o.pinHash ? '••••' : '—') : esc(o[k])}</td>`).join('')}${x}<td style="white-space:nowrap"><button class="btn" data-a="editL" data-s="${s}" data-id="${o.id}">Edit</button> <button class="btn danger" data-a="delL" data-s="${s}" data-id="${o.id}">Delete</button></td></tr>`;
  }).join('');
}
function renderMore() {
  ['customers', 'users', 'expenses'].forEach(renderList);
  $('#cust').innerHTML = '<option value="">Walk-in customer</option>' + S.customers.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  $('#cust').value = S.cust; $('#heldN').textContent = S.held.length;
  const td = a => a.filter(x => dk(x.date) == dk(new Date())), cs = td(live()).filter(s => s.method == 'Cash USD').reduce((a, s) => a + s.total, 0);
  const ein = td(S.expenses).filter(e => e.kind == 'Cash in').reduce((a, e) => a + e.amount, 0), eout = td(S.expenses).filter(e => e.kind == 'Expense').reduce((a, e) => a + e.amount, 0);
  $('#cashSum').innerHTML = [['Cash sales today', cs], ['Cash in', ein], ['Expenses', eout], ['Expected in till', cs + ein - eout]].map(([l, v], i) => `<div class="kpi ${i == 3 ? 'gold' : ''}"><small>${l}</small><b>${money(v)}</b></div>`).join('');
  const f = $('#cf'); for (const k of ['store', 'tax', 'zig']) f[k].value = CFG[k]; $('#storeName').textContent = CFG.store;
  if ($('#dash').classList.contains('on')) renderDash();
}
async function hold() {
  if (!S.cart.length) return toast('Cart is empty');
  await db.put('held', { date: new Date().toISOString(), cart: S.cart, disc: S.disc, tax: S.tax, cust: S.cust });
  S.cart = []; S.disc = 0; S.cust = ''; await refresh(); toast('Order held');
}
function held() {
  modal(`<h3>Held orders</h3>${S.held.map(h => `<div class="line"><div class="n"><b>${h.cart.length} item(s)</b> · ${when(h.date)}<br><small class="muted">${esc(S.customers.find(c => c.id == h.cust)?.name || 'Walk-in')}</small></div><button class="btn" data-a="resume" data-id="${h.id}">Resume</button><button class="btn danger" data-a="dropHeld" data-id="${h.id}">✕</button></div>`).join('') || '<p class="muted">No held orders.</p>'}<div class="row"><button class="btn" data-a="close">Close</button></div>`);
}

/* ---------- Dashboard (Chart.js) ---------- */
const CH = {}, mk = (id, cfg) => { CH[id]?.destroy(); CH[id] = new Chart($('#' + id), cfg); };
const dk = d => { d = new Date(d); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
const profit = s => s.items.reduce((a, i) => a + (i.price - (i.cost ?? find(i.pid)?.average_unit_cost ?? 0) * (i.conversion_factor || 1)) * i.qty, 0) - (s.disc || 0);
function renderDash() {
  const N = +$('#dper').value, sum = (a, f) => a.reduce((x, s) => x + f(s), 0), td = live().filter(s => dk(s.date) == dk(new Date()));
  const low = S.products.filter(p => p.stock_quantity <= p.low_stock_threshold).sort((a, b) => a.stock_quantity - b.stock_quantity);
  const dl = p => Math.ceil((new Date(p.expiry) - Date.now()) / 864e5), exp = S.products.filter(p => p.expiry && dl(p) <= 7);
  $('#kpis').innerHTML = [['Revenue today', money(sum(td, s => s.total))], ['Net profit today', money(sum(td, profit))], ['Transactions today', td.length], ['Low-stock items', low.length]]
    .map(([l, v], i) => `<div class="kpi ${i == 3 ? 'gold' : ''}"><small>${l}</small><b>${v}</b></div>`).join('');
  $('#alerts').innerHTML = low.slice(0, 4).map(p => `<div class="alert">${ic('alert')}<span><b>${esc(p.name)}</b> — ${formatStock(p)}</span><button class="btn" data-a="reorder" data-id="${p.id}">Reorder</button></div>`).join('')
    + exp.map(p => `<div class="alert exp">${ic('alert')}<span><b>${esc(p.name)}</b> — ${dl(p) < 0 ? 'expired' : 'expires in ' + dl(p) + ' day(s)'}</span></div>`).join('') || '<div class="alert ok">All stock levels look healthy.</div>';
  if (typeof Chart == 'undefined') { $('#cnote').hidden = false; return; } $('#cnote').hidden = true;
  const days = [...Array(N)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - (N - 1 - i)); return d; });
  const t0 = new Date(days[0]).setHours(0, 0, 0, 0), P = live().filter(s => new Date(s.date) >= t0);
  const per = f => days.map(d => sum(P.filter(s => dk(s.date) == dk(d)), f));
  const E = '#0B5D47', T = '#14b8a6', G = '#F59E0B', C = '#f87171', O = { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { boxWidth: 10 } } } }, noLeg = { ...O, plugins: { legend: { display: false } } };
  const ds = (label, data, c) => ({ label, data, borderColor: c, backgroundColor: c + '26', fill: true, tension: .35 });
  mk('c1', { type: 'line', data: { labels: days.map(d => d.getDate() + '/' + (d.getMonth() + 1)), datasets: [ds('Sales', per(s => s.total), E), ds('Net profit', per(profit), G)] }, options: O });
  const agg = key => { const m = {}; P.forEach(s => s.items.forEach(i => { const k = key(i); m[k] = (m[k] || 0) + i.price * i.qty; })); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const top = agg(i => i.name).slice(0, 6), cat = agg(i => i.cat ?? find(i.pid)?.category ?? 'Other');
  mk('c2', { type: 'bar', data: { labels: top.map(x => x[0]), datasets: [{ data: top.map(x => x[1]), backgroundColor: [E, T, G, C, '#34d399', '#fbbf24'], borderRadius: 6 }] }, options: { ...noLeg, indexAxis: 'y' } });
  mk('c3', { type: 'doughnut', data: { labels: cat.map(x => x[0]), datasets: [{ data: cat.map(x => x[1]), backgroundColor: [E, T, G, C, '#a78bfa', '#38bdf8'] }] }, options: { ...O, cutout: '62%', plugins: { legend: { position: 'bottom', labels: { boxWidth: 10 } } } } });
  const hrs = [...Array(16)].map((_, i) => i + 6), pm = {}; P.forEach(s => pm[s.method] = (pm[s.method] || 0) + s.total);
  mk('c4', { type: 'bar', data: { labels: hrs.map(h => h + 'h'), datasets: [{ label: 'Transactions', data: hrs.map(h => P.filter(s => new Date(s.date).getHours() == h).length), backgroundColor: T, borderRadius: 4 }] }, options: noLeg });
  mk('c5', { type: 'bar', data: { labels: Object.keys(pm), datasets: [{ label: 'Revenue', data: Object.values(pm), backgroundColor: [E, G, T, C], borderRadius: 6 }] }, options: noLeg });
}
async function demo() { // adds ~70 random sales over the last 2 weeks so the charts have data (stock is not deducted)
  const r = n => Math.floor(Math.random() * n);
  for (let n = 0; n < 70; n++) {
    const d = new Date(); d.setDate(d.getDate() - r(14)); d.setHours(7 + Math.floor(Math.random() ** 1.4 * 14), r(60));
    const items = [...Array(1 + r(3))].map(() => { const p = S.products[r(S.products.length)], qty = 1 + r(3); return {
      pid: p.id, name: p.name, sku: p.sku, qty, uom_name: 'Unit', conversion_factor: 1,
      base_quantity: qty, price: p.selling_price, cost: p.average_unit_cost, cat: p.category,
    }; });
    const sub = items.reduce((a, i) => a + i.price * i.qty, 0);
    await db.put('sales', { rid: 'D' + n + Date.now().toString(36).toUpperCase(), date: d.toISOString(), method: ['Cash USD', 'Cash USD', 'ZiG', 'EcoCash', 'Card'][r(5)], items, sub, disc: 0, tax: 0, total: sub, tendered: sub, change: 0, due: sub, cur: '$', customer: '' });
  }
  toast('Demo sales added'); refresh();
}
$('#dper').onchange = renderDash;
$('#cust').onchange = e => S.cust = e.target.value;
$('#cf').onsubmit = e => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); Object.assign(CFG, { store: v.store, tax: +v.tax, zig: +v.zig }); localStorage.setItem('pos-cfg', JSON.stringify(CFG)); toast('Settings saved'); renderCart(); renderMore(); };

/* ---------- Photos, top sellers, staff login & roles ---------- */
const shrink = f => new Promise(r => { // resize to max 160px JPEG data-URL so photos stay small in IndexedDB
  const im = new Image(); im.onload = () => { const k = Math.min(1, 160 / Math.max(im.width, im.height)), c = document.createElement('canvas');
    c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(im.src); r(c.toDataURL('image/jpeg', .8)); };
  im.src = URL.createObjectURL(f);
});
const live = () => S.sales.filter(s => !s.voided);
const topIds = () => { const m = {}, t0 = Date.now() - 30 * 864e5; live().forEach(s => new Date(s.date) >= t0 && s.items.forEach(i => m[i.pid] = (m[i.pid] || 0) + i.qty * (i.conversion_factor || 1))); return new Set(Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => +x[0])); };
const hashPin = async p => { try { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('pos|' + p)))].map(b => b.toString(16).padStart(2, '0')).join(''); } catch { return 'x' + btoa(p); } };
const RANK = { Cashier: 1, Manager: 2, Admin: 3 };
const ALLOW = { Cashier: ['pos', 'cus', 'hist'], Manager: ['pos', 'dash', 'inv', 'sup', 'cus', 'cash', 'hist'] }; // Admin = everything
const can = v => !S.user || !ALLOW[S.user.role] || ALLOW[S.user.role].includes(v);
const needs = r => { const ok = !S.user || RANK[S.user.role] >= RANK[r]; if (!ok) toast(r + ' access required'); return ok; };
function applyUser() {
  $$('#nav button').forEach(b => b.hidden = !can(b.dataset.v));
  $('#who').textContent = S.user ? S.user.name + ' · ' + S.user.role : ''; $('#logout').hidden = !S.user;
  if (!can($('#nav .on')?.dataset.v)) ACT.view($('#nav [data-v=pos]'));
}
function login() {
  const U = S.users.filter(u => u.pinHash);
  if (!U.some(u => u.role == 'Admin')) { S.user = null; return applyUser(); } // no Admin PIN yet → open access (avoids lock-out)
  const saved = U.find(u => u.id == sessionStorage.getItem('pos-user'));
  if (saved) { S.user = saved; return applyUser(); }
  const d = $('#login'); d.oncancel = e => e.preventDefault();
  d.innerHTML = `<div class="login-card">
    <div class="login-brand"><span class="login-mark">${ic('basket', 28)}</span><span>${esc(CFG.store)}</span></div>
    <div class="login-heading"><h1>Welcome back</h1><p>Sign in to continue to your point of sale.</p></div>
    <form id="lg" class="login-form">
      <label for="loginUser">Staff member<select id="loginUser" name="u">${U.map(u => `<option value="${u.id}">${esc(u.name)} · ${esc(u.role)}</option>`).join('')}</select></label>
      <label for="loginPin">PIN<input id="loginPin" name="pin" type="password" inputmode="numeric" autocomplete="current-password" placeholder="Enter your PIN" required></label>
      <p id="lerr" class="login-error" role="alert" hidden></p>
      <button class="btn pri wide">Sign in</button>
    </form>
    <p class="login-foot">Secure staff sign-in · Your store data stays on this device</p>
  </div>`;
  d.showModal();
  $('#loginPin').focus();
  $('#lg').onsubmit = async e => {
    e.preventDefault(); const f = e.target, u = U.find(x => x.id == f.u.value);
    if (await hashPin(f.pin.value) != u.pinHash) { $('#lerr').textContent = 'That PIN is incorrect. Please try again.'; $('#lerr').hidden = false; f.pin.value = ''; f.pin.focus(); return; }
    S.user = u; sessionStorage.setItem('pos-user', u.id); d.close(); applyUser();
  };
}

/* ---------- Events (delegated) ---------- */
const ACT = {
  view: b => { if (!can(b.dataset.v)) return toast('Not allowed for your role'); $$('.view').forEach(v => v.classList.toggle('on', v.id == b.dataset.v)); $$('#nav button').forEach(x => x.classList.toggle('on', x == b)); if (b.dataset.v == 'dash') renderDash(); },
  drawer: () => $('#cart').classList.toggle('open'),
  cat: b => { S.cat = b.dataset.v; renderPills(); renderGrid(); },
  add: b => { if (add(+b.dataset.id)) { b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 250); } },
  inc: b => add(+b.dataset.id, +b.dataset.uom || null),
  dec: b => {
    const uomId = +b.dataset.uom || null, l = S.cart.find(l => l.id == b.dataset.id && l.uom_id == uomId);
    if (l && --l.qty <= 0) S.cart = S.cart.filter(x => x != l); renderCart();
  },
  rm: b => { const uomId = +b.dataset.uom || null; S.cart = S.cart.filter(l => !(l.id == b.dataset.id && l.uom_id == uomId)); renderCart(); },
  checkout, close: () => dlg.close(), clear: () => { S.cart = []; S.disc = 0; renderCart(); }, discount: discountForm,
  reorder: b => { ACT.view($('#nav [data-v=sup]')); $('#rpid').value = b.dataset.id; renderRestockUoms(); toast('Enter the quantity to reorder'); },
  addL: b => listForm(b.dataset.s), editL: b => listForm(b.dataset.s, b.dataset.id),
  delL: async b => { if (needs('Manager') && confirm('Delete this entry?')) { await db.del(b.dataset.s, +b.dataset.id); refresh(); } },
  hold, held, demo,
  logout: () => { sessionStorage.removeItem('pos-user'); S.user = null; login(); },
  addUom: () => $('#uomRows').insertAdjacentHTML('beforeend', uomFields({})),
  removeUom: b => b.closest('[data-uom-row]').remove(),
  startNewStore: async () => {
    if (!needs('Admin') || !confirm('Start a new store? This permanently deletes all sales, products, suppliers, customers, staff, stock-in history, cash entries, held orders, and store settings on this device. The starter catalog will be restored.')) return;
    try {
      await db.clearAll();
      localStorage.removeItem('pos-cfg'); sessionStorage.removeItem('pos-user');
      Object.assign(CFG, { store: 'RayPOS', tax: 15, zig: 27 });
      S.cart = []; S.disc = 0; S.cust = ''; S.tax = false; S.user = null;
      $('#taxOn').checked = false;
      await db.seed(); await refresh(); login(); toast('New store ready');
    } catch (e) {
      console.error('Could not start a new store', e); toast('Could not reset store data');
    }
  },
  voidSale: async b => {
    if (!needs('Manager') || !confirm('Void this sale and return the items to stock?')) return;
    const s = S.sales.find(x => x.id == b.dataset.id);
    await db.voidSale({ ...s, voided: true, voidedBy: S.user?.name || '', voidedAt: new Date().toISOString() }); toast('Sale voided'); refresh();
  },
  resume: async b => {
    if (S.cart.length) return toast('Hold or clear the current cart first');
    const h = S.held.find(x => x.id == b.dataset.id); S.cart = h.cart; S.disc = h.disc; S.tax = h.tax; S.cust = h.cust; $('#taxOn').checked = S.tax;
    await db.del('held', h.id); dlg.close(); refresh();
  },
  dropHeld: async b => { await db.del('held', +b.dataset.id); await refresh(); held(); }, print: () => window.print(),
  addProd: () => prodForm(), editProd: b => prodForm(+b.dataset.id),
  delProd: async b => { if (needs('Manager') && confirm('Delete this product?')) { await db.deleteProduct(+b.dataset.id); refresh(); } },
  addSup: () => supForm(), editSup: b => supForm(+b.dataset.id),
  delSup: async b => { if (needs('Manager') && confirm('Delete this supplier?')) { await db.del('suppliers', +b.dataset.id); refresh(); } },
  reprint: b => showReceipt(S.sales.find(s => s.id == b.dataset.id)),
  expJSON: async () => download('pos-backup.json', JSON.stringify({ exported: new Date().toISOString(), products: S.products, product_uoms: S.product_uoms, stock_movements: await db.all('stock_movements'), suppliers: S.suppliers, sales: S.sales, stockins: S.stockins, customers: S.customers, expenses: S.expenses, users: S.users, held: S.held }, null, 2), 'application/json'),
  expSales: () => download('sales.csv', csv([['Receipt', 'Date', 'Items', 'Payment', 'Total'], ...S.sales.map(s => [s.rid, s.date, s.items.map(i => `${i.qty}x ${i.uom_name || 'Unit'} ${i.name} (${i.base_quantity ?? i.qty * (i.conversion_factor || 1)} base units)`).join('; '), s.method, s.total.toFixed(2)])]), 'text/csv'),
  expStock: () => download('stock-in.csv', csv([['Date', 'Supplier', 'Product', 'Received', 'BaseUnits', 'UnitCost'], ...S.stockins.map(r => [r.date, sname(r.supplierId), r.name, `${r.quantity_received ?? r.qty} ${r.uom_name || 'Units'}`, r.base_quantity ?? (r.quantity_received ?? r.qty) * (r.conversion_factor || 1), r.unit_cost ?? r.cost])]), 'text/csv'),
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) ACT[b.dataset.a]?.(b); });
$('#q').oninput = e => { S.q = e.target.value; renderGrid(); };
$('#q').onkeydown = e => { // barcode scanners "type" the code then press Enter
  if (e.key != 'Enter') return;
  const code = e.target.value.trim(), uom = S.product_uoms.find(u => u.barcode == code);
  const p = uom ? find(uom.product_id) : S.products.find(p => p.barcode == code || String(p.sku) == code);
  if (!p) return;
  if (add(p.id, uom?.id || null)) { e.target.value = ''; S.q = ''; renderGrid(); }
};
$('#taxOn').onchange = e => { S.tax = e.target.checked; renderCart(); };
$('#iq').oninput = $('#isort').onchange = renderInv;
$('#rpid').onchange = renderRestockUoms;
const net = () => { const n = $('#net'); n.textContent = navigator.onLine ? 'Online' : 'Offline'; n.classList.toggle('off', !navigator.onLine); };
addEventListener('online', net); addEventListener('offline', net);
async function requestPersistentStorage() {
  if (!navigator.storage?.persist) return;
  try {
    if (!await navigator.storage.persist()) console.warn('Browser did not grant persistent storage; local POS data may be cleared under storage pressure.');
  } catch (e) {
    console.warn('Could not request persistent storage.', e);
  }
}

(async () => {
  $$('[data-i]').forEach(e => e.innerHTML = ic(e.dataset.i)); await requestPersistentStorage(); await db.open(); await db.seed(); await refresh(); net(); login();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn);
})();
