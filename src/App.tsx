import { useState, useCallback } from 'react';
import { Check } from 'lucide-react';
import { useMeterData } from './hooks/useMeterData';
import { usePWAInstall } from './hooks/usePWAInstall';
import { Navigation, type TabType } from './components/Navigation';
import { DashboardView } from './components/DashboardView';
import { BillsView } from './components/BillsView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import { FloatingActionButton } from './components/FloatingActionButton';
import { AddReadingModal } from './components/AddReadingModal';
import { AddBillModal } from './components/AddBillModal';
import { buildShareSummary } from './utils/insights';
import type { MeterReading, MonthlyBill } from './types';

export function App() {
  const {
    readings,
    bills,
    settings,
    processedReadings,
    dailySeries,
    canonicalDailySeries,
    explicitCutoffs,
    getPeriodForDate,
    latestProcessed,
    availableMonths,
    canonicalMonths,
    activeMonthName,
    activeMonthSummary,
    totalSummary,
    currentProjection,
    weekdayStats,
    billRecords,
    costModel,
    billDrivers,
    pendingBillPeriod,
    insights,
    storageProtection,
    addReading,
    updateReading,
    deleteReading,
    saveBill,
    deleteBill,
    toggleBillPaid,
    updateSettings,
    resetToDefault,
    exportToJson,
    shareBackupToApps,
    dismissBackupReminder,
    exportToExcelFile,
    importFromJsonFiles,
    undoLastImport,
    importFromExcelFile,
  } = useMeterData();

  const { isInstallable, isInstalled, promptInstall } = usePWAInstall();

  const [currentTab, setCurrentTab] = useState<TabType>('dashboard');

  // Reading Modal State
  const [isReadingModalOpen, setIsReadingModalOpen] = useState(false);
  const [readingToEdit, setReadingToEdit] = useState<MeterReading | null>(null);

  // Bill Modal State
  const [isBillModalOpen, setIsBillModalOpen] = useState(false);
  const [billToEdit, setBillToEdit] = useState<MonthlyBill | null>(null);
  const [billDefaultPeriod, setBillDefaultPeriod] = useState<string | undefined>(undefined);
  const [billDefaultCutoffDate, setBillDefaultCutoffDate] = useState<string | undefined>(undefined);

  // Friendly Toast Notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3400);
  }, []);

  const handleOpenAddReading = () => {
    setReadingToEdit(null);
    setIsReadingModalOpen(true);
  };

  const handleEditReading = (reading: MeterReading) => {
    setReadingToEdit(reading);
    setIsReadingModalOpen(true);
  };

  const handleSaveReading = (data: {
    date: string;
    value: number;
    time?: string;
    note?: string;
    isCutoff?: boolean;
  }) => {
    if (readingToEdit) {
      updateReading(readingToEdit.id, data);
      showToast(data.isCutoff ? 'Lectura y fecha de corte actualizadas' : 'Lectura actualizada');
    } else {
      addReading(data);
      showToast(data.isCutoff ? '¡Lectura guardada y ciclo cerrado!' : '¡Lectura guardada!');
    }
  };

  const handleOpenAddBill = (defaultPeriodKey?: string, suggestedCutoffDate?: string) => {
    setBillToEdit(null);
    setBillDefaultPeriod(defaultPeriodKey || pendingBillPeriod?.periodKey);
    setBillDefaultCutoffDate(suggestedCutoffDate || pendingBillPeriod?.suggestedCutoffDate);
    setIsBillModalOpen(true);
  };

  const handleEditBill = (bill: MonthlyBill) => {
    setBillToEdit(bill);
    setBillDefaultPeriod(bill.periodKey);
    setBillDefaultCutoffDate(bill.cutoffDate);
    setIsBillModalOpen(true);
  };

  const handleSaveBill = (input: Parameters<typeof saveBill>[0]) => {
    saveBill(input);
    showToast(billToEdit ? 'Recibo actualizado' : '¡Recibo y fecha de corte guardados!');
  };

  const handleShareBackupWithToast = useCallback(async () => {
    const res = await shareBackupToApps();
    if (res === 'shared') {
      showToast('¡Respaldo compartido correctamente!');
    } else if (res === 'downloaded') {
      showToast('Respaldo descargado en tu dispositivo');
    }
    return res;
  }, [shareBackupToApps, showToast]);

  const handleDownloadBackupWithToast = useCallback(() => {
    exportToJson();
    showToast('Respaldo guardado en Descargas');
  }, [exportToJson, showToast]);

  const handleShareSummary = useCallback(async () => {
    const text = buildShareSummary({
      projection: currentProjection,
      latestReadingValue: latestProcessed?.value,
      latestReadingDate: latestProcessed?.date,
      latestBill: billRecords[0] || null,
      settings,
    });

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Resumen de la Luz — Coge Air-e',
          text,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(text);
      showToast('Resumen copiado — pégalo en WhatsApp');
    } catch {
      const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    }
  }, [currentProjection, latestProcessed, billRecords, settings, showToast]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-slate-100 selection:bg-sky-500/20">
      {/* Top & Bottom Navigation */}
      <Navigation
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        latestValue={latestProcessed?.value}
        hasPendingBill={Boolean(pendingBillPeriod)}
      />

      {/* Main Container */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6">
        {currentTab === 'dashboard' && (
          <DashboardView
            processedReadings={processedReadings}
            dailySeries={dailySeries}
            latestProcessed={latestProcessed}
            settings={settings}
            availableMonths={availableMonths}
            activeMonthName={activeMonthName}
            activeMonthSummary={activeMonthSummary}
            totalSummary={totalSummary}
            currentProjection={currentProjection}
            costModel={costModel}
            pendingBillPeriod={pendingBillPeriod}
            storageProtection={storageProtection}
            insights={insights}
            weekdayStats={weekdayStats}
            onOpenAdd={handleOpenAddReading}
            onOpenAddBill={handleOpenAddBill}
            onShareSummary={handleShareSummary}
            onShareBackup={handleShareBackupWithToast}
            onDownloadBackup={handleDownloadBackupWithToast}
            onDismissBackupReminder={dismissBackupReminder}
          />
        )}

        {currentTab === 'bills' && (
          <BillsView
            billRecords={billRecords}
            costModel={costModel}
            billDrivers={billDrivers}
            settings={settings}
            onAddBill={handleOpenAddBill}
            onEditBill={handleEditBill}
            onDeleteBill={deleteBill}
            onTogglePaid={toggleBillPaid}
          />
        )}

        {currentTab === 'history' && (
          <HistoryView
            processedReadings={processedReadings}
            settings={settings}
            effectiveRate={costModel.effectiveRate}
            getPeriodForDate={getPeriodForDate}
            storageProtection={storageProtection}
            onEditReading={handleEditReading}
            onDeleteReading={deleteReading}
            onExportExcel={exportToExcelFile}
            onExportJson={handleDownloadBackupWithToast}
            onShareBackup={shareBackupToApps}
            onImportJsonFiles={importFromJsonFiles}
            onUndoLastImport={undoLastImport}
            onImportExcel={importFromExcelFile}
          />
        )}

        {currentTab === 'settings' && (
          <SettingsView
            settings={settings}
            costModel={costModel}
            storageProtection={storageProtection}
            readingsCount={readings.length}
            billsCount={bills.length}
            onUpdateSettings={updateSettings}
            onResetData={resetToDefault}
            onExportJson={handleDownloadBackupWithToast}
            onShareBackup={shareBackupToApps}
            onImportJsonFiles={importFromJsonFiles}
            isInstallable={isInstallable}
            isInstalled={isInstalled}
            onPromptInstall={promptInstall}
          />
        )}
      </main>

      {/* Context-aware FAB (adds Bill on Facturas tab, Reading elsewhere) */}
      {currentTab !== 'settings' && (
        <FloatingActionButton
          onClick={currentTab === 'bills' ? () => handleOpenAddBill() : handleOpenAddReading}
          label={currentTab === 'bills' ? 'Anotar recibo' : 'Anotar lectura'}
          variant={currentTab === 'bills' ? 'bill' : 'reading'}
        />
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-16 md:top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-slate-800 text-white text-xs sm:text-sm font-bold shadow-xl border border-slate-700 flex items-center gap-2">
          <Check size={16} className="text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Quick Add / Edit Reading Modal */}
      {isReadingModalOpen && (
        <AddReadingModal
          key={readingToEdit?.id || 'new-reading'}
          isOpen={isReadingModalOpen}
          onClose={() => {
            setIsReadingModalOpen(false);
            setReadingToEdit(null);
          }}
          onSave={handleSaveReading}
          onSwitchToAddBill={(suggestedDate) => {
            handleOpenAddBill(suggestedDate.slice(0, 7), suggestedDate);
          }}
          initialReading={readingToEdit}
          allReadings={readings}
          latestProcessed={latestProcessed}
          typicalDailyAvg={activeMonthSummary.dailyAvg || totalSummary.dailyAvg}
          effectiveRate={costModel.effectiveRate}
          settings={settings}
        />
      )}

      {/* Quick Add / Edit Monthly Bill Modal */}
      {isBillModalOpen && (
        <AddBillModal
          key={billToEdit?.id || billDefaultCutoffDate || billDefaultPeriod || 'new-bill'}
          isOpen={isBillModalOpen}
          onClose={() => {
            setIsBillModalOpen(false);
            setBillToEdit(null);
            setBillDefaultPeriod(undefined);
            setBillDefaultCutoffDate(undefined);
          }}
          onSave={handleSaveBill}
          initialBill={billToEdit}
          defaultPeriodKey={billDefaultPeriod}
          defaultCutoffDate={billDefaultCutoffDate}
          monthlyBuckets={canonicalMonths}
          canonicalDailySeries={canonicalDailySeries}
          explicitCutoffs={explicitCutoffs}
          settings={settings}
        />
      )}
    </div>
  );
}

export default App;
