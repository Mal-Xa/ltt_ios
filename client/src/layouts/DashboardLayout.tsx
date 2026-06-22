import { Outlet, useLocation } from 'react-router-dom';
import { AppSidebar } from '@/components/navigation/AppSidebar';
import { BottomNavigation } from '@/components/navigation/BottomNavigation';
import { TopHeader } from '@/components/navigation/TopHeader';
import { NotificationProvider, useNotifications } from '@/components/notifications/NotificationContext';
import { useState, useEffect, useRef } from 'react';
import { useAuthStore } from '@/stores/authStore';

function NotificationRouteObserver() {
  const location = useLocation();
  const { acknowledgeRoute } = useNotifications();

  useEffect(() => {
    void acknowledgeRoute(`${location.pathname}${location.search}`);
  }, [acknowledgeRoute, location.pathname, location.search]);

  return null;
}

export function DashboardLayout() {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const { pathname } = useLocation();
  const user = useAuthStore(s => s.user);
  const mainRef = useRef<HTMLElement | null>(null);
  const pullStateRef = useRef<{ startY: number; active: boolean } | null>(null);
  const showBottomNavigation = user?.role !== 'coach';

  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;

    const resetPullState = () => {
      pullStateRef.current = null;
      setPullDistance(0);
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (refreshing) return;
      if (main.scrollTop > 0) return;
      if (event.touches.length !== 1) return;

      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, button, [role="dialog"]')) return;

      pullStateRef.current = {
        startY: event.touches[0].clientY,
        active: true,
      };
    };

    const handleTouchMove = (event: TouchEvent) => {
      const state = pullStateRef.current;
      if (!state?.active || refreshing) return;

      const deltaY = event.touches[0].clientY - state.startY;
      if (deltaY <= 0) {
        setPullDistance(0);
        return;
      }

      if (main.scrollTop > 0) {
        resetPullState();
        return;
      }

      const nextDistance = Math.min(deltaY * 0.45, 120);
      setPullDistance(nextDistance);
    };

    const handleTouchEnd = () => {
      const shouldRefresh = pullDistance >= 72 && !refreshing;
      resetPullState();

      if (!shouldRefresh) return;

      setRefreshing(true);
      window.location.reload();
    };

    main.addEventListener('touchstart', handleTouchStart, { passive: true });
    main.addEventListener('touchmove', handleTouchMove, { passive: true });
    main.addEventListener('touchend', handleTouchEnd);
    main.addEventListener('touchcancel', resetPullState);

    return () => {
      main.removeEventListener('touchstart', handleTouchStart);
      main.removeEventListener('touchmove', handleTouchMove);
      main.removeEventListener('touchend', handleTouchEnd);
      main.removeEventListener('touchcancel', resetPullState);
    };
  }, [pullDistance, refreshing]);

  return (
    <NotificationProvider>
      <div className="flex min-h-screen w-full bg-background">
        <NotificationRouteObserver />
        <AppSidebar
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />
        <div className="flex-1 flex flex-col min-w-0">
          <TopHeader onOpenMobileSidebar={() => setMobileSidebarOpen(true)} />
          <main
            ref={mainRef}
            className={`relative flex-1 overflow-y-auto p-4 md:p-6 ${showBottomNavigation ? 'pb-24 md:pb-6' : 'pb-6'}`}
          >
            <div
              className="pointer-events-none sticky top-0 z-20 flex justify-center transition-all duration-150"
              style={{
                height: pullDistance > 0 || refreshing ? `${Math.max(pullDistance, refreshing ? 56 : 0)}px` : '0px',
                opacity: pullDistance > 0 || refreshing ? 1 : 0,
              }}
            >
              <div className="mt-2 inline-flex items-center gap-2 rounded-full border border-border bg-card/95 px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur">
                <span className={`h-3.5 w-3.5 rounded-full border-2 border-primary border-t-transparent ${refreshing ? 'animate-spin' : ''}`} />
                {refreshing ? 'Refreshing...' : pullDistance >= 72 ? 'Release to refresh' : 'Pull to refresh'}
              </div>
            </div>
            <Outlet />
          </main>
          {showBottomNavigation && <BottomNavigation />}
        </div>
      </div>
    </NotificationProvider>
  );
}
