import React from 'react';

export interface VerticalTabItem {
  id: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  stepPrefix?: string;
  count?: number;
  countTone?: 'default' | 'danger' | 'warning';
  completed?: boolean;
}

interface VerticalTabsLayoutProps {
  tabs: VerticalTabItem[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  ariaLabel: string;
  sidebarHeader?: React.ReactNode;
  sidebarFooter?: React.ReactNode;
  children: React.ReactNode;
  completedIcon?: React.ReactNode;
  orientation?: 'vertical' | 'horizontal';
}

export const VerticalTabsLayout: React.FC<VerticalTabsLayoutProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  ariaLabel,
  sidebarHeader,
  sidebarFooter,
  children,
  completedIcon,
  orientation = 'vertical',
}) => {
  if (orientation === 'horizontal') {
    return (
      <div className="space-y-6">
        {sidebarHeader && <div className="no-print">{sidebarHeader}</div>}
        <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <nav
            role="tablist"
            aria-label={ariaLabel}
            aria-orientation="horizontal"
            className="theme-tabbar border rounded-xl p-1 flex items-center gap-1 overflow-x-auto w-full sm:w-fit max-w-full"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTabId === tab.id;
              const countClass =
                tab.countTone === 'danger'
                  ? 'text-red-700'
                  : tab.countTone === 'warning'
                    ? 'text-amber-700'
                    : isActive
                      ? 'theme-tab-prefix'
                      : 'text-slate-400';

              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onSelectTab(tab.id)}
                  className={`inline-flex items-center gap-2 h-9 px-3 sm:px-3.5 rounded-lg border text-xs sm:text-[13px] transition-colors whitespace-nowrap shrink-0 ${
                    isActive ? 'theme-tab-active font-semibold' : 'theme-tab-inactive font-medium'
                  }`}
                >
                  {tab.stepPrefix && (
                    <span className="theme-tab-prefix text-[11px] font-mono tabular-nums shrink-0">
                      {tab.stepPrefix}
                    </span>
                  )}
                  {Icon && <Icon className="theme-tab-icon w-4 h-4 shrink-0" />}
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span className={`font-mono text-[11px] font-semibold tabular-nums ${countClass}`}>
                      {tab.count}
                    </span>
                  )}
                  {tab.completed && completedIcon}
                </button>
              );
            })}
          </nav>

          {sidebarFooter && <div className="w-full sm:w-auto flex flex-wrap items-center gap-2 shrink-0">{sidebarFooter}</div>}
        </div>

        <div className="space-y-6">{children}</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col md:flex-row gap-6 items-start">
      <aside className="no-print w-full md:w-60 shrink-0 md:sticky md:top-20 md:self-start space-y-3">
        {sidebarHeader}

        <nav
          role="tablist"
          aria-label={ariaLabel}
          aria-orientation="vertical"
          className="theme-tabbar border rounded-xl p-1.5 flex flex-col gap-1"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTabId === tab.id;
            const countClass =
              tab.countTone === 'danger'
                ? 'text-red-700'
                : tab.countTone === 'warning'
                  ? 'text-amber-700'
                  : isActive
                    ? 'theme-tab-prefix'
                    : 'text-slate-400';

            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectTab(tab.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg border text-left text-xs sm:text-[13px] transition-colors ${
                  isActive ? 'theme-tab-active font-semibold' : 'theme-tab-inactive font-medium'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {tab.stepPrefix && (
                    <span className="theme-tab-prefix text-[11px] font-mono tabular-nums shrink-0">
                      {tab.stepPrefix}
                    </span>
                  )}
                  {Icon && <Icon className="theme-tab-icon w-4 h-4 shrink-0" />}
                  <span className="truncate">{tab.label}</span>
                </span>

                <span className="flex items-center gap-1.5 shrink-0">
                  {typeof tab.count === 'number' && (
                    <span className={`font-mono text-[11px] font-semibold tabular-nums ${countClass}`}>
                      {tab.count}
                    </span>
                  )}
                  {tab.completed && completedIcon}
                </span>
              </button>
            );
          })}
        </nav>

        {sidebarFooter}
      </aside>

      <div className="flex-1 min-w-0 w-full space-y-6">{children}</div>
    </div>
  );
};
