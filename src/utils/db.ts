import type { MeterReading, AppSettings, MonthlyBill, BackupMeta } from '../types';
import { DEFAULT_SETTINGS } from '../data/seedData';

const DB_NAME = 'SeguimientoLuzDB';
const DB_VERSION = 3;
const STORE_READINGS = 'readings';
const STORE_SETTINGS = 'settings';
const STORE_BILLS = 'bills';
const STORE_VAULT = 'vault';

export interface StoredVaultRecord {
  version: 3;
  app: 'seguimiento-luz';
  updatedAt: string;
  revision: number;
  readings: MeterReading[];
  bills: MonthlyBill[];
  settings: AppSettings;
  meta: BackupMeta;
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      dbPromise = null;
      reject(new Error('IndexedDB no está soportado en este navegador'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);
    let settled = false;

    const timeoutId = setTimeout(() => {
      if (!settled) {
        settled = true;
        dbPromise = null;
        reject(new Error('IndexedDB open timed out (posible pestaña antigua abierta)'));
      }
    }, 3500);

    request.onblocked = () => {
      console.warn('IndexedDB upgrade blocked by another open tab; using fallback until closed');
    };

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;

      if (!db.objectStoreNames.contains(STORE_READINGS)) {
        const readingsStore = db.createObjectStore(STORE_READINGS, { keyPath: 'id' });
        readingsStore.createIndex('date', 'date', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }

      if (!db.objectStoreNames.contains(STORE_BILLS)) {
        const billsStore = db.createObjectStore(STORE_BILLS, { keyPath: 'id' });
        billsStore.createIndex('periodKey', 'periodKey', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_VAULT)) {
        db.createObjectStore(STORE_VAULT, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => {
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      clearTimeout(timeoutId);
      const db = request.result;
      db.onclose = () => {
        dbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      dbPromise = null;
      reject(request.error);
    };
  });

  return dbPromise;
}

// ==========================================
// READINGS
// ==========================================

export async function dbGetAllReadings(): Promise<MeterReading[]> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_READINGS, 'readonly');
      const store = tx.objectStore(STORE_READINGS);
      const request = store.getAll();

      request.onsuccess = () => {
        const results = (request.result as MeterReading[]) || [];
        resolve(results.sort((a, b) => a.date.localeCompare(b.date)));
      };

      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.warn('Error reading from IndexedDB, falling back to localStorage', err);
    try {
      const saved = localStorage.getItem('meter_readings_v1');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  }
}

export async function dbClearAllReadings(): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_READINGS, 'readwrite');
      const store = tx.objectStore(STORE_READINGS);
      const request = store.clear();

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.error('Error clearing IndexedDB readings', err);
  }
}

export async function dbSaveReading(reading: MeterReading): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_READINGS, 'readwrite');
      const store = tx.objectStore(STORE_READINGS);
      const request = store.put(reading);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.error('Error saving reading to IndexedDB', err);
  }
}

export async function dbSaveAllReadings(readings: MeterReading[]): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_READINGS, 'readwrite');
      const store = tx.objectStore(STORE_READINGS);

      const clearReq = store.clear();
      clearReq.onsuccess = () => {
        for (const r of readings) {
          store.put(r);
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.error('Error batch saving readings to IndexedDB', err);
  }
}

export async function dbDeleteReading(id: string): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_READINGS, 'readwrite');
      const store = tx.objectStore(STORE_READINGS);
      const request = store.delete(id);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.error('Error deleting reading from IndexedDB', err);
  }
}

// ==========================================
// MONTHLY BILLS
// ==========================================

export async function dbGetAllBills(): Promise<MonthlyBill[]> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BILLS, 'readonly');
      const store = tx.objectStore(STORE_BILLS);
      const request = store.getAll();

      request.onsuccess = () => {
        const results = (request.result as MonthlyBill[]) || [];
        resolve(results.sort((a, b) => b.periodKey.localeCompare(a.periodKey)));
      };

      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.warn('Error reading bills from IndexedDB, falling back to localStorage', err);
    try {
      const saved = localStorage.getItem('meter_bills_v1');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  }
}

export async function dbSaveBill(bill: MonthlyBill): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BILLS, 'readwrite');
      const store = tx.objectStore(STORE_BILLS);
      const request = store.put(bill);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.error('Error saving bill to IndexedDB', err);
  }
}

export async function dbDeleteBill(id: string): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BILLS, 'readwrite');
      const store = tx.objectStore(STORE_BILLS);
      const request = store.delete(id);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.error('Error deleting bill from IndexedDB', err);
  }
}

export async function dbSaveAllBills(bills: MonthlyBill[]): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BILLS, 'readwrite');
      const store = tx.objectStore(STORE_BILLS);

      const clearReq = store.clear();
      clearReq.onsuccess = () => {
        for (const b of bills) {
          store.put(b);
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.error('Error batch saving bills to IndexedDB', err);
  }
}

export async function dbClearAllBills(): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BILLS, 'readwrite');
      const store = tx.objectStore(STORE_BILLS);
      const request = store.clear();

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.error('Error clearing IndexedDB bills', err);
  }
}

// ==========================================
// SETTINGS
// ==========================================

export async function dbGetSettings(): Promise<AppSettings> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_SETTINGS, 'readonly');
      const store = tx.objectStore(STORE_SETTINGS);
      const request = store.get('app_settings');

      request.onsuccess = () => {
        if (request.result && request.result.data) {
          resolve({ ...DEFAULT_SETTINGS, ...request.result.data });
        } else {
          try {
            const saved = localStorage.getItem('meter_settings_v1');
            if (saved) {
              const parsed = JSON.parse(saved);
              dbSaveSettings({ ...DEFAULT_SETTINGS, ...parsed }).catch(console.error);
              resolve({ ...DEFAULT_SETTINGS, ...parsed });
              return;
            }
          } catch {}
          resolve(DEFAULT_SETTINGS);
        }
      };

      request.onerror = () => resolve(DEFAULT_SETTINGS);
    });
  } catch (err) {
    console.warn('Error reading settings from IndexedDB', err);
    try {
      const saved = localStorage.getItem('meter_settings_v1');
      if (saved) return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
    } catch {}
    return DEFAULT_SETTINGS;
  }
}

export async function dbSaveSettings(settings: AppSettings): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_SETTINGS, 'readwrite');
      const store = tx.objectStore(STORE_SETTINGS);
      const request = store.put({ key: 'app_settings', data: settings });

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.error('Error saving settings to IndexedDB', err);
  }
}

// ==========================================
// VAULT SNAPSHOTS (ATOMIC MIRROR & UNDO)
// ==========================================

export async function dbGetVaultSnapshot(key = 'current'): Promise<StoredVaultRecord | null> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      if (!db.objectStoreNames.contains(STORE_VAULT)) {
        resolve(null);
        return;
      }
      const tx = db.transaction(STORE_VAULT, 'readonly');
      const store = tx.objectStore(STORE_VAULT);
      const request = store.get(key);

      request.onsuccess = () => {
        resolve(request.result?.data ?? null);
      };
      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function dbSaveVaultSnapshot(
  snapshot: StoredVaultRecord,
  key = 'current'
): Promise<boolean> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      if (!db.objectStoreNames.contains(STORE_VAULT)) {
        resolve(false);
        return;
      }
      const tx = db.transaction(STORE_VAULT, 'readwrite');
      const store = tx.objectStore(STORE_VAULT);
      const request = store.put({ key, data: snapshot });

      request.onsuccess = () => resolve(true);
      request.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export async function dbDeleteVaultSnapshot(key: string): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      if (!db.objectStoreNames.contains(STORE_VAULT)) {
        resolve();
        return;
      }
      const tx = db.transaction(STORE_VAULT, 'readwrite');
      const store = tx.objectStore(STORE_VAULT);
      const request = store.delete(key);
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}
