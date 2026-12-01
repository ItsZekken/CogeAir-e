import type {
  MeterReading,
  ProcessedReading,
  DailyDataPoint,
  BillingPeriodInfo,
  AppSettings,
  CostModel,
  CycleProjection,
} from '../types';

export function parseDate(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function formatDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getTodayLocalKey(now: Date = new Date()): string {
  return formatDateKey(now);
}

export function getYesterdayLocalKey(now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return formatDateKey(d);
}

export function formatCurrency(val: number, currency = '$'): string {
  const rounded = Math.round(val);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${currency} ${Math.abs(rounded).toLocaleString('es-CO')}`;
}

export function formatShortDate(dateStr: string): string {
  const [, m, d] = dateStr.split('-');
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const monthIdx = parseInt(m, 10) - 1;
  return `${parseInt(d, 10)} ${months[monthIdx] || ''}`;
}

export const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export function getMonthName(yearMonth: string): string {
  const parts = yearMonth.split('-');
  if (parts.length < 2) return yearMonth;
  const mIdx = parseInt(parts[1], 10) - 1;
  return MONTH_NAMES[mIdx] || yearMonth;
}

export function getPeriodInfoByKey(periodKey: string, cutoffDay?: number): BillingPeriodInfo {
  const [yearStr, monthStr] = periodKey.split('-');
  const cycleYear = parseInt(yearStr, 10);
  const cycleMonth = parseInt(monthStr, 10);

  if (!cutoffDay || cutoffDay <= 0 || cutoffDay > 31) {
    const daysInMonth = new Date(cycleYear, cycleMonth, 0).getDate();
    return {
      key: periodKey,
      name: getMonthName(periodKey),
      label: `${getMonthName(periodKey)} ${cycleYear}`,
      startDate: `${yearStr}-${monthStr}-01`,
      endDate: `${yearStr}-${monthStr}-${String(daysInMonth).padStart(2, '0')}`,
      totalDays: daysInMonth,
    };
  }

  const prevYear = cycleMonth === 1 ? cycleYear - 1 : cycleYear;
  const prevMonth = cycleMonth === 1 ? 12 : cycleMonth - 1;

  const daysInCycleMonth = new Date(cycleYear, cycleMonth, 0).getDate();
  const endDay = Math.min(cutoffDay, daysInCycleMonth);

  const daysInPrevMonth = new Date(prevYear, prevMonth, 0).getDate();
  const startDay = Math.min(cutoffDay + 1, daysInPrevMonth + 1);

  let startDateStr: string;
  let startD: Date;
  if (startDay > daysInPrevMonth) {
    startDateStr = `${cycleYear}-${String(cycleMonth).padStart(2, '0')}-01`;
    startD = new Date(cycleYear, cycleMonth - 1, 1);
  } else {
    startDateStr = `${prevYear}-${String(prevMonth).padStart(2, '0')}-${String(startDay).padStart(2, '0')}`;
    startD = new Date(prevYear, prevMonth - 1, startDay);
  }

  const endDateStr = `${cycleYear}-${String(cycleMonth).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`;
  const endD = new Date(cycleYear, cycleMonth - 1, endDay);
  const diffTime = endD.getTime() - startD.getTime();
  const totalDays = Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1;

  return {
    key: periodKey,
    name: getMonthName(periodKey),
    label: `${getMonthName(periodKey)} ${cycleYear}`,
    startDate: startDateStr,
    endDate: endDateStr,
    totalDays,
  };
}

export function getBillingPeriodInfo(dateStr: string, cutoffDay?: number): BillingPeriodInfo {
  const [yearStr, monthStr, dayStr] = dateStr.split('-');
  const y = parseInt(yearStr, 10);
  const m = parseInt(monthStr, 10);
  const d = parseInt(dayStr, 10);

  if (!cutoffDay || cutoffDay <= 0 || cutoffDay > 31) {
    return getPeriodInfoByKey(`${yearStr}-${monthStr}`);
  }

  let cycleYear = y;
  let cycleMonth = m;
  if (d > cutoffDay) {
    cycleMonth += 1;
    if (cycleMonth > 12) {
      cycleMonth = 1;
      cycleYear += 1;
    }
  }

  const key = `${cycleYear}-${String(cycleMonth).padStart(2, '0')}`;
  return getPeriodInfoByKey(key, cutoffDay);
}

const WEEKDAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const WEEKDAY_FULL_NAMES: Record<string, string> = {
  Dom: 'Domingo',
  Lun: 'Lunes',
  Mar: 'Martes',
  Mié: 'Miércoles',
  Jue: 'Jueves',
  Vie: 'Viernes',
  Sáb: 'Sábado',
};

export function getDayOfWeekName(dateStr: string): string {
  const d = parseDate(dateStr);
  return WEEKDAY_NAMES[d.getDay()];
}

export function getFullWeekdayName(shortName: string): string {
  return WEEKDAY_FULL_NAMES[shortName] || shortName;
}

export function processReadings(readings: MeterReading[]): ProcessedReading[] {
  const sorted = [...readings].sort((a, b) => a.date.localeCompare(b.date));
  const result: ProcessedReading[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const current = sorted[i];
    if (i === 0) {
      result.push({
        ...current,
        delta: 0,
        daysElapsed: 0,
        dailyAvg: 0,
        isMultiDay: false,
      });
      continue;
    }

    const prev = sorted[i - 1];
    const prevD = parseDate(prev.date);
    const currD = parseDate(current.date);
    const diffTime = currD.getTime() - prevD.getTime();
    const daysElapsed = Math.max(1, Math.round(diffTime / (1000 * 60 * 60 * 24)));

    const delta = Math.max(0, current.value - prev.value);
    const dailyAvg = delta / daysElapsed;

    result.push({
      ...current,
      prevReading: prev.value,
      prevDate: prev.date,
      delta: Number(delta.toFixed(2)),
      daysElapsed,
      dailyAvg: Number(dailyAvg.toFixed(2)),
      isMultiDay: daysElapsed > 1,
    });
  }

  return result;
}

export function generateDailySeries(
  processed: ProcessedReading[],
  interpolate: boolean
): DailyDataPoint[] {
  if (processed.length < 2) return [];

  const points: DailyDataPoint[] = [];

  for (let i = 1; i < processed.length; i++) {
    const item = processed[i];
    const prev = processed[i - 1];

    if (!interpolate || item.daysElapsed === 1) {
      points.push({
        date: item.date,
        displayDate: formatShortDate(item.date),
        dayOfWeek: getDayOfWeekName(item.date),
        consumption: item.delta,
        isInterpolated: item.daysElapsed > 1,
        meterValue: item.value,
      });
    } else {
      const startD = parseDate(prev.date);
      const basePerDay = Number((item.delta / item.daysElapsed).toFixed(2));
      const remainder = Number((item.delta - basePerDay * item.daysElapsed).toFixed(2));

      for (let dayStep = 1; dayStep <= item.daysElapsed; dayStep++) {
        const stepDate = new Date(startD);
        stepDate.setDate(stepDate.getDate() + dayStep);
        const dateKey = formatDateKey(stepDate);
        const dayConsumption =
          dayStep === item.daysElapsed
            ? Number((basePerDay + remainder).toFixed(2))
            : basePerDay;

        points.push({
          date: dateKey,
          displayDate: formatShortDate(dateKey),
          dayOfWeek: getDayOfWeekName(dateKey),
          consumption: dayConsumption,
          isInterpolated: dayStep < item.daysElapsed,
          meterValue: dayStep === item.daysElapsed ? item.value : undefined,
        });
      }
    }
  }

  return points;
}

export interface PeriodSummary {
  totalKwh: number;
  dailyAvg: number;
  maxKwh: number;
  minKwh: number;
  readingsCount: number;
  daysCount: number;
  startReading: number;
  endReading: number;
}

export function calculateSummary(points: DailyDataPoint[]): PeriodSummary {
  if (points.length === 0) {
    return {
      totalKwh: 0,
      dailyAvg: 0,
      maxKwh: 0,
      minKwh: 0,
      readingsCount: 0,
      daysCount: 0,
      startReading: 0,
      endReading: 0,
    };
  }

  const consumptions = points.map((p) => p.consumption);
  const totalKwh = Number(consumptions.reduce((a, b) => a + b, 0).toFixed(2));
  const daysCount = points.length;
  const dailyAvg = Number((totalKwh / daysCount).toFixed(2));
  const maxKwh = Math.max(...consumptions);
  const minKwh = Math.min(...consumptions);

  return {
    totalKwh,
    dailyAvg,
    maxKwh,
    minKwh,
    readingsCount: points.length,
    daysCount,
    startReading: 0,
    endReading: 0,
  };
}

export interface WeekdayStats {
  dayName: string;
  avgKwh: number;
  count: number;
}

export function calculateWeekdayDistribution(points: DailyDataPoint[]): WeekdayStats[] {
  const map: Record<string, { sum: number; count: number }> = {
    Lun: { sum: 0, count: 0 },
    Mar: { sum: 0, count: 0 },
    Mié: { sum: 0, count: 0 },
    Jue: { sum: 0, count: 0 },
    Vie: { sum: 0, count: 0 },
    Sáb: { sum: 0, count: 0 },
    Dom: { sum: 0, count: 0 },
  };

  points.forEach((p) => {
    if (map[p.dayOfWeek]) {
      map[p.dayOfWeek].sum += p.consumption;
      map[p.dayOfWeek].count += 1;
    }
  });

  return ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => {
    const item = map[d];
    return {
      dayName: d,
      avgKwh: item.count > 0 ? Number((item.sum / item.count).toFixed(2)) : 0,
      count: item.count,
    };
  });
}

export interface MonthBucket {
  key: string;
  name: string;
  label: string;
  summary: PeriodSummary;
  points: DailyDataPoint[];
  periodInfo: BillingPeriodInfo;
}

export function groupSeriesByPeriod(
  series: DailyDataPoint[],
  cutoffDay?: number
): MonthBucket[] {
  const map = new Map<string, DailyDataPoint[]>();
  for (const p of series) {
    const periodInfo = getBillingPeriodInfo(p.date, cutoffDay);
    const mKey = periodInfo.key;
    if (!map.has(mKey)) map.set(mKey, []);
    map.get(mKey)!.push(p);
  }
  const keys = Array.from(map.keys()).sort((a, b) => b.localeCompare(a));
  return keys.map((key) => {
    const points = map.get(key)!;
    const periodInfo = getPeriodInfoByKey(key, cutoffDay);
    return {
      key,
      name: periodInfo.name,
      label: periodInfo.label,
      summary: calculateSummary(points),
      points,
      periodInfo,
    };
  });
}

export function calculateCycleProjection(
  activeCycle: MonthBucket | null,
  settings: AppSettings,
  costModel: CostModel
): CycleProjection | null {
  if (!activeCycle || activeCycle.points.length === 0) return null;

  const latestPoint = activeCycle.points[activeCycle.points.length - 1];
  const periodInfo = activeCycle.periodInfo;
  const daysTotal = periodInfo.totalDays;

  const latestD = parseDate(latestPoint.date);
  const startD = parseDate(periodInfo.startDate);
  const diffTime = latestD.getTime() - startD.getTime();
  const daysElapsed = Math.min(
    daysTotal,
    Math.max(1, Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1)
  );

  // Use actual observed days from the interpolated series so starting mid-cycle
  // never divides 3 days of readings by 20 calendar days!
  const daysObserved = Math.max(1, activeCycle.points.length);
  const currentKwh = activeCycle.summary.totalKwh;
  const dailyAvg = currentKwh / daysObserved;
  const daysRemaining = Math.max(0, daysTotal - daysElapsed);

  // If we measured from near the start of the cycle, project current + remaining.
  // If we started mid-cycle, project full-cycle equivalent (dailyAvg * daysTotal)
  // since the meter also ran during the unmeasured start days.
  const startedMidCycle = daysElapsed - daysObserved > 2;
  const projectedTotal = startedMidCycle
    ? dailyAvg * daysTotal
    : currentKwh + dailyAvg * daysRemaining;

  const projectedCost = costModel.estimateCost(projectedTotal);
  const currentCost =
    daysObserved >= daysTotal
      ? projectedCost
      : Math.round(projectedCost * (daysObserved / daysTotal));
  const dailyCostAvg = Math.round(projectedCost / daysTotal);

  const targetUnit = settings.targetUnit || 'kwh';
  const nature = settings.targetNature || 'ceiling';

  const hasTarget =
    targetUnit === 'currency'
      ? Boolean(settings.monthlyTargetCost && settings.monthlyTargetCost > 0)
      : Boolean(settings.monthlyTargetKwh && settings.monthlyTargetKwh > 0);

  const monthlyTargetCost =
    targetUnit === 'currency' && settings.monthlyTargetCost
      ? settings.monthlyTargetCost
      : settings.monthlyTargetKwh
      ? costModel.estimateCost(settings.monthlyTargetKwh)
      : undefined;

  const monthlyTarget =
    targetUnit === 'kwh'
      ? settings.monthlyTargetKwh
      : settings.monthlyTargetCost
      ? Number(costModel.estimateKwhForBudget(settings.monthlyTargetCost).toFixed(1))
      : undefined;

  let targetDiff = 0;
  let targetCostDiff = 0;
  let targetPercent = 0;
  let remainingBudgetKwh = 0;
  let remainingBudgetCost = 0;
  let recommendedDailyAllowance = 0;
  let recommendedDailyCostAllowance = 0;
  let status: 'onTrack' | 'warning' | 'critical' = 'onTrack';

  if (hasTarget && monthlyTarget && monthlyTarget > 0) {
    targetDiff = Number((projectedTotal - monthlyTarget).toFixed(2));
    targetCostDiff = monthlyTargetCost ? Math.round(projectedCost - monthlyTargetCost) : 0;

    if (targetUnit === 'currency' && monthlyTargetCost && monthlyTargetCost > 0) {
      targetPercent = Math.min(200, Math.round((currentCost / monthlyTargetCost) * 100));
    } else {
      targetPercent = Math.min(200, Math.round((currentKwh / monthlyTarget) * 100));
    }

    const estimatedConsumedSoFarKwh = startedMidCycle ? dailyAvg * daysElapsed : currentKwh;
    remainingBudgetKwh = Number((monthlyTarget - estimatedConsumedSoFarKwh).toFixed(2));
    recommendedDailyAllowance =
      daysRemaining > 0 && remainingBudgetKwh > 0
        ? Number((remainingBudgetKwh / daysRemaining).toFixed(2))
        : 0;

    if (monthlyTargetCost) {
      const estimatedSpentSoFar = Math.round(projectedCost * (daysElapsed / daysTotal));
      remainingBudgetCost = Math.round(monthlyTargetCost - estimatedSpentSoFar);
      recommendedDailyCostAllowance =
        daysRemaining > 0 && remainingBudgetCost > 0
          ? Math.round(remainingBudgetCost / daysRemaining)
          : 0;
    }

    const metricProjected = targetUnit === 'currency' ? projectedCost : projectedTotal;
    const metricTarget = targetUnit === 'currency' ? monthlyTargetCost || 1 : monthlyTarget;
    const metricDiff = metricProjected - metricTarget;

    if (nature === 'ceiling') {
      if (metricProjected <= metricTarget) {
        status = 'onTrack';
      } else if (metricProjected <= metricTarget * 1.06) {
        status = 'warning';
      } else {
        status = 'critical';
      }
    } else if (nature === 'floor') {
      if (metricProjected >= metricTarget) {
        status = 'onTrack';
      } else if (metricProjected >= metricTarget * 0.94) {
        status = 'warning';
      } else {
        status = 'critical';
      }
    } else {
      const absDiff = Math.abs(metricDiff);
      if (absDiff <= metricTarget * 0.04) {
        status = 'onTrack';
      } else if (absDiff <= metricTarget * 0.09) {
        status = 'warning';
      } else {
        status = 'critical';
      }
    }
  }

  return {
    monthKey: activeCycle.key,
    monthName: activeCycle.name,
    periodLabel: activeCycle.label,
    daysElapsed,
    daysObserved,
    daysTotal,
    daysRemaining,
    currentKwh: Number(currentKwh.toFixed(2)),
    dailyAvg: Number(dailyAvg.toFixed(2)),
    projectedTotal: Number(projectedTotal.toFixed(2)),
    currentCost,
    projectedCost,
    dailyCostAvg,
    monthlyTarget: hasTarget ? monthlyTarget : undefined,
    monthlyTargetCost: hasTarget ? monthlyTargetCost : undefined,
    targetUnit,
    targetNature: nature,
    targetDiff,
    targetCostDiff,
    targetPercent,
    remainingBudgetKwh,
    remainingBudgetCost,
    recommendedDailyAllowance,
    recommendedDailyCostAllowance,
    status,
    costModelDescription: costModel.description,
    costModelConfidence: costModel.confidence,
    isCalibrated: costModel.mode !== 'tariff',
  };
}
