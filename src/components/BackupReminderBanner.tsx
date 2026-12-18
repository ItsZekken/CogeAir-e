import { ShieldAlert, Share2, Download, X, CheckCircle2 } from 'lucide-react';
import type { StorageProtectionStatus } from '../types';

interface BackupReminderBannerProps {
  storageProtection: StorageProtectionStatus;
  onShareBackup: () => void;
  onDownloadBackup: () => void;
  onDismiss: () => void;
}

export const BackupReminderBanner: React.FC<BackupReminderBannerProps> = ({
  storageProtection,
  onShareBackup,
  onDownloadBackup,
  onDismiss,
}) => {
  if (storageProtection.recoveredFromMirror) {
    return (
      <div className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-sky-500/20 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
            <CheckCircle2 size={20} strokeWidth={2.4} />
          </div>
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Tus datos se recuperaron automáticamente
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Detectamos una limpieza parcial del navegador y restauramos tu historial desde la copia interna. Te recomendamos guardar un respaldo en WhatsApp.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onShareBackup}
          className="px-4 py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs sm:text-sm shadow-sm transition-all inline-flex items-center justify-center gap-1.5 shrink-0 self-start sm:self-center"
        >
          <Share2 size={15} />
          <span>Enviar respaldo</span>
        </button>
      </div>
    );
  }

  if (!storageProtection.shouldRemindBackup) return null;

  const hasNeverBackedUp = !storageProtection.lastBackupAt;
  const changes = storageProtection.changesSinceBackup;

  return (
    <div className="bg-amber-50 dark:bg-amber-950/35 border border-amber-200/90 dark:border-amber-800/60 rounded-3xl p-4 sm:p-5 shadow-sm space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            <ShieldAlert size={20} strokeWidth={2.4} />
          </div>
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {hasNeverBackedUp
                ? 'Guarda una copia de seguridad'
                : `Tienes ${changes} ${changes === 1 ? 'cambio nuevo' : 'cambios nuevos'} sin respaldo`}
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Si alguna vez borras el historial de Chrome en el celular, los datos del navegador se pueden perder. Envíate la copia por WhatsApp en 1 toque.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Recordar después"
          className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40 shrink-0"
        >
          <X size={16} />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 pl-0 sm:pl-13">
        <button
          type="button"
          onClick={onShareBackup}
          className="px-4 py-2.5 rounded-2xl bg-amber-600 hover:bg-amber-500 active:scale-[0.98] text-white font-bold text-xs sm:text-sm shadow-sm transition-all inline-flex items-center gap-1.5"
        >
          <Share2 size={15} />
          <span>Enviar por WhatsApp</span>
        </button>

        <button
          type="button"
          onClick={onDownloadBackup}
          className="px-3.5 py-2.5 rounded-2xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-semibold text-xs sm:text-sm transition-all inline-flex items-center gap-1.5"
        >
          <Download size={15} />
          <span>Descargar archivo</span>
        </button>
      </div>
    </div>
  );
};
