/* db.js — IndexedDB wrapper + seed data */
class DB {
  constructor(name = 'pos-db', ver = 5) { this.name = name; this.ver = ver; this.db = null; }
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(this.name, this.ver);
      r.onupgradeneeded = e => {
        const db = r.result, tx = r.transaction;
        const hadLedger = db.objectStoreNames.contains('stock_movements');
        ['products', 'suppliers', 'sales', 'stockins', 'customers', 'expenses', 'users', 'held', 'product_uoms', 'stock_movements']
          .forEach(s => { if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id', autoIncrement: true }); });
        const uoms = tx.objectStore('product_uoms'), movements = tx.objectStore('stock_movements');
        if (!uoms.indexNames.contains('by_product')) uoms.createIndex('by_product', 'product_id');
        if (!movements.indexNames.contains('by_product')) movements.createIndex('by_product', 'product_id');

        if (e.oldVersion < 5) {
          const products = tx.objectStore('products'), cursor = products.openCursor();
          cursor.onsuccess = ev => {
            const row = ev.target.result;
            if (!row) return;
            const p = row.value;
            const rawStock = Number(p.stock_quantity ?? p.stock ?? 0);
            const rawThreshold = Number(p.low_stock_threshold ?? p.low ?? 5);
            const product = {
              ...p,
              barcode: String(p.barcode || p.sku || ''),
              stock_quantity: Number.isFinite(rawStock) ? Math.max(0, Math.trunc(rawStock)) : 0,
              average_unit_cost: Number(p.average_unit_cost ?? p.cost ?? 0),
              selling_price: Number(p.selling_price ?? p.price ?? 0),
              low_stock_threshold: Number.isFinite(rawThreshold) ? Math.max(0, Math.trunc(rawThreshold)) : 5,
            };
            delete product.stock; delete product.cost; delete product.price; delete product.low;
            row.update(product);
            if (!hadLedger && product.stock_quantity > 0) movements.add({
              product_id: p.id, type: 'ADJUSTMENT', quantity_change: product.stock_quantity,
              unit_cost: product.average_unit_cost, reference_id: 'MIGRATION-OPENING', created_at: new Date().toISOString(),
            });
            row.continue();
          };

          const sales = tx.objectStore('sales').openCursor();
          sales.onsuccess = ev => {
            const row = ev.target.result;
            if (!row) return;
            const sale = row.value;
            sale.items = (sale.items || []).map(i => {
              const factor = Number(i.conversion_factor || 1);
              const item = {
                ...i,
                uom_name: i.uom_name || 'Unit',
                conversion_factor: factor,
                base_quantity: Number(i.base_quantity ?? i.qty * factor),
              };
              return item;
            });
            row.update(sale);
            row.continue();
          };

          const stockins = tx.objectStore('stockins').openCursor();
          stockins.onsuccess = ev => {
            const row = ev.target.result;
            if (!row) return;
            const receipt = row.value;
            if (receipt.quantity_received == null) {
              receipt.quantity_received = Number(receipt.qty || 0);
              receipt.conversion_factor = 1;
              receipt.base_quantity = receipt.quantity_received;
              receipt.uom_name = 'Unit';
              receipt.pack_cost = Number(receipt.cost || 0);
              receipt.unit_cost = receipt.pack_cost;
            }
            row.update(receipt);
            row.continue();
          };
        }
      };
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
  put(s, o) { return this.tx(s, 'readwrite', st => st.put(o)); }
  del(s, id) { return this.tx(s, 'readwrite', st => st.delete(id)); }
  deleteProduct(id) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(['products', 'product_uoms', 'stock_movements'], 'readwrite');
      const products = t.objectStore('products'), movements = t.objectStore('stock_movements');
      products.get(id).onsuccess = e => {
        const product = e.target.result;
        if (product?.stock_quantity) movements.add({
          product_id: id, type: 'ADJUSTMENT', quantity_change: -product.stock_quantity,
          unit_cost: product.average_unit_cost, reference_id: `PRODUCT-DELETE-${Date.now()}`, created_at: new Date().toISOString(),
        });
        products.delete(id);
      };
      const request = t.objectStore('product_uoms').index('by_product').openCursor(IDBKeyRange.only(id));
      request.onsuccess = e => { const row = e.target.result; if (row) { row.delete(); row.continue(); } };
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  saveProduct(product, uoms, previousStock = 0) {
    if (!Number.isInteger(product.stock_quantity) || product.stock_quantity < 0 ||
      !Number.isInteger(product.low_stock_threshold) || product.low_stock_threshold < 0) {
      return Promise.reject(new Error('Stock and low-stock threshold must be whole base units.'));
    }
    if (!Number.isFinite(product.average_unit_cost) || product.average_unit_cost < 0 ||
      !Number.isFinite(product.selling_price) || product.selling_price < 0) {
      return Promise.reject(new Error('Product costs and prices must be valid non-negative amounts.'));
    }
    if (uoms.some(u => !u.uom_name || !u.barcode || !Number.isInteger(u.conversion_factor) ||
      u.conversion_factor < 2 || !Number.isFinite(u.selling_price) || u.selling_price < 0)) {
      return Promise.reject(new Error('Each pack needs a name, barcode, whole-unit conversion, and valid price.'));
    }
    return new Promise((res, rej) => {
      const t = this.db.transaction(['products', 'product_uoms', 'stock_movements'], 'readwrite');
      const products = t.objectStore('products'), productUoms = t.objectStore('product_uoms'), movements = t.objectStore('stock_movements');
      let productId;
      const request = product.id ? products.put(product) : products.add(product);
      request.onsuccess = () => {
        productId = request.result;
        const delta = product.stock_quantity - previousStock;
        if (delta) movements.add({
          product_id: productId, type: 'ADJUSTMENT', quantity_change: delta,
          unit_cost: product.average_unit_cost, reference_id: `PRODUCT-${Date.now()}`, created_at: new Date().toISOString(),
        });
        productUoms.getAll().onsuccess = e => {
          e.target.result.filter(u => u.product_id == productId).forEach(u => productUoms.delete(u.id));
          uoms.forEach(({ id, ...u }) => productUoms.add({ ...u, product_id: productId }));
        };
      };
      t.oncomplete = () => res(productId);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('Could not save product.'));
    });
  }
  clearAll() {
    return new Promise((res, rej) => {
      const stores = Array.from(this.db.objectStoreNames), t = this.db.transaction(stores, 'readwrite');
      stores.forEach(s => t.objectStore(s).clear());
      t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  }
  completeSale(sale) {
    if (sale.items.some(i => !Number.isInteger(i.qty) || i.qty <= 0 ||
      !Number.isInteger(i.conversion_factor || 1) || (i.conversion_factor || 1) < 1 ||
      (i.base_quantity ?? i.qty * (i.conversion_factor || 1)) !== i.qty * (i.conversion_factor || 1))) {
      return Promise.reject(new Error('Sale quantities must be positive whole base units.'));
    }
    return new Promise((res, rej) => {
      const t = this.db.transaction(['products', 'sales', 'stock_movements'], 'readwrite');
      const products = t.objectStore('products'), movements = t.objectStore('stock_movements'), required = new Map();
      sale.items.forEach(i => {
        const baseQuantity = i.base_quantity ?? i.qty * (i.conversion_factor || 1);
        required.set(i.pid, (required.get(i.pid) || 0) + baseQuantity);
      });
      let failure;
      required.forEach((baseQuantity, productId) => products.get(productId).onsuccess = e => {
        const product = e.target.result;
        if (!product || product.stock_quantity < baseQuantity) {
          failure = new Error(`Insufficient base-unit stock for ${product?.name || 'a product'}.`);
          t.abort(); return;
        }
        product.stock_quantity -= baseQuantity;
        products.put(product);
      });
      sale.items.forEach(i => movements.add({
        product_id: i.pid, type: 'SALE',
        quantity_change: -(i.base_quantity ?? i.qty * (i.conversion_factor || 1)),
        unit_cost: i.cost ?? 0, reference_id: sale.rid, created_at: sale.date,
      }));
      t.objectStore('sales').add(sale);
      t.oncomplete = () => res();
      t.onerror = () => rej(failure || t.error || new Error('Could not complete sale.'));
      t.onabort = () => rej(failure || t.error || new Error('Could not complete sale.'));
    });
  }
  voidSale(sale) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(['products', 'sales', 'stock_movements'], 'readwrite');
      const products = t.objectStore('products'), movements = t.objectStore('stock_movements'), required = new Map();
      sale.items.forEach(i => {
        const baseQuantity = i.base_quantity ?? i.qty * (i.conversion_factor || 1);
        required.set(i.pid, (required.get(i.pid) || 0) + baseQuantity);
      });
      required.forEach((baseQuantity, productId) => products.get(productId).onsuccess = e => {
        const product = e.target.result;
        if (product) { product.stock_quantity += baseQuantity; products.put(product); }
      });
      sale.items.forEach(i => movements.add({
        product_id: i.pid, type: 'ADJUSTMENT',
        quantity_change: i.base_quantity ?? i.qty * (i.conversion_factor || 1),
        unit_cost: i.cost ?? 0, reference_id: sale.rid, created_at: new Date().toISOString(),
      }));
      t.objectStore('sales').put(sale);
      t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  }
  restock(receipt) {
    if (!Number.isInteger(receipt.quantity_received) || receipt.quantity_received <= 0 ||
      !Number.isInteger(receipt.conversion_factor) || receipt.conversion_factor < 1 ||
      receipt.base_quantity !== receipt.quantity_received * receipt.conversion_factor ||
      !Number.isFinite(receipt.unit_cost) || receipt.unit_cost < 0) {
      return Promise.reject(new Error('Received stock and unit cost are invalid.'));
    }
    return new Promise((res, rej) => {
      const t = this.db.transaction(['products', 'stockins', 'stock_movements'], 'readwrite');
      const products = t.objectStore('products'), stockins = t.objectStore('stockins'), movements = t.objectStore('stock_movements');
      let failure;
      products.get(receipt.pid).onsuccess = ev => {
        const product = ev.target.result;
        if (!product) { failure = new Error('Product no longer exists.'); t.abort(); return; }
        const oldQuantity = product.stock_quantity, newQuantity = oldQuantity + receipt.base_quantity;
        product.average_unit_cost = newQuantity
          ? Math.round(((oldQuantity * product.average_unit_cost + receipt.base_quantity * receipt.unit_cost) / newQuantity) * 1e6) / 1e6
          : receipt.unit_cost;
        product.stock_quantity = newQuantity;
        products.put(product);
        const request = stockins.add(receipt);
        request.onsuccess = () => movements.add({
          product_id: receipt.pid, type: 'PURCHASE', quantity_change: receipt.base_quantity,
          unit_cost: receipt.unit_cost, reference_id: request.result, created_at: receipt.date,
        });
      };
      t.oncomplete = res;
      t.onerror = () => rej(failure || t.error || new Error('Could not receive stock.'));
      t.onabort = () => rej(failure || t.error || new Error('Could not receive stock.'));
    });
  }
  async seed() {
    if ((await this.all('products')).length) return;
    const ids = [];
    for (const supplier of [
      { name: 'Harare Wholesalers', contact: 'T. Moyo', phone: '+263 77 000 0001', email: 'sales@hwholesale.example', notes: 'Delivers Tuesdays' },
      { name: 'FreshCo Distributors', contact: 'R. Ncube', phone: '+263 71 000 0002', email: 'orders@freshco.example', notes: '' }])
      ids.push(await this.put('suppliers', supplier));
    for (const [name, sku, category, cost, price, stock, low, icon, si] of [
      ['Bread', '1001', 'Food', .6, 1, 40, 10, 'bread', 1], ['Milk 1L', '1002', 'Food', .9, 1.5, 25, 8, 'milk', 1],
      ['Eggs (tray)', '1003', 'Food', 3, 4.5, 6, 8, 'egg', 1], ['Cooking Oil 2L', '2001', 'Groceries', 3.2, 4.8, 18, 5, 'oil', 0],
      ['Maize Meal 10kg', '2002', 'Groceries', 6, 8.5, 3, 5, 'wheat', 0], ['Soft Drink 500ml', '3001', 'Drinks', .5, 1, 60, 12, 'cup', 0],
      ['Bottled Water', '3002', 'Drinks', .3, .7, 0, 12, 'droplet', 0], ['Soap Bar', '4001', 'Household', .4, .8, 30, 10, 'soap', 0]])
      await this.saveProduct({
        name, sku, barcode: sku, category, average_unit_cost: cost, selling_price: price,
        stock_quantity: stock, low_stock_threshold: low, icon, supplierId: ids[si],
      }, [], 0);
  }
}
