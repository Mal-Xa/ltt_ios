import { useEffect } from 'react';
import { App } from '@capacitor/app';
import { matchPath, useNavigate, useLocation } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { toast } from 'sonner';
import { consumeBackNavigation } from '@/hooks/backNavigation';
import { useAuthStore } from '@/stores/authStore';

const PUBLIC_EXIT_PATHS = new Set([
  '/',
  '/login',
  '/signup',
  '/forgot-password',
  '/verify-email',
  '/pending-approval',
]);

const BACK_FALLBACK_ROUTES = [
  { pattern: '/coach-batches/:batchId', fallback: '/coach-batches' },
  { pattern: '/subjects/:id', fallback: '/subjects' },
  { pattern: '/quizzes/:id/results', fallback: '/quizzes' },
];

function resolveFallbackPath(pathname: string) {
  const matchedRoute = BACK_FALLBACK_ROUTES.find(({ pattern }) =>
    matchPath({ path: pattern, end: true }, pathname),
  );

  return matchedRoute?.fallback ?? null;
}

function closeTopmostDialog() {
  const closeButtons = Array.from(
    document.querySelectorAll<HTMLElement>(
      '[data-radix-dialog-close], button[aria-label="Close"], button[aria-label="close"]',
    ),
  ).filter((element) => element.offsetParent !== null);

  const topmostCloseButton = closeButtons.at(-1);
  if (!topmostCloseButton) return false;

  topmostCloseButton.click();
  return true;
}

function getHomePath(role?: string) {
  if (role === 'coach') return '/coach-batches';
  if (role === 'student') return '/dashboard';
  return '/dashboard';
}

export const useBackButton = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((state) => state.user);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) {
      return;
    }

    let lastBackPress = 0;
    let backButtonListener: { remove: () => Promise<void> } | null = null;

    const setupListener = async () => {
      try {
        backButtonListener = await App.addListener('backButton', async ({ canGoBack }) => {
          const now = Date.now();

          if (consumeBackNavigation()) {
            return;
          }

          const modals = document.querySelectorAll('[data-radix-dialog-content], [role="dialog"]');
          if (modals.length > 0 && closeTopmostDialog()) {
            return;
          }

          const homePath = getHomePath(user?.role);
          const isRootLevel = PUBLIC_EXIT_PATHS.has(location.pathname) || location.pathname === homePath;
          const fallbackPath = resolveFallbackPath(location.pathname);
          const historyIndex = typeof window !== 'undefined' && typeof window.history.state?.idx === 'number'
            ? window.history.state.idx
            : 0;
          const hasNavigationHistory = canGoBack && historyIndex > 0;

          if (isRootLevel) {
            if (lastBackPress && now - lastBackPress < 2000) {
              await App.exitApp();
            } else {
              lastBackPress = now;
              toast.info('Press back again to exit', {
                duration: 1500,
                position: 'bottom-center',
              });
            }
            return;
          }

          if (hasNavigationHistory) {
            navigate(-1);
          } else if (fallbackPath) {
            navigate(fallbackPath, { replace: true });
          } else if (location.pathname !== homePath) {
            navigate(homePath, { replace: true });
          } else {
            await App.minimizeApp();
          }
        });
      } catch (error) {
        console.error('Failed to setup back button listener:', error);
      }
    };

    void setupListener();

    return () => {
      if (backButtonListener) {
        void backButtonListener.remove();
      }
    };
  }, [location, navigate, user?.role]);
};
