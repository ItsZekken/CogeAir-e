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
  Share2,
  Undo2,
  CalendarCheck2,
} from 'lucide-react';
import type {
  ProcessedReading,
  AppSettings,
  MeterReading,
  BillingPeriodInfo,
  StorageProtectionStatus,
} from '../types';
import {
  formatCurrency,
  formatShortDate,
  getDayOfWeekName,
} from '../utils/calculations';
import type { JsonImportReport } from '../hooks/useMeterData';

interface HistoryViewProps {
  processedReadings: ProcessedReading[];
  settings: AppSettings;
  effectiveRate: number;
  getPeriodForDate: (dateStr: string) => BillingPeriodInfo;
  storageProtection: StorageProtectionStatus;
  onEditReading: (reading: MeterReading) => void;
  onDeleteReading: (id: string) => void;
  onExportExcel: () => void;
  onExportJson: () => void;
  onShareBackup: () => Promise<'shared' | 'downloaded' | 'cancelled'>;
  onImportJsonFiles: (jsonStrings: string[]) => Promise<JsonImportReport>;
  onUndoLastImport: () => Promise<boolean>;
  onImportExcel: (file: File) => Promise<{ success: boolean; message: string }>;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  processedReadings,
  settings,
  effectiveRate,
  getPeriodForDate,
  storageProtection,
  onEditReading,
  onDeleteReading,
  onExportExcel,
  onExportJson,
  onShareBackup,
  onImportJsonFiles,
  onUndoLastImport,
  onImportExcel,
}) => {
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<{
    text: string;
    error?: boolean;
    details?: string[];
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reversedReadings = [...processedReadings].reverse();

  const groupedEntries: { periodInfo: BillingPeriodInfo; items: ProcessedReading[] }[] = [];
  const groupMap = new Map<string, { periodInfo: BillingPeriodInfo; items: ProcessedReading[] }>();

  for (const curr of reversedReadings) {
    const periodInfo = getPeriodForDate(curr.date);
    let entry = groupMap.get(periodInfo.key);
    if (!entry) {
      entry = { periodInfo, items: [] };
      groupMap.set(periodInfo.key, entry);
      groupedEntries.push(entry);
    }
    entry.items.push(curr);
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const jsonFiles = files.filter((f) => f.name.toLowerCase().endsWith('.json'));
    const excelFiles = files.filter((f) => {
      const n = f.name.toLowerCase();
      return n.endsWith('.xlsx') || n.endsWith('.xls') || n.endsWith('.csv');
    });

    if (jsonFiles.length > 0) {
      const contents = await Promise.all(jsonFiles.map((f) => f.text()));
      const report = await onImportJsonFiles(contents);
      setImportNotice({
        text: report.message,
        error: !report.success,
        details: report.rejectedAnomalies.map((a) => a.reason),
      });
      setTimeout(() => setImportNotice(null), 9000);
    } else if (excelFiles.length > 0) {
      const res = await onImportExcel(excelFiles[0]);
      setImportNotice({ text: res.message, error: !res.success });
      setTimeout(() => setImportNotice(null), 5000);
    } else {
      setImportNotice({
        text: 'Formato no compatible. Sube uno o varios respaldos (.json) o un Excel.',
        error: true,
      });
      setTimeout(() => setImportNotice(null), 4000);
    }

    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleShareClick = async () => {
    const result = await onShareBackup();
    if (result === 'shared') {
      setImportNotice({ text: 'Copia de seguridad compartida correctamente' });
      setTimeout(() => setImportNotice(null), 4000);
    } else if (result === 'downloaded') {
      setImportNotice({ text: 'Respaldo descargado en tu dispositivo' });
      setTimeout(() => setImportNotice(null), 4000);
    }
  };

  const handleUndoClick = async () => {
    const ok = await onUndoLastImport();
    if (ok) {
      setImportNotice({ text: 'Se restauró el estado anterior a la última importación' });
      setTimeout(() => setImportNotice(null), 4500);
    }
  };

  return (
    <div className="space-y-6 pb-28 md:pb-12 max-w-4xl mx-auto">
      {/* Action Toolbar (Mom-friendly wording + Multi-file non-destructive merge) */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              {processedReadings.length}{' '}
              {processedReadings.length === 1 ? 'lectura anotada' : 'lecturas anotadas'}
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-xl">
              <ShieldCheck size={13} />
              {storageProtection.isPersisted ? 'Almacenamiento protegido' : 'Copia triple local'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".xlsx,.xls,.csv,.json"
              multiple
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Fusionar desde Excel o uno/varios respaldos sin perder datos"
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors text-xs font-bold"
            >
              <Upload size={16} strokeWidth={2.2} />
              <span>Importar / Fusionar</span>
            </button>

            <button
              type="button"
              onClick={handleShareClick}
              title="Enviar copia de seguridad por WhatsApp o compartir"
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors text-xs font-bold"
            >
              <Share2 size={16} strokeWidth={2.2} />
              <span>Enviar copia</span>
            </button>

            <button
              type="button"
              onClick={onExportJson}
              title="Descargar archivo de copia de seguridad completo (.json)"
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors text-xs font-bold"
            >
              <Download size={16} strokeWidth={2.2} />
              <span>Respaldo</span>
            </button>

            <button
              type="button"
              onClick={onExportExcel}
              title="Descargar tabla en Excel (lecturas y facturas)"
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors text-xs font-bold"
            >
              <FileSpreadsheet size={16} strokeWidth={2.2} />
              <span>Excel</span>
            </button>
          </div>
        </div>

        {storageProtection.canUndoLastImport && (
          <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Guardamos una copia automática antes de tu última importación.
            </span>
            <button
              type="button"
              onClick={handleUndoClick}
              className="inline-flex items-center gap-1 font-bold text-sky-600 dark:text-sky-400 hover:underline shrink-0"
            >
              <Undo2 size={14} />
              <span>Deshacer importación</span>
            </button>
          </div>
        )}
      </div>

      {importNotice && (
        <div
          className={`space-y-2 text-xs sm:text-sm font-semibold p-4 rounded-2xl border ${
            importNotice.error
              ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
              : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {importNotice.error ? <AlertCircle size={17} /> : <Check size={17} />}
            <span>{importNotice.text}</span>
          </div>
          {importNotice.details && importNotice.details.length > 0 && (
            <ul className="list-disc pl-6 text-xs font-normal space-y-0.5 opacity-90">
              {importNotice.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Empty State */}
      {processedReadings.length === 0 && (
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 rounded-3xl p-10 text-center shadow-sm space-y-2">
          <div className="text-base font-bold text-slate-800 dark:text-slate-200">
            Todavía no hay lecturas anotadas
          </div>
          <div className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
            Toca el botón <strong>"+ Anotar lectura"</strong> para escribir lo que marca tu medidor o importa tus archivos de respaldo.
          </div>
        </div>
      )}

      {/* Grouped Month / Billing Cycle List */}
      {groupedEntries.map(({ periodInfo, items }) => {
        const badgeLabel =
          periodInfo.cutoffSource === 'explicit'
            ? 'Corte exacto'
            : periodInfo.cutoffSource === 'open'
            ? 'Ciclo abierto'
            : 'Referencia';

        return (
          <div key={periodInfo.key} className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold tracking-tight text-slate-600 dark:text-slate-400 uppercase">
                  {periodInfo.label}
                </h3>
                <span className="text-[11px] font-semibold text-slate-400">
                  {formatShortDate(periodInfo.startDate)} – {formatShortDate(periodInfo.endDate)}
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-lg ${
                    periodInfo.cutoffSource === 'explicit'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : periodInfo.cutoffSource === 'open'
                      ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                      : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {badgeLabel}
                </span>
              </div>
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
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          <span className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
                            {item.value.toFixed(2)}
                          </span>
                          <span className="text-xs font-semibold text-slate-400">kWh</span>
                          {item.isCutoff && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                              <CalendarCheck2 size={11} />
                              Corte
                            </span>
                          )}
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
