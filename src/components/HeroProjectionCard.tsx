import { useState } from 'react';
import {
  Info,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  Share2,
  Receipt,
} from 'lucide-react';
import type { CycleProjection } from '../types';
import { formatCurrency, formatShortDate } from '../utils/calculations';

interface HeroProjectionCardProps {
  projection: CycleProjection;
  currency: string;
  onShare?: () => void;
  onQuickAddBill?: () => void;
}

export const HeroProjectionCard: React.FC<HeroProjectionCardProps> = ({
  projection,
  currency,
  onShare,
  onQuickAddBill,
}) => {
  const [showTooltip, setShowTooltip] = useState(false);

  const {
    periodLabel,
    currentKwh,
    projectedTotal,
    dailyAvg,
    daysElapsed,
    daysTotal,
    daysRemaining,
    projectedCost,
    monthlyTarget,
    monthlyTargetCost,
    targetUnit,
    targetNature,
    targetDiff,
    targetCostDiff,
    recommendedDailyAllowance,
    recommendedDailyCostAllowance,
    status,
    costModelDescription,
    isCalibrated,
    isOpenCycle,
    isOverdueCutoff,
    periodStartDate,
  } = projection;

  const isCurrencyPrimary = targetUnit === 'currency';

  const getStatusText = () => {
    if (!monthlyTarget) return null;

    if (isCurrencyPrimary && monthlyTargetCost) {
      const absMoney = formatCurrency(Math.abs(targetCostDiff), currency);
      if (targetNature === 'ceiling') {
        return targetCostDiff <= 0 ? `Vas bien (-${absMoney})` : `¡Ojo! +${absMoney}`;
      }
      if (targetNature === 'floor') {
        return targetCostDiff >= 0 ? `Sobre piso (+${absMoney})` : `Falta ${absMoney}`;
      }
      return Math.abs(targetCostDiff) <= monthlyTargetCost * 0.04
        ? 'En meta'
        : targetCostDiff > 0
        ? `+${absMoney} sobre meta`
        : `-${absMoney} bajo meta`;
    }

    const absDiff = Math.abs(targetDiff).toFixed(1);
    if (targetNature === 'ceiling') {
      if (targetDiff <= 0) {
        return `Vas suave (-${absDiff} kWh)`;
      }
      return `¡Pilas! +${absDiff} kWh`;
    }
    if (targetNature === 'floor') {
      if (targetDiff >= 0) {
        return `Sobre piso (+${absDiff} kWh)`;
      }
      return `¡Ojo! -${absDiff} kWh`;
    }
    if (Math.abs(targetDiff) <= 2) return 'En meta';
    return targetDiff > 0 ? `+${absDiff} kWh sobre meta` : `-${absDiff} kWh bajo meta`;
  };

  const getStatusBadgeClass = () => {
    if (status === 'onTrack') {
      return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    }
    if (status === 'warning') {
      return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
    }
    return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
  };

  const percentProgress = monthlyTarget
    ? Math.min(100, projection.targetPercent)
    : Math.round((daysElapsed / daysTotal) * 100);

  return (
    <div className="relative bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950 text-white rounded-3xl p-5 sm:p-6 shadow-lg border border-sky-900/40 overflow-hidden">
      {/* Ambient lighting */}
      <div className="absolute top-0 right-0 w-64 h-64 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Top Header */}
      <div className="flex items-start justify-between gap-3 mb-4 relative z-10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
            <TrendingUp size={20} strokeWidth={2.4} />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm sm:text-base font-bold tracking-tight text-slate-100">
                Proyección de {periodLabel}
              </span>
              <button
                type="button"
                onClick={() => setShowTooltip((p) => !p)}
                className="text-slate-400 hover:text-slate-200 p-1 rounded-full"
                aria-label="Cómo se calcula la proyección"
              >
                <Info size={15} />
              </button>
            </div>
            <div className="text-xs text-slate-400">
              Desde {formatShortDate(periodStartDate)} • Día {daysElapsed}
              {isOverdueCutoff
                ? ' • Esperando fecha de corte'
                : ` de ${isOpenCycle ? '~' : ''}${daysTotal} • ${
                    daysRemaining === 0 ? 'Ciclo cerrado' : `faltan ${daysRemaining} días`
                  }`}
            </div>
          </div>
        </div>

        {/* Share button */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onShare && (
            <button
              type="button"
              onClick={onShare}
              title="Compartir resumen por WhatsApp"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 text-xs font-semibold border border-slate-700/60 transition-colors"
            >
              <Share2 size={14} />
              <span className="hidden sm:inline">Compartir</span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable Plain-Spanish Explanation */}
      {showTooltip && (
        <div className="relative z-10 mb-4 p-3.5 bg-slate-950/90 text-slate-200 text-xs rounded-2xl border border-slate-700 leading-relaxed">
          Calculamos tu ritmo diario ({dailyAvg.toFixed(1)} kWh/día) sobre los días medidos y lo proyectamos hasta el cierre del ciclo. El valor en pesos usa: <strong>{costModelDescription}</strong>.
        </div>
      )}

      {/* Hero Main Figures: kWh (primary for Mom) + Estimated Bill ($) prominently alongside */}
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-3 my-3">
        <div>
          {isCurrencyPrimary ? (
            <>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-0.5">
                Recibo estimado
              </div>
              <div className="text-4xl sm:text-5xl font-extrabold tracking-tight text-emerald-400">
                ~{formatCurrency(projectedCost, currency)}
              </div>
              <div className="text-sm text-slate-300 mt-1 font-semibold">
                Consumo estimado: <span className="text-sky-400 font-bold">~{projectedTotal.toFixed(1)} kWh</span>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-baseline gap-2">
                <span className="text-4xl sm:text-5xl font-extrabold tracking-tight text-sky-400">
                  ~{projectedTotal.toFixed(1)}
                </span>
                <span className="text-lg font-bold text-slate-400">kWh</span>
              </div>
              <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                <span className="text-sm text-slate-300">Recibo estimado:</span>
                <span className="text-lg sm:text-xl font-extrabold text-emerald-400">
                  {formatCurrency(projectedCost, currency)}
                </span>
              </div>
            </>
          )}
        </div>

        {/* Status Badge */}
        {monthlyTarget && (
          <div
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border text-xs sm:text-sm font-bold self-start sm:self-end ${getStatusBadgeClass()}`}
          >
            {status === 'onTrack' ? (
              <CheckCircle2 size={16} />
            ) : (
              <AlertTriangle size={16} />
            )}
            <span>{getStatusText()}</span>
          </div>
        )}
      </div>

      {/* Calibration indicator pill */}
      <div className="relative z-10 flex items-center justify-between gap-2 flex-wrap mt-2 mb-4">
        <div
          className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-xl ${
            isCalibrated
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
              : 'bg-slate-800/80 text-slate-300 border border-slate-700/60'
          }`}
        >
          <Sparkles size={12} />
          <span>{costModelDescription}</span>
        </div>

        {(!isCalibrated || isOverdueCutoff) && onQuickAddBill && (
          <button
            type="button"
            onClick={onQuickAddBill}
            className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400 hover:text-emerald-300 transition-colors"
          >
            <Receipt size={13} />
            <span>
              {isOverdueCutoff ? 'Definir fecha de corte y recibo' : 'Anotar recibo para calibrar'}
            </span>
          </button>
        )}
      </div>

      {/* Progress Bar */}
      <div className="space-y-2 relative z-10 my-3">
        <div className="flex justify-between text-xs sm:text-sm text-slate-300 font-medium">
          <span>
            Llevas: <strong className="text-white">{currentKwh.toFixed(1)} kWh</strong> ({percentProgress}%)
          </span>
          {monthlyTarget && (
            <span>
              Meta:{' '}
              <strong className="text-white">
                {isCurrencyPrimary && monthlyTargetCost
                  ? formatCurrency(monthlyTargetCost, currency)
                  : `${monthlyTarget} kWh`}
              </strong>
            </span>
          )}
        </div>

        <div className="h-2.5 w-full bg-slate-800 rounded-full overflow-hidden p-0.5 border border-slate-700/60">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              status === 'critical'
                ? 'bg-rose-400'
                : status === 'warning'
                ? 'bg-amber-400'
                : 'bg-sky-400'
            }`}
            style={{ width: `${Math.min(100, percentProgress)}%` }}
          />
        </div>
      </div>

      {/* Actionable Consumption Advice Box */}
      {monthlyTarget && daysRemaining > 0 && (
        <div className="relative z-10 mt-4 pt-3.5 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm">
          <div className="text-slate-300">
            {targetNature === 'ceiling' && (
              <span>
                Para cumplir, gasta máximo{' '}
                <strong
                  className={
                    recommendedDailyAllowance < dailyAvg
                      ? 'text-amber-400 font-extrabold'
                      : 'text-emerald-400 font-extrabold'
                  }
                >
                  {recommendedDailyAllowance} kWh/día
                </strong>
                {recommendedDailyCostAllowance > 0 && (
                  <span className="text-slate-400">
                    {' '}
                    (~{formatCurrency(recommendedDailyCostAllowance, currency)}/día)
                  </span>
                )}
              </span>
            )}
            {targetNature === 'floor' && (
              <span>
                Mínimo sugerido:{' '}
                <strong className="text-emerald-400 font-extrabold">
                  {recommendedDailyAllowance} kWh/día
                </strong>
              </span>
            )}
            {targetNature === 'target' && (
              <span>
                Consumo sugerido:{' '}
                <strong className="text-sky-400 font-extrabold">
                  {recommendedDailyAllowance} kWh/día
                </strong>
              </span>
            )}
          </div>

          <div className="text-slate-400 sm:text-right">
            Tu ritmo: <strong className="text-slate-100">{dailyAvg.toFixed(1)} kWh/día</strong>
          </div>
        </div>
      )}
    </div>
  );
};
