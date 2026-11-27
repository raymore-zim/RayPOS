/* db.js — IndexedDB wrapper + seed data */
class DB {
  constructor(name = 'pos-db', ver = 2) { this.name = name; this.ver = ver; this.db = null; }
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(this.name, this.ver);
      r.onupgradeneeded = () => ['products', 'suppliers', 'sales', 'stockins', 'customers', 'expenses', 'users', 'held']
        .forEach(s => { if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id', autoIncrement: true }); });
      r.onsuccess = () => { this.db = r.result; res(this); };
      r.onerror = () => rej(r.error);
    });
  }
  // Run one request in its own transaction; resolve with the request result
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, mode), rq = fn(t.objectStore(store));
      t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error);
    });
  }
  all(s) { return this.tx(s, 'readonly', st => st.getAll()); }
  get(s, id) { return this.tx(s, 'readonly', st => st.get(id)); }
  put(s, o) { return this.tx(s, 'readwrite', st => st.put(o)); }   // add or update
  del(s, id) { return this.tx(s, 'readwrite', st => st.delete(id)); }
  clearAll() {
    return new Promise((res, rej) => {
      const stores = Array.from(this.db.objectStoreNames), t = this.db.transaction(stores, 'readwrite');
      stores.forEach(s => t.objectStore(s).clear());
      t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  }

  // Atomic: save sale + deduct stock for every sold item
  completeSale(sale) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(['products', 'sales'], 'readwrite'), p = t.objectStore('products');
      sale.items.forEach(i => p.get(i.pid).onsuccess = e => {
        const x = e.target.result; if (x) { x.stock = Math.max(0, x.stock - i.qty); p.put(x); }
      });
      t.objectStore('sales').add(sale);
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
  }
  voidSale(s) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(['products', 'sales'], 'readwrite'), p = t.objectStore('products');
      s.items.forEach(i => p.get(i.pid).onsuccess = e => { const x = e.target.result; if (x) { x.stock += i.qty; p.put(x); } });
      t.objectStore('sales').put(s); t.oncomplete = res; t.onerror = () => rej(t.error);
    });
  }
  // Atomic: log stock-in + increase stock (and update cost price to latest unit cost)
  restock(e) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(['products', 'stockins'], 'readwrite'), p = t.objectStore('products');
      p.get(e.pid).onsuccess = ev => { const x = ev.target.result; x.stock += e.qty; x.cost = e.cost; p.put(x); };
      t.objectStore('stockins').add(e);
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
  }
  async seed() {
    if ((await this.all('products')).length) return;
    const ids = [];
    for (const s of [
      { name: 'Harare Wholesalers', contact: 'T. Moyo', phone: '+263 77 000 0001', email: 'sales@hwholesale.example', notes: 'Delivers Tuesdays' },
      { name: 'FreshCo Distributors', contact: 'R. Ncube', phone: '+263 71 000 0002', email: 'orders@freshco.example', notes: '' }])
      ids.push(await this.put('suppliers', s));
    // name, sku, category, cost, price, stock, low-alert, icon, supplier index
    for (const [name, sku, category, cost, price, stock, low, icon, si] of [
      ['Bread', '1001', 'Food', .6, 1, 40, 10, 'bread', 1], ['Milk 1L', '1002', 'Food', .9, 1.5, 25, 8, 'milk', 1],
      ['Eggs (tray)', '1003', 'Food', 3, 4.5, 6, 8, 'egg', 1], ['Cooking Oil 2L', '2001', 'Groceries', 3.2, 4.8, 18, 5, 'oil', 0],
      ['Maize Meal 10kg', '2002', 'Groceries', 6, 8.5, 3, 5, 'wheat', 0], ['Soft Drink 500ml', '3001', 'Drinks', .5, 1, 60, 12, 'cup', 0],
      ['Bottled Water', '3002', 'Drinks', .3, .7, 0, 12, 'droplet', 0], ['Soap Bar', '4001', 'Household', .4, .8, 30, 10, 'soap', 0]])
      await this.put('products', { name, sku, category, cost, price, stock, low, icon, supplierId: ids[si] });
  }
}
