import { useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Info } from 'lucide-react';

interface MetricCardProps {
  title: string;
  icon: LucideIcon;
  value: string | number;
  unit?: string;
  subValue?: string;
  subIndicator?: 'positive' | 'negative' | 'neutral';
  accentColor?: string;
  tooltip?: string;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  title,
  icon: Icon,
  value,
  unit,
  subValue,
  subIndicator = 'neutral',
  accentColor = 'text-sky-500 dark:text-sky-400',
  tooltip,
}) => {
  const [showTooltip, setShowTooltip] = useState(false);

  const getSubColor = () => {
    switch (subIndicator) {
      case 'positive':
        return 'text-emerald-600 dark:text-emerald-400';
      case 'negative':
        return 'text-amber-600 dark:text-amber-400';
      default:
        return 'text-slate-500 dark:text-slate-400';
    }
  };

  return (
    <div className="relative bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-4 sm:p-5 shadow-sm transition-all hover:border-slate-300 dark:hover:border-slate-700">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className={`p-2 rounded-xl bg-slate-100 dark:bg-slate-800 ${accentColor}`}>
          <Icon size={18} strokeWidth={2.3} />
        </div>

        <div className="flex items-center gap-1.5 min-w-0">
          {subValue && (
            <span className={`text-xs font-bold truncate ${getSubColor()}`}>
              {subValue}
            </span>
          )}

          {tooltip && (
            <button
              type="button"
              onClick={() => setShowTooltip((prev) => !prev)}
              onBlur={() => setShowTooltip(false)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1 rounded-full shrink-0"
              aria-label={`Explicación de ${title}`}
            >
              <Info size={14} />
            </button>
          )}
        </div>
      </div>

      {showTooltip && tooltip && (
        <div className="mb-2.5 p-2.5 bg-slate-900 dark:bg-slate-800 text-slate-100 text-xs leading-relaxed rounded-2xl border border-slate-700">
          {tooltip}
        </div>
      )}

      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
        {title}
      </div>

      <div className="flex items-baseline gap-1.5 flex-wrap">
        <span className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50">
          {value}
        </span>
        {unit && (
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {unit}
          </span>
        )}
      </div>
    </div>
  );
};
