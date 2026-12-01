import { describe, it, expect } from 'vitest';
import {
  formatDateKey,
  getBillingPeriodInfo,
  getPeriodInfoByKey,
  processReadings,
  generateDailySeries,
  groupSeriesByPeriod,
  calculateCycleProjection,
} from '../calculations';
import {
  buildBillCycleRecords,
  buildCostModel,
  analyzeBillDrivers,
  findPendingBillPeriod,
} from '../billingModel';
import { generateFriendlyInsights } from '../insights';
import { DEFAULT_SETTINGS } from '../../data/seedData';
import type { MeterReading, MonthlyBill, AppSettings } from '../../types';

describe('Date & Billing Period Calculations', () => {
  it('formats local dates without UTC shift', () => {
    const lateEvening = new Date(2026, 9, 15, 23, 45, 0); // Oct 15 23:45 local
    expect(formatDateKey(lateEvening)).toBe('2026-10-15');
  });

  it('computes calendar month billing periods when cutoffDay is undefined', () => {
    const info = getBillingPeriodInfo('2026-10-15', undefined);
    expect(info.key).toBe('2026-10');
    expect(info.startDate).toBe('2026-10-01');
    expect(info.endDate).toBe('2026-10-31');
    expect(info.totalDays).toBe(31);
  });

  it('computes custom cutoff billing periods across month and year boundaries', () => {
    // Cutoff day 25: Oct 26 belongs to November cycle (Oct 26 -> Nov 25)
    const nov = getBillingPeriodInfo('2026-10-26', 25);
    expect(nov.key).toBe('2026-11');
    expect(nov.startDate).toBe('2026-10-26');
    expect(nov.endDate).toBe('2026-11-25');
    expect(nov.totalDays).toBe(31);

    // Dec 26 belongs to January of next year
    const jan = getBillingPeriodInfo('2026-12-26', 25);
    expect(jan.key).toBe('2027-01');
    expect(jan.startDate).toBe('2026-12-26');
    expect(jan.endDate).toBe('2027-01-25');
    expect(jan.totalDays).toBe(31);

    // Direct lookup by key matches date lookup
    expect(getPeriodInfoByKey('2026-11', 25)).toEqual(nov);
  });
});

describe('Cycle Projection Accuracy', () => {
  it('does NOT under-project when user starts tracking mid-month', () => {
    // User starts tracking on Oct 17, logs 5 kWh/day for 3 days (Oct 18, 19, 20)
    const readings: MeterReading[] = [
      { id: '1', date: '2026-10-17', value: 1000 },
      { id: '2', date: '2026-10-18', value: 1005 },
      { id: '3', date: '2026-10-19', value: 1010 },
      { id: '4', date: '2026-10-20', value: 1015 },
    ];
    const processed = processReadings(readings);
    const series = generateDailySeries(processed, true);
    const buckets = groupSeriesByPeriod(series);
    const model = buildCostModel([], DEFAULT_SETTINGS);
    const proj = calculateCycleProjection(buckets[0], DEFAULT_SETTINGS, model);

    expect(proj).not.toBeNull();
    expect(proj!.dailyAvg).toBe(5);
    expect(proj!.daysObserved).toBe(3);
    expect(proj!.daysElapsed).toBe(20);
    // 5 kWh/day * 31 days in October = 155 kWh (NOT 22.5 kWh!)
    expect(proj!.projectedTotal).toBe(155);
  });

  it('supports currency target mode alongside default kWh target mode', () => {
    const readings: MeterReading[] = [
      { id: '1', date: '2026-09-30', value: 1000 },
      { id: '2', date: '2026-10-11', value: 1055 }, // 5 kWh/day over 11 days in October
    ];
    const processed = processReadings(readings);
    const series = generateDailySeries(processed, true);
    const buckets = groupSeriesByPeriod(series);
    const settings: AppSettings = {
      ...DEFAULT_SETTINGS,
      tariffPerKwh: 1000,
      targetUnit: 'currency',
      monthlyTargetCost: 140000,
    };
    const model = buildCostModel([], settings);
    const proj = calculateCycleProjection(buckets[0], settings, model);

    expect(proj).not.toBeNull();
    expect(proj!.targetUnit).toBe('currency');
    expect(proj!.monthlyTargetCost).toBe(140000);
    // 5 kWh/d * 31d = 155 kWh -> $155,000 > $140,000 -> critical
    expect(proj!.projectedCost).toBe(155000);
    expect(proj!.status).toBe('critical');
  });
});

describe('Calibrated Monthly Bill Model', () => {
  const makeFullMonthReadings = (yearMonth: string, startVal: number, totalKwh: number): MeterReading[] => {
    const [y, m] = yearMonth.split('-').map(Number);
    const days = new Date(y, m, 0).getDate();
    return [
      { id: `${yearMonth}-start`, date: `${yearMonth}-01`, value: startVal },
      { id: `${yearMonth}-end`, date: `${yearMonth}-${String(days).padStart(2, '0')}`, value: startVal + totalKwh },
    ];
  };

  it('falls back to configured tariff with 0 bills', () => {
    const model = buildCostModel([], DEFAULT_SETTINGS);
    expect(model.mode).toBe('tariff');
    expect(model.estimateCost(100)).toBe(85000);
  });

  it('calibrates to real effective rate with 1 bill', () => {
    const readings = makeFullMonthReadings('2026-09', 1000, 150);
    const buckets = groupSeriesByPeriod(generateDailySeries(processReadings(readings), true));
    const bills: MonthlyBill[] = [
      {
        id: 'b1',
        periodKey: '2026-09',
        totalAmount: 180000, // $1,200/kWh real effective rate
        createdAt: '2026-10-01T00:00:00Z',
        updatedAt: '2026-10-01T00:00:00Z',
      },
    ];
    const records = buildBillCycleRecords(bills, buckets, DEFAULT_SETTINGS);
    const model = buildCostModel(records, DEFAULT_SETTINGS);

    expect(model.mode).toBe('effective-single');
    expect(model.effectiveRate).toBe(1200);
    expect(model.estimateCost(100)).toBe(120000);
  });

  it('separates fixed charge + marginal rate accurately with 2+ varied bills', () => {
    // True formula: $20,000 fixed + $1,000/kWh
    // Aug: 120 kWh -> $140,000
    // Sep: 180 kWh -> $200,000
    // Oct: 150 kWh -> $170,000
    const bills: MonthlyBill[] = [
      { id: 'b1', periodKey: '2026-08', totalAmount: 140000, billedKwh: 120, createdAt: '', updatedAt: '' },
      { id: 'b2', periodKey: '2026-09', totalAmount: 200000, billedKwh: 180, createdAt: '', updatedAt: '' },
      { id: 'b3', periodKey: '2026-10', totalAmount: 170000, billedKwh: 150, createdAt: '', updatedAt: '' },
    ];
    const records = buildBillCycleRecords(bills, [], DEFAULT_SETTINGS);
    const model = buildCostModel(records, DEFAULT_SETTINGS);

    expect(model.mode).toBe('calibrated-linear');
    expect(model.confidence).toBe('high');
    expect(model.baseCharge).toBe(20000);
    expect(model.marginalRate).toBe(1000);
    expect(model.estimateCost(160)).toBe(180000);
  });

  it('ignores partial cycles (<55% days) without billedKwh so they do not corrupt calibration', () => {
    const partialReadings: MeterReading[] = [
      { id: '1', date: '2026-09-26', value: 1000 },
      { id: '2', date: '2026-09-30', value: 1020 }, // only 4 days measured
    ];
    const buckets = groupSeriesByPeriod(generateDailySeries(processReadings(partialReadings), true));
    const bills: MonthlyBill[] = [
      { id: 'b1', periodKey: '2026-09', totalAmount: 180000, createdAt: '', updatedAt: '' },
    ];
    const records = buildBillCycleRecords(bills, buckets, DEFAULT_SETTINGS);
    const model = buildCostModel(records, DEFAULT_SETTINGS);

    // Should NOT treat $180,000 / 20 kWh = $9,000/kWh as valid!
    expect(model.mode).toBe('tariff');
    expect(records[0].effectiveRatePerKwh).toBeNull();
  });

  it('decomposes bill changes into consumption vs rate effects summing exactly to total diff', () => {
    const bills: MonthlyBill[] = [
      { id: 'b1', periodKey: '2026-09', totalAmount: 150000, billedKwh: 150, createdAt: '', updatedAt: '' }, // $1000/kWh
      { id: 'b2', periodKey: '2026-10', totalAmount: 198000, billedKwh: 180, createdAt: '', updatedAt: '' }, // $1100/kWh
    ];
    const records = buildBillCycleRecords(bills, [], DEFAULT_SETTINGS);
    const drivers = analyzeBillDrivers(records, '$');

    expect(drivers).not.toBeNull();
    expect(drivers!.amountDiff).toBe(48000);
    expect(drivers!.consumptionEffect).toBe(30000); // +30 kWh * $1000
    expect(drivers!.rateEffect).toBe(18000); // 180 kWh * +$100
    expect(drivers!.consumptionEffect! + drivers!.rateEffect!).toBe(drivers!.amountDiff);
  });

  it('detects pending bill period and generates Air-e audit insight', () => {
    const readings = makeFullMonthReadings('2026-10', 1000, 140);
    const buckets = groupSeriesByPeriod(generateDailySeries(processReadings(readings), true));

    const pending = findPendingBillPeriod(buckets, [], '2026-11-05');
    expect(pending).not.toBeNull();
    expect(pending!.periodKey).toBe('2026-10');

    // Now add bill where Air-e billed 160 kWh vs 140 kWh measured
    const bills: MonthlyBill[] = [
      { id: 'b1', periodKey: '2026-10', totalAmount: 190000, billedKwh: 160, createdAt: '', updatedAt: '' },
    ];
    const records = buildBillCycleRecords(bills, buckets, DEFAULT_SETTINGS);
    const insights = generateFriendlyInsights({
      dailySeries: buckets[0].points,
      weekdayStats: [],
      projection: null,
      billRecords: records,
      billDrivers: null,
      settings: DEFAULT_SETTINGS,
    });

    expect(insights.some((i) => i.id === 'bill-audit')).toBe(true);
  });
});
