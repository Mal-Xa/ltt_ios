import { Capacitor } from '@capacitor/core';

const DEV_STUDENT_WEB_ALLOWLIST = new Set(['localhost:8080']);

export function canStudentUseCurrentWebOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  return DEV_STUDENT_WEB_ALLOWLIST.has(window.location.host);
}

export function shouldBlockStudentWebAccess(): boolean {
  return !Capacitor.isNativePlatform() && !canStudentUseCurrentWebOrigin();
}
