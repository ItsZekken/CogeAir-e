import { useState, useEffect, useMemo, useCallback } from 'react';
import type {
  MeterReading,
  MonthlyBill,
  AppSettings,
  ProcessedReading,
  DailyDataPoint,
} from '../types';
import { DEFAULT_SETTINGS } from '../data/seedData';
import {
  processReadings,
  generateDailySeries,
  calculateSummary,
  calculateWeekdayDistribution,
  getMonthName,
  getTodayLocalKey,
  groupSeriesByPeriod,
  calculateCycleProjection,
} from '../utils/calculations';
import type { PeriodSummary, WeekdayStats, MonthBucket } from '../utils/calculations';
import {
  buildBillCycleRecords,
  buildCostModel,
  analyzeBillDrivers,
  findPendingBillPeriod,
} from '../utils/billingModel';
import { generateFriendlyInsights } from '../utils/insights';
import {
  dbGetAllReadings,
  dbSaveReading,
  dbDeleteReading,
  dbSaveAllReadings,
  dbClearAllReadings,
  dbGetAllBills,
  dbSaveBill,
  dbDeleteBill,
  dbSaveAllBills,
  dbClearAllBills,
  dbGetSettings,
  dbSaveSettings,
} from '../utils/db';
import { exportToExcel, parseExcelFile, type ImportResult } from '../utils/excel';

const STORAGE_KEY_READINGS = 'meter_readings_v1';
const STORAGE_KEY_BILLS = 'meter_bills_v1';
const STORAGE_KEY_SETTINGS = 'meter_settings_v1';
const MIGRATION_V2_FLAG = 'meter_v2_migrated';

function sanitizeReadings(raw: unknown): MeterReading[] {
  if (!Array.isArray(raw)) return [];
  const valid: MeterReading[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<MeterReading>;
    const numVal = typeof rec.value === 'number' ? rec.value : Number(rec.value);
    if (typeof rec.date !== 'string' || !rec.date || isNaN(numVal) || numVal < 0) continue;
    valid.push({
      id: typeof rec.id === 'string' && rec.id ? rec.id : `rec-${rec.date}-${Math.round(numVal * 100)}`,
      date: rec.date,
      value: numVal,
      time: typeof rec.time === 'string' && rec.time ? rec.time : undefined,
      note: typeof rec.note === 'string' && rec.note ? rec.note : undefined,
    });
  }
  return valid.sort((a, b) => a.date.localeCompare(b.date));
}

function mergeReadingsNonDestructive(
  primary: MeterReading[],
  secondary: MeterReading[]
): MeterReading[] {
  const byDate = new Map<string, MeterReading>();
  for (const r of secondary) byDate.set(r.date, r);
  for (const r of primary) byDate.set(r.date, r);
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function safeWriteLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.error(`Failed to save ${key} to localStorage`, e);
  }
}

export interface SaveBillInput {
  id?: string;
  periodKey: string;
  totalAmount: number;
  billedKwh?: number;
  fixedCharges?: number;
  paid?: boolean;
  dueDate?: string;
  note?: string;
}

export function useMeterData() {
  const [readings, setReadings] = useState<MeterReading[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_READINGS);
      if (saved) {
        return sanitizeReadings(JSON.parse(saved));
      }
    } catch (e) {
      console.error('Failed to load readings from localStorage', e);
    }
    return [];
  });

  const [bills, setBills] = useState<MonthlyBill[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_BILLS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.error('Failed to load bills from localStorage', e);
    }
    return [];
  });

  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (saved) {
        return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
      }
    } catch (e) {
      console.error('Failed to load settings', e);
    }
    return DEFAULT_SETTINGS;
  });

  const [isDbLoaded, setIsDbLoaded] = useState(false);

  // Initialize cleanly from IndexedDB v2 on startup
  useEffect(() => {
    let active = true;
    async function loadFromDB() {
      try {
        const [dbReadings, dbBills, dbSettings] = await Promise.all([
          dbGetAllReadings(),
          dbGetAllBills(),
          dbGetSettings(),
        ]);

        if (!active) return;

        const cleanDbReadings = sanitizeReadings(dbReadings);
        let localReadings: MeterReading[] = [];
        try {
          const localSaved = localStorage.getItem(STORAGE_KEY_READINGS);
          if (localSaved) localReadings = sanitizeReadings(JSON.parse(localSaved));
        } catch {}

        const alreadyMigrated = (() => {
          try {
            return Boolean(localStorage.getItem(MIGRATION_V2_FLAG));
          } catch {
            return true;
          }
        })();

        if (!alreadyMigrated) {
          // One-time v1 -> v2 safety union: never lose a reading from either store
          const merged = mergeReadingsNonDestructive(cleanDbReadings, localReadings);
          if (merged.length > 0) {
            setReadings(merged);
            safeWriteLocal(STORAGE_KEY_READINGS, merged);
            if (merged.length !== cleanDbReadings.length) {
              dbSaveAllReadings(merged).catch(console.error);
            }
          }
          try {
            localStorage.setItem(MIGRATION_V2_FLAG, 'true');
          } catch {}
        } else if (cleanDbReadings.length > 0) {
          setReadings(cleanDbReadings);
        } else if (localReadings.length > 0) {
          // Recover from localStorage if IndexedDB was cleared by the OS/browser
          setReadings(localReadings);
          dbSaveAllReadings(localReadings).catch(console.error);
        }

        if (dbBills.length > 0) {
          setBills(dbBills);
        } else {
          try {
            const localBills = localStorage.getItem(STORAGE_KEY_BILLS);
            if (localBills) {
              const parsed = JSON.parse(localBills);
              if (Array.isArray(parsed) && parsed.length > 0) {
                setBills(parsed);
                dbSaveAllBills(parsed).catch(console.error);
              }
            }
          } catch {}
        }

        if (dbSettings) {
          setSettings(dbSettings);
        }
      } catch (err) {
        console.warn('Could not initialize from IndexedDB, using localStorage fallback', err);
      } finally {
        if (active) setIsDbLoaded(true);
      }
    }

    loadFromDB();
    return () => {
      active = false;
    };
  }, []);

  // Mirror state to localStorage for instant boot & fallback
  useEffect(() => {
    if (!isDbLoaded) return;
    try {
      localStorage.setItem(STORAGE_KEY_READINGS, JSON.stringify(readings));
    } catch (e) {
      console.error('Failed to save readings to localStorage', e);
    }
  }, [readings, isDbLoaded]);

  useEffect(() => {
    if (!isDbLoaded) return;
    try {
      localStorage.setItem(STORAGE_KEY_BILLS, JSON.stringify(bills));
    } catch (e) {
      console.error('Failed to save bills to localStorage', e);
    }
  }, [bills, isDbLoaded]);

  useEffect(() => {
    if (!isDbLoaded) return;
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
    } catch (e) {
      console.error('Failed to save settings to localStorage', e);
    }
    dbSaveSettings(settings).catch(console.error);
  }, [settings, isDbLoaded]);

  // Theme & Large Text application (including system preference live listener + theme-color meta)
  useEffect(() => {
    const root = document.documentElement;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const isDark =
        settings.theme === 'dark' || (settings.theme === 'system' && mediaQuery.matches);
      root.classList.toggle('dark', isDark);

      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute('content', isDark ? '#0b0f17' : '#f8fafc');
      }
    };

    applyTheme();
    root.classList.toggle('text-large', Boolean(settings.largeText));

    if (settings.theme === 'system') {
      mediaQuery.addEventListener('change', applyTheme);
      return () => mediaQuery.removeEventListener('change', applyTheme);
    }
  }, [settings.theme, settings.largeText]);

  // ==========================================
  // CRUD ACTIONS — READINGS (Atomic IndexedDB + Immediate localStorage)
  // ==========================================
  const addReading = useCallback(
    (data: { date: string; value: number; time?: string; note?: string }) => {
      const newReading: MeterReading = {
        id: `rec-${data.date}-${Date.now()}`,
        ...data,
      };
      setReadings((prev) => {
        const replaced = prev.filter((r) => r.date === data.date);
        for (const old of replaced) {
          dbDeleteReading(old.id).catch(console.error);
        }
        dbSaveReading(newReading).catch(console.error);
        const filtered = prev.filter((r) => r.date !== data.date);
        const next = [...filtered, newReading].sort((a, b) => a.date.localeCompare(b.date));
        safeWriteLocal(STORAGE_KEY_READINGS, next);
        return next;
      });
    },
    []
  );

  const updateReading = useCallback((id: string, updated: Partial<MeterReading>) => {
    setReadings((prev) => {
      const next = prev
        .map((r) => {
          if (r.id !== id) return r;
          const merged = { ...r, ...updated };
          dbSaveReading(merged).catch(console.error);
          return merged;
        })
        .sort((a, b) => a.date.localeCompare(b.date));
      safeWriteLocal(STORAGE_KEY_READINGS, next);
      return next;
    });
  }, []);

  const deleteReading = useCallback((id: string) => {
    dbDeleteReading(id).catch(console.error);
    setReadings((prev) => {
      const next = prev.filter((r) => r.id !== id);
      safeWriteLocal(STORAGE_KEY_READINGS, next);
      return next;
    });
  }, []);

  // ==========================================
  // CRUD ACTIONS — MONTHLY BILLS
  // ==========================================
  const saveBill = useCallback((input: SaveBillInput) => {
    const nowIso = new Date().toISOString();
    setBills((prev) => {
      const existing = prev.find(
        (b) => (input.id && b.id === input.id) || b.periodKey === input.periodKey
      );
      const record: MonthlyBill = {
        id: existing ? existing.id : `bill-${input.periodKey}-${Date.now()}`,
        periodKey: input.periodKey,
        totalAmount: Math.round(input.totalAmount),
        billedKwh: input.billedKwh && input.billedKwh > 0 ? Number(input.billedKwh.toFixed(2)) : undefined,
        fixedCharges:
          input.fixedCharges && input.fixedCharges > 0 ? Math.round(input.fixedCharges) : undefined,
        paid: input.paid ?? existing?.paid ?? false,
        dueDate: input.dueDate || undefined,
        note: input.note?.trim() || undefined,
        createdAt: existing ? existing.createdAt : nowIso,
        updatedAt: nowIso,
      };

      const toRemove = prev.filter((b) => b.id !== record.id && b.periodKey === record.periodKey);
      for (const old of toRemove) {
        dbDeleteBill(old.id).catch(console.error);
      }

      dbSaveBill(record).catch(console.error);

      const filtered = prev.filter((b) => b.id !== record.id && b.periodKey !== record.periodKey);
      const next = [...filtered, record].sort((a, b) => b.periodKey.localeCompare(a.periodKey));
      safeWriteLocal(STORAGE_KEY_BILLS, next);
      return next;
    });
  }, []);

  const deleteBill = useCallback((id: string) => {
    dbDeleteBill(id).catch(console.error);
    setBills((prev) => {
      const next = prev.filter((b) => b.id !== id);
      safeWriteLocal(STORAGE_KEY_BILLS, next);
      return next;
    });
  }, []);

  const toggleBillPaid = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    setBills((prev) => {
      const next = prev.map((b) => {
        if (b.id !== id) return b;
        const updated = { ...b, paid: !b.paid, updatedAt: nowIso };
        dbSaveBill(updated).catch(console.error);
        return updated;
      });
      safeWriteLocal(STORAGE_KEY_BILLS, next);
      return next;
    });
  }, []);

  // ==========================================
  // SETTINGS & RESET
  // ==========================================
  const updateSettings = useCallback((newPartial: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...newPartial };
      safeWriteLocal(STORAGE_KEY_SETTINGS, next);
      dbSaveSettings(next).catch(console.error);
      return next;
    });
  }, []);

  const resetToDefault = useCallback(() => {
    setReadings([]);
    setBills([]);
    setSettings(DEFAULT_SETTINGS);
    dbClearAllReadings().catch(console.error);
    dbClearAllBills().catch(console.error);
    dbSaveSettings(DEFAULT_SETTINGS).catch(console.error);
    try {
      localStorage.removeItem(STORAGE_KEY_READINGS);
      localStorage.removeItem(STORAGE_KEY_BILLS);
      localStorage.removeItem(STORAGE_KEY_SETTINGS);
    } catch {}
  }, []);

  // ==========================================
  // DERIVED ANALYTICS & CALIBRATED MODEL
  // ==========================================
  const processedReadings: ProcessedReading[] = useMemo(() => {
    return processReadings(readings);
  }, [readings]);

  // Display series respects user toggle for skipped days
  const dailySeries: DailyDataPoint[] = useMemo(() => {
    return generateDailySeries(processedReadings, settings.interpolateSkippedDays);
  }, [processedReadings, settings.interpolateSkippedDays]);

  // Canonical interpolated series guarantees accurate cycle math & day counts
  const canonicalDailySeries: DailyDataPoint[] = useMemo(() => {
    return generateDailySeries(processedReadings, true);
  }, [processedReadings]);

  const totalSummary: PeriodSummary = useMemo(() => {
    return calculateSummary(canonicalDailySeries);
  }, [canonicalDailySeries]);

  const latestProcessed = useMemo(() => {
    if (processedReadings.length === 0) return null;
    return processedReadings[processedReadings.length - 1];
  }, [processedReadings]);

  // Canonical buckets (accurate day count & totals for projections and bill calibration)
  const canonicalMonths: MonthBucket[] = useMemo(() => {
    return groupSeriesByPeriod(canonicalDailySeries, settings.billingCutoffDay);
  }, [canonicalDailySeries, settings.billingCutoffDay]);

  // Chart buckets (respects visual interpolation preference while attaching accurate summary)
  const availableMonths: MonthBucket[] = useMemo(() => {
    const displayBuckets = groupSeriesByPeriod(dailySeries, settings.billingCutoffDay);
    const canonMap = new Map(canonicalMonths.map((m) => [m.key, m]));
    return displayBuckets.map((bucket) => {
      const canon = canonMap.get(bucket.key);
      return canon
        ? {
            ...bucket,
            summary: canon.summary,
          }
        : bucket;
    });
  }, [dailySeries, canonicalMonths, settings.billingCutoffDay]);

  const activeMonthData = useMemo(() => {
    if (canonicalMonths.length === 0) return null;
    return canonicalMonths[0];
  }, [canonicalMonths]);

  const activeMonthSummary: PeriodSummary = useMemo(() => {
    return activeMonthData ? activeMonthData.summary : calculateSummary([]);
  }, [activeMonthData]);

  const activeMonthName = useMemo(() => {
    if (activeMonthData) return activeMonthData.name;
    const today = getTodayLocalKey();
    return getMonthName(today.slice(0, 7));
  }, [activeMonthData]);

  // Monthly Bills + Calibrated Cost Model
  const billRecords = useMemo(() => {
    return buildBillCycleRecords(bills, canonicalMonths, settings);
  }, [bills, canonicalMonths, settings]);

  const costModel = useMemo(() => {
    return buildCostModel(billRecords, settings);
  }, [billRecords, settings]);

  const billDrivers = useMemo(() => {
    return analyzeBillDrivers(billRecords, settings.currency);
  }, [billRecords, settings.currency]);

  const pendingBillPeriod = useMemo(() => {
    return findPendingBillPeriod(
      canonicalMonths,
      bills,
      getTodayLocalKey(),
      settings.billingCutoffDay
    );
  }, [canonicalMonths, bills, settings.billingCutoffDay]);

  // Active cycle projection powered by calibrated cost model
  const currentProjection = useMemo(() => {
    return calculateCycleProjection(activeMonthData, settings, costModel);
  }, [activeMonthData, settings, costModel]);

  const weekdayStats: WeekdayStats[] = useMemo(() => {
    return calculateWeekdayDistribution(canonicalDailySeries);
  }, [canonicalDailySeries]);

  const insights = useMemo(() => {
    return generateFriendlyInsights({
      dailySeries: canonicalDailySeries,
      weekdayStats,
      projection: currentProjection,
      billRecords,
      billDrivers,
      settings,
    });
  }, [canonicalDailySeries, weekdayStats, currentProjection, billRecords, billDrivers, settings]);

  // ==========================================
  // IMPORT / EXPORT (JSON v2 & Excel 2 sheets)
  // ==========================================
  const exportToJson = useCallback(() => {
    const backupPayload = {
      app: 'seguimiento-luz',
      version: 2,
      exportedAt: new Date().toISOString(),
      settings,
      readings,
      bills,
    };
    const dataStr =
      'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(backupPayload, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `respaldo-luz-${getTodayLocalKey()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  }, [readings, bills, settings]);

  const importFromJson = useCallback((jsonString: string) => {
    try {
      const parsed = JSON.parse(jsonString);
      let incomingReadings: MeterReading[] | null = null;
      let incomingBills: MonthlyBill[] | null = null;

      if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0].value === 'number') {
        incomingReadings = parsed;
      } else if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.readings)) {
          incomingReadings = parsed.readings;
        }
        if (Array.isArray(parsed.bills)) {
          incomingBills = parsed.bills;
        }
        if (parsed.settings && typeof parsed.settings === 'object') {
          setSettings((prev) => ({ ...prev, ...parsed.settings }));
        }
      }

      let importedSomething = false;
      if (incomingReadings && incomingReadings.length > 0) {
        const sorted = sanitizeReadings(incomingReadings);
        if (sorted.length > 0) {
          setReadings(sorted);
          safeWriteLocal(STORAGE_KEY_READINGS, sorted);
          dbSaveAllReadings(sorted).catch(console.error);
          importedSomething = true;
        }
      }
      if (incomingBills && incomingBills.length > 0) {
        const sortedBills = [...incomingBills].sort((a, b) =>
          b.periodKey.localeCompare(a.periodKey)
        );
        setBills(sortedBills);
        safeWriteLocal(STORAGE_KEY_BILLS, sortedBills);
        dbSaveAllBills(sortedBills).catch(console.error);
        importedSomething = true;
      }

      return importedSomething;
    } catch (e) {
      console.error('Import JSON failed', e);
      return false;
    }
  }, []);

  const exportToExcelFile = useCallback(() => {
    exportToExcel(processedReadings, settings, billRecords, costModel.effectiveRate);
  }, [processedReadings, settings, billRecords, costModel.effectiveRate]);

  const importFromExcelFile = useCallback(async (file: File): Promise<ImportResult> => {
    const result = await parseExcelFile(file);
    if (result.success && result.imported.length > 0) {
      setReadings((prev) => {
        const map = new Map<string, MeterReading>();
        for (const item of prev) map.set(item.date, item);
        for (const item of result.imported) map.set(item.date, item);
        const merged = Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
        safeWriteLocal(STORAGE_KEY_READINGS, merged);
        dbSaveAllReadings(merged).catch(console.error);
        return merged;
      });
    }
    return result;
  }, []);

  return {
    readings,
    bills,
    settings,
    processedReadings,
    dailySeries,
    latestProcessed,
    availableMonths,
    canonicalMonths,
    activeMonthName,
    activeMonthSummary,
    currentProjection,
    totalSummary,
    weekdayStats,
    billRecords,
    costModel,
    billDrivers,
    pendingBillPeriod,
    insights,
    addReading,
    updateReading,
    deleteReading,
    saveBill,
    deleteBill,
    toggleBillPaid,
    updateSettings,
    resetToDefault,
    exportToJson,
    exportToExcelFile,
    importFromJson,
    importFromExcelFile,
  };
}
