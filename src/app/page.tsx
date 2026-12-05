'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { SignIn } from '@/components/SignIn';
import { ResetPassword } from '@/components/ResetPassword';
import { useUrlState } from '@/lib/useUrlState';
import { parseAppTab } from '@/lib/navigation';
import { SyncStatus } from '@/components/SyncStatus';
import { AppProvider, useApp } from '@/context/AppContext';
import { Header } from '@/components/Header';
import { CrossIcon } from '@/components/CrossIcon';
import { BottomNav, TabType } from '@/components/BottomNav';
import { DailyFollowUp } from '@/components/DailyFollowUp';
const WeeklyAttendance = dynamic(() => import('@/components/SharedAttendanceTable').then(m => m.SharedAttendanceTable), { loading: () => <p role="status" className="p-4">جارِ فتح الحضور…</p> });
const YouthDirectory = dynamic(() => import('@/components/YouthDirectory').then(m => m.YouthDirectory));
const ServiceScheduleView = dynamic(() => import('@/components/ServiceScheduleView').then(m => m.ServiceScheduleView));
const Birthdays = dynamic(() => import('@/components/Birthdays').then(m => m.Birthdays), { loading: () => <p role="status" className="p-4">جارِ فتح أعياد الميلاد…</p> });
const AnalyticsDashboard = dynamic(() => import('@/components/AnalyticsDashboard').then(m => m.AnalyticsDashboard), { loading: () => <p role="status" className="p-4">جارِ فتح لوحة التحليلات…</p> });
const ServantsManager = dynamic(() => import('@/components/ServantsManager').then(m => m.ServantsManager));
const NotificationModal = dynamic(() => import('@/components/NotificationModal').then(m => m.NotificationModal));
const PwaGuideModal = dynamic(() => import('@/components/PwaGuideModal').then(m => m.PwaGuideModal));

function MainApp() {
  const { isLoading, currentServant, passwordRecovery, recoveryRevision, attendanceDrafts, pendingOperations } = useApp(s => ({
    isLoading: s.isLoading, currentServant: s.currentServant, passwordRecovery: s.passwordRecovery,
    recoveryRevision: s.recoveryRevision, attendanceDrafts: s.attendanceDrafts, pendingOperations: s.pendingOperations,
  }));
  const [tabValue, setTabValue] = useUrlState('tab', 'followup', 'push');
  const [attendanceDate, setAttendanceDate] = useUrlState('attendanceDate', '');
  const [, setYouthId] = useUrlState('youthId', '');
  const [, setBirthdayRange] = useUrlState('birthdayRange', '30');
  const [, setBirthdaySearch] = useUrlState('birthdaySearch', '');
  const [, setDirectoryView] = useUrlState('directoryView', 'active');
  const [, setDirectorySearch] = useUrlState('directorySearch', '');
  const [, setDirectoryYear] = useUrlState('directoryYear', 'all');
  const [, setDirectoryServant] = useUrlState('directoryServant', 'all');
  const [, setDirectoryNeeds] = useUrlState('directoryNeeds', 'all');
  const activeTab = parseAppTab(tabValue);
  function setActiveTab(tab: TabType) { setTabValue(tab); }
  function openYouthDirectory() {
    setYouthId('');
    setDirectoryView('active');
    setDirectorySearch('');
    setDirectoryYear('all');
    setDirectoryServant('all');
    setDirectoryNeeds('all');
    setActiveTab('youth');
  }
  function reviewPending() {
    const pendingDate = pendingOperations.find(op => op.kind === 'attendance');
    const draftDate = Object.keys(attendanceDrafts).find(date => Object.keys(attendanceDrafts[date]).length > 0);
    if (pendingDate?.kind === 'attendance') setAttendanceDate(pendingDate.changes[0]?.session_date ?? '');
    else if (draftDate) setAttendanceDate(draftDate);
    setActiveTab('attendance');
    requestAnimationFrame(() => document.getElementById('sync-status')?.scrollIntoView({ block: 'start' }));
  }
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isPwaGuideOpen, setIsPwaGuideOpen] = useState(false);

  if (passwordRecovery) return <ResetPassword key={recoveryRevision} />;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-white gap-5">
        {/* Spinning logo */}
        <div className="relative">
          <div className="w-20 h-20 rounded-[28px] bg-gradient-to-tr from-sky-600 via-sky-500 to-amber-400 p-[2.5px] shadow-sky-glow animate-pulse-subtle">
            <div className="w-full h-full bg-slate-950 rounded-[26px] flex items-center justify-center text-sky-400">
              <CrossIcon className="w-9 h-9" />
            </div>
          </div>
          <span className="absolute -bottom-1.5 -right-1.5 w-6 h-6 bg-sky-500 rounded-full border-2 border-slate-950 flex items-center justify-center animate-bounce">
            <span className="text-[10px]">🕊️</span>
          </span>
        </div>

        <div className="text-center space-y-1">
          <p className="text-sm font-bold font-cairo text-white">
            خدمة إعدادي
          </p>
          <p className="text-xs text-sky-300 font-tajawal">
            جارِ تحميل البيانات...
          </p>
        </div>

        {/* Loading bar */}
        <div className="w-40 h-1 bg-slate-800 rounded-full overflow-hidden">
          <div className="h-full w-2/3 bg-gradient-to-r from-sky-500 to-indigo-500 rounded-full animate-pulse" />
        </div>
      </div>
    );
  }

  if (!currentServant) return <SignIn />;

  return (
    <div className="min-h-screen flex flex-col app-bg font-cairo selection:bg-sky-700 selection:text-white">
      <a href="#main-content" className="skip-link">انتقل إلى المحتوى</a>
      {/* Sticky Top Header */}
      <Header
        onOpenNotifications={() => setIsNotificationsOpen(true)}
        onOpenPwaGuide={() => setIsPwaGuideOpen(true)}
        onNavigate={setActiveTab}
        activeTab={activeTab}
        onReviewPending={reviewPending}
      />

      {/* Main Content Area */}
      <main id="main-content" tabIndex={-1} className={`flex-1 w-full mx-auto px-3.5 sm:px-5 pt-4 ${activeTab === 'followup' ? 'max-w-2xl' : 'max-w-6xl'}`}>
        <SyncStatus onReviewAttendance={date => { setAttendanceDate(date); setActiveTab('attendance'); }} />
        <div className="tab-content">
          {activeTab === 'followup' && (
            <DailyFollowUp
              onOpenNotifications={() => setIsNotificationsOpen(true)}
              onNavigateAttendance={() => setActiveTab('attendance')}
              onNavigateYouth={youthId => { setYouthId(youthId); setActiveTab('youth'); }}
            />
          )}
          {activeTab === 'attendance' && <WeeklyAttendance date={attendanceDate || undefined} onDateChange={setAttendanceDate} />}
          {activeTab === 'youth' && <YouthDirectory />}
          {activeTab === 'schedule' && <ServiceScheduleView />}
          {activeTab === 'birthdays' && <Birthdays onOpenYouth={youthId => { setYouthId(youthId); setActiveTab('youth'); }} onOpenDirectory={openYouthDirectory} />}
          {activeTab === 'analytics' && <AnalyticsDashboard
            onOpenYouth={youthId => { setYouthId(youthId); setActiveTab('youth'); }}
            onOpenAttendance={date => { setAttendanceDate(date); setActiveTab('attendance'); }}
            onOpenBirthdays={() => { setBirthdayRange('30'); setBirthdaySearch(''); setActiveTab('birthdays'); }}
            onOpenDirectory={openYouthDirectory}
          />}
          {activeTab === 'servants' && <ServantsManager />}
        </div>
      </main>

      {/* Fixed Bottom Navigation */}
      <BottomNav activeTab={activeTab} onSelectTab={setActiveTab} />

      {/* Modals */}
      {isNotificationsOpen && <NotificationModal
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
      />}
      {isPwaGuideOpen && <PwaGuideModal
        isOpen={isPwaGuideOpen}
        onClose={() => setIsPwaGuideOpen(false)}
      />}
    </div>
  );
}

export default function Home() {
  return (
    <AppProvider>
      <MainApp />
    </AppProvider>
  );
}
