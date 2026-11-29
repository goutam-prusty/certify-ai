import React, { useEffect } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';

// Public marketing & auth pages
import { HomePage } from './pages/HomePage';
import {
  CertificationDetailPage,
  CertificationsPage,
} from './pages/CertificationsPage';
import {
  AboutPage,
  BlogArticlePage,
  BlogPage,
  ContactPage,
  FaqPage,
  FeaturesPage,
  HowItWorksPage,
  PrivacyPage,
  TermsPage,
} from './pages/MarketingPages';
import {
  ForgotPasswordPage,
  SignInPage,
  SignUpPage,
} from './pages/AuthPages';
import { OnboardingPage } from './pages/OnboardingPage';

// Authenticated learner pages
import DashboardPage from './pages/app/DashboardPage';
import TodayStudyPage from './pages/app/TodayStudyPage';
import AssessmentPage from './pages/app/AssessmentPage';
import PracticePage from './pages/app/PracticePage';
import FlashcardsPage from './pages/app/FlashcardsPage';
import MockExamsPage from './pages/app/MockExamsPage';
import ReadinessPage from './pages/app/ReadinessPage';
import AnalyticsPage from './pages/app/AnalyticsPage';
import MyCertificationsPage from './pages/app/MyCertificationsPage';
import { AchievementsPage, LeaderboardPage } from './pages/app/GamificationPages';
import { ProfilePage, SettingsPage } from './pages/app/SettingsProfilePage';

// Admin Console
import AdminDashboardPage from './pages/admin/AdminDashboardPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function FullscreenLoader() {
  return (
    <div className="workspace-theme flex min-h-screen items-center justify-center bg-[#090E1A]">
      <div className="flex flex-col items-center gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
        <p className="text-xs font-medium text-slate-400">Loading CERTIFYAI workspace...</p>
      </div>
    </div>
  );
}

function ProtectedRoute({
  children,
  title,
  withShell = true,
}: {
  children: React.ReactNode;
  title?: string;
  withShell?: boolean;
}) {
  const { firebaseUser, profile, loading, logout } = useAuth();
  const location = useLocation();

  if (loading) return <FullscreenLoader />;
  if (!firebaseUser) {
    return <Navigate to="/sign-in" state={{ from: location.pathname }} replace />;
  }

  if (profile?.suspended) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090E1A] p-6">
        <div className="max-w-md rounded-xl border border-red-500/30 bg-[#111827] p-6 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-red-400" />
          <h1 className="mt-4 font-display text-xl font-bold text-white">Account Suspended</h1>
          <p className="mt-2 text-sm text-slate-400">
            Your account access has been paused by an administrator. Contact support if you believe this was in error.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-5 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  if (!withShell) return <>{children}</>;
  return <AppShell title={title}>{children}</AppShell>;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { firebaseUser, isAdmin, loading } = useAuth();

  if (loading) return <FullscreenLoader />;
  if (!firebaseUser) return <Navigate to="/sign-in" replace />;
  if (!isAdmin) return <Navigate to="/app/dashboard" replace />;

  return <AppShell title="Admin Console">{children}</AppShell>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <ThemeProvider>
            <ScrollToTop />
            <Routes>
            {/* Public Marketing Routes */}
            <Route path="/" element={<HomePage />} />
            <Route path="/features" element={<FeaturesPage />} />
            <Route path="/how-it-works" element={<HowItWorksPage />} />
            <Route path="/certifications" element={<CertificationsPage />} />
            <Route path="/certifications/:id" element={<CertificationDetailPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/blog" element={<BlogPage />} />
            <Route path="/blog/:slug" element={<BlogArticlePage />} />
            <Route path="/faq" element={<FaqPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />

            {/* Authentication Routes */}
            <Route path="/sign-in" element={<SignInPage />} />
            <Route path="/sign-up" element={<SignUpPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />

            {/* Onboarding Wizard Routes */}
            <Route
              path="/onboarding"
              element={
                <ProtectedRoute withShell={false}>
                  <OnboardingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/onboarding/certification"
              element={
                <ProtectedRoute withShell={false}>
                  <OnboardingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/onboarding/preferences"
              element={
                <ProtectedRoute withShell={false}>
                  <OnboardingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/onboarding/assessment"
              element={
                <ProtectedRoute withShell={false}>
                  <OnboardingPage />
                </ProtectedRoute>
              }
            />

            {/* Authenticated Learner Application Routes */}
            <Route path="/app" element={<Navigate to="/app/dashboard" replace />} />
            <Route
              path="/app/dashboard"
              element={
                <ProtectedRoute title="Dashboard">
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/today"
              element={
                <ProtectedRoute title="Today's Study Plan">
                  <TodayStudyPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/assessment"
              element={
                <ProtectedRoute title="Knowledge Assessment">
                  <AssessmentPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/practice"
              element={
                <ProtectedRoute title="Practice Engine">
                  <PracticePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/flashcards"
              element={
                <ProtectedRoute title="Flashcards">
                  <FlashcardsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/mock-exams"
              element={
                <ProtectedRoute title="Mock Exams">
                  <MockExamsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/readiness"
              element={
                <ProtectedRoute title="Readiness Score">
                  <ReadinessPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/analytics"
              element={
                <ProtectedRoute title="Analytics">
                  <AnalyticsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/certifications"
              element={
                <ProtectedRoute title="My Certifications">
                  <MyCertificationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/leaderboard"
              element={
                <ProtectedRoute title="Leaderboard">
                  <LeaderboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/achievements"
              element={
                <ProtectedRoute title="Achievements">
                  <AchievementsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/settings"
              element={
                <ProtectedRoute title="Settings">
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/profile"
              element={
                <ProtectedRoute title="Profile">
                  <ProfilePage />
                </ProtectedRoute>
              }
            />

            {/* Role-Protected Admin Console Routes */}
            <Route
              path="/admin"
              element={
                <AdminRoute>
                  <AdminDashboardPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/users"
              element={
                <AdminRoute>
                  <AdminDashboardPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/certifications"
              element={
                <AdminRoute>
                  <AdminDashboardPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/questions"
              element={
                <AdminRoute>
                  <AdminDashboardPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/lessons"
              element={
                <AdminRoute>
                  <AdminDashboardPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/analytics"
              element={
                <AdminRoute>
                  <AdminDashboardPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/content-library"
              element={
                <AdminRoute>
                  <AdminDashboardPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/ai-operations"
              element={
                <AdminRoute>
                  <AdminDashboardPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/ai-architecture"
              element={
                <AdminRoute>
                  <AdminDashboardPage />
                </AdminRoute>
              }
            />

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </ThemeProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
