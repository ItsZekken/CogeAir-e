import { useState, useRef } from 'react';
import {
  Sun,
  Moon,
  Laptop,
  RotateCcw,
  Sliders,
  Check,
  Target,
  Smartphone,
  Download,
  WifiOff,
  ChevronDown,
  ChevronUp,
  Type,
  Sparkles,
  ShieldCheck,
  Share2,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import type {
  AppSettings,
  CostModel,
  StorageProtectionStatus,
  TargetNature,
  TargetUnit,
} from '../types';
import { formatCurrency } from '../utils/calculations';
import type { JsonImportReport } from '../hooks/useMeterData';

interface SettingsViewProps {
  settings: AppSettings;
  costModel: CostModel;
  storageProtection: StorageProtectionStatus;
  readingsCount: number;
  billsCount: number;
  onUpdateSettings: (newPartial: Partial<AppSettings>) => void;
  onResetData: () => void;
  onExportJson: () => void;
  onShareBackup: () => Promise<'shared' | 'downloaded' | 'cancelled'>;
  onImportJsonFiles: (jsonStrings: string[]) => Promise<JsonImportReport>;
  isInstallable?: boolean;
  isInstalled?: boolean;
  onPromptInstall?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  costModel,
  storageProtection,
  readingsCount,
  billsCount,
  onUpdateSettings,
  onResetData,
  onExportJson,
  onShareBackup,
  onImportJsonFiles,
  isInstallable = false,
  isInstalled = false,
  onPromptInstall,
}) => {
  const [tariff, setTariff] = useState(settings.tariffPerKwh.toString());
  const [currency, setCurrency] = useState(settings.currency);
  const [dailyTarget, setDailyTarget] = useState(settings.dailyTargetKwh.toString());
  const [monthlyTarget, setMonthlyTarget] = useState(
    settings.monthlyTargetKwh ? settings.monthlyTargetKwh.toString() : '140'
  );
  const [monthlyTargetCost, setMonthlyTargetCost] = useState(
    settings.monthlyTargetCost ? settings.monthlyTargetCost.toString() : '150000'
  );
  const [targetUnit, setTargetUnit] = useState<TargetUnit>(settings.targetUnit || 'kwh');
  const [hasMonthlyTarget, setHasMonthlyTarget] = useState(
    settings.targetUnit === 'currency'
      ? settings.monthlyTargetCost !== undefined
      : settings.monthlyTargetKwh !== undefined
  );
  const [targetNature, setTargetNature] = useState<TargetNature>(settings.targetNature || 'ceiling');
  const [billingCutoffDay, setBillingCutoffDay] = useState(
    settings.billingCutoffDay !== undefined ? settings.billingCutoffDay.toString() : ''
  );
  const [showAdvancedTarget, setShowAdvancedTarget] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [showDangerZone, setShowDangerZone] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  // Sync local form state cleanly when settings prop changes (e.g. IndexedDB hydration or backup restore)
  const [prevSettings, setPrevSettings] = useState(settings);
  if (settings !== prevSettings) {
    setPrevSettings(settings);
    setTariff(settings.tariffPerKwh.toString());
    setCurrency(settings.currency);
    setDailyTarget(settings.dailyTargetKwh.toString());
    setMonthlyTarget(settings.monthlyTargetKwh ? settings.monthlyTargetKwh.toString() : '140');
    setMonthlyTargetCost(
      settings.monthlyTargetCost ? settings.monthlyTargetCost.toString() : '150000'
    );
    setTargetUnit(settings.targetUnit || 'kwh');
    setHasMonthlyTarget(
      settings.targetUnit === 'currency'
        ? settings.monthlyTargetCost !== undefined
        : settings.monthlyTargetKwh !== undefined
    );
    setTargetNature(settings.targetNature || 'ceiling');
    setBillingCutoffDay(
      settings.billingCutoffDay !== undefined ? settings.billingCutoffDay.toString() : ''
    );
  }

  const handleSaveParameters = (e: React.FormEvent) => {
    e.preventDefault();
    const tNum = parseFloat(tariff);
    const dailyTargetNum = parseFloat(dailyTarget);
    const monthlyTargetNum = parseFloat(monthlyTarget);
    const monthlyCostNum = parseFloat(monthlyTargetCost.replace(/\D/g, ''));
    const cutoffNum = parseInt(billingCutoffDay, 10);

    onUpdateSettings({
      tariffPerKwh: !isNaN(tNum) && tNum >= 0 ? tNum : settings.tariffPerKwh,
      currency: currency.trim() || '$',
      dailyTargetKwh:
        !isNaN(dailyTargetNum) && dailyTargetNum > 0 ? dailyTargetNum : settings.dailyTargetKwh,
      targetUnit,
      monthlyTargetKwh:
        hasMonthlyTarget && !isNaN(monthlyTargetNum) && monthlyTargetNum > 0
          ? monthlyTargetNum
          : undefined,
      monthlyTargetCost:
        hasMonthlyTarget && !isNaN(monthlyCostNum) && monthlyCostNum > 0
          ? monthlyCostNum
          : undefined,
      targetNature,
      billingCutoffDay:
        !isNaN(cutoffNum) && cutoffNum >= 1 && cutoffNum <= 31 ? cutoffNum : undefined,
    });

    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2800);
  };

  return (
    <div className="space-y-6 pb-28 md:pb-12 max-w-xl mx-auto">
      {/* Unified Form: Monthly Goal + Tariff & Billing Cycle */}
      <form onSubmit={handleSaveParameters} className="space-y-6">
        {/* Monthly Goal Card */}
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <Target size={19} strokeWidth={2.4} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Meta del Mes
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Te avisamos si vas bien o si te estás pasando
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <label className="flex items-center justify-between cursor-pointer py-1">
              <div className="pr-4">
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Activar meta mensual
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Muestra barra de avance y consumo sugerido por día
                </div>
              </div>
              <input
                type="checkbox"
                checked={hasMonthlyTarget}
                onChange={(e) => setHasMonthlyTarget(e.target.checked)}
                className="w-5 h-5 rounded-lg accent-sky-500 cursor-pointer"
              />
            </label>

            {hasMonthlyTarget && (
              <>
                {/* Choose Unit: kWh (default) or Pesos ($) */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-2 uppercase">
                    Medir mi meta en
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTargetUnit('kwh')}
                      className={`py-3 px-3 rounded-2xl border text-center transition-all ${
                        targetUnit === 'kwh'
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-bold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold'
                      }`}
                    >
                      <div className="text-sm">kWh (Consumo)</div>
                      <div className="text-[11px] opacity-75">Recomendado</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTargetUnit('currency')}
                      className={`py-3 px-3 rounded-2xl border text-center transition-all ${
                        targetUnit === 'currency'
                          ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold'
                      }`}
                    >
                      <div className="text-sm">Pesos ({currency})</div>
                      <div className="text-[11px] opacity-75">Presupuesto</div>
                    </button>
                  </div>
                </div>

                {/* Target Value Input */}
                {targetUnit === 'kwh' ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5 uppercase">
                      Meta máxima al mes (kWh)
                    </label>
                    <div className="flex items-center bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 px-4 py-3">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="1"
                        placeholder="140"
                        value={monthlyTarget}
                        onChange={(e) => setMonthlyTarget(e.target.value)}
                        className="w-full bg-transparent text-base font-bold text-slate-900 dark:text-slate-100 focus:outline-none"
                      />
                      <span className="text-xs font-bold text-slate-400">kWh/mes</span>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5 uppercase">
                      Presupuesto máximo del recibo
                    </label>
                    <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 px-4 py-3">
                      <span className="text-sm font-bold text-emerald-500">{currency}</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        step="1000"
                        placeholder="150000"
                        value={monthlyTargetCost}
                        onChange={(e) => setMonthlyTargetCost(e.target.value)}
                        className="w-full bg-transparent text-base font-bold text-slate-900 dark:text-slate-100 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {/* Advanced Target Mode tucked cleanly away */}
                <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedTarget((p) => !p)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-800/40"
                  >
                    <span>Opciones avanzadas de meta</span>
                    {showAdvancedTarget ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>

                  {showAdvancedTarget && (
                    <div className="p-3.5 grid grid-cols-3 gap-2 bg-white dark:bg-slate-900/50">
                      {(
                        [
                          { id: 'ceiling', title: 'No pasar', desc: 'Ahorrar' },
                          { id: 'target', title: 'Acercarse', desc: 'Exacto' },
                          { id: 'floor', title: 'Mínimo', desc: 'Superar' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTargetNature(opt.id)}
                          className={`p-2.5 rounded-xl border text-left transition-all ${
                            targetNature === opt.id
                              ? 'border-sky-500 bg-sky-50/80 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                              : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          <div className="text-xs font-bold">{opt.title}</div>
                          <div className="text-[11px] opacity-75">{opt.desc}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Tariff & Billing Cycle Card */}
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <Sliders size={19} strokeWidth={2.4} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Tarifa y Día de Corte
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ajustes de tu recibo de luz
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {/* Tariff Input */}
            <div>
              <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5 uppercase">
                Precio base por kWh
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  placeholder="$"
                  className="w-16 text-center bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 py-3 text-sm font-bold text-slate-900 dark:text-slate-100 focus:outline-none"
                />
                <input
                  type="number"
                  inputMode="numeric"
                  step="1"
                  value={tariff}
                  onChange={(e) => setTariff(e.target.value)}
                  className="flex-1 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 px-4 py-3 text-base font-bold text-slate-900 dark:text-slate-100 focus:outline-none"
                />
              </div>
              {costModel.billsUsed > 0 && (
                <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                  <Sparkles size={13} />
                  <span>
                    Actualmente usando tu costo real calibrado:{' '}
                    {formatCurrency(costModel.effectiveRate, currency)}/kWh
                  </span>
                </div>
              )}
            </div>

            {/* Daily Alert Limit */}
            <div>
              <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5 uppercase">
                Alerta de gasto diario (kWh/día)
              </label>
              <div className="flex items-center bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 px-4 py-3">
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  value={dailyTarget}
                  onChange={(e) => setDailyTarget(e.target.value)}
                  className="w-full bg-transparent text-base font-bold text-slate-900 dark:text-slate-100 focus:outline-none"
                />
                <span className="text-xs font-bold text-slate-400">kWh/día</span>
              </div>
            </div>

            {/* Billing Cutoff Day (Global Exception / Fallback Only) */}
            <div>
              <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5 uppercase">
                Día de corte de referencia (solo excepción)
              </label>
              <div className="flex items-center bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 px-4 py-3">
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="31"
                  placeholder="Sin día fijo (definir en cada recibo)"
                  value={billingCutoffDay}
                  onChange={(e) => setBillingCutoffDay(e.target.value)}
                  className="w-full bg-transparent text-base font-bold text-slate-900 dark:text-slate-100 focus:outline-none"
                />
                <span className="text-xs font-semibold text-slate-400">del mes</span>
              </div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Cada mes puedes poner la fecha exacta de corte al anotar el recibo. Este número solo se usa como referencia cuando aún no has puesto cortes.
              </p>
            </div>

            {/* Interpolation toggle */}
            <div className="pt-2">
              <label className="flex items-center justify-between cursor-pointer py-1">
                <div className="pr-4">
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    Repartir días sin anotar
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Si dejas pasar días sin anotar, reparte el gasto parejo en el gráfico diario
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.interpolateSkippedDays}
                  onChange={(e) => onUpdateSettings({ interpolateSkippedDays: e.target.checked })}
                  className="w-5 h-5 rounded-lg accent-sky-500 cursor-pointer"
                />
              </label>
            </div>

            <button
              type="submit"
              className="w-full py-4 rounded-2xl bg-sky-600 hover:bg-sky-500 active:scale-[0.99] text-white font-bold text-base shadow-md transition-all flex items-center justify-center gap-2 mt-2"
            >
              <Check size={20} strokeWidth={2.5} />
              <span>Guardar Cambios</span>
            </button>

            {savedNotice && (
              <div className="p-3 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm font-bold text-center">
                ¡Listo! Configuración guardada correctamente
              </div>
            )}
          </div>
        </div>
      </form>

      {/* Theme & Accessibility (Large Text) Card */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-6 shadow-sm space-y-5">
        <div className="space-y-3">
          <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">
            Colores de la pantalla
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'dark', label: 'Oscuro', icon: Moon },
                { id: 'light', label: 'Claro', icon: Sun },
                { id: 'system', label: 'Celular', icon: Laptop },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const isSelected = settings.theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: opt.id })}
                  className={`p-3.5 rounded-2xl border text-center flex flex-col items-center gap-2 transition-all ${
                    isSelected
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 font-bold'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Icon size={20} />
                  <span className="text-xs font-semibold">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Large Text Toggle */}
        <label className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800 cursor-pointer">
          <div className="flex items-center gap-3 pr-4">
            <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
              <Type size={18} />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Texto grande
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Hace más grandes las letras y los números para leer con comodidad
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(settings.largeText)}
            onChange={(e) => onUpdateSettings({ largeText: e.target.checked })}
            className="w-5 h-5 rounded-lg accent-sky-500 cursor-pointer shrink-0"
          />
        </label>
      </div>

      {/* PWA Mobile Installation Card */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <Smartphone size={19} strokeWidth={2.4} />
            </div>
            <div>
              <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                Instalar en el Celular
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Ábrela directo desde tu pantalla de inicio
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-semibold bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-xl shrink-0">
            <WifiOff size={13} />
            <span>Sin internet</span>
          </div>
        </div>

        {isInstalled ? (
          <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs sm:text-sm font-semibold flex items-center gap-2">
            <Check size={17} />
            <span>Ya está instalada en este celular y funciona sin internet.</span>
          </div>
        ) : isInstallable && onPromptInstall ? (
          <button
            type="button"
            onClick={onPromptInstall}
            className="w-full py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-500 active:scale-[0.99] text-white font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2"
          >
            <Download size={18} strokeWidth={2.5} />
            <span>Instalar en este Celular</span>
          </button>
        ) : (
          <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200/60 dark:border-slate-700/40">
            <div className="font-bold text-slate-800 dark:text-slate-200">
              Cómo agregarla a tu pantalla de inicio:
            </div>
            <ul className="list-disc pl-4 space-y-1">
              <li>
                <strong>iPhone (Safari):</strong> Toca el botón de Compartir y elige{' '}
                <em>"Añadir a pantalla de inicio"</em>.
              </li>
              <li>
                <strong>Android (Chrome):</strong> Toca los tres puntos arriba y elige{' '}
                <em>"Instalar aplicación"</em>.
              </li>
            </ul>
          </div>
        )}
      </div>

      {/* Data Protection & Backup Vault Card */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <ShieldCheck size={19} strokeWidth={2.4} />
            </div>
            <div>
              <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                Protección y Respaldo de Datos
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {readingsCount} lecturas • {billsCount} recibos guardados
              </div>
            </div>
          </div>

          <span
            className={`text-[11px] font-bold px-2.5 py-1 rounded-xl shrink-0 ${
              storageProtection.isPersisted
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                : 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
            }`}
          >
            {storageProtection.isPersisted ? 'Protegido' : 'Copia local'}
          </span>
        </div>

        <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-2xl border border-slate-200/60 dark:border-slate-700/40 space-y-1.5 leading-relaxed">
          <div>
            <strong>Último respaldo externo:</strong>{' '}
            {storageProtection.lastBackupAt
              ? new Date(storageProtection.lastBackupAt).toLocaleDateString('es-CO', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })
              : 'Aún no has guardado una copia fuera del navegador'}
          </div>
          <p className="text-slate-500 dark:text-slate-400">
            Tus datos se guardan en 3 copias internas del navegador. Sin embargo, <strong>si borras el historial y datos de sitios en Chrome</strong>, el navegador puede borrar todo. Envíate el respaldo por WhatsApp una vez a la semana para tenerlos 100% seguros.
          </p>
        </div>

        <input
          type="file"
          ref={backupInputRef}
          accept=".json"
          multiple
          className="hidden"
          onChange={async (e) => {
            const files = Array.from(e.target.files || []);
            if (files.length === 0) return;
            const texts = await Promise.all(files.map((f) => f.text()));
            const report = await onImportJsonFiles(texts);
            setBackupFeedback(report.message);
            setTimeout(() => setBackupFeedback(null), 6000);
            if (backupInputRef.current) backupInputRef.current.value = '';
          }}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={async () => {
              const res = await onShareBackup();
              if (res === 'shared') {
                setBackupFeedback('¡Copia compartida correctamente!');
              } else if (res === 'downloaded') {
                setBackupFeedback('¡Respaldo descargado en tu celular!');
              }
              setTimeout(() => setBackupFeedback(null), 4000);
            }}
            className="py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-bold text-xs sm:text-sm shadow-sm transition-all flex items-center justify-center gap-2"
          >
            <Share2 size={16} />
            <span>Enviar por WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onExportJson();
              setBackupFeedback('Archivo de respaldo descargado');
              setTimeout(() => setBackupFeedback(null), 4000);
            }}
            className="py-3 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2"
          >
            <Download size={16} />
            <span>Descargar archivo</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => backupInputRef.current?.click()}
          className="w-full py-2.5 px-4 rounded-2xl bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-sky-700 dark:text-sky-300 font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 border border-sky-200/70 dark:border-sky-900/50"
        >
          <Upload size={16} />
          <span>Restaurar o fusionar respaldos (.json)</span>
        </button>

        {backupFeedback && (
          <div className="p-3 rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold text-center">
            {backupFeedback}
          </div>
        )}
      </div>

      {/* Hardened Reset Data Card (Collapsed behind accordion to prevent accidental taps) */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl overflow-hidden shadow-sm">
        <button
          type="button"
          onClick={() => {
            setShowDangerZone((prev) => !prev);
            setResetConfirm(false);
          }}
          className="w-full px-6 py-4 flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle size={15} className="text-slate-400" />
            <span>Opciones de reinicio (zona delicada)</span>
          </span>
          {showDangerZone ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {showDangerZone && (
          <div className="px-6 pb-6 pt-2 space-y-4 border-t border-slate-100 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Esta acción borra tus <strong>{readingsCount} lecturas</strong> y{' '}
              <strong>{billsCount} recibos</strong> de la pantalla para empezar desde cero. Antes de borrar, te recomendamos descargar un respaldo.
            </div>

            {resetConfirm ? (
              <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 space-y-3">
                <div className="text-xs font-bold text-rose-700 dark:text-rose-300">
                  ¿Segura que quieres borrar los {readingsCount + billsCount} registros?
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onExportJson();
                      onResetData();
                      setResetConfirm(false);
                      setShowDangerZone(false);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
                  >
                    Respaldar y borrar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetData();
                      setResetConfirm(false);
                      setShowDangerZone(false);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-200 text-xs font-bold"
                  >
                    Solo borrar
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetConfirm(false)}
                    className="px-3.5 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setResetConfirm(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-rose-500 text-xs font-bold transition-colors"
              >
                <RotateCcw size={15} />
                <span>Borrar todos los datos</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
