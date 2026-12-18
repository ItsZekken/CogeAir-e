import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import type {
  MeterReading,
  MonthlyBill,
  AppSettings,
  ProcessedReading,
  DailyDataPoint,
  BackupMeta,
  BillingPeriodInfo,
  StorageProtectionStatus,
} from '../types';
import { DEFAULT_SETTINGS } from '../data/seedData';
import {
  addDays,
  buildCycleTimeline,
  collectExplicitCutoffs,
  processReadings,
  generateDailySeries,
  calculateSummary,
  calculateWeekdayDistribution,
  getMonthName,
  getTodayLocalKey,
  groupSeriesByPeriod,
  calculateCycleProjection,
  resolvePeriodForDate,
  type ExplicitCutoffInput,
  type PeriodSummary,
  type WeekdayStats,
  type MonthBucket,
} from '../utils/calculations';
import {
  buildBillCycleRecords,
  buildCostModel,
  analyzeBillDrivers,
  findPendingBillPeriod,
} from '../utils/billingModel';
import { generateFriendlyInsights } from '../utils/insights';
import {
  mergeBackupsNonDestructive,
  parseBackupJson,
  type RejectedAnomaly,
} from '../utils/backupMerge';
import {
  clearPreImportSnapshot,
  DEFAULT_BACKUP_META,
  downloadJsonFile,
  loadPreImportSnapshot,
  loadReconciledVault,
  persistFullVault,
  readLocalBootVault,
  requestPersistentStorage,
  savePreImportSnapshot,
  shareOrDownloadBackupFile,
} from '../utils/storageVault';
import type { StoredVaultRecord } from '../utils/db';
import { exportToExcel, parseExcelFile, type ImportResult } from '../utils/excel';

export interface SaveBillInput {
  id?: string;
  periodKey: string;
  cutoffDate?: string;
  startDate?: string;
  totalAmount: number;
  billedKwh?: number;
  fixedCharges?: number;
  paid?: boolean;
  dueDate?: string;
  note?: string;
}

export interface JsonImportReport {
  success: boolean;
  message: string;
  addedReadings: number;
  updatedReadings: number;
  addedBills: number;
  updatedBills: number;
  rejectedAnomalies: RejectedAnomaly[];
}

function computeShouldRemindBackup(readingsCount: number, meta: BackupMeta): boolean {
  if (readingsCount < 3) return false;
  const now = new Date();
  if (meta.backupReminderDismissedUntil) {
    const dismissedUntil = new Date(meta.backupReminderDismissedUntil);
    if (!isNaN(dismissedUntil.getTime()) && now < dismissedUntil) {
      return false;
    }
  }

  // Remind if user added >= 5 changes without backing up
  if (meta.changesSinceBackup >= 5) return true;

  // Or if never backed up yet and already has >= 3 readings
  if (!meta.lastBackupAt) return true;

  // Or if > 7 days since last backup AND there is at least 1 new change
  if (meta.changesSinceBackup > 0) {
    const last = new Date(meta.lastBackupAt);
    if (!isNaN(last.getTime())) {
      const daysSince = (now.getTime() - last.getTime()) / (1000 * 60 * 60 * 24);
      if (daysSince >= 7) return true;
    }
  }

  return false;
}

export function useMeterData() {
  const initialVault = useMemo(() => readLocalBootVault(), []);
  const vaultRef = useRef<StoredVaultRecord>(initialVault);

  const [readings, setReadings] = useState<MeterReading[]>(initialVault.readings);
  const [bills, setBills] = useState<MonthlyBill[]>(initialVault.bills);
  const [settings, setSettings] = useState<AppSettings>(initialVault.settings);
  const [backupMeta, setBackupMeta] = useState<BackupMeta>(initialVault.meta);

  const [isPersisted, setIsPersisted] = useState<boolean | null>(null);
  const [storageUsageKb, setStorageUsageKb] = useState<number | undefined>(undefined);
  const [recoveredFromMirror, setRecoveredFromMirror] = useState(false);
  const [canUndoLastImport, setCanUndoLastImport] = useState(false);

  const commitVault = useCallback(
    (
      updater: (current: StoredVaultRecord) => {
        readings?: MeterReading[];
        bills?: MonthlyBill[];
        settings?: AppSettings;
        meta?: BackupMeta;
      },
      options?: { bumpChanges?: boolean }
    ) => {
      const prev = vaultRef.current;
      const patch = updater(prev);
      const nextReadings = patch.readings ?? prev.readings;
      const nextBills = patch.bills ?? prev.bills;
      const nextSettings = patch.settings ?? prev.settings;
      const baseMeta = patch.meta ?? prev.meta;
      const nextMeta: BackupMeta = options?.bumpChanges
        ? {
            ...baseMeta,
            changesSinceBackup: baseMeta.changesSinceBackup + 1,
          }
        : baseMeta;

      const nextVault: StoredVaultRecord = {
        version: 3,
        app: 'seguimiento-luz',
        updatedAt: new Date().toISOString(),
        revision: prev.revision + 1,
        readings: nextReadings,
        bills: nextBills,
        settings: nextSettings,
        meta: nextMeta,
      };

      vaultRef.current = nextVault;
      setReadings(nextReadings);
      setBills(nextBills);
      setSettings(nextSettings);
      setBackupMeta(nextMeta);

      persistFullVault(nextVault).catch((err) => {
        console.error('Failed to mirror vault to all stores', err);
      });
    },
    []
  );

  // Startup: Reconcile all 3 storage layers (IndexedDB + localStorage + Cache Storage)
  // and request browser Persistent Storage
  useEffect(() => {
    let active = true;

    async function hydrate() {
      try {
        const [{ vault, recoveredFromMirror: recovered }, storageInfo, preImport] =
          await Promise.all([
            loadReconciledVault(),
            requestPersistentStorage(),
            loadPreImportSnapshot(),
          ]);

        if (!active) return;

        // Only replace local boot state if reconciled vault is newer or richer
        const current = vaultRef.current;
        if (
          vault.revision > current.revision ||
          (vault.revision === current.revision &&
            vault.readings.length + vault.bills.length >
              current.readings.length + current.bills.length) ||
          recovered
        ) {
          vaultRef.current = vault;
          setReadings(vault.readings);
          setBills(vault.bills);
          setSettings(vault.settings);
          setBackupMeta(vault.meta);
        }

        if (recovered) {
          setRecoveredFromMirror(true);
        }
        setIsPersisted(storageInfo.isPersisted);
        setStorageUsageKb(storageInfo.storageUsageKb);
        setCanUndoLastImport(Boolean(preImport));
      } catch (err) {
        console.warn('Could not reconcile vault on startup', err);
      }
    }

    hydrate();
    return () => {
      active = false;
    };
  }, []);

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
  // CRUD ACTIONS — READINGS
  // ==========================================
  const addReading = useCallback(
    (data: { date: string; value: number; time?: string; note?: string; isCutoff?: boolean }) => {
      const newReading: MeterReading = {
        id: `rec-${data.date}-${Date.now()}`,
        date: data.date,
        value: Number(data.value.toFixed(2)),
        time: data.time,
        note: data.note,
        isCutoff: data.isCutoff ? true : undefined,
      };
      commitVault(
        (cur) => {
          const filtered = cur.readings.filter((r) => r.date !== data.date);
          const next = [...filtered, newReading].sort((a, b) => a.date.localeCompare(b.date));
          return { readings: next };
        },
        { bumpChanges: true }
      );
    },
    [commitVault]
  );

  const updateReading = useCallback(
    (id: string, updated: Partial<MeterReading>) => {
      commitVault(
        (cur) => {
          const next = cur.readings
            .map((r) => {
              if (r.id !== id) return r;
              const merged: MeterReading = {
                ...r,
                ...updated,
                isCutoff: updated.isCutoff !== undefined ? (updated.isCutoff ? true : undefined) : r.isCutoff,
              };
              return merged;
            })
            .sort((a, b) => a.date.localeCompare(b.date));
          return { readings: next };
        },
        { bumpChanges: true }
      );
    },
    [commitVault]
  );

  const deleteReading = useCallback(
    (id: string) => {
      commitVault(
        (cur) => ({
          readings: cur.readings.filter((r) => r.id !== id),
        }),
        { bumpChanges: true }
      );
    },
    [commitVault]
  );

  // ==========================================
  // CRUD ACTIONS — MONTHLY BILLS (WITH PER-CYCLE CUTOFF DATE)
  // ==========================================
  const saveBill = useCallback(
    (input: SaveBillInput) => {
      const nowIso = new Date().toISOString();
      commitVault(
        (cur) => {
          const existing = cur.bills.find(
            (b) =>
              (input.id && b.id === input.id) ||
              (input.cutoffDate && b.cutoffDate === input.cutoffDate) ||
              (!input.cutoffDate && b.periodKey === input.periodKey)
          );
          const record: MonthlyBill = {
            id: existing ? existing.id : `bill-${input.periodKey}-${Date.now()}`,
            periodKey: input.periodKey,
            cutoffDate: input.cutoffDate || undefined,
            startDate: input.startDate || undefined,
            totalAmount: Math.round(input.totalAmount),
            billedKwh:
              input.billedKwh && input.billedKwh > 0
                ? Number(input.billedKwh.toFixed(2))
                : undefined,
            fixedCharges:
              input.fixedCharges && input.fixedCharges > 0
                ? Math.round(input.fixedCharges)
                : undefined,
            paid: input.paid ?? existing?.paid ?? false,
            dueDate: input.dueDate || undefined,
            note: input.note?.trim() || undefined,
            createdAt: existing ? existing.createdAt : nowIso,
            updatedAt: nowIso,
          };

          const filtered = cur.bills.filter(
            (b) =>
              b.id !== record.id &&
              !(record.cutoffDate && b.cutoffDate === record.cutoffDate) &&
              !(b.periodKey === record.periodKey && !b.cutoffDate && !record.cutoffDate)
          );
          const next = [...filtered, record].sort((a, b) => {
            const aKey = a.cutoffDate || `${a.periodKey}-28`;
            const bKey = b.cutoffDate || `${b.periodKey}-28`;
            return bKey.localeCompare(aKey);
          });
          return { bills: next };
        },
        { bumpChanges: true }
      );
    },
    [commitVault]
  );

  const deleteBill = useCallback(
    (id: string) => {
      commitVault(
        (cur) => ({
          bills: cur.bills.filter((b) => b.id !== id),
        }),
        { bumpChanges: true }
      );
    },
    [commitVault]
  );

  const toggleBillPaid = useCallback(
    (id: string) => {
      const nowIso = new Date().toISOString();
      commitVault(
        (cur) => ({
          bills: cur.bills.map((b) =>
            b.id === id ? { ...b, paid: !b.paid, updatedAt: nowIso } : b
          ),
        }),
        { bumpChanges: true }
      );
    },
    [commitVault]
  );

  // ==========================================
  // SETTINGS & SAFE RESET
  // ==========================================
  const updateSettings = useCallback(
    (newPartial: Partial<AppSettings>) => {
      commitVault((cur) => ({
        settings: { ...cur.settings, ...newPartial },
      }));
    },
    [commitVault]
  );

  const resetToDefault = useCallback(async () => {
    // Always preserve a pre-reset safety snapshot in case of accidental wipe
    if (vaultRef.current.readings.length > 0 || vaultRef.current.bills.length > 0) {
      await savePreImportSnapshot(vaultRef.current);
      setCanUndoLastImport(true);
    }
    commitVault(() => ({
      readings: [],
      bills: [],
      settings: DEFAULT_SETTINGS,
      meta: { ...DEFAULT_BACKUP_META },
    }));
  }, [commitVault]);

  // ==========================================
  // DERIVED ANALYTICS & VARIABLE-CUTOFF CYCLES
  // ==========================================
  const todayStr = getTodayLocalKey();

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

  // Explicit per-cycle cutoff dates declared by Mom (from bills or cutoff-marked readings)
  const explicitCutoffs: ExplicitCutoffInput[] = useMemo(() => {
    return collectExplicitCutoffs(bills, readings);
  }, [bills, readings]);

  const latestReadingDate = useMemo(() => {
    return readings.length > 0 ? readings[readings.length - 1].date : undefined;
  }, [readings]);

  // Unified chronological timeline used everywhere (Dashboard, Bills, History)
  const cycleTimeline: BillingPeriodInfo[] = useMemo(() => {
    if (explicitCutoffs.length === 0) return [];
    return buildCycleTimeline(
      explicitCutoffs,
      settings.billingCutoffDay,
      latestReadingDate,
      todayStr
    );
  }, [explicitCutoffs, settings.billingCutoffDay, latestReadingDate, todayStr]);

  const getPeriodForDate = useCallback(
    (dateStr: string): BillingPeriodInfo => {
      return resolvePeriodForDate(dateStr, cycleTimeline, settings.billingCutoffDay);
    },
    [cycleTimeline, settings.billingCutoffDay]
  );

  const totalSummary: PeriodSummary = useMemo(() => {
    return calculateSummary(canonicalDailySeries);
  }, [canonicalDailySeries]);

  const latestProcessed = useMemo(() => {
    if (processedReadings.length === 0) return null;
    return processedReadings[processedReadings.length - 1];
  }, [processedReadings]);

  // Canonical buckets (accurate day count & totals for projections and bill calibration)
  const canonicalMonths: MonthBucket[] = useMemo(() => {
    return groupSeriesByPeriod(
      canonicalDailySeries,
      settings.billingCutoffDay,
      explicitCutoffs,
      todayStr
    );
  }, [canonicalDailySeries, settings.billingCutoffDay, explicitCutoffs, todayStr]);

  // Chart buckets (respects visual interpolation preference while attaching accurate summary)
  const availableMonths: MonthBucket[] = useMemo(() => {
    const displayBuckets = groupSeriesByPeriod(
      dailySeries,
      settings.billingCutoffDay,
      explicitCutoffs,
      todayStr
    );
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
  }, [dailySeries, canonicalMonths, settings.billingCutoffDay, explicitCutoffs, todayStr]);

  const activeMonthData = useMemo(() => {
    if (canonicalMonths.length === 0) return null;
    return canonicalMonths[0];
  }, [canonicalMonths]);

  const activeMonthSummary: PeriodSummary = useMemo(() => {
    return activeMonthData ? activeMonthData.summary : calculateSummary([]);
  }, [activeMonthData]);

  const activeMonthName = useMemo(() => {
    if (activeMonthData) return activeMonthData.name;
    return getMonthName(todayStr.slice(0, 7));
  }, [activeMonthData, todayStr]);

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
      todayStr,
      settings.billingCutoffDay
    );
  }, [canonicalMonths, bills, todayStr, settings.billingCutoffDay]);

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

  const storageProtection: StorageProtectionStatus = useMemo(
    () => ({
      isPersisted,
      lastBackupAt: backupMeta.lastBackupAt,
      changesSinceBackup: backupMeta.changesSinceBackup,
      shouldRemindBackup: computeShouldRemindBackup(readings.length, backupMeta),
      canUndoLastImport,
      recoveredFromMirror,
      storageUsageKb,
    }),
    [
      isPersisted,
      backupMeta,
      readings.length,
      canUndoLastImport,
      recoveredFromMirror,
      storageUsageKb,
    ]
  );

  // ==========================================
  // BACKUP, SHARE & NON-DESTRUCTIVE IMPORT
  // ==========================================
  const buildBackupPayload = useCallback(() => {
    return {
      app: 'seguimiento-luz',
      version: 3,
      exportedAt: new Date().toISOString(),
      settings: vaultRef.current.settings,
      readings: vaultRef.current.readings,
      bills: vaultRef.current.bills,
    };
  }, []);

  const markBackupCompleted = useCallback(() => {
    commitVault((cur) => ({
      meta: {
        ...cur.meta,
        lastBackupAt: new Date().toISOString(),
        changesSinceBackup: 0,
        backupReminderDismissedUntil: null,
      },
    }));
  }, [commitVault]);

  const dismissBackupReminder = useCallback(() => {
    const snoozeUntil = `${addDays(getTodayLocalKey(), 3)}T23:59:59.999Z`;
    commitVault((cur) => ({
      meta: {
        ...cur.meta,
        backupReminderDismissedUntil: snoozeUntil,
      },
    }));
  }, [commitVault]);

  const exportToJson = useCallback(() => {
    const filename = `respaldo-luz-${getTodayLocalKey()}.json`;
    downloadJsonFile(filename, buildBackupPayload());
    markBackupCompleted();
  }, [buildBackupPayload, markBackupCompleted]);

  const shareBackupToApps = useCallback(async () => {
    const filename = `respaldo-luz-${getTodayLocalKey()}.json`;
    const result = await shareOrDownloadBackupFile(filename, buildBackupPayload());
    if (result === 'shared' || result === 'downloaded') {
      markBackupCompleted();
    }
    return result;
  }, [buildBackupPayload, markBackupCompleted]);

  const importFromJsonFiles = useCallback(
    async (
      jsonStrings: string[],
      mode: 'merge' | 'replace' = 'merge'
    ): Promise<JsonImportReport> => {
      const parsedPayloads = jsonStrings
        .map((s) => parseBackupJson(s))
        .filter((p): p is NonNullable<typeof p> => p !== null);

      if (parsedPayloads.length === 0) {
        return {
          success: false,
          message: 'El archivo de respaldo no tiene un formato válido',
          addedReadings: 0,
          updatedReadings: 0,
          addedBills: 0,
          updatedBills: 0,
          rejectedAnomalies: [],
        };
      }

      // Save automatic pre-import undo snapshot if there is existing data
      if (vaultRef.current.readings.length > 0 || vaultRef.current.bills.length > 0) {
        await savePreImportSnapshot(vaultRef.current);
        setCanUndoLastImport(true);
      }

      const base =
        mode === 'replace'
          ? { readings: [], bills: [], settings: vaultRef.current.settings }
          : {
              readings: vaultRef.current.readings,
              bills: vaultRef.current.bills,
              settings: vaultRef.current.settings,
            };

      const merged = mergeBackupsNonDestructive(base, parsedPayloads);

      commitVault((cur) => ({
        readings: merged.readings,
        bills: merged.bills,
        settings: merged.settings,
        meta: {
          ...cur.meta,
          lastBackupAt: new Date().toISOString(),
          changesSinceBackup: 0,
        },
      }));

      const parts: string[] = [];
      if (merged.addedReadings > 0) {
        parts.push(`${merged.addedReadings} lecturas nuevas`);
      }
      if (merged.addedBills > 0) {
        parts.push(`${merged.addedBills} recibos nuevos`);
      }
      if (parts.length === 0) {
        parts.push(`${merged.readings.length} lecturas verificadas (sin duplicados)`);
      }

      let message = `Respaldo fusionado: ${parts.join(' y ')}`;
      if (merged.rejectedAnomalies.length > 0) {
        message += `. Se omitieron ${merged.rejectedAnomalies.length} registros atípicos que rompían la secuencia del contador.`;
      }

      return {
        success: true,
        message,
        addedReadings: merged.addedReadings,
        updatedReadings: merged.updatedReadings,
        addedBills: merged.addedBills,
        updatedBills: merged.updatedBills,
        rejectedAnomalies: merged.rejectedAnomalies,
      };
    },
    [commitVault]
  );

  const importFromJson = useCallback(
    async (jsonString: string) => {
      const report = await importFromJsonFiles([jsonString], 'merge');
      return report.success;
    },
    [importFromJsonFiles]
  );

  const undoLastImport = useCallback(async (): Promise<boolean> => {
    const snap = await loadPreImportSnapshot();
    if (!snap) return false;
    commitVault(() => ({
      readings: snap.readings,
      bills: snap.bills,
      settings: snap.settings,
      meta: snap.meta,
    }));
    await clearPreImportSnapshot();
    setCanUndoLastImport(false);
    return true;
  }, [commitVault]);

  const exportToExcelFile = useCallback(() => {
    exportToExcel(processedReadings, settings, billRecords, costModel.effectiveRate);
    markBackupCompleted();
  }, [processedReadings, settings, billRecords, costModel.effectiveRate, markBackupCompleted]);

  const importFromExcelFile = useCallback(
    async (file: File): Promise<ImportResult> => {
      const result = await parseExcelFile(file);
      if (result.success && result.imported.length > 0) {
        if (vaultRef.current.readings.length > 0 || vaultRef.current.bills.length > 0) {
          await savePreImportSnapshot(vaultRef.current);
          setCanUndoLastImport(true);
        }
        const merged = mergeBackupsNonDestructive(
          {
            readings: vaultRef.current.readings,
            bills: vaultRef.current.bills,
            settings: vaultRef.current.settings,
          },
          [{ version: 2, readings: result.imported, bills: [] }]
        );
        commitVault(() => ({
          readings: merged.readings,
        }));
      }
      return result;
    },
    [commitVault]
  );

  return {
    readings,
    bills,
    settings,
    processedReadings,
    dailySeries,
    canonicalDailySeries,
    explicitCutoffs,
    cycleTimeline,
    getPeriodForDate,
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
    storageProtection,
    addReading,
    updateReading,
    deleteReading,
    saveBill,
    deleteBill,
    toggleBillPaid,
    updateSettings,
    resetToDefault,
    exportToJson,
    shareBackupToApps,
    dismissBackupReminder,
    exportToExcelFile,
    importFromJson,
    importFromJsonFiles,
    undoLastImport,
    importFromExcelFile,
  };
}
