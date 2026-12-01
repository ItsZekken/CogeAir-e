import { useState, useRef } from 'react';
import {
  Upload,
  Trash2,
  Edit2,
  Clock,
  FileSpreadsheet,
  Download,
  Check,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';
import type { ProcessedReading, AppSettings, MeterReading } from '../types';
import {
  formatCurrency,
  getDayOfWeekName,
  getBillingPeriodInfo,
  getPeriodInfoByKey,
} from '../utils/calculations';

interface HistoryViewProps {
  processedReadings: ProcessedReading[];
  settings: AppSettings;
  effectiveRate: number;
  onEditReading: (reading: MeterReading) => void;
  onDeleteReading: (id: string) => void;
  onExportExcel: () => void;
  onExportJson: () => void;
  onImportJson: (jsonString: string) => boolean;
  onImportExcel: (file: File) => Promise<{ success: boolean; message: string }>;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  processedReadings,
  settings,
  effectiveRate,
  onEditReading,
  onDeleteReading,
  onExportExcel,
  onExportJson,
  onImportJson,
  onImportExcel,
}) => {
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reversedReadings = [...processedReadings].reverse();

  const grouped = reversedReadings.reduce((acc, curr) => {
    const periodKey = getBillingPeriodInfo(curr.date, settings.billingCutoffDay).key;
    if (!acc[periodKey]) acc[periodKey] = [];
    acc[periodKey].push(curr);
    return acc;
  }, {} as Record<string, ProcessedReading[]>);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const fileName = file.name.toLowerCase();

    if (fileName.endsWith('.json')) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target?.result as string;
        const success = onImportJson(content);
        if (success) {
          setImportNotice({ text: 'Copia de seguridad restaurada correctamente' });
        } else {
          setImportNotice({ text: 'Este archivo de respaldo no tiene un formato válido', error: true });
        }
        setTimeout(() => setImportNotice(null), 4000);
      };
      reader.readAsText(file);
    } else if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls') || fileName.endsWith('.csv')) {
      const res = await onImportExcel(file);
      setImportNotice({ text: res.message, error: !res.success });
      setTimeout(() => setImportNotice(null), 4000);
    } else {
      setImportNotice({ text: 'Formato no compatible. Sube un archivo Excel o respaldo.', error: true });
      setTimeout(() => setImportNotice(null), 4000);
    }

    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-6 pb-28 md:pb-12 max-w-4xl mx-auto">
      {/* Action Toolbar (Mom-friendly wording) */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-4 sm:p-5 shadow-sm">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
            {processedReadings.length}{' '}
            {processedReadings.length === 1 ? 'lectura anotada' : 'lecturas anotadas'}
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-xl">
            <ShieldCheck size={13} />
            Guardado en el celular
          </span>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept=".xlsx,.xls,.csv,.json"
            className="hidden"
          />

          <button
            onClick={() => fileInputRef.current?.click()}
            title="Cargar desde Excel o copia de seguridad"
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors text-xs font-bold"
          >
            <Upload size={16} strokeWidth={2.2} />
            <span>Importar</span>
          </button>

          <button
            onClick={onExportExcel}
            title="Descargar tabla en Excel (lecturas y facturas)"
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors text-xs font-bold"
          >
            <FileSpreadsheet size={16} strokeWidth={2.2} />
            <span>Excel</span>
          </button>

          <button
            onClick={onExportJson}
            title="Guardar copia de seguridad completa (lecturas, facturas y ajustes)"
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors text-xs font-bold"
          >
            <Download size={16} strokeWidth={2.2} />
            <span>Respaldo</span>
          </button>
        </div>
      </div>

      {importNotice && (
        <div
          className={`flex items-center gap-2 text-xs sm:text-sm font-semibold p-4 rounded-2xl border ${
            importNotice.error
              ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
              : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
          }`}
        >
          {importNotice.error ? <AlertCircle size={17} /> : <Check size={17} />}
          <span>{importNotice.text}</span>
        </div>
      )}

      {/* Empty State */}
      {processedReadings.length === 0 && (
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-10 text-center shadow-sm space-y-2">
          <div className="text-base font-bold text-slate-800 dark:text-slate-200">
            Todavía no hay lecturas anotadas
          </div>
          <div className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
            Toca el botón <strong>"+ Anotar lectura"</strong> para escribir lo que marca tu medidor o importa tu archivo de Excel.
          </div>
        </div>
      )}

      {/* Grouped Month List */}
      {Object.entries(grouped).map(([monthKey, items]) => {
        const periodInfo = getPeriodInfoByKey(monthKey, settings.billingCutoffDay);
        return (
          <div key={monthKey} className="space-y-3">
            <div className="flex items-center justify-between px-2">
              <h3 className="text-sm font-bold tracking-tight text-slate-600 dark:text-slate-400 uppercase">
                {periodInfo.label}
              </h3>
              <span className="text-xs font-semibold text-slate-400">
                {items.length} {items.length === 1 ? 'lectura' : 'lecturas'}
              </span>
            </div>

            <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/60 shadow-sm">
              {items.map((item) => {
                const dayNum = parseInt(item.date.slice(8), 10);
                const dayName = getDayOfWeekName(item.date);
                const isConfirmingDelete = deleteConfirmId === item.id;

                return (
                  <div
                    key={item.id}
                    className="p-4 sm:p-5 flex items-center justify-between gap-3 hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    {/* Left: Date & Meter Value */}
                    <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                      <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex flex-col items-center justify-center shrink-0">
                        <span className="text-base font-extrabold text-slate-900 dark:text-slate-100 leading-none">
                          {dayNum}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase mt-0.5">
                          {dayName}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
                            {item.value.toFixed(2)}
                          </span>
                          <span className="text-xs font-semibold text-slate-400">kWh</span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 truncate mt-0.5">
                          {item.time && (
                            <span className="inline-flex items-center gap-1 shrink-0">
                              <Clock size={12} /> {item.time}
                            </span>
                          )}
                          {item.note && <span className="truncate italic">{item.note}</span>}
                        </div>
                      </div>
                    </div>

                    {/* Right: Delta & Actions */}
                    <div className="flex items-center gap-2 sm:gap-4 shrink-0">
                      <div className="text-right">
                        {item.delta > 0 ? (
                          <>
                            <div className="text-sm font-extrabold text-sky-600 dark:text-sky-400 flex items-center justify-end gap-0.5">
                              <span>+{item.delta.toFixed(1)}</span>
                              <span className="text-xs font-medium text-slate-400">kWh</span>
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {formatCurrency(Math.round(item.delta * effectiveRate), settings.currency)}
                            </div>
                          </>
                        ) : (
                          <div className="text-xs font-semibold text-slate-400">Inicial</div>
                        )}

                        {item.isMultiDay && (
                          <div className="text-[11px] text-amber-500 font-semibold">
                            {item.daysElapsed}d (Prom. {item.dailyAvg.toFixed(1)})
                          </div>
                        )}
                      </div>

                      {/* Action buttons */}
                      <div className="flex items-center gap-1">
                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => {
                                onDeleteReading(item.id);
                                setDeleteConfirmId(null);
                              }}
                              className="px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
                            >
                              Borrar
                            </button>
                            <button
                              onClick={() => setDeleteConfirmId(null)}
                              className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              onClick={() => onEditReading(item)}
                              className="p-2.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                              aria-label="Editar lectura"
                            >
                              <Edit2 size={17} />
                            </button>
                            <button
                              onClick={() => setDeleteConfirmId(item.id)}
                              className="p-2.5 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                              aria-label="Eliminar lectura"
                            >
                              <Trash2 size={17} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};
