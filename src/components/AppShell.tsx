import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Compass,
  Cpu,
  FileCheck2,
  FolderUp,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Target,
  Trophy,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  fetchUserNotifications,
  markNotificationRead,
} from '../services/firestoreService';
import type { NotificationItem } from '../types/models';
import { BrandMark } from './PublicLayout';
import { ThemeToggle } from './ThemeToggle';

export function AppShell({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  const {
    firebaseUser,
    profile,
    isAdmin,
    isEmailVerified,
    certifications,
    enrollments,
    activeCertification,
    activeEnrollment,
    switchActiveCertification,
    resendVerification,
    logout,
  } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [verifySent, setVerifySent] = useState(false);

  useEffect(() => {
    if (firebaseUser && isEmailVerified) {
      fetchUserNotifications(firebaseUser.uid)
        .then(setNotifications)
        .catch(() => {});
    }
  }, [firebaseUser, isEmailVerified, location.pathname]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const daysUntilExam = useMemo(() => {
    if (!activeEnrollment?.targetExamDate) return null;
    const diff = new Date(activeEnrollment.targetExamDate).getTime() - Date.now();
    return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  }, [activeEnrollment?.targetExamDate]);

  const enrolledCerts = useMemo(() => {
    const ids = new Set(enrollments.map((e) => e.certificationId));
    const list = certifications.filter((c) => ids.has(c.certificationId));
    return list.length > 0 ? list : activeCertification ? [activeCertification] : [];
  }, [activeCertification, certifications, enrollments]);

  const navLinks = [
    { label: 'Overview', to: '/app/dashboard', icon: LayoutDashboard },
    { label: "Today's Study", to: '/app/today', icon: BookOpen },
    { label: 'Assessments', to: '/app/assessment', icon: Compass },
    { label: 'Practice Questions', to: '/app/practice', icon: ClipboardCheck },
    { label: 'Flashcards', to: '/app/flashcards', icon: Layers },
    { label: 'Mock Exams', to: '/app/mock-exams', icon: FileCheck2 },
    { label: 'Readiness', to: '/app/readiness', icon: Target },
    { label: 'Analytics', to: '/app/analytics', icon: BarChart3 },
    { label: 'Certifications', to: '/app/certifications', icon: Award },
    { label: 'Leaderboard', to: '/app/leaderboard', icon: Trophy },
    { label: 'Achievements', to: '/app/achievements', icon: CheckCircle2 },
    { label: 'Settings', to: '/app/settings', icon: Settings },
  ];

  const handleMarkRead = async (id: string) => {
    await markNotificationRead(id).catch(() => {});
    setNotifications((prev) => prev.map((n) => (n.notificationId === id ? { ...n, read: true } : n)));
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const firstName = (profile?.name || firebaseUser?.displayName || 'Learner').split(' ')[0];

  return (
    <div className="workspace-theme min-h-screen bg-[#090E1A] text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-[#0D1322] border-r border-slate-800/80 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80 shrink-0">
          <Link to="/app/dashboard" className="focus:outline-none">
            <BrandMark dark />
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-white"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navLinks.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-blue-600/15 text-blue-400 border border-blue-500/20'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}

          {isAdmin && (
            <div className="pt-4 mt-4 border-t border-slate-800/80 space-y-1">
              <p className="px-3 mb-2 text-xs font-medium text-slate-500">Administration</p>
              {[
                { label: 'Admin Console', to: '/admin', icon: ShieldCheck, exact: true },
                { label: 'Content Library', to: '/admin/content-library', icon: FolderUp },
                { label: 'AI Operations', to: '/admin/ai-operations', icon: Activity },
                { label: 'AI Architecture', to: '/admin/ai-architecture', icon: Cpu },
              ].map((item) => {
                const Icon = item.icon;
                const active = item.exact
                  ? location.pathname === '/admin'
                  : location.pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setSidebarOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                      active
                        ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800/60 border border-transparent'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </nav>

        <div className="p-4 border-t border-slate-800/80 shrink-0">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>Study Streak</span>
            <span className="font-mono tabular-nums text-orange-400 font-semibold">
              {profile?.streak || 0} days
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>XP Total</span>
            <span className="font-mono tabular-nums text-blue-400 font-semibold">
              {(profile?.xp || 0).toLocaleString()} XP
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-16 bg-[#090E1A]/95 backdrop-blur border-b border-slate-800/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                {title || `Welcome back, ${firstName}`}
              </p>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className="truncate">
                  {activeCertification
                    ? `${activeCertification.name} · ${activeCertification.examCode}`
                    : 'Select a certification'}
                </span>
                {daysUntilExam !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-amber-400 whitespace-nowrap">
                      <CalendarClock className="w-3.5 h-3.5" />
                      {daysUntilExam}d left
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {enrolledCerts.length > 1 && (
              <select
                aria-label="Switch active certification"
                value={activeCertification?.certificationId || ''}
                onChange={(e) => void switchActiveCertification(e.target.value)}
                className="hidden sm:block max-w-[200px] bg-[#111827] border border-slate-700 text-slate-200 text-xs rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {enrolledCerts.map((c) => (
                  <option key={c.certificationId} value={c.certificationId}>
                    {c.examCode} — {c.name}
                  </option>
                ))}
              </select>
            )}

            <ThemeToggle compact />

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                className="relative p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-blue-500" />
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-[#111827] border border-slate-800 rounded-xl shadow-xl p-4 z-50">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm font-semibold text-white">Notifications</span>
                    <span className="text-xs text-slate-400 tabular-nums">{unreadCount} unread</span>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">
                      No notifications yet. Complete an assessment or study session to earn milestones.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {notifications.slice(0, 8).map((n) => (
                        <button
                          key={n.notificationId}
                          type="button"
                          onClick={() => void handleMarkRead(n.notificationId)}
                          className={`w-full text-left p-2.5 rounded-lg border text-xs transition-colors ${
                            n.read
                              ? 'bg-slate-900/40 border-slate-800/60 text-slate-400'
                              : 'bg-blue-950/30 border-blue-800/40 text-slate-200'
                          }`}
                        >
                          {n.message}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-800/80 transition-colors"
              >
                <div className="w-7 h-7 rounded-full bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-xs font-semibold text-blue-300">
                  {firstName.charAt(0).toUpperCase()}
                </div>
                <span className="hidden sm:inline text-sm text-slate-200 max-w-[110px] truncate">
                  {firstName}
                </span>
                <ChevronDown className="w-4 h-4 text-slate-400" />
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-[#111827] border border-slate-800 rounded-xl shadow-xl py-2 z-50">
                  <div className="px-4 py-2 border-b border-slate-800">
                    <p className="text-sm font-medium text-white truncate">{profile?.name}</p>
                    <p className="text-xs text-slate-400 truncate">{profile?.email}</p>
                  </div>
                  <Link
                    to="/app/profile"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white"
                  >
                    <User className="w-4 h-4" />
                    Profile
                  </Link>
                  <Link
                    to="/app/settings"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white"
                  >
                    <Settings className="w-4 h-4" />
                    Settings
                  </Link>
                  {isAdmin && (
                    <Link
                      to="/admin"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-sm text-indigo-300 hover:bg-slate-800"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      Admin Console
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-rose-400 hover:bg-slate-800 border-t border-slate-800 mt-1"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Email Verification Notice if unverified */}
        {firebaseUser && !isEmailVerified && (
          <div className="bg-amber-950/50 border-b border-amber-700/40 px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-200">
            <p>
              Please verify your email address ({firebaseUser.email}) to unlock cloud progress persistence.
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={async () => {
                  await resendVerification();
                  setVerifySent(true);
                }}
                className="px-3 py-1.5 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold"
              >
                {verifySent ? 'Verification Email Sent' : 'Resend Verification Email'}
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-3 py-1.5 rounded-md border border-amber-500/50 text-amber-200 hover:text-white text-xs font-medium"
              >
                I Verified — Refresh
              </button>
            </div>
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
