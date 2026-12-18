import type {
  MeterReading,
  MonthlyBill,
  ProcessedReading,
  DailyDataPoint,
  BillingPeriodInfo,
  AppSettings,
  CostModel,
  CycleProjection,
} from '../types';

export interface ExplicitCutoffInput {
  cutoffDate: string; // YYYY-MM-DD (inclusive end of cycle)
  periodKey?: string; // Optional preferred 'YYYY-MM'
  startDate?: string; // Optional explicit start override
  source: 'bill' | 'reading';
}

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

export function addDays(dateStr: string, days: number): string {
  const d = parseDate(dateStr);
  d.setDate(d.getDate() + days);
  return formatDateKey(d);
}

export function diffDaysInclusive(startDate: string, endDate: string): number {
  const diffMs = parseDate(endDate).getTime() - parseDate(startDate).getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24)) + 1;
}

export function shiftMonthsSameDay(dateStr: string, deltaMonths: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const targetZeroMonth = m - 1 + deltaMonths;
  const targetYear = y + Math.floor(targetZeroMonth / 12);
  const targetMonth = ((targetZeroMonth % 12) + 12) % 12 + 1;
  const daysInTarget = new Date(targetYear, targetMonth, 0).getDate();
  const clampedDay = Math.min(d, daysInTarget);
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

function advanceYearMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const zeroM = m - 1 + delta;
  const targetY = y + Math.floor(zeroM / 12);
  const targetM = ((zeroM % 12) + 12) % 12 + 1;
  return `${targetY}-${String(targetM).padStart(2, '0')}`;
}

function makeDateForMonthDay(year: number, month: number, day: number): string {
  const maxDay = new Date(year, month, 0).getDate();
  const clamped = Math.min(Math.max(1, day), maxDay);
  return `${year}-${String(month).padStart(2, '0')}-${String(clamped).padStart(2, '0')}`;
}

function findPrevFallbackCutoff(beforeDate: string, cutoffDay: number): string {
  const [y, m] = beforeDate.split('-').map(Number);
  // Search backwards from current month to find a cutoff at least 15 days before `beforeDate`
  for (let offset = 0; offset <= 3; offset++) {
    const ym = advanceYearMonth(`${y}-${String(m).padStart(2, '0')}`, -offset);
    const [cy, cm] = ym.split('-').map(Number);
    const candidate = makeDateForMonthDay(cy, cm, cutoffDay);
    if (diffDaysInclusive(candidate, beforeDate) >= 16) {
      return candidate;
    }
  }
  return shiftMonthsSameDay(beforeDate, -1);
}

function findNextFallbackCutoff(fromStartDate: string, cutoffDay: number): string {
  const [y, m] = fromStartDate.split('-').map(Number);
  // Search forwards from start month to find the first cutoff at least 15 days after `fromStartDate`
  for (let offset = 0; offset <= 3; offset++) {
    const ym = advanceYearMonth(`${y}-${String(m).padStart(2, '0')}`, offset);
    const [cy, cm] = ym.split('-').map(Number);
    const candidate = makeDateForMonthDay(cy, cm, cutoffDay);
    if (diffDaysInclusive(fromStartDate, candidate) >= 16) {
      return candidate;
    }
  }
  return addDays(fromStartDate, 29);
}

export function isValidDateKey(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

/**
 * Extracts explicit cycle cutoff dates set by the user (from saved bills or readings marked as cutoff).
 * Bills take precedence if a reading cutoff is within ±5 days of a bill's cutoffDate.
 */
export function collectExplicitCutoffs(
  bills: MonthlyBill[],
  readings: MeterReading[]
): ExplicitCutoffInput[] {
  const billCutoffs: ExplicitCutoffInput[] = [];
  for (const b of bills) {
    if (isValidDateKey(b.cutoffDate)) {
      billCutoffs.push({
        cutoffDate: b.cutoffDate,
        periodKey: b.periodKey,
        startDate: isValidDateKey(b.startDate) ? b.startDate : undefined,
        source: 'bill',
      });
    }
  }

  // Deduplicate bills by exact cutoffDate (keep first/latest)
  const byDate = new Map<string, ExplicitCutoffInput>();
  for (const bc of billCutoffs) {
    byDate.set(bc.cutoffDate, bc);
  }

  for (const r of readings) {
    if (!r.isCutoff || !isValidDateKey(r.date)) continue;
    // Skip if a bill already covers a cutoff within ±5 days
    const hasNearbyBill = billCutoffs.some(
      (bc) => Math.abs(diffDaysInclusive(bc.cutoffDate, r.date) - 1) <= 5
    );
    if (!hasNearbyBill && !byDate.has(r.date)) {
      byDate.set(r.date, {
        cutoffDate: r.date,
        source: 'reading',
      });
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.cutoffDate.localeCompare(b.cutoffDate));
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
      cutoffSource: 'fallback',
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
    cutoffSource: 'fallback',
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

const MAX_OPEN_CYCLE_DAYS = 45;

/**
 * Infers the start date of a cycle closing on `cutoffDate`, chained from the latest earlier
 * explicit cutoff (if any) or falling back to `fallbackCutoffDay` / one month prior.
 */
export function inferCycleStartDateForCutoff(
  cutoffDate: string,
  explicitCutoffs: ExplicitCutoffInput[],
  fallbackCutoffDay?: number,
  excludeCutoffDate?: string
): string {
  const earlier = explicitCutoffs
    .filter((c) => c.cutoffDate < cutoffDate && c.cutoffDate !== excludeCutoffDate)
    .sort((a, b) => b.cutoffDate.localeCompare(a.cutoffDate));

  if (earlier.length > 0) {
    return addDays(earlier[0].cutoffDate, 1);
  }

  if (fallbackCutoffDay && fallbackCutoffDay >= 1 && fallbackCutoffDay <= 31) {
    return addDays(findPrevFallbackCutoff(cutoffDate, fallbackCutoffDay), 1);
  }

  return addDays(shiftMonthsSameDay(cutoffDate, -1), 1);
}

/**
 * Builds a non-overlapping chronological timeline of billing cycles from user-defined
 * explicit cutoffs, keeping the active post-cutoff cycle OPEN until the user declares
 * its cutoff date (using global `fallbackCutoffDay` only as an exception/reference).
 */
export function buildCycleTimeline(
  explicitCutoffs: ExplicitCutoffInput[],
  fallbackCutoffDay?: number,
  maxDateStr?: string,
  todayStr?: string
): BillingPeriodInfo[] {
  if (explicitCutoffs.length === 0) return [];

  const sorted = [...explicitCutoffs].sort((a, b) => a.cutoffDate.localeCompare(b.cutoffDate));
  const timeline: BillingPeriodInfo[] = [];
  const usedKeys = new Set<string>();

  const makeUniqueKey = (preferredKey: string, fallbackKey: string): string => {
    if (!usedKeys.has(preferredKey)) {
      usedKeys.add(preferredKey);
      return preferredKey;
    }
    if (!usedKeys.has(fallbackKey)) {
      usedKeys.add(fallbackKey);
      return fallbackKey;
    }
    let idx = 2;
    while (usedKeys.has(`${fallbackKey}-${idx}`)) idx++;
    const finalKey = `${fallbackKey}-${idx}`;
    usedKeys.add(finalKey);
    return finalKey;
  };

  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i];
    let startDate: string;

    if (item.startDate && item.startDate <= item.cutoffDate) {
      startDate = item.startDate;
    } else if (i > 0) {
      startDate = addDays(sorted[i - 1].cutoffDate, 1);
    } else if (fallbackCutoffDay && fallbackCutoffDay >= 1 && fallbackCutoffDay <= 31) {
      startDate = addDays(findPrevFallbackCutoff(item.cutoffDate, fallbackCutoffDay), 1);
    } else {
      startDate = addDays(shiftMonthsSameDay(item.cutoffDate, -1), 1);
    }

    if (startDate > item.cutoffDate) {
      startDate = item.cutoffDate;
    }

    const baseYm = (item.periodKey && /^\d{4}-\d{2}$/.test(item.periodKey))
      ? item.periodKey
      : item.cutoffDate.slice(0, 7);
    const key = makeUniqueKey(baseYm, item.cutoffDate);
    const ymForLabel = baseYm;
    const name = getMonthName(ymForLabel);
    const label = `${name} ${ymForLabel.slice(0, 4)}`;

    timeline.push({
      key,
      name,
      label,
      startDate,
      endDate: item.cutoffDate,
      totalDays: Math.max(1, diffDaysInclusive(startDate, item.cutoffDate)),
      cutoffSource: 'explicit',
      isOpen: false,
    });
  }

  // Build open/post-cutoff cycles after the latest explicit cutoff
  const lastExplicit = sorted[sorted.length - 1];
  let curStart = addDays(lastExplicit.cutoffDate, 1);
  let prevEnd = lastExplicit.cutoffDate;

  const estimateNextEnd = (start: string, lastEnd: string): string => {
    if (fallbackCutoffDay && fallbackCutoffDay >= 1 && fallbackCutoffDay <= 31) {
      return findNextFallbackCutoff(start, fallbackCutoffDay);
    }
    const sameDayNext = shiftMonthsSameDay(lastEnd, 1);
    return sameDayNext >= start ? sameDayNext : addDays(start, 29);
  };

  const horizon =
    maxDateStr && todayStr
      ? maxDateStr > todayStr
        ? maxDateStr
        : todayStr
      : maxDateStr || todayStr || curStart;

  if (horizon >= curStart) {
    // Runaway guard: if >45 days passed without any cutoff declared, split historical months via fallback
    let safetyCounter = 0;
    while (diffDaysInclusive(curStart, horizon) > MAX_OPEN_CYCLE_DAYS && safetyCounter < 48) {
      safetyCounter++;
      const estEnd = estimateNextEnd(curStart, prevEnd);
      const clampedEnd = estEnd >= curStart ? estEnd : addDays(curStart, 29);
      let ym = clampedEnd.slice(0, 7);
      if (usedKeys.has(ym)) ym = advanceYearMonth(ym, 1);
      const key = makeUniqueKey(ym, clampedEnd);
      const name = getMonthName(ym);
      timeline.push({
        key,
        name,
        label: `${name} ${ym.slice(0, 4)}`,
        startDate: curStart,
        endDate: clampedEnd,
        totalDays: Math.max(1, diffDaysInclusive(curStart, clampedEnd)),
        cutoffSource: 'fallback',
        isOpen: false,
      });
      prevEnd = clampedEnd;
      curStart = addDays(clampedEnd, 1);
    }

    // Current OPEN cycle — stays open until the user explicitly records a cutoff!
    const estEnd = estimateNextEnd(curStart, prevEnd);
    const isOverdueCutoff = Boolean(
      (todayStr && todayStr > estEnd) || (maxDateStr && maxDateStr > estEnd)
    );
    const effectiveEnd = maxDateStr && maxDateStr > estEnd ? maxDateStr : estEnd;
    let ym = estEnd.slice(0, 7);
    if (usedKeys.has(ym)) ym = advanceYearMonth(ym, 1);
    const key = makeUniqueKey(ym, effectiveEnd);
    const name = getMonthName(ym);

    timeline.push({
      key,
      name,
      label: `${name} ${ym.slice(0, 4)}`,
      startDate: curStart,
      endDate: effectiveEnd,
      totalDays: Math.max(1, diffDaysInclusive(curStart, effectiveEnd)),
      cutoffSource: 'open',
      isOpen: true,
      isOverdueCutoff,
      estimatedEndDate: estEnd,
    });
  }

  return timeline;
}

/**
 * Resolves the billing cycle for any specific date using the variable-cutoff timeline
 * when available, falling back to `fallbackCutoffDay` only for pre-history or when no
 * explicit cutoffs exist.
 */
export function resolvePeriodForDate(
  dateStr: string,
  timeline: BillingPeriodInfo[],
  fallbackCutoffDay?: number
): BillingPeriodInfo {
  if (timeline.length > 0) {
    for (const cycle of timeline) {
      if (dateStr >= cycle.startDate && dateStr <= cycle.endDate) {
        return cycle;
      }
    }

    // Pre-history before the first explicit cycle: use fallback and clamp endDate so there is zero overlap
    const first = timeline[0];
    if (dateStr < first.startDate) {
      const info = getBillingPeriodInfo(dateStr, fallbackCutoffDay);
      const maxEnd = addDays(first.startDate, -1);
      if (info.endDate > maxEnd) {
        const clampedEnd = maxEnd >= info.startDate ? maxEnd : info.startDate;
        return {
          ...info,
          endDate: clampedEnd,
          totalDays: Math.max(1, diffDaysInclusive(info.startDate, clampedEnd)),
        };
      }
      return info;
    }
  }

  return getBillingPeriodInfo(dateStr, fallbackCutoffDay);
}

/**
 * Computes measured kWh and covered days for any custom [startDate, endDate] range
 * from the canonical interpolated daily series (used live inside AddBillModal).
 */
export function computeCycleKwhForDateRange(
  canonicalSeries: DailyDataPoint[],
  startDate: string,
  endDate: string
): { totalKwh: number; daysCount: number } {
  let sum = 0;
  let count = 0;
  for (const p of canonicalSeries) {
    if (p.date >= startDate && p.date <= endDate) {
      sum += p.consumption;
      count += 1;
    }
  }
  return {
    totalKwh: Number(sum.toFixed(2)),
    daysCount: count,
  };
}

export function groupSeriesByPeriod(
  series: DailyDataPoint[],
  cutoffDay?: number,
  explicitCutoffs: ExplicitCutoffInput[] = [],
  todayStr?: string
): MonthBucket[] {
  const latestSeriesDate = series.length > 0 ? series[series.length - 1].date : undefined;
  const timeline =
    explicitCutoffs.length > 0
      ? buildCycleTimeline(explicitCutoffs, cutoffDay, latestSeriesDate, todayStr)
      : [];

  const map = new Map<string, { info: BillingPeriodInfo; points: DailyDataPoint[] }>();

  for (const p of series) {
    const periodInfo = resolvePeriodForDate(p.date, timeline, cutoffDay);
    const mKey = periodInfo.key;
    if (!map.has(mKey)) {
      map.set(mKey, { info: periodInfo, points: [] });
    }
    map.get(mKey)!.points.push(p);
  }

  const entries = Array.from(map.values()).sort((a, b) => {
    const endCmp = b.info.endDate.localeCompare(a.info.endDate);
    if (endCmp !== 0) return endCmp;
    return b.info.key.localeCompare(a.info.key);
  });

  return entries.map(({ info, points }) => ({
    key: info.key,
    name: info.name,
    label: info.label,
    summary: calculateSummary(points),
    points,
    periodInfo: info,
  }));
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
  const isOverdueCutoff = Boolean(periodInfo.isOverdueCutoff);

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
  const daysRemaining = isOverdueCutoff ? 0 : Math.max(0, daysTotal - daysElapsed);

  // If we measured from near the start of the cycle, project current + remaining.
  // If we started mid-cycle, project full-cycle equivalent (dailyAvg * daysTotal)
  // since the meter also ran during the unmeasured start days.
  const startedMidCycle = daysElapsed - daysObserved > 2;
  const projectedTotal = isOverdueCutoff
    ? startedMidCycle
      ? dailyAvg * daysElapsed
      : currentKwh
    : startedMidCycle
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
    cutoffSource: periodInfo.cutoffSource,
    isOpenCycle: Boolean(periodInfo.isOpen),
    isOverdueCutoff,
    periodStartDate: periodInfo.startDate,
    periodEndDate: periodInfo.endDate,
  };
}
