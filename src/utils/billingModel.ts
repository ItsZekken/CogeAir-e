import type {
  AppSettings,
  BillCycleRecord,
  BillDriverAnalysis,
  CostModel,
  MonthlyBill,
} from '../types';
import {
  formatCurrency,
  getPeriodInfoByKey,
  type MonthBucket,
} from './calculations';

interface CalibrationPoint {
  periodKey: string;
  kwh: number;
  amount: number;
  fixedCharges?: number;
}

/**
 * Matches each saved monthly bill with the measured consumption for that billing cycle.
 */
export function buildBillCycleRecords(
  bills: MonthlyBill[],
  monthlyBuckets: MonthBucket[],
  settings: AppSettings
): BillCycleRecord[] {
  const bucketMap = new Map<string, MonthBucket>();
  for (const b of monthlyBuckets) {
    bucketMap.set(b.key, b);
  }

  // Sort newest first
  const sortedBills = [...bills].sort((a, b) => b.periodKey.localeCompare(a.periodKey));

  return sortedBills.map((bill) => {
    const bucket = bucketMap.get(bill.periodKey);
    const periodInfo = bucket?.periodInfo || getPeriodInfoByKey(bill.periodKey, settings.billingCutoffDay);
    const measuredKwh = bucket ? bucket.summary.totalKwh : 0;
    const measuredDays = bucket ? bucket.summary.daysCount : 0;

    // Only consider measuredKwh reliable as a full-cycle reference if at least ~55% of the cycle was tracked
    const minDaysForCycle = Math.max(12, Math.round(periodInfo.totalDays * 0.55));
    const hasReliableMeasured = measuredKwh > 5 && measuredDays >= minDaysForCycle;

    // Prefer billedKwh (exact billed units on Air-e receipt) when provided, otherwise reliable measuredKwh
    const referenceKwh =
      bill.billedKwh && bill.billedKwh > 0
        ? bill.billedKwh
        : hasReliableMeasured
        ? measuredKwh
        : 0;

    const effectiveRatePerKwh =
      referenceKwh > 0 ? Math.round(bill.totalAmount / referenceKwh) : null;

    const kwhDiscrepancy =
      bill.billedKwh && bill.billedKwh > 0 && hasReliableMeasured
        ? Number((bill.billedKwh - measuredKwh).toFixed(1))
        : null;

    const modelEstimatedCost =
      referenceKwh > 0 ? Math.round(referenceKwh * settings.tariffPerKwh) : null;

    let accuracyPercent: number | null = null;
    if (modelEstimatedCost && modelEstimatedCost > 0 && bill.totalAmount > 0) {
      const errorRatio = Math.abs(bill.totalAmount - modelEstimatedCost) / bill.totalAmount;
      accuracyPercent = Math.max(0, Math.round((1 - errorRatio) * 100));
    }

    return {
      bill,
      periodInfo,
      measuredKwh: Number(measuredKwh.toFixed(2)),
      measuredDays,
      referenceKwh: Number(referenceKwh.toFixed(2)),
      effectiveRatePerKwh,
      kwhDiscrepancy,
      modelEstimatedCost,
      accuracyPercent,
    };
  });
}

/**
 * Calibrates a cost prediction model from historical monthly bills + measured cycle consumption.
 * Gracefully scales from:
 * - 0 valid bills -> configured tariffPerKwh
 * - 1 valid bill  -> real effective rate (respecting optional fixedCharges)
 * - 2+ valid bills -> recency-weighted 2-part linear model (baseCharge + marginalRate * kWh)
 *                     with guardrails falling back to recency-weighted effective rate.
 */
export function buildCostModel(
  billRecords: BillCycleRecord[],
  settings: AppSettings
): CostModel {
  const fallbackTariff = Math.max(1, settings.tariffPerKwh || 850);
  const totalBillsRecorded = billRecords.length;

  // Calibration pairs sorted chronologically (oldest -> newest)
  const pairs: CalibrationPoint[] = billRecords
    .filter((rec) => rec.referenceKwh > 10 && rec.bill.totalAmount > 0)
    .map((rec) => ({
      periodKey: rec.bill.periodKey,
      kwh: rec.referenceKwh,
      amount: rec.bill.totalAmount,
      fixedCharges: rec.bill.fixedCharges,
    }))
    .sort((a, b) => a.periodKey.localeCompare(b.periodKey));

  const makeModel = (
    mode: CostModel['mode'],
    baseCharge: number,
    marginalRate: number,
    effectiveRate: number,
    confidence: CostModel['confidence'],
    description: string
  ): CostModel => ({
    mode,
    baseCharge: Math.max(0, Math.round(baseCharge)),
    marginalRate: Math.max(1, Math.round(marginalRate)),
    effectiveRate: Math.max(1, Math.round(effectiveRate)),
    billsUsed: pairs.length,
    totalBillsRecorded,
    confidence,
    description,
    estimateCost: (kwh: number) => {
      if (kwh <= 0) return 0;
      return Math.max(0, Math.round(Math.max(0, baseCharge) + kwh * Math.max(1, marginalRate)));
    },
    estimateKwhForBudget: (budgetAmount: number) => {
      if (budgetAmount <= 0) return 0;
      const variableBudget = Math.max(0, budgetAmount - Math.max(0, baseCharge));
      return Number((variableBudget / Math.max(1, marginalRate)).toFixed(1));
    },
  });

  // Case 0: No calibrated bills yet
  if (pairs.length === 0) {
    return makeModel(
      'tariff',
      0,
      fallbackTariff,
      fallbackTariff,
      'low',
      `Usando tarifa base (${formatCurrency(fallbackTariff, settings.currency)}/kWh)`
    );
  }

  // Case 1: Single bill
  if (pairs.length === 1) {
    const p = pairs[0];
    const effRate = p.amount / p.kwh;
    const hasValidFixed =
      typeof p.fixedCharges === 'number' &&
      p.fixedCharges > 0 &&
      p.fixedCharges < p.amount * 0.65;

    const baseCharge = hasValidFixed ? p.fixedCharges! : 0;
    const marginalRate = hasValidFixed ? (p.amount - baseCharge) / p.kwh : effRate;

    return makeModel(
      'effective-single',
      baseCharge,
      marginalRate,
      effRate,
      'medium',
      'Ajustado con tu última factura real'
    );
  }

  // Case 2: 2+ bills -> recency-weighted regression with safety guardrails
  const decay = 0.78;
  const n = pairs.length;
  const weights = pairs.map((_, idx) => Math.pow(decay, n - 1 - idx));
  const sumW = weights.reduce((a, b) => a + b, 0);

  const xBar = pairs.reduce((acc, p, i) => acc + weights[i] * p.kwh, 0) / sumW;
  const yBar = pairs.reduce((acc, p, i) => acc + weights[i] * p.amount, 0) / sumW;

  const weightedEffRate =
    pairs.reduce((acc, p, i) => acc + weights[i] * (p.amount / p.kwh), 0) / sumW;

  const sxx = pairs.reduce((acc, p, i) => acc + weights[i] * Math.pow(p.kwh - xBar, 2), 0) / sumW;
  const sxy =
    pairs.reduce((acc, p, i) => acc + weights[i] * (p.kwh - xBar) * (p.amount - yBar), 0) / sumW;

  const stdX = Math.sqrt(Math.max(0, sxx));
  const confidence: CostModel['confidence'] = pairs.length >= 3 ? 'high' : 'medium';

  // Only fit 2-part linear model when consumption varies meaningfully across months
  if (stdX >= 10 && sxx > 0) {
    const slope = sxy / sxx;
    const intercept = yBar - slope * xBar;

    const slopeIsReasonable =
      slope >= weightedEffRate * 0.45 && slope <= weightedEffRate * 1.45;
    const interceptIsReasonable = intercept >= 0 && intercept <= yBar * 0.5;

    if (slopeIsReasonable && interceptIsReasonable) {
      return makeModel(
        'calibrated-linear',
        intercept,
        slope,
        weightedEffRate,
        confidence,
        `Calibrado con tus últimas ${pairs.length} facturas`
      );
    }
  }

  // Safe fallback: recency-weighted effective rate (respecting explicit fixedCharges if recorded)
  const billsWithFixed = pairs.filter(
    (p) => typeof p.fixedCharges === 'number' && p.fixedCharges > 0 && p.fixedCharges < p.amount * 0.65
  );
  if (billsWithFixed.length > 0) {
    const avgFixed =
      billsWithFixed.reduce((sum, p) => sum + (p.fixedCharges || 0), 0) / billsWithFixed.length;
    const avgVarRate =
      billsWithFixed.reduce((sum, p) => sum + (p.amount - (p.fixedCharges || 0)) / p.kwh, 0) /
      billsWithFixed.length;

    return makeModel(
      'weighted-effective',
      avgFixed,
      avgVarRate,
      weightedEffRate,
      confidence,
      `Calibrado con tus últimas ${pairs.length} facturas`
    );
  }

  return makeModel(
    'weighted-effective',
    0,
    weightedEffRate,
    weightedEffRate,
    confidence,
    `Calibrado con tus últimas ${pairs.length} facturas`
  );
}

/**
 * Decomposes why the latest electricity bill went up or down compared to the previous bill:
 * Consumption change (kWh) vs Rate/Charges change ($/kWh).
 */
export function analyzeBillDrivers(
  billRecords: BillCycleRecord[],
  currency = '$'
): BillDriverAnalysis | null {
  if (billRecords.length < 2) return null;

  // billRecords is sorted newest-first
  const curr = billRecords[0];
  const prev = billRecords[1];

  const amountDiff = Math.round(curr.bill.totalAmount - prev.bill.totalAmount);
  const amountDiffPercent =
    prev.bill.totalAmount > 0
      ? Number(((amountDiff / prev.bill.totalAmount) * 100).toFixed(1))
      : 0;

  let consumptionEffect: number | null = null;
  let rateEffect: number | null = null;
  let kwhDiff: number | null = null;
  let rateDiff: number | null = null;

  if (
    curr.referenceKwh > 0 &&
    prev.referenceKwh > 0 &&
    curr.effectiveRatePerKwh &&
    prev.effectiveRatePerKwh
  ) {
    const prevExactRate = prev.bill.totalAmount / prev.referenceKwh;
    const currExactRate = curr.bill.totalAmount / curr.referenceKwh;

    kwhDiff = Number((curr.referenceKwh - prev.referenceKwh).toFixed(1));
    rateDiff = Math.round(currExactRate - prevExactRate);

    // Exact decomposition: ΔTotal = (ΔkWh * prevRate) + (currKwh * ΔRate)
    consumptionEffect = Math.round(kwhDiff * prevExactRate);
    rateEffect = amountDiff - consumptionEffect;
  }

  let summaryText = '';
  const direction = amountDiff >= 0 ? 'subió' : 'bajó';
  const absDiffStr = formatCurrency(Math.abs(amountDiff), currency);

  if (Math.abs(amountDiff) < 1000) {
    summaryText = `El recibo de ${curr.periodInfo.name} llegó prácticamente igual al de ${prev.periodInfo.name}.`;
  } else if (consumptionEffect !== null && rateEffect !== null && kwhDiff !== null && rateDiff !== null) {
    const absCons = Math.abs(consumptionEffect);
    const absRate = Math.abs(rateEffect);

    if (absCons > absRate * 1.4) {
      summaryText = `El recibo ${direction} ${absDiffStr} principalmente porque ${
        kwhDiff > 0 ? `usaste ${Math.abs(kwhDiff)} kWh más` : `ahorraste ${Math.abs(kwhDiff)} kWh`
      } que en ${prev.periodInfo.name}.`;
    } else if (absRate > absCons * 1.4) {
      summaryText = `El recibo ${direction} ${absDiffStr} sobre todo por cambios en la tarifa/cargos (${
        rateDiff > 0 ? `+${formatCurrency(rateDiff, currency)}` : formatCurrency(rateDiff, currency)
      } por kWh), aunque tu consumo fue parecido.`;
    } else {
      summaryText = `El recibo ${direction} ${absDiffStr}: influyó tanto el consumo (${
        kwhDiff >= 0 ? `+${kwhDiff}` : kwhDiff
      } kWh) como el valor por kWh (${
        rateDiff >= 0 ? `+${formatCurrency(rateDiff, currency)}` : formatCurrency(rateDiff, currency)
      }).`;
    }
  } else {
    summaryText = `El recibo de ${curr.periodInfo.name} ${direction} ${absDiffStr} (${
      amountDiffPercent >= 0 ? `+${amountDiffPercent}%` : `${amountDiffPercent}%`
    }) frente a ${prev.periodInfo.name}.`;
  }

  return {
    currentPeriodLabel: curr.periodInfo.label,
    prevPeriodLabel: prev.periodInfo.label,
    amountDiff,
    amountDiffPercent,
    consumptionEffect,
    rateEffect,
    kwhDiff,
    rateDiff,
    summaryText,
  };
}

/**
 * Finds the most recent completed billing cycle that has readings (or is the previous cycle)
 * and does NOT yet have a bill registered, so we can gently prompt Mom on the Dashboard.
 */
export function findPendingBillPeriod(
  monthlyBuckets: MonthBucket[],
  bills: MonthlyBill[],
  todayStr: string,
  cutoffDay?: number
): { periodKey: string; periodLabel: string; periodName: string; measuredKwh: number } | null {
  const billedKeys = new Set(bills.map((b) => b.periodKey));

  // Look for the newest cycle whose endDate is already in the past and has no bill yet
  for (const bucket of monthlyBuckets) {
    if (bucket.periodInfo.endDate < todayStr && !billedKeys.has(bucket.key)) {
      return {
        periodKey: bucket.key,
        periodLabel: bucket.periodInfo.label,
        periodName: bucket.periodInfo.name,
        measuredKwh: bucket.summary.totalKwh,
      };
    }
  }

  // Also check the cycle immediately before today's cycle if readings started recently
  const [yStr, mStr] = todayStr.split('-');
  let prevY = parseInt(yStr, 10);
  let prevM = parseInt(mStr, 10) - 1;
  if (prevM < 1) {
    prevM = 12;
    prevY -= 1;
  }
  const prevKey = `${prevY}-${String(prevM).padStart(2, '0')}`;
  if (monthlyBuckets.length > 0 && !billedKeys.has(prevKey)) {
    const info = getPeriodInfoByKey(prevKey, cutoffDay);
    if (info.endDate < todayStr) {
      const matchingBucket = monthlyBuckets.find((b) => b.key === prevKey);
      if (matchingBucket) {
        return {
          periodKey: prevKey,
          periodLabel: info.label,
          periodName: info.name,
          measuredKwh: matchingBucket.summary.totalKwh,
        };
      }
    }
  }

  return null;
}
