import { describe, it, expect } from 'vitest';
import {
  buildCycleTimeline,
  calculateCycleProjection,
  collectExplicitCutoffs,
  computeCycleKwhForDateRange,
  generateDailySeries,
  groupSeriesByPeriod,
  processReadings,
  resolvePeriodForDate,
} from '../calculations';
import {
  buildBillCycleRecords,
  buildCostModel,
  findPendingBillPeriod,
} from '../billingModel';
import { mergeBackupsNonDestructive, parseBackupJson } from '../backupMerge';
import { selectBestVault, DEFAULT_BACKUP_META } from '../storageVault';
import { DEFAULT_SETTINGS } from '../../data/seedData';
import type { MeterReading, MonthlyBill, AppSettings } from '../../types';
import type { StoredVaultRecord } from '../db';

describe('Variable Per-Cycle Cutoffs (Global Value Only as Exception)', () => {
  it('chains variable cutoff dates seamlessly with exact cycle lengths', () => {
    const bills: MonthlyBill[] = [
      {
        id: 'b-oct',
        periodKey: '2026-10',
        cutoffDate: '2026-10-25',
        totalAmount: 175000,
        createdAt: '2026-10-26T00:00:00Z',
        updatedAt: '2026-10-26T00:00:00Z',
      },
      {
        id: 'b-nov',
        periodKey: '2026-11',
        cutoffDate: '2026-11-27',
        totalAmount: 195000,
        createdAt: '2026-11-28T00:00:00Z',
        updatedAt: '2026-11-28T00:00:00Z',
      },
    ];

    const cutoffs = collectExplicitCutoffs(bills, []);
    const timeline = buildCycleTimeline(cutoffs, 26, '2026-12-15', '2026-12-17');

    expect(timeline.length).toBe(3);

    // October closed explicitly on Oct 25
    expect(timeline[0].key).toBe('2026-10');
    expect(timeline[0].endDate).toBe('2026-10-25');
    expect(timeline[0].cutoffSource).toBe('explicit');

    // November started exact day after Oct 25 -> Oct 26 through Nov 27 (33 days!)
    expect(timeline[1].key).toBe('2026-11');
    expect(timeline[1].startDate).toBe('2026-10-26');
    expect(timeline[1].endDate).toBe('2026-11-27');
    expect(timeline[1].totalDays).toBe(33);
    expect(timeline[1].cutoffSource).toBe('explicit');

    // December open cycle starts exact day after Nov 27 -> Nov 28!
    expect(timeline[2].key).toBe('2026-12');
    expect(timeline[2].startDate).toBe('2026-11-28');
    expect(timeline[2].cutoffSource).toBe('open');
    expect(timeline[2].isOpen).toBe(true);
    expect(timeline[2].isOverdueCutoff).toBe(false);
  });

  it('keeps the active cycle OPEN past the fallback cutoff day until user defines the cutoff', () => {
    const bills: MonthlyBill[] = [
      {
        id: 'b-nov',
        periodKey: '2026-11',
        cutoffDate: '2026-11-25',
        totalAmount: 180000,
        createdAt: '2026-11-26T00:00:00Z',
        updatedAt: '2026-11-26T00:00:00Z',
      },
    ];
    // Readings go all the way to Dec 29 (3 days past fallback cutoff day 26!)
    const readings: MeterReading[] = [
      { id: '1', date: '2026-11-25', value: 400 },
      { id: '2', date: '2026-12-26', value: 555 },
      { id: '3', date: '2026-12-29', value: 570 },
    ];

    const cutoffs = collectExplicitCutoffs(bills, readings);
    const series = generateDailySeries(processReadings(readings), true);
    const buckets = groupSeriesByPeriod(series, 26, cutoffs, '2026-12-29');

    // Must stay ONE open December cycle (NOT split Dec 27-29 into January 2027!)
    expect(buckets.length).toBe(1);
    expect(buckets[0].key).toBe('2026-12');
    expect(buckets[0].periodInfo.startDate).toBe('2026-11-26');
    expect(buckets[0].periodInfo.endDate).toBe('2026-12-29');
    expect(buckets[0].periodInfo.isOpen).toBe(true);
    expect(buckets[0].periodInfo.isOverdueCutoff).toBe(true);
    expect(buckets[0].summary.totalKwh).toBe(170);

    // Projection respects overdue open cycle (0 remaining days, does not extrapolate phantom days)
    const model = buildCostModel([], DEFAULT_SETTINGS);
    const proj = calculateCycleProjection(buckets[0], DEFAULT_SETTINGS, model);
    expect(proj).not.toBeNull();
    expect(proj!.isOverdueCutoff).toBe(true);
    expect(proj!.daysRemaining).toBe(0);
    expect(proj!.projectedTotal).toBe(170);

    // Pending bill prompt gently asks to record the cutoff & bill
    const pending = findPendingBillPeriod(buckets, bills, '2026-12-29', 26);
    expect(pending).not.toBeNull();
    expect(pending!.periodKey).toBe('2026-12');
    expect(pending!.isAwaitingCutoff).toBe(true);
  });

  it('allows marking a reading as cutoff day before the bill arrives and prompts for that bill', () => {
    const readings: MeterReading[] = [
      { id: '1', date: '2026-10-26', value: 280, isCutoff: true },
      { id: '2', date: '2026-11-24', value: 400, isCutoff: true },
      { id: '3', date: '2026-11-28', value: 420 },
    ];

    const cutoffs = collectExplicitCutoffs([], readings);
    const series = generateDailySeries(processReadings(readings), true);
    const buckets = groupSeriesByPeriod(series, undefined, cutoffs, '2026-11-28');

    expect(buckets.length).toBe(2);
    expect(buckets[0].key).toBe('2026-12'); // Open cycle starting Nov 25
    expect(buckets[0].periodInfo.startDate).toBe('2026-11-25');
    expect(buckets[0].summary.totalKwh).toBe(20);

    expect(buckets[1].key).toBe('2026-11'); // Explicitly closed Nov 24
    expect(buckets[1].periodInfo.startDate).toBe('2026-10-27');
    expect(buckets[1].periodInfo.endDate).toBe('2026-11-24');
    expect(buckets[1].summary.totalKwh).toBe(120);

    const pending = findPendingBillPeriod(buckets, [], '2026-11-28');
    expect(pending).not.toBeNull();
    expect(pending!.periodKey).toBe('2026-11');
    expect(pending!.suggestedCutoffDate).toBe('2026-11-24');
    expect(pending!.isAwaitingCutoff).toBe(false);
  });

  it('clamps pre-history fallback periods so they never overlap the first explicit cutoff cycle', () => {
    const cutoffs = collectExplicitCutoffs(
      [
        {
          id: 'b-oct',
          periodKey: '2026-10',
          cutoffDate: '2026-10-25',
          totalAmount: 170000,
          createdAt: '',
          updatedAt: '',
        },
      ],
      []
    );
    const timeline = buildCycleTimeline(cutoffs, 26, '2026-10-25', '2026-10-25');
    const prePeriod = resolvePeriodForDate('2026-09-24', timeline, 26);
    expect(prePeriod.endDate < timeline[0].startDate).toBe(true);
  });

  it('computes exact cycle kWh live for custom date ranges in AddBillModal', () => {
    const readings: MeterReading[] = [
      { id: '1', date: '2026-09-26', value: 150 },
      { id: '2', date: '2026-10-26', value: 270 }, // 4 kWh/day for 30 days
      { id: '3', date: '2026-10-28', value: 280 }, // 5 kWh/day for 2 days
    ];
    const series = generateDailySeries(processReadings(readings), true);
    const range1 = computeCycleKwhForDateRange(series, '2026-09-27', '2026-10-26');
    expect(range1.totalKwh).toBe(120);
    expect(range1.daysCount).toBe(30);

    const range2 = computeCycleKwhForDateRange(series, '2026-09-27', '2026-10-28');
    expect(range2.totalKwh).toBe(130);
    expect(range2.daysCount).toBe(32);

    // Matching bill with explicit cutoff uses that exact bucket
    const bills: MonthlyBill[] = [
      {
        id: 'b-oct',
        periodKey: '2026-10',
        cutoffDate: '2026-10-28',
        totalAmount: 195000,
        createdAt: '',
        updatedAt: '',
      },
    ];
    const buckets = groupSeriesByPeriod(series, 26, collectExplicitCutoffs(bills, readings), '2026-10-29');
    const records = buildBillCycleRecords(bills, buckets, DEFAULT_SETTINGS);
    expect(records[0].measuredKwh).toBe(130);
    expect(records[0].effectiveRatePerKwh).toBe(1500);
  });
});

describe('Non-Destructive Backup Merge & Multi-Store Vault Recovery', () => {
  it('merges multiple backups cleanly while rejecting anomalous non-monotonic readings', () => {
    const olderFull = parseBackupJson(
      JSON.stringify({
        app: 'seguimiento-luz',
        version: 1,
        exportedAt: '2026-12-01T14:55:12Z',
        settings: { ...DEFAULT_SETTINGS, billingCutoffDay: 26 },
        readings: [
          { id: 'r1', date: '2026-10-24', value: 273.32 },
          { id: 'r2', date: '2026-10-26', value: 280.94, time: '20:34' },
          { id: 'r3', date: '2026-11-25', value: 406.46 },
          { id: 'r4', date: '2026-11-27', value: 415.81 },
          { id: 'r5', date: '2026-12-01', value: 432.54 },
        ],
      })
    )!;

    const newerPartialWithAnomalies = parseBackupJson(
      JSON.stringify({
        app: 'seguimiento-luz',
        version: 2,
        exportedAt: '2026-12-18T01:47:16Z',
        settings: { ...DEFAULT_SETTINGS, targetNature: 'ceiling' },
        readings: [
          { id: 'bad1', date: '2026-10-26', value: 215.99 },
          { id: 'bad2', date: '2026-11-26', value: 236.93 },
          { id: 'r6', date: '2026-12-10', value: 467.98 },
          { id: 'r7', date: '2026-12-15', value: 486.75 },
        ],
        bills: [],
      })
    )!;

    const merged = mergeBackupsNonDestructive(
      { readings: [], bills: [], settings: DEFAULT_SETTINGS },
      [olderFull, newerPartialWithAnomalies]
    );

    // 5 from Dec 1 + 2 valid from Dec 17 = 7 clean monotonic readings
    expect(merged.readings.length).toBe(7);
    expect(merged.readings.find((r) => r.date === '2026-10-26')?.value).toBe(280.94);
    expect(merged.readings.find((r) => r.date === '2026-11-26')).toBeUndefined();
    expect(merged.readings.find((r) => r.date === '2026-12-15')?.value).toBe(486.75);

    // Both anomalies reported clearly
    expect(merged.rejectedAnomalies.length).toBe(2);

    // Preserved fallback cutoffDay from older backup even though newer omitted it
    expect(merged.settings.billingCutoffDay).toBe(26);
  });

  it('recovers full user data automatically from Cache Storage mirror when IDB & localStorage are wiped', () => {
    const savedVault: StoredVaultRecord = {
      version: 3,
      app: 'seguimiento-luz',
      updatedAt: '2026-12-15T10:00:00Z',
      revision: 12,
      readings: [
        { id: 'r1', date: '2026-12-10', value: 467.98 },
        { id: 'r2', date: '2026-12-15', value: 486.75 },
      ],
      bills: [],
      settings: { ...DEFAULT_SETTINGS, billingCutoffDay: 26 } as AppSettings,
      meta: { ...DEFAULT_BACKUP_META },
    };

    const result = selectBestVault({
      idbVault: null,
      localVault: null,
      cacheVault: savedVault,
      legacyIdb: { readings: [], bills: [], settings: null },
      legacyLocal: { readings: [], bills: [], settings: null },
    });

    expect(result.recoveredFromMirror).toBe(true);
    expect(result.needsResync).toBe(true);
    expect(result.vault.readings.length).toBe(2);
    expect(result.vault.revision).toBe(12);
  });

  it('never lets an older/empty IndexedDB overwrite newer localStorage vault', () => {
    const localNewer: StoredVaultRecord = {
      version: 3,
      app: 'seguimiento-luz',
      updatedAt: '2026-12-17T12:00:00Z',
      revision: 5,
      readings: [
        { id: 'r1', date: '2026-12-10', value: 467.98 },
        { id: 'r2', date: '2026-12-15', value: 486.75 },
      ],
      bills: [],
      settings: DEFAULT_SETTINGS,
      meta: { ...DEFAULT_BACKUP_META },
    };

    const idbStale: StoredVaultRecord = {
      ...localNewer,
      revision: 3,
      updatedAt: '2026-12-10T12:00:00Z',
      readings: [{ id: 'r1', date: '2026-12-10', value: 467.98 }],
    };

    const result = selectBestVault({
      idbVault: idbStale,
      localVault: localNewer,
      cacheVault: null,
      legacyIdb: { readings: [], bills: [], settings: null },
      legacyLocal: { readings: [], bills: [], settings: null },
    });

    expect(result.vault.revision).toBe(5);
    expect(result.vault.readings.length).toBe(2);
    expect(result.needsResync).toBe(true);
  });
});
