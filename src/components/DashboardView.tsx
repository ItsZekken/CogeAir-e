import { useState, useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  AreaChart,
  Area,
  Cell,
} from 'recharts';
import {
  Zap,
  Activity,
  Calendar,
  TrendingUp,
  Flame,
  ArrowUpRight,
  ArrowDownRight,
  Clock,
  Plus,
  Receipt,
} from 'lucide-react';
import { MetricCard } from './MetricCard';
import { HeroProjectionCard } from './HeroProjectionCard';
import { InsightsCard } from './InsightsCard';
import { PendingBillBanner } from './PendingBillBanner';
import { BackupReminderBanner } from './BackupReminderBanner';
import type {
  ProcessedReading,
  DailyDataPoint,
  AppSettings,
  CycleProjection,
  CostModel,
  InsightItem,
  StorageProtectionStatus,
} from '../types';
import type { PendingBillPrompt } from '../utils/billingModel';
import {
  formatCurrency,
  formatShortDate,
  type PeriodSummary,
  type WeekdayStats,
  type MonthBucket,
} from '../utils/calculations';

interface DashboardViewProps {
  processedReadings: ProcessedReading[];
  dailySeries: DailyDataPoint[];
  latestProcessed: ProcessedReading | null;
  settings: AppSettings;
  availableMonths: MonthBucket[];
  activeMonthName: string;
  activeMonthSummary: PeriodSummary;
  totalSummary: PeriodSummary;
  currentProjection: CycleProjection | null;
  costModel: CostModel;
  pendingBillPeriod: PendingBillPrompt | null;
  storageProtection: StorageProtectionStatus;
  insights: InsightItem[];
  weekdayStats: WeekdayStats[];
  onOpenAdd: () => void;
  onOpenAddBill: (periodKey?: string, suggestedCutoffDate?: string) => void;
  onShareSummary: () => void;
  onShareBackup: () => void;
  onDownloadBackup: () => void;
  onDismissBackupReminder: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  processedReadings,
  dailySeries,
  latestProcessed,
  settings,
  availableMonths,
  activeMonthName,
  activeMonthSummary,
  totalSummary,
  currentProjection,
  costModel,
  pendingBillPeriod,
  storageProtection,
  insights,
  weekdayStats,
  onOpenAdd,
  onOpenAddBill,
  onShareSummary,
  onShareBackup,
  onDownloadBackup,
  onDismissBackupReminder,
}) => {
  const [selectedPeriod, setSelectedPeriod] = useState<string>('active');

  const activeMonthKey = availableMonths.length > 0 ? availableMonths[0].key : '';
  const currentPeriodKey = selectedPeriod === 'active' ? activeMonthKey : selectedPeriod;

  const filteredDailySeries = useMemo(() => {
    if (currentPeriodKey === 'all' || !currentPeriodKey) {
      return dailySeries;
    }
    const found = availableMonths.find((m) => m.key === currentPeriodKey);
    return found ? found.points : dailySeries.filter((d) => d.date.startsWith(currentPeriodKey));
  }, [dailySeries, currentPeriodKey, availableMonths]);

  const activeSummary = useMemo(() => {
    if (currentPeriodKey === 'all' || !currentPeriodKey) return totalSummary;
    const found = availableMonths.find((m) => m.key === currentPeriodKey);
    if (found) return found.summary;
    return activeMonthSummary || totalSummary;
  }, [currentPeriodKey, availableMonths, totalSummary, activeMonthSummary]);

  const cumulativeData = useMemo(() => {
    return processedReadings.map((r) => ({
      date: formatShortDate(r.date),
      value: r.value,
      delta: r.delta,
    }));
  }, [processedReadings]);

  // Properly handle multi-day readings (Bug #3 fix!)
  const latestDailyConsumption = latestProcessed ? latestProcessed.dailyAvg : 0;
  const isLatestMultiDay = Boolean(latestProcessed && latestProcessed.isMultiDay);
  const isOverDailyTarget = latestDailyConsumption > settings.dailyTargetKwh;

  const formatMoney = (val: number) => formatCurrency(val, settings.currency);

  return (
    <div className="space-y-6 pb-28 md:pb-12">
      {/* 0. Backup Protection Reminder (or Auto-Recovery notice) */}
      <BackupReminderBanner
        storageProtection={storageProtection}
        onShareBackup={onShareBackup}
        onDownloadBackup={onDownloadBackup}
        onDismiss={onDismissBackupReminder}
      />

      {/* 0b. Contextual Prompt for Unrecorded Closed Bill or Overdue Cutoff */}
      {pendingBillPeriod && (
        <PendingBillBanner
          periodName={pendingBillPeriod.periodName}
          periodLabel={pendingBillPeriod.periodLabel}
          measuredKwh={pendingBillPeriod.measuredKwh}
          suggestedCutoffDate={pendingBillPeriod.suggestedCutoffDate}
          isAwaitingCutoff={pendingBillPeriod.isAwaitingCutoff}
          onAddBill={() =>
            onOpenAddBill(pendingBillPeriod.periodKey, pendingBillPeriod.suggestedCutoffDate)
          }
        />
      )}

      {/* 1. Header / Hero Section */}
      {processedReadings.length === 0 ? (
        <div className="relative bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950 text-white rounded-3xl p-6 sm:p-8 shadow-lg border border-sky-900/40 overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 relative z-10">
            <div className="space-y-2 max-w-lg">
              <div className="flex items-center gap-2 text-sky-400 font-bold text-xs tracking-wider uppercase">
                <Zap size={15} />
                <span>Coge Air-e</span>
              </div>
              <h1 className="text-2xl font-extrabold text-white tracking-tight">
                Anota tu primera lectura
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                Escribe el número que marca el medidor de luz para llevar la cuenta fácil y saber en cuánto viene el recibo antes de fin de mes.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5 shrink-0">
              <button
                onClick={onOpenAdd}
                className="px-5 py-3.5 rounded-2xl bg-sky-500 hover:bg-sky-400 active:scale-[0.98] text-white font-bold text-sm shadow-md transition-all inline-flex items-center justify-center gap-2"
              >
                <Plus size={18} strokeWidth={2.8} />
                <span>Anotar Lectura</span>
              </button>

              <button
                onClick={() => onOpenAddBill()}
                className="px-4 py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-emerald-400 font-bold text-sm border border-slate-700 transition-all inline-flex items-center justify-center gap-2"
              >
                <Receipt size={17} />
                <span>Anotar Recibo</span>
              </button>
            </div>
          </div>
        </div>
      ) : processedReadings.length === 1 && latestProcessed ? (
        <div className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60 rounded-3xl p-6 text-center space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            Primera lectura guardada
          </div>
          <div className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-slate-50">
            {latestProcessed.value.toFixed(2)}{' '}
            <span className="text-base text-slate-400 font-semibold">kWh</span>
          </div>
          <div className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
            Anotada el {formatShortDate(latestProcessed.date)}. Cuando anotes la lectura de mañana verás cuánto gastaste en el día y cómo pinta el recibo del mes.
          </div>
        </div>
      ) : currentProjection ? (
        <HeroProjectionCard
          projection={currentProjection}
          currency={settings.currency}
          onShare={onShareSummary}
          onQuickAddBill={() => onOpenAddBill()}
        />
      ) : null}

      {/* 2. Primary KPI Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricCard
          title="Lectura Actual"
          icon={Zap}
          value={latestProcessed ? latestProcessed.value.toFixed(1) : '--'}
          unit={latestProcessed ? 'kWh' : undefined}
          subValue={latestProcessed ? formatShortDate(latestProcessed.date) : undefined}
          accentColor="text-sky-500 dark:text-sky-400"
          tooltip="Último número que anotaste del contador de la luz."
        />

        <MetricCard
          title={isLatestMultiDay ? `Promedio (${latestProcessed?.daysElapsed}d)` : 'Último Día'}
          icon={Activity}
          value={
            latestProcessed && latestDailyConsumption > 0
              ? `+${latestDailyConsumption.toFixed(1)}`
              : '--'
          }
          unit={latestProcessed && latestDailyConsumption > 0 ? 'kWh/d' : undefined}
          subValue={
            latestProcessed && latestDailyConsumption > 0
              ? isOverDailyTarget
                ? 'Un poco alto'
                : 'Normal'
              : undefined
          }
          subIndicator={isOverDailyTarget ? 'negative' : 'positive'}
          accentColor={isOverDailyTarget ? 'text-amber-500' : 'text-emerald-500'}
          tooltip={
            isLatestMultiDay && latestProcessed
              ? `Entre las últimas dos lecturas pasaron ${latestProcessed.daysElapsed} días (+${latestProcessed.delta.toFixed(1)} kWh en total, ${latestDailyConsumption.toFixed(1)} kWh por día).`
              : `Energía consumida desde tu lectura anterior. Tu alerta diaria está en ${settings.dailyTargetKwh} kWh.`
          }
        />

        <MetricCard
          title="Llevas este Mes"
          icon={Calendar}
          value={processedReadings.length >= 2 ? activeMonthSummary.totalKwh.toFixed(1) : '--'}
          unit={processedReadings.length >= 2 ? 'kWh' : undefined}
          subValue={processedReadings.length >= 2 ? activeMonthName : undefined}
          accentColor="text-teal-500 dark:text-teal-400"
          tooltip={`Total de kWh acumulados durante el ciclo de ${activeMonthName}.`}
        />

        <MetricCard
          title="Promedio Diario"
          icon={Clock}
          value={processedReadings.length >= 2 ? activeMonthSummary.dailyAvg.toFixed(1) : '--'}
          unit={processedReadings.length >= 2 ? 'kWh/d' : undefined}
          subValue={
            processedReadings.length >= 2
              ? formatMoney(Math.round(activeMonthSummary.dailyAvg * costModel.effectiveRate))
              : undefined
          }
          accentColor="text-indigo-500 dark:text-indigo-400"
          tooltip={`Promedio por día en ${activeMonthName}, calculado con ${costModel.description.toLowerCase()}.`}
        />
      </div>

      {/* 3. Plain-Spanish Daily Insights */}
      {processedReadings.length >= 2 && <InsightsCard insights={insights} />}

      {/* 4. Analytics Section */}
      {processedReadings.length < 2 ? (
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-8 sm:p-10 text-center shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <Activity size={22} strokeWidth={2} />
          </div>
          <div className="text-base font-bold text-slate-800 dark:text-slate-200">
            {processedReadings.length === 0
              ? 'Tus gráficos aparecerán aquí'
              : 'Falta una lectura más'}
          </div>
          <div className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto leading-relaxed">
            {processedReadings.length === 0
              ? 'Apenas anotes tus primeras lecturas verás el consumo de cada día y el estimado del recibo.'
              : 'Anota la siguiente lectura para calcular tu gasto diario y activar los gráficos del mes.'}
          </div>
        </div>
      ) : (
        <>
          {/* Main Bar Chart Container */}
          <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-4 sm:p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <Activity size={20} strokeWidth={2.4} />
                </div>
                <div>
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Consumo por Día
                  </span>
                  <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5 mt-0.5">
                    <span className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                      {activeSummary.totalKwh.toFixed(1)}
                    </span>
                    <span className="text-xs font-bold text-slate-400">kWh</span>
                    <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      • Prom. {activeSummary.dailyAvg.toFixed(1)} kWh/día •{' '}
                      {formatMoney(costModel.estimateCost(activeSummary.totalKwh))}
                    </span>
                  </div>
                </div>
              </div>

              {/* Period Segmented Filter */}
              <div className="inline-flex p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80 self-start sm:self-auto overflow-x-auto max-w-full">
                {availableMonths.map((m) => {
                  const isActive =
                    currentPeriodKey === m.key ||
                    (selectedPeriod === 'active' && m.key === activeMonthKey);
                  return (
                    <button
                      key={m.key}
                      onClick={() => setSelectedPeriod(m.key)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                        isActive
                          ? 'bg-white dark:bg-slate-700 text-sky-600 dark:text-sky-300 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {m.name}
                    </button>
                  );
                })}
                <button
                  onClick={() => setSelectedPeriod('all')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                    currentPeriodKey === 'all'
                      ? 'bg-white dark:bg-slate-700 text-sky-600 dark:text-sky-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Todo
                </button>
              </div>
            </div>

            <div className="h-64 sm:h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={filteredDailySeries}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <XAxis
                    dataKey="displayDate"
                    stroke="#64748b"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="#64748b"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(val) => `${val}`}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(56, 189, 248, 0.08)' }}
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0].payload as DailyDataPoint;
                        const cost = Math.round(data.consumption * costModel.effectiveRate);
                        return (
                          <div className="bg-slate-900 text-slate-100 p-3 rounded-2xl shadow-xl border border-slate-700 text-xs space-y-0.5">
                            <div className="font-semibold text-slate-300">
                              {data.displayDate} ({data.dayOfWeek})
                            </div>
                            <div className="text-base font-extrabold text-sky-400">
                              {data.consumption.toFixed(2)} kWh
                            </div>
                            <div className="text-emerald-400 font-semibold">
                              ~{formatMoney(cost)}
                            </div>
                            {data.isInterpolated && (
                              <div className="text-[11px] text-amber-400 pt-0.5">
                                Repartido entre varios días
                              </div>
                            )}
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <ReferenceLine
                    y={activeSummary.dailyAvg}
                    stroke="#94a3b8"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                  />
                  <Bar dataKey="consumption" radius={[6, 6, 2, 2]}>
                    {filteredDailySeries.map((entry, index) => {
                      let fillColor = '#38bdf8';
                      if (entry.consumption > settings.dailyTargetKwh) {
                        fillColor = '#f59e0b';
                      } else if (entry.consumption < activeSummary.dailyAvg * 0.85) {
                        fillColor = '#2dd4bf';
                      }
                      return <Cell key={`cell-${index}`} fill={fillColor} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Chart Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 pt-4 border-t border-slate-100 dark:border-slate-800/80 mt-2">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-teal-400" />
                  <span>Bajo</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
                  <span>Normal</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                  <span>Alto (&gt;{settings.dailyTargetKwh} kWh)</span>
                </div>
              </div>
              <div>Línea punteada: Prom. {activeSummary.dailyAvg.toFixed(1)} kWh</div>
            </div>
          </div>

          {/* Two Column Section: Avance del Contador & Días de la Semana */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Cumulative Progression Curve */}
            <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                    <TrendingUp size={18} strokeWidth={2.4} />
                  </div>
                  <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    Subida del Contador
                  </span>
                </div>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  {latestProcessed ? latestProcessed.value.toFixed(1) : 0} kWh
                </span>
              </div>

              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={cumulativeData}
                    margin={{ top: 5, right: 5, left: -20, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="meterGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey="date"
                      stroke="#64748b"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      domain={['dataMin - 10', 'dataMax + 10']}
                      stroke="#64748b"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (active && payload && payload.length) {
                          const data = payload[0].payload;
                          return (
                            <div className="bg-slate-900 text-slate-100 p-2.5 rounded-xl text-xs border border-slate-700">
                              <div className="font-semibold">{data.date}</div>
                              <div className="text-sky-400 font-bold">
                                {data.value.toFixed(2)} kWh
                              </div>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="#0284c7"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#meterGradient)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Weekday Distribution */}
            <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                    <Calendar size={18} strokeWidth={2.4} />
                  </div>
                  <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    ¿Qué días gastas más?
                  </span>
                </div>
                <span className="text-xs text-slate-400">Promedio diario</span>
              </div>

              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={weekdayStats}
                    margin={{ top: 5, right: 5, left: -20, bottom: 0 }}
                  >
                    <XAxis
                      dataKey="dayName"
                      stroke="#64748b"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#64748b"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (active && payload && payload.length) {
                          const data = payload[0].payload as WeekdayStats;
                          return (
                            <div className="bg-slate-900 text-slate-100 p-2.5 rounded-xl text-xs border border-slate-700">
                              <div className="font-semibold">{data.dayName}</div>
                              <div className="text-indigo-400 font-bold">
                                {data.avgKwh.toFixed(2)} kWh/día
                              </div>
                              <div className="text-slate-400">{data.count} días medidos</div>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <Bar dataKey="avgKwh" fill="#818cf8" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Monthly Comparison Card (when 2+ cycles exist) */}
          {availableMonths.length >= 2 && (
            <div className="bg-slate-900 text-white rounded-3xl p-5 sm:p-6 shadow-md border border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2.5">
                  <Flame size={19} className="text-amber-400" />
                  <span className="text-sm sm:text-base font-bold tracking-tight text-slate-100">
                    {availableMonths[1].name} vs {availableMonths[0].name}
                  </span>
                </div>
                <span className="text-xs font-bold">
                  {availableMonths[0].summary.dailyAvg > availableMonths[1].summary.dailyAvg ? (
                    <span className="text-amber-400 inline-flex items-center gap-1">
                      <ArrowUpRight size={15} /> +
                      {(
                        (availableMonths[0].summary.dailyAvg /
                          (availableMonths[1].summary.dailyAvg || 1) -
                          1) *
                        100
                      ).toFixed(0)}
                      % más gasto diario
                    </span>
                  ) : (
                    <span className="text-emerald-400 inline-flex items-center gap-1">
                      <ArrowDownRight size={15} /> Gastando menos al día
                    </span>
                  )}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div className="bg-slate-800/60 rounded-2xl p-4 border border-slate-700/40">
                  <div className="text-xs text-slate-400 font-semibold">
                    {availableMonths[1].name}
                  </div>
                  <div className="text-xl sm:text-2xl font-extrabold mt-1 text-slate-100">
                    {availableMonths[1].summary.totalKwh.toFixed(1)}{' '}
                    <span className="text-xs font-medium text-slate-400">kWh</span>
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    Prom. {availableMonths[1].summary.dailyAvg.toFixed(1)} kWh/d •{' '}
                    {availableMonths[1].summary.daysCount} días
                  </div>
                </div>

                <div className="bg-slate-800/60 rounded-2xl p-4 border border-slate-700/40">
                  <div className="text-xs text-slate-400 font-semibold">
                    {availableMonths[0].name}
                  </div>
                  <div className="text-xl sm:text-2xl font-extrabold mt-1 text-sky-400">
                    {availableMonths[0].summary.totalKwh.toFixed(1)}{' '}
                    <span className="text-xs font-medium text-slate-400">kWh</span>
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    Prom. {availableMonths[0].summary.dailyAvg.toFixed(1)} kWh/d •{' '}
                    {availableMonths[0].summary.daysCount} días
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
