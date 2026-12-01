import { Receipt, ArrowRight } from 'lucide-react';

interface PendingBillBannerProps {
  periodName: string;
  periodLabel: string;
  measuredKwh: number;
  onAddBill: () => void;
}

export const PendingBillBanner: React.FC<PendingBillBannerProps> = ({
  periodName,
  periodLabel,
  measuredKwh,
  onAddBill,
}) => {
  return (
    <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <Receipt size={20} strokeWidth={2.4} />
        </div>
        <div className="space-y-0.5">
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
            ¿Ya te llegó el recibo de {periodName}?
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Cerraste {periodLabel} con <strong>{measuredKwh.toFixed(1)} kWh</strong>. Anota en cuánto llegó para calibrar tus próximos cálculos.
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onAddBill}
        className="px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-bold text-sm shadow-sm transition-all inline-flex items-center justify-center gap-2 shrink-0 self-start sm:self-center"
      >
        <span>Anotar recibo</span>
        <ArrowRight size={16} strokeWidth={2.5} />
      </button>
    </div>
  );
};
