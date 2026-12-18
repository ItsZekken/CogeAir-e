import type { AppSettings, MeterReading, MonthlyBill } from '../types';
import { DEFAULT_SETTINGS } from '../data/seedData';
import { isValidDateKey } from './calculations';

export interface ParsedBackupPayload {
  version: number;
  exportedAt?: string;
  readings: MeterReading[];
  bills: MonthlyBill[];
  settings?: Partial<AppSettings>;
}

export interface RejectedAnomaly {
  reading: MeterReading;
  reason: string;
}

export interface BackupMergeResult {
  readings: MeterReading[];
  bills: MonthlyBill[];
  settings: AppSettings;
  addedReadings: number;
  updatedReadings: number;
  addedBills: number;
  updatedBills: number;
  rejectedAnomalies: RejectedAnomaly[];
}

export function sanitizeReadings(raw: unknown): MeterReading[] {
  if (!Array.isArray(raw)) return [];
  const valid: MeterReading[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<MeterReading>;
    const numVal = typeof rec.value === 'number' ? rec.value : Number(rec.value);
    if (!isValidDateKey(rec.date) || isNaN(numVal) || numVal < 0) continue;
    valid.push({
      id:
        typeof rec.id === 'string' && rec.id
          ? rec.id
          : `rec-${rec.date}-${Math.round(numVal * 100)}`,
      date: rec.date,
      value: Number(numVal.toFixed(2)),
      time: typeof rec.time === 'string' && rec.time ? rec.time : undefined,
      note: typeof rec.note === 'string' && rec.note ? rec.note : undefined,
      isCutoff: rec.isCutoff ? true : undefined,
    });
  }
  return valid.sort((a, b) => a.date.localeCompare(b.date));
}

export function sanitizeBills(raw: unknown): MonthlyBill[] {
  if (!Array.isArray(raw)) return [];
  const valid: MonthlyBill[] = [];
  const fallbackNow = new Date().toISOString();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Partial<MonthlyBill>;
    const amount = typeof b.totalAmount === 'number' ? b.totalAmount : Number(b.totalAmount);
    if (typeof b.periodKey !== 'string' || !b.periodKey || isNaN(amount) || amount <= 0) {
      continue;
    }
    const billedKwh =
      b.billedKwh !== undefined && !isNaN(Number(b.billedKwh)) && Number(b.billedKwh) > 0
        ? Number(Number(b.billedKwh).toFixed(2))
        : undefined;
    const fixedCharges =
      b.fixedCharges !== undefined && !isNaN(Number(b.fixedCharges)) && Number(b.fixedCharges) > 0
        ? Math.round(Number(b.fixedCharges))
        : undefined;

    valid.push({
      id: typeof b.id === 'string' && b.id ? b.id : `bill-${b.periodKey}-${Math.round(amount)}`,
      periodKey: b.periodKey,
      cutoffDate: isValidDateKey(b.cutoffDate) ? b.cutoffDate : undefined,
      startDate: isValidDateKey(b.startDate) ? b.startDate : undefined,
      totalAmount: Math.round(amount),
      billedKwh,
      fixedCharges,
      paid: Boolean(b.paid),
      dueDate: isValidDateKey(b.dueDate) ? b.dueDate : undefined,
      note: typeof b.note === 'string' && b.note.trim() ? b.note.trim() : undefined,
      createdAt: typeof b.createdAt === 'string' && b.createdAt ? b.createdAt : fallbackNow,
      updatedAt: typeof b.updatedAt === 'string' && b.updatedAt ? b.updatedAt : fallbackNow,
    });
  }
  return valid.sort((a, b) => {
    const aKey = a.cutoffDate || `${a.periodKey}-28`;
    const bKey = b.cutoffDate || `${b.periodKey}-28`;
    return bKey.localeCompare(aKey);
  });
}

export function parseBackupJson(jsonString: string): ParsedBackupPayload | null {
  try {
    const parsed = JSON.parse(jsonString);
    if (Array.isArray(parsed)) {
      const readings = sanitizeReadings(parsed);
      if (readings.length === 0) return null;
      return { version: 1, readings, bills: [] };
    }
    if (!parsed || typeof parsed !== 'object') return null;

    const readings = sanitizeReadings(parsed.readings);
    const bills = sanitizeBills(parsed.bills);
    const settings =
      parsed.settings && typeof parsed.settings === 'object'
        ? (parsed.settings as Partial<AppSettings>)
        : undefined;

    if (readings.length === 0 && bills.length === 0 && !settings) {
      return null;
    }

    return {
      version: typeof parsed.version === 'number' ? parsed.version : 1,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : undefined,
      readings,
      bills,
      settings,
    };
  } catch {
    return null;
  }
}

/**
 * Checks whether a candidate reading is chronologically consistent with neighboring readings
 * in an already-sorted monotonic anchor set (cumulative kWh meter should not jump backwards).
 */
function fitsMonotonicNeighbors(
  candidate: MeterReading,
  sortedAnchor: MeterReading[]
): { fits: boolean; prev?: MeterReading; next?: MeterReading } {
  let prev: MeterReading | undefined;
  let next: MeterReading | undefined;
  for (const r of sortedAnchor) {
    if (r.date < candidate.date) prev = r;
    if (r.date > candidate.date && !next) {
      next = r;
      break;
    }
  }
  if (prev && candidate.value < prev.value) {
    return { fits: false, prev, next };
  }
  if (next && candidate.value > next.value) {
    return { fits: false, prev, next };
  }
  return { fits: true, prev, next };
}

function mergeSettingsSafe(
  base: AppSettings,
  incoming?: Partial<AppSettings>
): AppSettings {
  if (!incoming) return base;
  return {
    ...DEFAULT_SETTINGS,
    ...base,
    ...incoming,
    // Never accidentally wipe a configured fallback cutoffDay when merging a backup that lacked it
    billingCutoffDay:
      incoming.billingCutoffDay !== undefined ? incoming.billingCutoffDay : base.billingCutoffDay,
    monthlyTargetKwh:
      incoming.monthlyTargetKwh !== undefined ? incoming.monthlyTargetKwh : base.monthlyTargetKwh,
    monthlyTargetCost:
      incoming.monthlyTargetCost !== undefined ? incoming.monthlyTargetCost : base.monthlyTargetCost,
  };
}

/**
 * Non-destructively merges one or more incoming backup payloads into current app state.
 * Protects against losing readings, preserves richer metadata, and guards against anomalous
 * non-monotonic readings (e.g. a bill amount mistakenly typed into a past date).
 */
export function mergeBackupsNonDestructive(
  current: {
    readings: MeterReading[];
    bills: MonthlyBill[];
    settings: AppSettings;
  },
  incomingPayloads: ParsedBackupPayload[]
): BackupMergeResult {
  // Sort payloads so the largest/most complete anchor establishes the monotonic baseline first,
  // then chronologically by exportedAt
  const ordered = [...incomingPayloads].sort((a, b) => {
    const lenDiff = b.readings.length - a.readings.length;
    if (lenDiff !== 0) return lenDiff;
    return (a.exportedAt || '').localeCompare(b.exportedAt || '');
  });

  const byDate = new Map<string, MeterReading>();
  for (const r of sanitizeReadings(current.readings)) {
    byDate.set(r.date, r);
  }

  let addedReadings = 0;
  let updatedReadings = 0;
  const rejectedAnomalies: RejectedAnomaly[] = [];

  for (const payload of ordered) {
    for (const candidate of payload.readings) {
      const existing = byDate.get(candidate.date);
      const currentSorted = Array.from(byDate.values()).sort((a, b) =>
        a.date.localeCompare(b.date)
      );

      if (existing) {
        if (existing.value === candidate.value) {
          // Enrich missing metadata (time, note, isCutoff)
          const enriched: MeterReading = {
            ...existing,
            time: existing.time || candidate.time,
            note: existing.note || candidate.note,
            isCutoff: existing.isCutoff || candidate.isCutoff ? true : undefined,
          };
          if (
            enriched.time !== existing.time ||
            enriched.note !== existing.note ||
            enriched.isCutoff !== existing.isCutoff
          ) {
            byDate.set(candidate.date, enriched);
            updatedReadings++;
          }
          continue;
        }

        // Conflict on the same date with different values: prefer whichever fits monotonic neighbors
        const withoutDate = currentSorted.filter((r) => r.date !== candidate.date);
        const existingCheck = fitsMonotonicNeighbors(existing, withoutDate);
        const candidateCheck = fitsMonotonicNeighbors(candidate, withoutDate);

        if (!candidateCheck.fits && existingCheck.fits) {
          rejectedAnomalies.push({
            reading: candidate,
            reason: `Valor ${candidate.value} kWh el ${candidate.date} no coincide con lecturas vecinas (se conservó ${existing.value} kWh)`,
          });
          continue;
        }
        if (candidateCheck.fits && !existingCheck.fits) {
          byDate.set(candidate.date, candidate);
          updatedReadings++;
          continue;
        }

        // Both fit neighbors: keep existing (non-destructive) unless existing lacks time/note
        continue;
      }

      // New date: verify monotonic consistency against existing anchor if anchor has >= 3 readings
      if (currentSorted.length >= 3) {
        const check = fitsMonotonicNeighbors(candidate, currentSorted);
        if (!check.fits) {
          const prevTxt = check.prev ? `${check.prev.date}: ${check.prev.value}` : '';
          const nextTxt = check.next ? `${check.next.date}: ${check.next.value}` : '';
          const neighborDesc = [prevTxt, nextTxt].filter(Boolean).join(' y ');
          rejectedAnomalies.push({
            reading: candidate,
            reason: `Valor ${candidate.value} kWh el ${candidate.date} rompe la secuencia del medidor (${neighborDesc})`,
          });
          continue;
        }
      }

      byDate.set(candidate.date, candidate);
      addedReadings++;
    }
  }

  // Merge bills by cutoffDate or periodKey (newest updatedAt wins)
  const billByKey = new Map<string, MonthlyBill>();
  const getBillMergeKey = (b: MonthlyBill) => b.cutoffDate || b.periodKey;

  for (const b of sanitizeBills(current.bills)) {
    billByKey.set(getBillMergeKey(b), b);
  }

  let addedBills = 0;
  let updatedBills = 0;
  for (const payload of ordered) {
    for (const incomingBill of payload.bills) {
      const mKey = getBillMergeKey(incomingBill);
      const existing = billByKey.get(mKey);
      if (!existing) {
        billByKey.set(mKey, incomingBill);
        addedBills++;
      } else if ((incomingBill.updatedAt || '') > (existing.updatedAt || '')) {
        billByKey.set(mKey, { ...existing, ...incomingBill, id: existing.id });
        updatedBills++;
      }
    }
  }

  // Merge settings chronologically (oldest -> newest payload so latest preferences win, while preserving cutoffDay)
  const chronoPayloads = [...incomingPayloads].sort((a, b) =>
    (a.exportedAt || '').localeCompare(b.exportedAt || '')
  );
  let mergedSettings = { ...DEFAULT_SETTINGS, ...current.settings };
  for (const p of chronoPayloads) {
    mergedSettings = mergeSettingsSafe(mergedSettings, p.settings);
  }

  const readings = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  const bills = Array.from(billByKey.values()).sort((a, b) => {
    const aKey = a.cutoffDate || `${a.periodKey}-28`;
    const bKey = b.cutoffDate || `${b.periodKey}-28`;
    return bKey.localeCompare(aKey);
  });

  return {
    readings,
    bills,
    settings: mergedSettings,
    addedReadings,
    updatedReadings,
    addedBills,
    updatedBills,
    rejectedAnomalies,
  };
}
