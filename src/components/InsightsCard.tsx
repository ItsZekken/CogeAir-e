import { Sparkles, CheckCircle2, AlertTriangle, Lightbulb } from 'lucide-react';
import type { InsightItem } from '../types';

interface InsightsCardProps {
  insights: InsightItem[];
}

export const InsightsCard: React.FC<InsightsCardProps> = ({ insights }) => {
  if (insights.length === 0) return null;

  return (
    <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-5 shadow-sm space-y-3">
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
          <Sparkles size={16} strokeWidth={2.4} />
        </div>
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          Lo más importante hoy
        </h2>
      </div>

      <div className="space-y-2.5">
        {insights.map((item) => {
          const isPositive = item.tone === 'positive';
          const isWarning = item.tone === 'warning';

          const boxClass = isPositive
            ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200/70 dark:border-emerald-900/50'
            : isWarning
            ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200/70 dark:border-amber-900/50'
            : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/70 dark:border-slate-700/50';

          const iconColor = isPositive
            ? 'text-emerald-600 dark:text-emerald-400'
            : isWarning
            ? 'text-amber-600 dark:text-amber-400'
            : 'text-sky-600 dark:text-sky-400';

          return (
            <div
              key={item.id}
              className={`rounded-2xl p-3.5 border flex items-start gap-3 ${boxClass}`}
            >
              <div className={`mt-0.5 shrink-0 ${iconColor}`}>
                {isPositive ? (
                  <CheckCircle2 size={18} />
                ) : isWarning ? (
                  <AlertTriangle size={18} />
                ) : (
                  <Lightbulb size={18} />
                )}
              </div>
              <div className="space-y-0.5 min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                  {item.title}
                </div>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.body}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
