import { useEffect } from 'react';

const APP_BACK_NAVIGATION_EVENT = 'app-back-navigation';

type BackNavigationDetail = {
  handled: boolean;
};

function dispatchBackNavigationEvent() {
  const detail: BackNavigationDetail = { handled: false };
  window.dispatchEvent(new CustomEvent<BackNavigationDetail>(APP_BACK_NAVIGATION_EVENT, { detail }));
  return detail.handled;
}

export function consumeBackNavigation() {
  if (typeof window === 'undefined') return false;
  return dispatchBackNavigationEvent();
}

export function useBackNavigationHandler(handler: () => boolean) {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const onBackNavigation = (event: Event) => {
      const customEvent = event as CustomEvent<BackNavigationDetail>;
      if (customEvent.detail.handled) return;

      if (handler()) {
        customEvent.detail.handled = true;
      }
    };

    window.addEventListener(APP_BACK_NAVIGATION_EVENT, onBackNavigation as EventListener);
    return () => {
      window.removeEventListener(APP_BACK_NAVIGATION_EVENT, onBackNavigation as EventListener);
    };
  }, [handler]);
}
