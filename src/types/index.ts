export interface MeterReading {
  id: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  value: number; // Cumulative kWh
  note?: string;
  isCutoff?: boolean; // Marca opcional de que ese día hicieron corte del medidor
}

export interface ProcessedReading extends MeterReading {
  prevReading?: number;
  prevDate?: string;
  delta: number; // value - prevReading
  daysElapsed: number; // days since previous reading
  dailyAvg: number; // delta / daysElapsed
  isMultiDay: boolean; // if daysElapsed > 1
}

export interface DailyDataPoint {
  date: string; // YYYY-MM-DD
  displayDate: string; // e.g. "12 Oct"
  dayOfWeek: string; // e.g. "Lun"
  consumption: number; // kWh
  isInterpolated?: boolean;
  meterValue?: number;
}

export type TargetNature = 'ceiling' | 'floor' | 'target';
export type TargetUnit = 'kwh' | 'currency';

export type CutoffSource = 'explicit' | 'open' | 'fallback';

export interface BillingPeriodInfo {
  key: string;             // 'YYYY-MM' representativo del ciclo
  name: string;            // Nombre del mes de cierre (ej. 'Octubre')
  label: string;           // 'Octubre 2026'
  startDate: string;       // '2026-09-26'
  endDate: string;         // '2026-10-25'
  totalDays: number;       // Duración total del ciclo (ej. 30 días)
  cutoffSource: CutoffSource;
  isOpen?: boolean;        // True cuando el ciclo actual aún no tiene fecha de corte fijada
  isOverdueCutoff?: boolean; // True cuando el ciclo abierto ya pasó la fecha estimada de corte
  estimatedEndDate?: string; // Fecha de cierre estimada para proyección del ciclo abierto
}

export interface MonthlyBill {
  id: string;
  periodKey: string;     // 'YYYY-MM' (ciclo al que corresponde)
  cutoffDate?: string;   // Fecha real de corte del ciclo YYYY-MM-DD (inclusiva)
  startDate?: string;    // Fecha opcional de inicio del ciclo YYYY-MM-DD (por defecto día siguiente al corte anterior)
  totalAmount: number;   // Valor total del recibo en pesos ($)
  billedKwh?: number;    // kWh que cobró la empresa en el recibo (opcional)
  fixedCharges?: number; // Cargos fijos / aseo / alumbrado (opcional)
  paid?: boolean;        // Marca simple de si ya fue pagada
  dueDate?: string;      // Fecha límite de pago YYYY-MM-DD (opcional)
  note?: string;         // Nota libre (opcional)
  createdAt: string;     // ISO timestamp
  updatedAt: string;     // ISO timestamp
}

export interface AppSettings {
  tariffPerKwh: number;
  currency: string;
  dailyTargetKwh: number;
  monthlyTargetKwh?: number;   // e.g. 140 kWh
  monthlyTargetCost?: number;  // e.g. 160000 ($)
  targetUnit: TargetUnit;      // 'kwh' (default) o 'currency'
  targetNature: TargetNature;  // 'ceiling' (default), 'floor', 'target'
  billingCutoffDay?: number;   // 1-31 (opcional, undefined = mes calendario)
  interpolateSkippedDays: boolean;
  theme: 'system' | 'dark' | 'light';
  largeText?: boolean;         // Letra más grande para mejor lectura
}

export type CostModelMode = 'tariff' | 'effective-single' | 'calibrated-linear' | 'weighted-effective';

export interface CostModel {
  mode: CostModelMode;
  baseCharge: number;        // Cargo fijo estimado ($)
  marginalRate: number;      // Costo variable por kWh ($)
  effectiveRate: number;     // Costo promedio efectivo por kWh ($)
  billsUsed: number;         // Cantidad de facturas con kWh usadas para calibrar
  totalBillsRecorded: number;
  confidence: 'low' | 'medium' | 'high';
  description: string;       // Frase sencilla para mostrar en la UI
  estimateCost: (kwh: number) => number;
  estimateKwhForBudget: (budgetAmount: number) => number;
}

export interface BillCycleRecord {
  bill: MonthlyBill;
  periodInfo: BillingPeriodInfo;
  measuredKwh: number;          // kWh medidos por el usuario en la app en ese ciclo
  measuredDays: number;         // Días cubiertos por lecturas
  referenceKwh: number;         // kWh usados para tasa efectiva (measured o billedKwh)
  effectiveRatePerKwh: number | null;
  kwhDiscrepancy: number | null; // billedKwh - measuredKwh (si ambos existen)
  modelEstimatedCost: number | null; // Lo que habría estimado la tarifa base
  accuracyPercent: number | null;
}

export interface BillDriverAnalysis {
  currentPeriodLabel: string;
  prevPeriodLabel: string;
  amountDiff: number;        // Diferencia total en $
  amountDiffPercent: number; // % de cambio
  consumptionEffect: number | null; // Cuánto del cambio vino por usar más/menos kWh
  rateEffect: number | null;        // Cuánto del cambio vino por subida/bajada de tarifa/cargos
  kwhDiff: number | null;
  rateDiff: number | null;
  summaryText: string;       // Explicación en español natural
}

export interface CycleProjection {
  monthKey: string;
  monthName: string;
  periodLabel: string;
  daysElapsed: number;
  daysObserved: number;
  daysTotal: number;
  daysRemaining: number;
  currentKwh: number;
  dailyAvg: number;
  projectedTotal: number;
  currentCost: number;
  projectedCost: number;
  dailyCostAvg: number;
  monthlyTarget?: number;        // Meta efectiva en kWh (o convertida si targetUnit === 'currency')
  monthlyTargetCost?: number;    // Meta en pesos (si targetUnit === 'currency')
  targetUnit: TargetUnit;
  targetNature: TargetNature;
  targetDiff: number;            // Diferencia en kWh
  targetCostDiff: number;        // Diferencia en pesos
  targetPercent: number;
  remainingBudgetKwh: number;
  remainingBudgetCost: number;
  recommendedDailyAllowance: number;
  recommendedDailyCostAllowance: number;
  status: 'onTrack' | 'warning' | 'critical';
  costModelDescription: string;
  costModelConfidence: 'low' | 'medium' | 'high';
  isCalibrated: boolean;
  cutoffSource: CutoffSource;
  isOpenCycle: boolean;
  isOverdueCutoff: boolean;
  periodStartDate: string;
  periodEndDate: string;
}

export interface BackupMeta {
  lastBackupAt: string | null;
  changesSinceBackup: number;
  backupReminderDismissedUntil: string | null;
}

export interface StorageProtectionStatus {
  isPersisted: boolean | null;
  lastBackupAt: string | null;
  changesSinceBackup: number;
  shouldRemindBackup: boolean;
  canUndoLastImport: boolean;
  recoveredFromMirror: boolean;
  storageUsageKb?: number;
}

export interface InsightItem {
  id: string;
  tone: 'positive' | 'warning' | 'info';
  title: string;
  body: string;
}
