'use client';

import { useApp } from '@/context/AppContext';
import {
  HeartHandshake,
  CalendarCheck,
  CalendarDays,
  Cake,
  Users,
  Check
} from 'lucide-react';

export type TabType = 'followup' | 'attendance' | 'youth' | 'schedule' | 'birthdays' | 'servants';

interface BottomNavProps {
  activeTab: TabType;
  onSelectTab: (tab: TabType) => void;
}

export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  const { dailyFollowUpYouth } = useApp(state => ({ dailyFollowUpYouth: state.dailyFollowUpYouth }));

  const isTodayFollowUpDone = dailyFollowUpYouth?.alreadyContactedToday;
  const hasPendingFollowUp = dailyFollowUpYouth && !isTodayFollowUpDone;

  const navItems = [
    {
      id: 'followup' as TabType,
      label: 'الافتقاد',
      icon: HeartHandshake,
      badge: isTodayFollowUpDone ? 'done' : hasPendingFollowUp ? 1 : null,
    },
    {
      id: 'attendance' as TabType,
      label: 'الحضور',
      icon: CalendarCheck,
    },
    {
      id: 'youth' as TabType,
      label: 'المخدومين',
      icon: Users,
    },
    {
      id: 'schedule' as TabType,
      label: 'ترتيبات الخدمة',
      icon: CalendarDays,
    },
    {
      id: 'birthdays' as TabType,
      label: 'أعياد الميلاد',
      icon: Cake,
    },
  ];

  return (
    <nav aria-label="التنقل الرئيسي" className="fixed bottom-0 left-0 right-0 z-40">
      {/* Frosted glass bar */}
      <div className="safe-bottom bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700">
        <div className="max-w-2xl mx-auto grid grid-cols-5 items-stretch px-2 pt-1">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={item.label}
                className="relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-xl transition-colors group"
              >
                {/* Active pill background */}
                {isActive && (
                  <span className="absolute inset-0 rounded-2xl bg-sky-50 dark:bg-sky-950/60 animate-zoom-in" />
                )}

                {/* Icon + badge wrapper */}
                <div className="relative z-10">
                  <Icon
                    className={`w-5 h-5 shrink-0 transition-all duration-200 ${
                      isActive
                        ? 'text-sky-600 dark:text-sky-400 stroke-[2.5px]'
                        : 'text-slate-600 dark:text-slate-300 stroke-2 group-hover:text-slate-800 dark:group-hover:text-slate-100'
                    }`}
                  />

                  {/* Badge */}
                  {item.badge === 'done' && (
                    <span className="absolute -top-1.5 -right-2 w-[17px] h-[17px] rounded-full bg-emerald-500 text-white text-[9px] font-bold flex items-center justify-center shadow-md border-2 border-white dark:border-slate-900 animate-bounce-in">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}
                  {typeof item.badge === 'number' && (
                    <span className="absolute -top-1.5 -right-2 min-w-[17px] h-[17px] px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center shadow-md border-2 border-white dark:border-slate-900 animate-bounce-in">
                      {item.badge}
                    </span>
                  )}
                </div>

                {/* Label */}
                <span
                  className={`flex min-h-8 min-w-0 w-full items-center justify-center break-words text-center text-xs leading-4 sm:text-sm sm:leading-4 font-bold z-10 transition-colors font-tajawal ${
                    isActive
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {item.label}
                </span>

                {/* Active dot indicator */}
                {isActive && (
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-5 h-[3px] bg-sky-500 dark:bg-sky-400 rounded-full" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
