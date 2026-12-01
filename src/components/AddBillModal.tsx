import { useState, useMemo } from 'react';
import {
  X,
  Check,
  Receipt,
  ChevronDown,
  ChevronUp,
  Calendar,
  Zap,
  Sparkles,
} from 'lucide-react';
import type { AppSettings, MonthlyBill } from '../types';
import {
  formatCurrency,
  getPeriodInfoByKey,
  getTodayLocalKey,
  type MonthBucket,
} from '../utils/calculations';
import type { SaveBillInput } from '../hooks/useMeterData';

interface AddBillModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (input: SaveBillInput) => void;
  initialBill?: MonthlyBill | null;
  defaultPeriodKey?: string;
  monthlyBuckets: MonthBucket[];
  settings: AppSettings;
}

function buildPeriodOptions(monthlyBuckets: MonthBucket[], cutoffDay?: number, extraKey?: string) {
  const keys = new Set<string>();
  const today = getTodayLocalKey();
  const [curY, curM] = today.split('-').map(Number);

  // Include current month and last 12 months
  for (let i = 0; i < 13; i++) {
    let m = curM - i;
    let y = curY;
    while (m <= 0) {
      m += 12;
      y -= 1;
    }
    keys.add(`${y}-${String(m).padStart(2, '0')}`);
  }

  for (const b of monthlyBuckets) {
    keys.add(b.key);
  }
  if (extraKey) keys.add(extraKey);

  return Array.from(keys)
    .sort((a, b) => b.localeCompare(a))
    .map((key) => getPeriodInfoByKey(key, cutoffDay));
}

function formatInputThousands(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return parseInt(digits, 10).toLocaleString('es-CO');
}

function parseThousands(formatted: string): number {
  const digits = formatted.replace(/\D/g, '');
  if (!digits) return 0;
  return parseInt(digits, 10);
}

export const AddBillModal: React.FC<AddBillModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialBill,
  defaultPeriodKey,
  monthlyBuckets,
  settings,
}) => {
  const periodOptions = useMemo(
    () =>
      buildPeriodOptions(
        monthlyBuckets,
        settings.billingCutoffDay,
        initialBill?.periodKey || defaultPeriodKey
      ),
    [monthlyBuckets, settings.billingCutoffDay, initialBill?.periodKey, defaultPeriodKey]
  );

  const [periodKey, setPeriodKey] = useState(
    () =>
      initialBill?.periodKey ||
      defaultPeriodKey ||
      periodOptions[0]?.key ||
      getTodayLocalKey().slice(0, 7)
  );
  const [amountDisplay, setAmountDisplay] = useState(() =>
    initialBill ? initialBill.totalAmount.toLocaleString('es-CO') : ''
  );
  const [paid, setPaid] = useState(() => Boolean(initialBill?.paid));
  const [showOptional, setShowOptional] = useState(() =>
    Boolean(
      initialBill?.billedKwh ||
        initialBill?.fixedCharges ||
        initialBill?.dueDate ||
        initialBill?.note
    )
  );
  const [billedKwhStr, setBilledKwhStr] = useState(() =>
    initialBill?.billedKwh ? initialBill.billedKwh.toString() : ''
  );
  const [fixedChargesDisplay, setFixedChargesDisplay] = useState(() =>
    initialBill?.fixedCharges ? initialBill.fixedCharges.toLocaleString('es-CO') : ''
  );
  const [dueDate, setDueDate] = useState(() => initialBill?.dueDate || '');
  const [note, setNote] = useState(() => initialBill?.note || '');
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const totalAmount = parseThousands(amountDisplay);
  const billedKwh = parseFloat(billedKwhStr.replace(',', '.'));
  const fixedCharges = parseThousands(fixedChargesDisplay);

  const matchedBucket = monthlyBuckets.find((b) => b.key === periodKey);
  const measuredKwh = matchedBucket ? matchedBucket.summary.totalKwh : 0;
  const referenceKwh = !isNaN(billedKwh) && billedKwh > 0 ? billedKwh : measuredKwh;
  const liveEffectiveRate =
    totalAmount > 0 && referenceKwh > 5 ? Math.round(totalAmount / referenceKwh) : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!periodKey) {
      setError('Elige el mes del recibo');
      return;
    }
    if (totalAmount <= 0) {
      setError('Escribe en cuánto llegó el recibo');
      return;
    }

    onSave({
      id: initialBill?.id,
      periodKey,
      totalAmount,
      billedKwh: !isNaN(billedKwh) && billedKwh > 0 ? billedKwh : undefined,
      fixedCharges: fixedCharges > 0 ? fixedCharges : undefined,
      paid,
      dueDate: dueDate || undefined,
      note: note.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-sm transition-opacity"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 sm:p-7">
        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Receipt size={20} strokeWidth={2.4} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 leading-tight">
                {initialBill ? 'Editar Recibo' : 'Anotar Recibo del Mes'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Esto mejora el cálculo de tus próximos meses
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-2.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Month / Cycle Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
              Mes del recibo
            </label>
            <div className="flex items-center bg-slate-50 dark:bg-slate-800/70 rounded-2xl border border-slate-200 dark:border-slate-700/70 px-3.5 py-3">
              <Calendar size={18} className="text-slate-400 mr-2.5 shrink-0" />
              <select
                value={periodKey}
                onChange={(e) => setPeriodKey(e.target.value)}
                className="w-full bg-transparent text-sm font-bold text-slate-900 dark:text-slate-100 focus:outline-none"
              >
                {periodOptions.map((opt) => (
                  <option
                    key={opt.key}
                    value={opt.key}
                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Main Bill Amount Input */}
          <div className="bg-slate-50 dark:bg-slate-800/60 rounded-3xl p-5 border border-slate-200/80 dark:border-slate-700/60 text-center">
            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
              ¿En cuánto llegó el recibo?
            </label>

            <div className="flex items-center justify-center gap-2">
              <span className="text-2xl font-bold text-emerald-500">{settings.currency}</span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="180.000"
                value={amountDisplay}
                onChange={(e) => setAmountDisplay(formatInputThousands(e.target.value))}
                autoFocus
                className="w-full max-w-[220px] text-center text-3xl sm:text-4xl font-extrabold tracking-tight bg-transparent text-slate-900 dark:text-slate-50 focus:outline-none"
              />
            </div>

            {/* Live feedback based on readings for that cycle */}
            {measuredKwh > 0 && (
              <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-700/50 text-xs text-slate-500 dark:text-slate-400 space-y-1">
                <div className="inline-flex items-center gap-1.5">
                  <Zap size={13} className="text-sky-500" />
                  <span>
                    En este ciclo mediste <strong className="text-slate-800 dark:text-slate-200">{measuredKwh.toFixed(1)} kWh</strong>
                  </span>
                </div>
                {liveEffectiveRate && (
                  <div className="flex items-center justify-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                    <Sparkles size={13} />
                    <span>
                      Costo real: {formatCurrency(liveEffectiveRate, settings.currency)} por kWh
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Paid toggle */}
          <label className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/50 cursor-pointer">
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Ya pagué este recibo
            </span>
            <input
              type="checkbox"
              checked={paid}
              onChange={(e) => setPaid(e.target.checked)}
              className="w-5 h-5 rounded-lg accent-emerald-500 cursor-pointer"
            />
          </label>

          {/* Collapsible Optional Details */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowOptional((prev) => !prev)}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
            >
              <span>Más detalles del recibo (opcional)</span>
              {showOptional ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {showOptional && (
              <div className="p-4 space-y-3.5 bg-white dark:bg-slate-900/60">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    kWh que cobró Air-e en el recibo
                  </label>
                  <div className="flex items-center bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/60 px-3.5 py-2.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder={measuredKwh > 0 ? `Ej: ${Math.round(measuredKwh)}` : 'Ej: 145'}
                      value={billedKwhStr}
                      onChange={(e) => setBilledKwhStr(e.target.value)}
                      className="w-full bg-transparent text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                    <span className="text-xs font-semibold text-slate-400">kWh</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Si lo escribes, comparamos si te cobraron de más frente a tu medidor.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Otros cobros fijos (aseo, alumbrado)
                  </label>
                  <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/60 px-3.5 py-2.5">
                    <span className="text-xs font-bold text-slate-400">{settings.currency}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="Ej: 25.000"
                      value={fixedChargesDisplay}
                      onChange={(e) => setFixedChargesDisplay(formatInputThousands(e.target.value))}
                      className="w-full bg-transparent text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Fecha límite de pago
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/60 px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Nota
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: Subió el alumbrado o hubo visitas"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/60 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="text-xs text-rose-500 font-semibold px-2">{error}</div>
          )}

          {/* Submit */}
          <button
            type="submit"
            className="w-full py-4 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-bold text-base shadow-md transition-all flex items-center justify-center gap-2"
          >
            <Check size={20} strokeWidth={2.5} />
            <span>{initialBill ? 'Guardar Cambios' : 'Guardar Recibo'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
