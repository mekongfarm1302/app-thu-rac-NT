const DB_NAME = 'TrashPayDB';
const DB_VERSION = 1;

const db = {
  _db: null,

  open() {
    return new Promise((resolve, reject) => {
      if (this._db) return resolve(this._db);

      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = (e) => {
        console.error('Database failed to open:', e);
        reject(e.target.error);
      };

      request.onsuccess = (e) => {
        this._db = e.target.result;
        resolve(this._db);
      };

      request.onupgradeneeded = (e) => {
        const database = e.target.result;

        // Households store
        if (!database.objectStoreNames.contains('households')) {
          const householdStore = database.createObjectStore('households', { keyPath: 'id', autoIncrement: true });
          householdStore.createIndex('name', 'name', { unique: false });
          householdStore.createIndex('address', 'address', { unique: false });
          householdStore.createIndex('phone', 'phone', { unique: false });
        }

        // Payments store
        if (!database.objectStoreNames.contains('payments')) {
          const paymentStore = database.createObjectStore('payments', { keyPath: 'id', autoIncrement: true });
          paymentStore.createIndex('householdId', 'householdId', { unique: false });
          paymentStore.createIndex('billingMonth', 'billingMonth', { unique: false });
          paymentStore.createIndex('payDate', 'payDate', { unique: false });
          // Combined index to help prevent/check duplicate payments easily
          paymentStore.createIndex('household_month', ['householdId', 'billingMonth'], { unique: true });
        }

        // Settings store
        if (!database.objectStoreNames.contains('settings')) {
          database.createObjectStore('settings', { keyPath: 'key' });
        }
      };
    });
  },

  // General helper for transactions
  _transaction(storeName, mode, callback) {
    return this.open().then((database) => {
      return new Promise((resolve, reject) => {
        const tx = database.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        let request;

        try {
          request = callback(store);
        } catch (err) {
          reject(err);
          return;
        }

        tx.oncomplete = () => {
          resolve(request ? request.result : null);
        };

        tx.onerror = (e) => {
          reject(e.target.error);
        };
      });
    });
  },

  // SETTINGS API
  getSettings() {
    return this._transaction('settings', 'readonly', (store) => store.getAll()).then((results) => {
      const settings = {};
      results.forEach((item) => {
        settings[item.key] = item.value;
      });
      // Return defaults if empty
      return {
        unitName: settings.unitName || 'ĐƠN VỊ THU TIỀN RÁC',
        collectorName: settings.collectorName || 'Nhân viên thu ngân',
        hotline: settings.hotline || '',
        receiptFooter: settings.receiptFooter || 'Cám ơn quý khách đã đóng phí bảo vệ môi trường!',
        defaultFee: parseFloat(settings.defaultFee) || 30000,
        printerWidth: settings.printerWidth || '58mm',
        printerMethod: settings.printerMethod || 'system' // 'system' or 'rawbt'
      };
    });
  },

  saveSettings(settingsObj) {
    return this.open().then((database) => {
      return new Promise((resolve, reject) => {
        const tx = database.transaction('settings', 'readwrite');
        const store = tx.objectStore('settings');

        Object.keys(settingsObj).forEach((key) => {
          store.put({ key, value: settingsObj[key] });
        });

        tx.oncomplete = () => resolve();
        tx.onerror = (e) => reject(e.target.error);
      });
    });
  },

  // HOUSEHOLDS API
  getAllHouseholds() {
    return this._transaction('households', 'readonly', (store) => store.getAll());
  },

  addHousehold(household) {
    // household: { name, address, phone, fee, notes }
    return this._transaction('households', 'readwrite', (store) => store.add(household));
  },

  updateHousehold(household) {
    return this._transaction('households', 'readwrite', (store) => store.put(household));
  },

  deleteHousehold(id) {
    return this.open().then((database) => {
      return new Promise((resolve, reject) => {
        const tx = database.transaction(['households', 'payments'], 'readwrite');
        
        // Delete household
        tx.objectStore('households').delete(id);
        
        // Delete related payments
        const paymentStore = tx.objectStore('payments');
        const index = paymentStore.index('householdId');
        const request = index.openCursor(IDBKeyRange.only(id));
        
        request.onsuccess = (e) => {
          const cursor = e.target.result;
          if (cursor) {
            cursor.delete();
            cursor.continue();
          }
        };

        tx.oncomplete = () => resolve();
        tx.onerror = (e) => reject(e.target.error);
      });
    });
  },

  // PAYMENTS API
  getAllPayments() {
    return this._transaction('payments', 'readonly', (store) => store.getAll());
  },

  getPaymentsByHousehold(householdId) {
    return this.open().then((database) => {
      return new Promise((resolve, reject) => {
        const tx = database.transaction('payments', 'readonly');
        const store = tx.objectStore('payments');
        const index = store.index('householdId');
        const request = index.getAll(IDBKeyRange.only(householdId));

        tx.oncomplete = () => resolve(request.result);
        tx.onerror = (e) => reject(e.target.error);
      });
    });
  },

  getPaymentsByMonth(billingMonth) {
    // billingMonth: 'YYYY-MM'
    return this.open().then((database) => {
      return new Promise((resolve, reject) => {
        const tx = database.transaction('payments', 'readonly');
        const store = tx.objectStore('payments');
        const index = store.index('billingMonth');
        const request = index.getAll(IDBKeyRange.only(billingMonth));

        tx.oncomplete = () => resolve(request.result);
        tx.onerror = (e) => reject(e.target.error);
      });
    });
  },

  addPayment(payment) {
    // payment: { householdId, billingMonth, amount, payDate, collector, printed }
    return this._transaction('payments', 'readwrite', (store) => store.add(payment));
  },

  deletePayment(id) {
    return this._transaction('payments', 'readwrite', (store) => store.delete(id));
  },

  // BULK IMPORT HOUSEHOLDS
  importHouseholds(householdsList) {
    return this.open().then((database) => {
      return new Promise((resolve, reject) => {
        const tx = database.transaction('households', 'readwrite');
        const store = tx.objectStore('households');

        householdsList.forEach((h) => {
          store.put(h); // put will insert or update if id exists
        });

        tx.oncomplete = () => resolve();
        tx.onerror = (e) => reject(e.target.error);
      });
    });
  },

  // CLEAR ALL DATA
  clearAllData() {
    return this.open().then((database) => {
      return new Promise((resolve, reject) => {
        const tx = database.transaction(['households', 'payments', 'settings'], 'readwrite');
        tx.objectStore('households').clear();
        tx.objectStore('payments').clear();
        tx.objectStore('settings').clear();

        tx.oncomplete = () => resolve();
        tx.onerror = (e) => reject(e.target.error);
      });
    });
  }
};
