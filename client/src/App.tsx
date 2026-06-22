import { useEffect, useState } from 'react';
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/ui/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from "react-router-dom";
import { useAuthStore } from "@/stores/authStore";
import { PrivacyScreen } from "@/plugins/privacyScreen";
import { DashboardLayout } from "@/layouts/DashboardLayout";
import LoginPage from "@/pages/LoginPage";
import ForgotPasswordPage from "@/pages/ForgotPasswordPage";
import SignupPage from "@/pages/SignupPage";
import VerifyEmailPage from "@/pages/VerifyEmailPage";
import BatchPendingPage from "@/pages/BatchPendingPage";
import PendingApprovalPage from "@/pages/PendingApprovalPage";
import DashboardPage from "@/pages/DashboardPage";
import StudentBatchDetailPage from "@/pages/student/BatchDetail";
import SubjectsPage from "@/pages/SubjectsPage";
import SubjectDetailPage from "@/pages/SubjectDetailPage";
import LecturesPage from "@/pages/LecturesPage";
import MaterialsPage from "@/pages/MaterialsPage";
import QuizzesPage from "@/pages/QuizzesPage";
import QuizResultsPage from "@/pages/QuizResultsPage";
import AttendancePage from "@/pages/AttendancePage";
import NoticesPage from "@/pages/NoticesPage";
import ProfilePage from "@/pages/ProfilePage";
import ContentManagerPage from "@/pages/ContentManagerPage";
import PaymentsPage from "@/pages/PaymentsPage";
import StudentsPage from "@/pages/StudentsPage";
import CoachesPage from "@/pages/CoachesPage";
import AdminPage from "@/pages/AdminPage";
import NotFound from "./pages/NotFound";
import AllMaterialsPage from "@/pages/AllMaterialsPage";
import AllVideosPage from "@/pages/AllVideosPage";
import VideosPage from "@/pages/VideosPage";
import LiveClassesPage from "@/pages/liveClasses/LiveClassesPage";
import PresetsPage from "@/pages/PresetsPage";
import CoachBatchesPage from "@/pages/coach/CoachBatchesPage";
import CoachBatchDetailPage from "@/pages/coach/CoachBatchDetailPage";
import DownloadsPage from "@/pages/DownloadsPage";
import { setNavigateCallback } from "@/services/pushNotifications";
import { createNotificationChannels } from "@/services/notificationChannels";
import { useBackButton } from "@/hooks/useBackButton";
import { ForceUpdateGate } from "@/components/app/ForceUpdateGate";

const queryClient = new QueryClient();
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const ANTI_INSPECT_ENABLED = import.meta.env.VITE_ANTI_INSPECT !== 'false';

function shouldDisableAntiInspect() {
  if (import.meta.env.DEV) return true;
  if (typeof window === 'undefined') return false;
  if (!ANTI_INSPECT_ENABLED) return true;
  return LOCAL_HOSTS.has(window.location.hostname);
}

function AntiInspectGuard() {
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    if (shouldDisableAntiInspect()) return;

    const onContextMenu = (event: MouseEvent) => event.preventDefault();
    const onClipboard = (event: ClipboardEvent) => event.preventDefault();
    const onDragStart = (event: DragEvent) => event.preventDefault();
    const onSelectStart = (event: Event) => event.preventDefault();

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const ctrlOrMeta = event.ctrlKey || event.metaKey;
      const blockedShortcut =
        key === 'f12' ||
        (ctrlOrMeta && event.shiftKey && ['i', 'j', 'c'].includes(key)) ||
        (ctrlOrMeta && ['u', 's'].includes(key));

      if (blockedShortcut) {
        event.preventDefault();
        event.stopPropagation();
        setBlocked(true);
      }
    };

    const detectDevtools = () => {
      const widthGap = window.outerWidth - window.innerWidth;
      const heightGap = window.outerHeight - window.innerHeight;
      setBlocked(widthGap > 160 || heightGap > 160);
    };

    const timer = window.setInterval(detectDevtools, 1000);

    detectDevtools();
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('copy', onClipboard);
    document.addEventListener('cut', onClipboard);
    document.addEventListener('paste', onClipboard);
    document.addEventListener('dragstart', onDragStart);
    document.addEventListener('selectstart', onSelectStart);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', detectDevtools);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('copy', onClipboard);
      document.removeEventListener('cut', onClipboard);
      document.removeEventListener('paste', onClipboard);
      document.removeEventListener('dragstart', onDragStart);
      document.removeEventListener('selectstart', onSelectStart);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', detectDevtools);
    };
  }, []);

  useEffect(() => {
    if (shouldDisableAntiInspect() || !blocked) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [blocked]);

  if (!blocked || shouldDisableAntiInspect()) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black px-6 text-center">
      <div className="max-w-md space-y-3">
        <h2 className="text-xl font-bold text-white">Developer tools are disabled</h2>
        <p className="text-sm text-white/75">
          This app blocks source inspection in production. Close developer tools to continue.
        </p>
      </div>
    </div>
  );
}

function AuthGuard({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading, user } = useAuthStore();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="h-8 w-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) return <Navigate to="/login" replace />;

  return <>{children}</>;
}

function RoleGuard({ roles, children }: { roles: string[]; children: React.ReactNode }) {
  const { user } = useAuthStore();
  if (!user || !roles.includes(user.role)) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

// ── NavigationSetup must live INSIDE <BrowserRouter> so useNavigate works ────
function NavigationSetup() {
  const navigate = useNavigate();
  useBackButton();

  useEffect(() => {
    // Register the navigate fn so push-notification taps can deep-link
    setNavigateCallback(navigate);
    // Create Android notification channels (safe no-op on web)
    createNotificationChannels();
    // Ensure privacy screen is disabled on app init (only SecureVideoPlayer for students should enable it)
    PrivacyScreen.disable().catch(() => {});
  }, [navigate]);

  return null;
}

function AppRoutes() {
  const init = useAuthStore(s => s.init);
  const user = useAuthStore(s => s.user);

  useEffect(() => {
    const unsubscribe = init();
    return unsubscribe;
  }, [init]);

  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      {/* Must be inside BrowserRouter so useNavigate is available */}
      <NavigationSetup />
      <Routes>
        {/* Public routes */}
        <Route path="/login"        element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/signup"       element={<SignupPage />} />
        <Route path="/verify-email"      element={<VerifyEmailPage />} />
        <Route path="/pending-approval"  element={<PendingApprovalPage />} />
        <Route path="/" element={<Navigate to="/dashboard" replace />} />

        {/* Protected routes */}
        <Route element={<AuthGuard><DashboardLayout /></AuthGuard>}>
          <Route path="/dashboard"       element={<DashboardPage />} />
          <Route path="/student-batches/:batchId" element={<RoleGuard roles={['student']}><StudentBatchDetailPage /></RoleGuard>} />
          <Route path="/subjects"        element={<SubjectsPage />} />
          <Route path="/subjects/:id"    element={<SubjectDetailPage />} />
          <Route path="/lectures"        element={<LecturesPage />} />
          <Route path="/materials"       element={<MaterialsPage />} />
          <Route path="/quizzes"         element={<QuizzesPage />} />
          <Route path="/quizzes/:id/results" element={<RoleGuard roles={['super_admin','admin','coach']}><QuizResultsPage /></RoleGuard>} />
          <Route path="/attendance"      element={<AttendancePage />} />
          <Route path="/notices"         element={<NoticesPage />} />
          <Route path="/profile"         element={<ProfilePage />} />
          <Route path="/content-manager" element={<RoleGuard roles={["super_admin","coach"]}><ContentManagerPage /></RoleGuard>} />
          <Route path="/payments"        element={<RoleGuard roles={['super_admin','accountant','coach']}><PaymentsPage /></RoleGuard>} />
          <Route path="/students"        element={<RoleGuard roles={['super_admin','admin','accountant','coach']}><StudentsPage /></RoleGuard>} />
          <Route path="/coaches"         element={<RoleGuard roles={['super_admin','accountant']}><CoachesPage /></RoleGuard>} />
          <Route path="/admin"           element={<RoleGuard roles={['super_admin','admin','accountant']}><AdminPage /></RoleGuard>} />
          <Route path="/all-materials"   element={<RoleGuard roles={['super_admin','admin','coach']}><AllMaterialsPage /></RoleGuard>} />
          <Route path="/presets"           element={<RoleGuard roles={["super_admin","admin","coach"]}><PresetsPage /></RoleGuard>} />
          <Route path="/coach-batches"    element={<RoleGuard roles={['coach']}><CoachBatchesPage /></RoleGuard>} />
          <Route path="/coach-batches/:batchId" element={<RoleGuard roles={['coach']}><CoachBatchDetailPage /></RoleGuard>} />
          <Route path="/batch-preview"    element={<RoleGuard roles={['coach']}><Navigate to="/coach-batches" replace /></RoleGuard>} />
          <Route path="/all-videos"      element={<RoleGuard roles={['super_admin','admin','coach']}><AllVideosPage /></RoleGuard>} />
          <Route path="/videos"          element={user?.role === 'student' ? <Navigate to="/dashboard" replace /> : <VideosPage />} />
          <Route path="/downloads"       element={<DownloadsPage />} />
          <Route path="/live-classes"    element={<LiveClassesPage />} />
          <Route path="/batches"         element={<RoleGuard roles={['super_admin']}><AdminPage /></RoleGuard>} />
          <Route path="/support"         element={<NoticesPage />} />
          <Route path="/settings"        element={<ProfilePage />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
      <TooltipProvider>
        <AntiInspectGuard />
        <ForceUpdateGate />
        <Toaster />
        <Sonner />
        <AppRoutes />
      </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
