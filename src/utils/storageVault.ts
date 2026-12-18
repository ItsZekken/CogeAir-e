import type { AppSettings, BackupMeta, MeterReading, MonthlyBill } from '../types';
import { DEFAULT_SETTINGS } from '../data/seedData';
import {
  dbGetAllBills,
  dbGetAllReadings,
  dbGetSettings,
  dbGetVaultSnapshot,
  dbSaveAllBills,
  dbSaveAllReadings,
  dbSaveSettings,
  dbSaveVaultSnapshot,
  dbDeleteVaultSnapshot,
  type StoredVaultRecord,
} from './db';
import { sanitizeBills, sanitizeReadings } from './backupMerge';

export const STORAGE_KEY_READINGS = 'meter_readings_v1';
export const STORAGE_KEY_BILLS = 'meter_bills_v1';
export const STORAGE_KEY_SETTINGS = 'meter_settings_v1';
export const STORAGE_KEY_VAULT = 'coge_aire_vault_v3';
export const STORAGE_KEY_PRE_IMPORT = 'coge_aire_pre_import_v3';

const CACHE_MIRROR_NAME = 'coge-aire-data-backup-v1';
const CACHE_MIRROR_URL = '/__coge_aire_vault_v3.json';

export const DEFAULT_BACKUP_META: BackupMeta = {
  lastBackupAt: null,
  changesSinceBackup: 0,
  backupReminderDismissedUntil: null,
};

function safeReadLocalJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function safeWriteLocal(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    console.error(`Failed to save ${key} to localStorage`, e);
    return false;
  }
}

function normalizeVault(raw: Partial<StoredVaultRecord> | null | undefined): StoredVaultRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const readings = sanitizeReadings(raw.readings);
  const bills = sanitizeBills(raw.bills);
  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {}),
  };
  const meta: BackupMeta = {
    ...DEFAULT_BACKUP_META,
    ...(raw.meta && typeof raw.meta === 'object' ? raw.meta : {}),
  };
  const revision = typeof raw.revision === 'number' && !isNaN(raw.revision) ? raw.revision : 0;
  const updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : '';

  return {
    version: 3,
    app: 'seguimiento-luz',
    updatedAt,
    revision,
    readings,
    bills,
    settings,
    meta,
  };
}

function vaultHasUserData(v: StoredVaultRecord | null): boolean {
  if (!v) return false;
  return v.readings.length > 0 || v.bills.length > 0;
}

/**
 * Synchronous boot snapshot from localStorage so UI renders instantly without flicker.
 */
export function readLocalBootVault(): StoredVaultRecord {
  const savedVault = normalizeVault(safeReadLocalJson<StoredVaultRecord>(STORAGE_KEY_VAULT));
  if (savedVault && (vaultHasUserData(savedVault) || savedVault.revision > 0)) {
    return savedVault;
  }

  // Fallback to legacy v1/v2 localStorage keys
  const readings = sanitizeReadings(safeReadLocalJson(STORAGE_KEY_READINGS));
  const bills = sanitizeBills(safeReadLocalJson(STORAGE_KEY_BILLS));
  const savedSettings = safeReadLocalJson<Partial<AppSettings>>(STORAGE_KEY_SETTINGS);
  const settings: AppSettings = { ...DEFAULT_SETTINGS, ...(savedSettings || {}) };

  return {
    version: 3,
    app: 'seguimiento-luz',
    updatedAt: '',
    revision: 0,
    readings,
    bills,
    settings,
    meta: { ...DEFAULT_BACKUP_META },
  };
}

async function readCacheMirrorVault(): Promise<StoredVaultRecord | null> {
  try {
    if (typeof window === 'undefined' || !('caches' in window)) return null;
    const cache = await caches.open(CACHE_MIRROR_NAME);
    const resp = await cache.match(CACHE_MIRROR_URL);
    if (!resp) return null;
    const json = (await resp.json()) as Partial<StoredVaultRecord>;
    return normalizeVault(json);
  } catch {
    return null;
  }
}

async function writeCacheMirrorVault(snapshot: StoredVaultRecord): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !('caches' in window)) return false;
    const cache = await caches.open(CACHE_MIRROR_NAME);
    const body = JSON.stringify(snapshot);
    await cache.put(
      CACHE_MIRROR_URL,
      new Response(body, {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Vault-Revision': String(snapshot.revision),
        },
      })
    );
    return true;
  } catch {
    return false;
  }
}

function unionReadings(lists: MeterReading[][]): MeterReading[] {
  const byDate = new Map<string, MeterReading>();
  for (const list of lists) {
    for (const r of list) {
      const prev = byDate.get(r.date);
      if (!prev) {
        byDate.set(r.date, r);
      } else {
        byDate.set(r.date, {
          ...prev,
          ...r,
          time: r.time || prev.time,
          note: r.note || prev.note,
          isCutoff: r.isCutoff || prev.isCutoff ? true : undefined,
        });
      }
    }
  }
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function unionBills(lists: MonthlyBill[][]): MonthlyBill[] {
  const byKey = new Map<string, MonthlyBill>();
  for (const list of lists) {
    for (const b of list) {
      const k = b.cutoffDate || b.periodKey;
      const prev = byKey.get(k);
      if (!prev || (b.updatedAt || '') >= (prev.updatedAt || '')) {
        byKey.set(k, b);
      }
    }
  }
  return Array.from(byKey.values()).sort((a, b) => {
    const aKey = a.cutoffDate || `${a.periodKey}-28`;
    const bKey = b.cutoffDate || `${b.periodKey}-28`;
    return bKey.localeCompare(aKey);
  });
}

/**
 * Pure vault selector across multiple independent storage mirrors (IndexedDB, localStorage,
 * Cache Storage, and legacy v1/v2 stores). Guarantees an empty/wiped store never overwrites
 * a populated surviving mirror.
 */
export function selectBestVault(candidates: {
  idbVault: StoredVaultRecord | null;
  localVault: StoredVaultRecord | null;
  cacheVault: StoredVaultRecord | null;
  legacyIdb: { readings: MeterReading[]; bills: MonthlyBill[]; settings: AppSettings | null };
  legacyLocal: { readings: MeterReading[]; bills: MonthlyBill[]; settings: Partial<AppSettings> | null };
}): { vault: StoredVaultRecord; recoveredFromMirror: boolean; needsResync: boolean } {
  const versioned = [candidates.idbVault, candidates.localVault, candidates.cacheVault].filter(
    (v): v is StoredVaultRecord => v !== null && v.revision > 0
  );

  const primaryEmptyButCacheAlive =
    !vaultHasUserData(candidates.idbVault) &&
    !vaultHasUserData(candidates.localVault) &&
    candidates.legacyIdb.readings.length === 0 &&
    candidates.legacyLocal.readings.length === 0 &&
    vaultHasUserData(candidates.cacheVault);

  const idbEmptyButLocalAlive =
    !vaultHasUserData(candidates.idbVault) &&
    candidates.legacyIdb.readings.length === 0 &&
    (vaultHasUserData(candidates.localVault) || candidates.legacyLocal.readings.length > 0);

  if (versioned.length > 0) {
    // Prefer populated stores over empty ones unless a newer explicit reset revision exists across stores
    const populated = versioned.filter(vaultHasUserData);
    const pool = populated.length > 0 ? populated : versioned;

    pool.sort((a, b) => {
      if (b.revision !== a.revision) return b.revision - a.revision;
      return b.updatedAt.localeCompare(a.updatedAt);
    });

    const winner = pool[0];

    // Check if any store is behind winner (needs resync)
    const minRev = Math.min(
      candidates.idbVault?.revision ?? 0,
      candidates.localVault?.revision ?? 0,
      candidates.cacheVault?.revision ?? 0
    );
    const needsResync = minRev < winner.revision;

    return {
      vault: winner,
      recoveredFromMirror: primaryEmptyButCacheAlive || idbEmptyButLocalAlive,
      needsResync,
    };
  }

  // First-time upgrade from legacy v1/v2 stores -> non-destructive union of everything found!
  const mergedReadings = unionReadings([
    candidates.legacyLocal.readings,
    candidates.legacyIdb.readings,
  ]);
  const mergedBills = unionBills([candidates.legacyLocal.bills, candidates.legacyIdb.bills]);
  const mergedSettings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...(candidates.legacyLocal.settings || {}),
    ...(candidates.legacyIdb.settings || {}),
    billingCutoffDay:
      candidates.legacyIdb.settings?.billingCutoffDay ??
      candidates.legacyLocal.settings?.billingCutoffDay,
  };

  const hasAnyLegacy = mergedReadings.length > 0 || mergedBills.length > 0;
  const vault: StoredVaultRecord = {
    version: 3,
    app: 'seguimiento-luz',
    updatedAt: hasAnyLegacy ? new Date().toISOString() : '',
    revision: hasAnyLegacy ? 1 : 0,
    readings: mergedReadings,
    bills: mergedBills,
    settings: mergedSettings,
    meta: { ...DEFAULT_BACKUP_META },
  };

  return {
    vault,
    recoveredFromMirror: false,
    needsResync: hasAnyLegacy,
  };
}

/**
 * Loads and reconciles all 3 browser persistence layers on app startup.
 */
export async function loadReconciledVault(): Promise<{
  vault: StoredVaultRecord;
  recoveredFromMirror: boolean;
}> {
  const [idbVaultRaw, cacheVault, legacyIdbReadings, legacyIdbBills, legacyIdbSettings] =
    await Promise.all([
      dbGetVaultSnapshot('current'),
      readCacheMirrorVault(),
      dbGetAllReadings(),
      dbGetAllBills(),
      dbGetSettings(),
    ]);

  const localVault = normalizeVault(safeReadLocalJson<StoredVaultRecord>(STORAGE_KEY_VAULT));
  const legacyLocalReadings = sanitizeReadings(safeReadLocalJson(STORAGE_KEY_READINGS));
  const legacyLocalBills = sanitizeBills(safeReadLocalJson(STORAGE_KEY_BILLS));
  const legacyLocalSettings = safeReadLocalJson<Partial<AppSettings>>(STORAGE_KEY_SETTINGS);

  const { vault, recoveredFromMirror, needsResync } = selectBestVault({
    idbVault: normalizeVault(idbVaultRaw),
    localVault,
    cacheVault,
    legacyIdb: {
      readings: sanitizeReadings(legacyIdbReadings),
      bills: sanitizeBills(legacyIdbBills),
      settings: legacyIdbSettings,
    },
    legacyLocal: {
      readings: legacyLocalReadings,
      bills: legacyLocalBills,
      settings: legacyLocalSettings,
    },
  });

  if (needsResync || recoveredFromMirror) {
    await persistFullVault(vault);
  }

  return { vault, recoveredFromMirror };
}

/**
 * Atomically mirrors the full app vault to ALL 3 independent storage layers:
 * 1. localStorage (instant sync boot + legacy keys)
 * 2. IndexedDB (atomic vault record + legacy object stores)
 * 3. Cache Storage API (survives partial browser data clears)
 */
export async function persistFullVault(snapshot: StoredVaultRecord): Promise<void> {
  // 1. Synchronous localStorage write first (never lost if user immediately closes tab)
  safeWriteLocal(STORAGE_KEY_VAULT, snapshot);
  safeWriteLocal(STORAGE_KEY_READINGS, snapshot.readings);
  safeWriteLocal(STORAGE_KEY_BILLS, snapshot.bills);
  safeWriteLocal(STORAGE_KEY_SETTINGS, snapshot.settings);

  // 2 & 3. Asynchronous IndexedDB + Cache Storage writes in parallel
  await Promise.allSettled([
    dbSaveVaultSnapshot(snapshot, 'current'),
    dbSaveAllReadings(snapshot.readings),
    dbSaveAllBills(snapshot.bills),
    dbSaveSettings(snapshot.settings),
    writeCacheMirrorVault(snapshot),
  ]);
}

export async function savePreImportSnapshot(snapshot: StoredVaultRecord): Promise<void> {
  safeWriteLocal(STORAGE_KEY_PRE_IMPORT, snapshot);
  await dbSaveVaultSnapshot(snapshot, 'pre_import_backup');
}

export async function loadPreImportSnapshot(): Promise<StoredVaultRecord | null> {
  const fromLocal = normalizeVault(safeReadLocalJson<StoredVaultRecord>(STORAGE_KEY_PRE_IMPORT));
  if (fromLocal) return fromLocal;
  return normalizeVault(await dbGetVaultSnapshot('pre_import_backup'));
}

export async function clearPreImportSnapshot(): Promise<void> {
  try {
    localStorage.removeItem(STORAGE_KEY_PRE_IMPORT);
  } catch {}
  await dbDeleteVaultSnapshot('pre_import_backup');
}

/**
 * Requests browser Persistent Storage so Android Chrome won't silently evict app data
 * under storage pressure, and returns storage usage estimate if available.
 */
export async function requestPersistentStorage(): Promise<{
  isPersisted: boolean | null;
  storageUsageKb?: number;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { isPersisted: null };
  }
  let isPersisted: boolean | null = null;
  try {
    if (typeof navigator.storage.persisted === 'function') {
      const already = await navigator.storage.persisted();
      if (already) {
        isPersisted = true;
      } else if (typeof navigator.storage.persist === 'function') {
        isPersisted = await navigator.storage.persist();
      }
    }
  } catch {
    isPersisted = null;
  }

  let storageUsageKb: number | undefined;
  try {
    if (typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number') {
        storageUsageKb = Math.max(1, Math.round(est.usage / 1024));
      }
    }
  } catch {}

  return { isPersisted, storageUsageKb };
}

/**
 * Triggers a clean Blob file download (reliable across mobile Android/iOS browsers).
 */
export function downloadJsonFile(filename: string, payload: unknown): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Shares the JSON backup file via native mobile share sheet (e.g. WhatsApp -> Son / Self)
 * when supported, gracefully falling back to direct file download.
 */
export async function shareOrDownloadBackupFile(
  filename: string,
  payload: unknown
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const json = JSON.stringify(payload, null, 2);
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([json], filename, { type: 'application/json' });
      const canShareFiles =
        typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
      if (canShareFiles) {
        await navigator.share({
          title: 'Respaldo Coge Air-e',
          text: 'Copia de seguridad de mis lecturas y recibos de luz (Coge Air-e).',
          files: [file],
        });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to standard file download
    }
  }

  downloadJsonFile(filename, payload);
  return 'downloaded';
}
