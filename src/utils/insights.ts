import type {
  AppSettings,
  BillCycleRecord,
  BillDriverAnalysis,
  CycleProjection,
  DailyDataPoint,
  InsightItem,
} from '../types';
import {
  formatCurrency,
  getFullWeekdayName,
  type WeekdayStats,
} from './calculations';

/**
 * Produces 1–3 concise, warm, plain-Spanish insights designed for easy daily reading.
 */
export function generateFriendlyInsights(params: {
  dailySeries: DailyDataPoint[];
  weekdayStats: WeekdayStats[];
  projection: CycleProjection | null;
  billRecords: BillCycleRecord[];
  billDrivers: BillDriverAnalysis | null;
  settings: AppSettings;
}): InsightItem[] {
  const { dailySeries, weekdayStats, projection, billRecords, billDrivers, settings } = params;
  const insights: InsightItem[] = [];

  // 1. Air-e audit alert if latest bill has a notable discrepancy vs measured kWh
  if (billRecords.length > 0) {
    const latestBill = billRecords[0];
    if (
      latestBill.kwhDiscrepancy !== null &&
      Math.abs(latestBill.kwhDiscrepancy) >= 8 &&
      latestBill.measuredKwh > 0
    ) {
      const isOver = latestBill.kwhDiscrepancy > 0;
      insights.push({
        id: 'bill-audit',
        tone: isOver ? 'warning' : 'info',
        title: isOver
          ? `Ojo con el recibo de ${latestBill.periodInfo.name}`
          : `Diferencia en ${latestBill.periodInfo.name}`,
        body: isOver
          ? `En la factura cobraron ${latestBill.bill.billedKwh} kWh, pero tu medidor marcó ${latestBill.measuredKwh} kWh (+${latestBill.kwhDiscrepancy} kWh de más).`
          : `En la factura cobraron ${Math.abs(latestBill.kwhDiscrepancy)} kWh menos de lo que registraste en tu medidor.`,
      });
    }
  }

  // 2. Last 7 days vs previous 7 days trend
  if (dailySeries.length >= 10) {
    const recent = dailySeries.slice(-7);
    const previous = dailySeries.slice(-14, -7);
    if (previous.length >= 3) {
      const recentAvg = recent.reduce((s, p) => s + p.consumption, 0) / recent.length;
      const prevAvg = previous.reduce((s, p) => s + p.consumption, 0) / previous.length;

      if (prevAvg > 0) {
        const pctChange = Math.round(((recentAvg - prevAvg) / prevAvg) * 100);
        if (pctChange <= -7) {
          insights.push({
            id: 'weekly-trend-down',
            tone: 'positive',
            title: 'Esta semana bajaste el consumo',
            body: `Estás gastando ${recentAvg.toFixed(1)} kWh al día, un ${Math.abs(pctChange)}% menos que la semana pasada (${prevAvg.toFixed(1)} kWh/día).`,
          });
        } else if (pctChange >= 8) {
          insights.push({
            id: 'weekly-trend-up',
            tone: 'warning',
            title: 'Esta semana subió el consumo',
            body: `Pasaste de ${prevAvg.toFixed(1)} a ${recentAvg.toFixed(1)} kWh por día (+${pctChange}%). Vale la pena revisar el aire o electrodomésticos.`,
          });
        }
      }
    }
  }

  // 3. Peak weekday pattern (only when we have enough days)
  const populatedDays = weekdayStats.filter((w) => w.count >= 2 && w.avgKwh > 0);
  if (populatedDays.length >= 4) {
    const sorted = [...populatedDays].sort((a, b) => b.avgKwh - a.avgKwh);
    const highest = sorted[0];
    const lowest = sorted[sorted.length - 1];
    if (highest.avgKwh >= lowest.avgKwh * 1.18) {
      insights.push({
        id: 'weekday-peak',
        tone: 'info',
        title: `El ${getFullWeekdayName(highest.dayName).toLowerCase()} es tu día más alto`,
        body: `En promedio gastas ${highest.avgKwh.toFixed(1)} kWh los ${getFullWeekdayName(highest.dayName).toLowerCase()}s, frente a ${lowest.avgKwh.toFixed(1)} kWh los ${getFullWeekdayName(lowest.dayName).toLowerCase()}s.`,
      });
    }
  }

  // 4. Latest bill driver explanation (if we have 2+ bills)
  if (billDrivers && insights.length < 3) {
    insights.push({
      id: 'bill-driver',
      tone: billDrivers.amountDiff <= 0 ? 'positive' : 'info',
      title: `Último recibo (${billDrivers.currentPeriodLabel})`,
      body: billDrivers.summaryText,
    });
  }

  // 5. Fallback friendly pacing summary if still few insights
  if (insights.length === 0 && projection) {
    const estCost = formatCurrency(projection.projectedCost, settings.currency);
    insights.push({
      id: 'pacing-tip',
      tone: projection.status === 'onTrack' ? 'positive' : 'warning',
      title: projection.status === 'onTrack' ? 'Buen ritmo este mes' : 'Atención al cierre de mes',
      body:
        projection.daysRemaining > 0
          ? `Llevas ${projection.currentKwh.toFixed(1)} kWh y al ritmo actual el recibo cerraría cerca de ${estCost} (~${projection.projectedTotal.toFixed(0)} kWh).`
          : `Cerraste el ciclo con ${projection.currentKwh.toFixed(1)} kWh (estimado ${estCost}).`,
    });
  }

  return insights.slice(0, 3);
}

/**
 * Generates a clean, easy-to-read WhatsApp / Share summary message.
 */
export function buildShareSummary(params: {
  projection: CycleProjection | null;
  latestReadingValue?: number;
  latestReadingDate?: string;
  latestBill?: BillCycleRecord | null;
  settings: AppSettings;
}): string {
  const { projection, latestReadingValue, latestReadingDate, latestBill, settings } = params;
  const lines: string[] = ['⚡ *Resumen de la Luz — Coge Air-e*'];

  if (projection) {
    lines.push(`📅 Ciclo: *${projection.periodLabel}* (día ${projection.daysElapsed} de ${projection.daysTotal})`);
    lines.push(`📊 Consumo acumulado: *${projection.currentKwh.toFixed(1)} kWh* (${projection.dailyAvg.toFixed(1)} kWh/día)`);
    lines.push(
      `💡 Proyección fin de mes: *~${Math.round(projection.projectedTotal)} kWh* (${formatCurrency(projection.projectedCost, settings.currency)})`
    );
    if (projection.monthlyTarget) {
      const targetText =
        projection.targetUnit === 'currency' && projection.monthlyTargetCost
          ? formatCurrency(projection.monthlyTargetCost, settings.currency)
          : `${projection.monthlyTarget} kWh`;
      const statusLabel =
        projection.status === 'onTrack'
          ? '✅ Vamos dentro de la meta'
          : projection.status === 'warning'
          ? '⚠️ Cerca del límite'
          : '🚨 Por encima de la meta';
      lines.push(`🎯 Meta (${targetText}): ${statusLabel}`);
    }
  } else if (latestReadingValue !== undefined) {
    lines.push(`🔢 Última lectura (${latestReadingDate || ''}): *${latestReadingValue.toFixed(2)} kWh*`);
  }

  if (latestBill) {
    lines.push(
      `🧾 Último recibo (${latestBill.periodInfo.name}): *${formatCurrency(latestBill.bill.totalAmount, settings.currency)}*`
    );
  }

  return lines.join('\n');
}
