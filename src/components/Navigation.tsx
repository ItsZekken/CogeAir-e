import { LayoutDashboard, Receipt, History, Settings, Zap } from 'lucide-react';

export type TabType = 'dashboard' | 'bills' | 'history' | 'settings';

interface NavigationProps {
  currentTab: TabType;
  onSelectTab: (tab: TabType) => void;
  latestValue?: number;
  hasPendingBill?: boolean;
}

export const Navigation: React.FC<NavigationProps> = ({
  currentTab,
  onSelectTab,
  latestValue,
  hasPendingBill = false,
}) => {
  const tabs: { id: TabType; label: string; icon: typeof LayoutDashboard; dot?: boolean }[] = [
    { id: 'dashboard', label: 'Inicio', icon: LayoutDashboard },
    { id: 'bills', label: 'Facturas', icon: Receipt, dot: hasPendingBill },
    { id: 'history', label: 'Historial', icon: History },
    { id: 'settings', label: 'Ajustes', icon: Settings },
  ];

  return (
    <>
      {/* Desktop Top App Bar */}
      <header className="hidden md:block sticky top-0 z-30 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <Zap size={22} strokeWidth={2.4} />
            </div>
            <div>
              <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                Coge Air-e
              </span>
              {latestValue !== undefined && (
                <span className="ml-3 text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {latestValue.toFixed(1)} kWh
                </span>
              )}
            </div>
          </div>

          <nav className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1.5 rounded-2xl">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = currentTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => onSelectTab(tab.id)}
                  className={`relative flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                    isActive
                      ? 'bg-white dark:bg-slate-700 text-sky-600 dark:text-sky-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon size={18} strokeWidth={isActive ? 2.5 : 2} />
                  <span>{tab.label}</span>
                  {tab.dot && (
                    <span className="w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-800" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Mobile Top Brand Bar */}
      <header className="md:hidden sticky top-0 z-30 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
            <Zap size={18} strokeWidth={2.4} />
          </div>
          <span className="text-base font-extrabold text-slate-900 dark:text-slate-100">
            Coge Air-e
          </span>
        </div>
        {latestValue !== undefined && (
          <div className="text-xs font-bold px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
            {latestValue.toFixed(1)} kWh
          </div>
        )}
      </header>

      {/* Mobile Bottom Navigation Bar with Clear Labels */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800/80 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="grid grid-cols-4 max-w-md mx-auto">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = currentTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onSelectTab(tab.id)}
                className="flex flex-col items-center justify-center gap-0.5 py-1 min-h-[48px] transition-all"
              >
                <div
                  className={`relative px-4 py-1 rounded-full transition-all flex items-center justify-center ${
                    isActive
                      ? 'bg-sky-100 dark:bg-sky-950/80 text-sky-600 dark:text-sky-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Icon size={21} strokeWidth={isActive ? 2.5 : 2} />
                  {tab.dot && (
                    <span className="absolute top-0.5 right-2.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
                  )}
                </div>
                <span
                  className={`text-[11px] leading-tight ${
                    isActive
                      ? 'font-bold text-sky-600 dark:text-sky-400'
                      : 'font-medium text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
