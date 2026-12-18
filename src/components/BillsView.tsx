import { useState, useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  Receipt,
  Plus,
  Sparkles,
  CheckCircle2,
  Clock,
  Edit2,
  Trash2,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Zap,
} from 'lucide-react';
import type {
  AppSettings,
  BillCycleRecord,
  BillDriverAnalysis,
  CostModel,
  MonthlyBill,
} from '../types';
import { formatCurrency, formatShortDate } from '../utils/calculations';

interface BillsViewProps {
  billRecords: BillCycleRecord[];
  costModel: CostModel;
  billDrivers: BillDriverAnalysis | null;
  settings: AppSettings;
  onAddBill: (defaultPeriodKey?: string) => void;
  onEditBill: (bill: MonthlyBill) => void;
  onDeleteBill: (id: string) => void;
  onTogglePaid: (id: string) => void;
}

export const BillsView: React.FC<BillsViewProps> = ({
  billRecords,
  costModel,
  billDrivers,
  settings,
  onAddBill,
  onEditBill,
  onDeleteBill,
  onTogglePaid,
}) => {
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const chartData = useMemo(() => {
    return [...billRecords]
      .reverse()
      .map((rec) => ({
        label: rec.periodInfo.name.slice(0, 3),
        fullLabel: rec.periodInfo.label,
        totalAmount: rec.bill.totalAmount,
        kwh: rec.referenceKwh,
        rate: rec.effectiveRatePerKwh,
      }));
  }, [billRecords]);

  const totalSpent = useMemo(
    () => billRecords.reduce((sum, r) => sum + r.bill.totalAmount, 0),
    [billRecords]
  );

  const avgBill = billRecords.length > 0 ? Math.round(totalSpent / billRecords.length) : 0;

  return (
    <div className="space-y-6 pb-28 md:pb-12 max-w-4xl mx-auto">
      {/* Header + Primary Add Button */}
      <div className="relative bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white rounded-3xl p-5 sm:p-6 shadow-lg border border-emerald-900/40 overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-emerald-400 font-bold text-xs uppercase tracking-wider">
              <Sparkles size={14} />
              <span>
                {costModel.mode === 'tariff'
                  ? 'Sin calibrar todavía'
                  : costModel.description}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              Mis Recibos de Luz
            </h1>
            <p className="text-sm text-slate-300 max-w-lg leading-relaxed">
              {billRecords.length === 0
                ? 'Anota cuánto te llega cada mes. La app aprende tu tarifa real (incluyendo aseo y alumbrado) para avisarte con mayor precisión.'
                : `Valor promedio por recibo: ${formatCurrency(avgBill, settings.currency)} • Costo real: ${formatCurrency(costModel.effectiveRate, settings.currency)}/kWh.`}
            </p>
          </div>

          <button
            onClick={() => onAddBill()}
            className="px-5 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-slate-950 font-extrabold text-sm shadow-md transition-all inline-flex items-center justify-center gap-2 shrink-0 self-start sm:self-center"
          >
            <Plus size={19} strokeWidth={2.8} />
            <span>Anotar Recibo</span>
          </button>
        </div>

        {/* Calibrated Model Breakdown Pills */}
        {costModel.billsUsed > 0 && (
          <div className="relative z-10 mt-5 pt-4 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-slate-800/60 rounded-2xl p-3 border border-slate-700/50">
              <div className="text-slate-400">Costo real por kWh</div>
              <div className="text-base font-extrabold text-emerald-400 mt-0.5">
                {formatCurrency(costModel.effectiveRate, settings.currency)}
              </div>
            </div>

            {costModel.baseCharge > 0 ? (
              <div className="bg-slate-800/60 rounded-2xl p-3 border border-slate-700/50">
                <div className="text-slate-400">Cobros fijos estimados</div>
                <div className="text-base font-extrabold text-sky-400 mt-0.5">
                  {formatCurrency(costModel.baseCharge, settings.currency)}
                </div>
              </div>
            ) : (
              <div className="bg-slate-800/60 rounded-2xl p-3 border border-slate-700/50">
                <div className="text-slate-400">Tarifa base en ajustes</div>
                <div className="text-base font-bold text-slate-200 mt-0.5">
                  {formatCurrency(settings.tariffPerKwh, settings.currency)}
                </div>
              </div>
            )}

            <div className="col-span-2 sm:col-span-1 bg-slate-800/60 rounded-2xl p-3 border border-slate-700/50">
              <div className="text-slate-400">Precisión del modelo</div>
              <div className="text-base font-bold text-slate-100 mt-0.5">
                {costModel.confidence === 'high'
                  ? 'Alta (3+ recibos)'
                  : costModel.confidence === 'medium'
                  ? 'Media (calibrado)'
                  : 'Inicial'}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Why Did the Bill Change? (2+ bills) */}
      {billDrivers && (
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  billDrivers.amountDiff <= 0
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                }`}
              >
                {billDrivers.amountDiff <= 0 ? (
                  <TrendingDown size={20} strokeWidth={2.4} />
                ) : (
                  <TrendingUp size={20} strokeWidth={2.4} />
                )}
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  ¿Por qué cambió el último recibo?
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {billDrivers.prevPeriodLabel} vs {billDrivers.currentPeriodLabel}
                </p>
              </div>
            </div>

            <span
              className={`px-3 py-1 rounded-xl text-xs font-extrabold shrink-0 ${
                billDrivers.amountDiff <= 0
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              }`}
            >
              {billDrivers.amountDiff > 0 ? '+' : ''}
              {formatCurrency(billDrivers.amountDiff, settings.currency)}
            </span>
          </div>

          <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            {billDrivers.summaryText}
          </p>

          {billDrivers.consumptionEffect !== null && billDrivers.rateEffect !== null && (
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3.5 border border-slate-200/60 dark:border-slate-700/50">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Por tu consumo (kWh)
                </div>
                <div
                  className={`text-base font-extrabold mt-0.5 ${
                    billDrivers.consumptionEffect <= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {billDrivers.consumptionEffect > 0 ? '+' : ''}
                  {formatCurrency(billDrivers.consumptionEffect, settings.currency)}
                </div>
                {billDrivers.kwhDiff !== null && (
                  <div className="text-xs text-slate-400 mt-0.5">
                    {billDrivers.kwhDiff > 0 ? '+' : ''}
                    {billDrivers.kwhDiff} kWh
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3.5 border border-slate-200/60 dark:border-slate-700/50">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Por tarifa / cobros
                </div>
                <div
                  className={`text-base font-extrabold mt-0.5 ${
                    billDrivers.rateEffect <= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {billDrivers.rateEffect > 0 ? '+' : ''}
                  {formatCurrency(billDrivers.rateEffect, settings.currency)}
                </div>
                {billDrivers.rateDiff !== null && (
                  <div className="text-xs text-slate-400 mt-0.5">
                    {billDrivers.rateDiff > 0 ? '+' : ''}
                    {formatCurrency(billDrivers.rateDiff, settings.currency)}/kWh
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Monthly Bills Chart (when 2+ bills exist) */}
      {chartData.length >= 2 && (
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-5 sm:p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Receipt size={18} strokeWidth={2.4} />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Evolución de tus Recibos
                </h2>
                <p className="text-xs text-slate-400">Valor pagado mes a mes</p>
              </div>
            </div>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <XAxis
                  dataKey="label"
                  stroke="#64748b"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#64748b"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(val) => `${Math.round(val / 1000)}k`}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(16, 185, 129, 0.08)' }}
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const d = payload[0].payload;
                      return (
                        <div className="bg-slate-900 text-slate-100 p-3 rounded-2xl shadow-xl border border-slate-700 text-xs space-y-0.5">
                          <div className="font-semibold text-slate-300">{d.fullLabel}</div>
                          <div className="text-base font-extrabold text-emerald-400">
                            {formatCurrency(d.totalAmount, settings.currency)}
                          </div>
                          {d.kwh > 0 && (
                            <div className="text-slate-400">
                              {d.kwh} kWh • {formatCurrency(d.rate || 0, settings.currency)}/kWh
                            </div>
                          )}
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar dataKey="totalAmount" fill="#10b981" radius={[8, 8, 2, 2]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* List of Bills */}
      {billRecords.length === 0 ? (
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-8 sm:p-10 text-center shadow-sm space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto">
            <Receipt size={28} />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Todavía no has anotado ningún recibo
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            Cuando llegue la factura de la luz, solo toca <strong>"Anotar Recibo"</strong> y escribe en cuánto llegó. Eso basta para mejorar todas tus estimaciones.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-2">
            <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Historial de Recibos ({billRecords.length})
            </h3>
          </div>

          <div className="space-y-3">
            {billRecords.map((rec) => {
              const isConfirming = deleteConfirmId === rec.bill.id;
              const hasDiscrepancy =
                rec.kwhDiscrepancy !== null && Math.abs(rec.kwhDiscrepancy) >= 8;

              return (
                <div
                  key={rec.bill.id}
                  className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-5 shadow-sm space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-slate-500 dark:text-slate-400">
                          {rec.periodInfo.label}
                        </span>
                        {rec.bill.cutoffDate && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                            Corte: {formatShortDate(rec.bill.cutoffDate)}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {formatShortDate(rec.periodInfo.startDate)} – {formatShortDate(rec.periodInfo.endDate)} ({rec.periodInfo.totalDays} días)
                      </div>
                      <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-50 mt-0.5">
                        {formatCurrency(rec.bill.totalAmount, settings.currency)}
                      </div>
                    </div>

                    {/* Paid toggle pill */}
                    <button
                      type="button"
                      onClick={() => onTogglePaid(rec.bill.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-bold border transition-all ${
                        rec.bill.paid
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                          : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 hover:bg-amber-500/20'
                      }`}
                    >
                      {rec.bill.paid ? (
                        <>
                          <CheckCircle2 size={15} />
                          <span>Pagado</span>
                        </>
                      ) : (
                        <>
                          <Clock size={15} />
                          <span>Por pagar</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Metrics Row */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {rec.measuredKwh > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-300 font-semibold">
                        <Zap size={12} />
                        Medidor: {rec.measuredKwh.toFixed(1)} kWh
                      </span>
                    )}

                    {rec.bill.billedKwh && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                        Recibo: {rec.bill.billedKwh} kWh
                      </span>
                    )}

                    {rec.effectiveRatePerKwh && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold">
                        {formatCurrency(rec.effectiveRatePerKwh, settings.currency)} / kWh
                      </span>
                    )}

                    {rec.bill.dueDate && !rec.bill.paid && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-medium">
                        Vence: {rec.bill.dueDate}
                      </span>
                    )}
                  </div>

                  {/* Air-e Audit Alert */}
                  {hasDiscrepancy && rec.kwhDiscrepancy !== null && (
                    <div
                      className={`flex items-start gap-2 p-3 rounded-2xl text-xs font-medium ${
                        rec.kwhDiscrepancy > 0
                          ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20'
                          : 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20'
                      }`}
                    >
                      <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                      <span>
                        {rec.kwhDiscrepancy > 0
                          ? `Ojo: en el recibo cobraron +${rec.kwhDiscrepancy} kWh más de lo que marcó tu contador.`
                          : `En el recibo cobraron ${Math.abs(rec.kwhDiscrepancy)} kWh menos de lo que registraste.`}
                      </span>
                    </div>
                  )}

                  {rec.bill.note && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                      “{rec.bill.note}”
                    </p>
                  )}

                  {/* Footer Actions */}
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    {isConfirming ? (
                      <>
                        <button
                          onClick={() => {
                            onDeleteBill(rec.bill.id);
                            setDeleteConfirmId(null);
                          }}
                          className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
                        >
                          Sí, eliminar
                        </button>
                        <button
                          onClick={() => setDeleteConfirmId(null)}
                          className="px-3.5 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold"
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => onEditBill(rec.bill)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Edit2 size={14} />
                          <span>Editar</span>
                        </button>
                        <button
                          onClick={() => setDeleteConfirmId(rec.bill.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                        >
                          <Trash2 size={14} />
                          <span>Eliminar</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
