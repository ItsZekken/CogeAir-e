import { useState, useMemo } from 'react';
import { X, Check, Zap, Clock, Calendar, AlertTriangle, CalendarCheck2, Receipt } from 'lucide-react';
import type { MeterReading, ProcessedReading, AppSettings } from '../types';
import {
  formatCurrency,
  formatShortDate,
  getTodayLocalKey,
  getYesterdayLocalKey,
  parseDate,
} from '../utils/calculations';

interface AddReadingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: {
    date: string;
    value: number;
    time?: string;
    note?: string;
    isCutoff?: boolean;
  }) => void;
  onSwitchToAddBill?: (suggestedCutoffDate: string) => void;
  initialReading?: MeterReading | null;
  allReadings: MeterReading[];
  latestProcessed: ProcessedReading | null;
  typicalDailyAvg?: number;
  effectiveRate: number;
  settings: AppSettings;
}

const QUICK_NOTES = [
  'Aire prendido',
  'Lavadora',
  'Visitas en casa',
  'Fuera de casa',
];

function getCurrentTimeStr(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export const AddReadingModal: React.FC<AddReadingModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onSwitchToAddBill,
  initialReading,
  allReadings,
  latestProcessed,
  typicalDailyAvg = 0,
  effectiveRate,
  settings,
}) => {
  const todayKey = getTodayLocalKey();
  const yesterdayKey = getYesterdayLocalKey();

  const [date, setDate] = useState(() => initialReading?.date || todayKey);
  const [time, setTime] = useState(() =>
    initialReading ? initialReading.time || '' : getCurrentTimeStr()
  );
  const [valueStr, setValueStr] = useState(() =>
    initialReading ? initialReading.value.toString() : ''
  );
  const [note, setNote] = useState(() => initialReading?.note || '');
  const [isCutoff, setIsCutoff] = useState(() => Boolean(initialReading?.isCutoff));
  const [error, setError] = useState<string | null>(null);
  const [suggestBillShortcut, setSuggestBillShortcut] = useState(false);
  const [confirmingAnomaly, setConfirmingAnomaly] = useState(false);

  const { prevNeighbor, nextNeighbor } = useMemo(() => {
    const others = allReadings
      .filter((r) => r.id !== initialReading?.id && r.date !== date)
      .sort((a, b) => a.date.localeCompare(b.date));

    let prev: MeterReading | null = null;
    let next: MeterReading | null = null;
    for (const r of others) {
      if (r.date < date) prev = r;
      if (r.date > date && !next) {
        next = r;
        break;
      }
    }
    return { prevNeighbor: prev, nextNeighbor: next };
  }, [allReadings, initialReading?.id, date]);

  if (!isOpen) return null;

  const numValue = parseFloat(valueStr.replace(',', '.'));
  const isValidNum = !isNaN(numValue) && numValue > 0;
  const looksLikeColombianBillThousands = /^\s*\d{2,3}\.\d{3}\s*$/.test(valueStr);

  const referencePrev = prevNeighbor || (latestProcessed && date >= latestProcessed.date ? latestProcessed : null);

  let deltaPreview: number | null = null;
  let daysGap = 1;
  let dailyPreview: number | null = null;
  let estimatedCost: number | null = null;

  if (isValidNum && referencePrev && date >= referencePrev.date) {
    deltaPreview = Number((numValue - referencePrev.value).toFixed(2));
    if (date > referencePrev.date) {
      const diffMs = parseDate(date).getTime() - parseDate(referencePrev.date).getTime();
      daysGap = Math.max(1, Math.round(diffMs / (1000 * 60 * 60 * 24)));
    }
    dailyPreview = Number((deltaPreview / daysGap).toFixed(2));
    estimatedCost = Math.round(deltaPreview * effectiveRate);
  }

  // Typo guardrail: unusually large daily jump (e.g., accidental extra digit)
  const anomalyThreshold = Math.max(25, (typicalDailyAvg || settings.dailyTargetKwh || 5) * 4);
  const looksLikeTypo =
    dailyPreview !== null && deltaPreview !== null && deltaPreview > 0 && dailyPreview > anomalyThreshold;

  const handleAdjustValue = (amount: number) => {
    const base = isValidNum ? numValue : referencePrev ? referencePrev.value : 0;
    const newVal = Math.max(0, Number((base + amount).toFixed(2)));
    setValueStr(newVal.toString());
    setConfirmingAnomaly(false);
    setSuggestBillShortcut(false);
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      setError('Elige una fecha');
      return;
    }
    if (!isValidNum) {
      setError('Escribe el número que marca el medidor');
      return;
    }

    // Chronological sequence guardrail (works for BOTH today AND past dates!)
    if (prevNeighbor && numValue < prevNeighbor.value) {
      setSuggestBillShortcut(true);
      setError(
        looksLikeColombianBillThousands
          ? `Escribiste "${valueStr.trim()}" (${numValue}), menor que tu contador del ${formatShortDate(prevNeighbor.date)} (${prevNeighbor.value} kWh). ¿Querías anotar el valor de un recibo en pesos?`
          : `El número (${numValue}) es menor que tu lectura del ${formatShortDate(prevNeighbor.date)} (${prevNeighbor.value} kWh). Revisa si faltó un dígito o si querías anotar un recibo.`
      );
      return;
    }

    if (nextNeighbor && numValue > nextNeighbor.value) {
      setSuggestBillShortcut(false);
      setError(
        `El número (${numValue}) es mayor que tu lectura posterior del ${formatShortDate(nextNeighbor.date)} (${nextNeighbor.value} kWh). Revisa la fecha o el valor.`
      );
      return;
    }

    if (looksLikeTypo && !confirmingAnomaly) {
      setConfirmingAnomaly(true);
      return;
    }

    onSave({
      date,
      value: Number(numValue.toFixed(2)),
      time: time.trim() || undefined,
      note: note.trim() || undefined,
      isCutoff: isCutoff || undefined,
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
            <div className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <Zap size={20} strokeWidth={2.4} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 leading-tight">
                {initialReading ? 'Editar Lectura' : 'Anotar Lectura'}
              </h2>
              {referencePrev && !initialReading && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Lectura anterior ({formatShortDate(referencePrev.date)}):{' '}
                  <strong>{referencePrev.value.toFixed(2)} kWh</strong>
                </p>
              )}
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
          {/* Main Numeric Input */}
          <div className="bg-slate-50 dark:bg-slate-800/60 rounded-3xl p-5 border border-slate-200/80 dark:border-slate-700/60 text-center">
            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
              ¿Qué marca el contador?
            </label>

            <div className="flex items-center justify-center gap-2">
              <input
                type="text"
                inputMode="decimal"
                placeholder={referencePrev ? (referencePrev.value + 4.5).toFixed(1) : '0.00'}
                value={valueStr}
                onChange={(e) => {
                  setValueStr(e.target.value);
                  setConfirmingAnomaly(false);
                  setSuggestBillShortcut(false);
                  setError(null);
                }}
                autoFocus
                className="w-full text-center text-3xl sm:text-4xl font-extrabold tracking-tight bg-transparent text-slate-900 dark:text-slate-50 focus:outline-none"
              />
              <span className="text-base font-bold text-slate-400">kWh</span>
            </div>

            {/* Quick Adjust Steppers */}
            <div className="flex items-center justify-center gap-2 mt-4 pt-3 border-t border-slate-200/60 dark:border-slate-700/40">
              {[0.5, 1, 5].map((step) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => handleAdjustValue(step)}
                  className="px-3.5 py-2 text-xs font-bold rounded-xl bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600 transition-colors"
                >
                  +{step}
                </button>
              ))}
            </div>

            {/* Live Delta Preview */}
            {deltaPreview !== null && deltaPreview >= 0 && (
              <div className="mt-3 text-xs sm:text-sm flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-slate-500 dark:text-slate-400">
                <span>
                  {daysGap > 1 ? `En ${daysGap} días: ` : 'Consumo: '}
                  <strong
                    className={
                      (dailyPreview || 0) > settings.dailyTargetKwh
                        ? 'text-amber-500'
                        : 'text-emerald-500'
                    }
                  >
                    +{deltaPreview.toFixed(2)} kWh
                  </strong>
                  {daysGap > 1 && dailyPreview !== null && (
                    <span className="text-slate-400"> ({dailyPreview.toFixed(1)}/día)</span>
                  )}
                </span>
                {estimatedCost !== null && estimatedCost > 0 && (
                  <span>
                    • Est.{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {formatCurrency(estimatedCost, settings.currency)}
                    </strong>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Typo Guardrail Warning */}
          {confirmingAnomaly && deltaPreview !== null && (
            <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-200 text-xs sm:text-sm space-y-2">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle size={18} className="text-amber-500 shrink-0" />
                <span>¿Segura de ese número?</span>
              </div>
              <p className="leading-relaxed">
                Eso daría <strong>+{deltaPreview.toFixed(1)} kWh</strong> ({dailyPreview?.toFixed(1)} kWh/día), que es mucho más alto de lo normal. Revisa si sobró un dígito o toca abajo para guardar así.
              </p>
            </div>
          )}

          {/* Quick Date Chips (Hoy / Ayer) + Date & Time */}
          <div className="space-y-2.5">
            {!initialReading && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDate(todayKey);
                    setError(null);
                    setSuggestBillShortcut(false);
                  }}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-all ${
                    date === todayKey
                      ? 'bg-sky-500/15 border-sky-500 text-sky-600 dark:text-sky-300'
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDate(yesterdayKey);
                    setError(null);
                    setSuggestBillShortcut(false);
                  }}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-all ${
                    date === yesterdayKey
                      ? 'bg-sky-500/15 border-sky-500 text-sky-600 dark:text-sky-300'
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Ayer
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Fecha
                </label>
                <div className="flex items-center bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 px-3 py-2.5">
                  <Calendar size={16} className="text-slate-400 mr-2 shrink-0" />
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => {
                      setDate(e.target.value);
                      setError(null);
                      setSuggestBillShortcut(false);
                    }}
                    className="w-full bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Hora (opcional)
                </label>
                <div className="flex items-center bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 px-3 py-2.5">
                  <Clock size={16} className="text-slate-400 mr-2 shrink-0" />
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Optional Cutoff Day Marker */}
          <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-900/50 cursor-pointer">
            <div className="flex items-start gap-2.5">
              <CalendarCheck2 size={18} className="text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <div className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
                  Hoy fue día de corte del recibo
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Márcalo solo cuando Air-e cierre el ciclo para empezar el nuevo mes
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={isCutoff}
              onChange={(e) => setIsCutoff(e.target.checked)}
              className="w-5 h-5 rounded-lg accent-emerald-500 cursor-pointer shrink-0"
            />
          </label>

          {/* Notes field + One-tap Quick Chips */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
              Nota (opcional)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_NOTES.map((chip) => {
                const isSelected = note === chip;
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setNote(isSelected ? '' : chip)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                      isSelected
                        ? 'bg-sky-500/15 border-sky-500 text-sky-600 dark:text-sky-300'
                        : 'bg-slate-100 dark:bg-slate-800 border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              placeholder="O escribe tu propia nota..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
            />
          </div>

          {/* Error notice + Bill Shortcut if it looks like a receipt amount */}
          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 space-y-2.5">
              <div className="text-xs sm:text-sm text-rose-600 dark:text-rose-300 font-semibold leading-relaxed">
                {error}
              </div>
              {suggestBillShortcut && onSwitchToAddBill && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSwitchToAddBill(date);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
                >
                  <Receipt size={14} />
                  <span>Ir a Anotar Recibo de luz</span>
                </button>
              )}
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            className={`w-full py-4 px-4 rounded-2xl active:scale-[0.99] text-white font-bold text-base shadow-md transition-all flex items-center justify-center gap-2 mt-2 ${
              confirmingAnomaly
                ? 'bg-amber-600 hover:bg-amber-500'
                : 'bg-sky-600 hover:bg-sky-500'
            }`}
          >
            <Check size={20} strokeWidth={2.5} />
            <span>
              {confirmingAnomaly ? 'Sí, el número está bien — Guardar' : 'Guardar Lectura'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};
