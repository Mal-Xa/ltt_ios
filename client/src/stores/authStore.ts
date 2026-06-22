import { create } from 'zustand';
import {
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged,
} from 'firebase/auth';
import { auth } from '@/config/firebase';
import { api } from '@/services/api';
import { initPushNotifications, removePushNotifications } from '@/services/pushNotifications';
import type { User, UserRole } from '@/types';

const getLoginErrorMessage = (error: unknown) => {
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code ?? '')
    : '';

  if (code === 'auth/invalid-credential' || code === 'auth/user-not-found' || code === 'auth/wrong-password' || code === 'auth/invalid-email') {
    return 'Incorrect email or password.';
  }

  if (code === 'auth/too-many-requests') {
    return 'Too many login attempts. Please try again later.';
  }

  return (error as Error)?.message ?? 'Login failed';
};
interface AuthState {
  user:            User | null;
  isAuthenticated: boolean;
  loading:         boolean;
  error:           string | null;

  login:            (email: string, password: string) => Promise<boolean>;
  logout:           () => Promise<void>;
  init:             () => () => void;
  switchRole: (role: UserRole) => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  loading: true,
  error: null,

  init: () => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        try {
          const user = await api.getMe() as User;
          set({ user, isAuthenticated: true, loading: false, error: null });
          initPushNotifications().catch(e => console.error('[Push] init error:', e));
        } catch {
          set({ user: null, isAuthenticated: false, loading: false, error: null });
        }
      } else {
        set({ user: null, isAuthenticated: false, loading: false, error: null });
      }
    });
    return unsubscribe;
  },

  login: async (email, password) => {
    set({ error: null });
    try {
      set({ loading: true });
      await signInWithEmailAndPassword(auth, email.trim(), password);
      const user = await api.getMe() as User;
      set({ user, isAuthenticated: true, loading: false, error: null });
      return true;
    } catch (err: unknown) {
      const msg = getLoginErrorMessage(err);
      set({ error: msg, loading: false });
      return false;
    }
  },

  logout: async () => {
    await removePushNotifications().catch(() => {});
    await firebaseSignOut(auth);
    set({ user: null, isAuthenticated: false, error: null });
  },

  switchRole: (role: UserRole) => {
    const { user } = get();
    if (user) set({ user: { ...user, role } });
  },
}));
