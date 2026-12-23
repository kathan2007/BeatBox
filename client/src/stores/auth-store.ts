import type { AuthResponse, User, UserSettings } from '@beatbox/shared';
import { create } from 'zustand';
import { apiRequest, bindApiAuthHandlers } from '../lib/api';

interface AuthState {
  user: User | null;
  accessToken: string | null;
  isBootstrapping: boolean;
  showImportPrompt: boolean;
  setAuth: (auth: AuthResponse | null) => void;
  setUser: (user: User) => void;
  setShowImportPrompt: (show: boolean) => void;
  bootstrap: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  updateSettings: (settings: Partial<UserSettings>) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => {
  bindApiAuthHandlers(
    () => get().accessToken,
    (auth) => {
      if (auth) {
        set({ user: auth.user, accessToken: auth.accessToken });
      } else {
        set({ user: null, accessToken: null });
      }
    }
  );

  return {
    user: null,
    accessToken: null,
    isBootstrapping: true,
    showImportPrompt: false,

    setAuth: (auth) => {
      if (auth) {
        set({ user: auth.user, accessToken: auth.accessToken });
      } else {
        set({ user: null, accessToken: null });
      }
    },

    setUser: (user) => set({ user }),
    setShowImportPrompt: (show) => set({ showImportPrompt: show }),

    bootstrap: async () => {
      try {
        const data = await apiRequest<AuthResponse>('/api/auth/refresh', {
          method: 'POST',
          skipAuthRefresh: true,
        });
        set({ user: data.user, accessToken: data.accessToken, isBootstrapping: false });
      } catch {
        set({ user: null, accessToken: null, isBootstrapping: false });
      }
    },

    login: async (email, password) => {
      const data = await apiRequest<AuthResponse>('/api/auth/login', {
        method: 'POST',
        body: { email, password },
        skipAuthRefresh: true,
      });
      set({ user: data.user, accessToken: data.accessToken });
    },

    register: async (email, password, displayName) => {
      const data = await apiRequest<AuthResponse>('/api/auth/register', {
        method: 'POST',
        body: { email, password, displayName },
        skipAuthRefresh: true,
      });
      set({ user: data.user, accessToken: data.accessToken });
    },

    logout: async () => {
      try {
        await apiRequest('/api/auth/logout', { method: 'POST', skipAuthRefresh: true });
      } finally {
        set({ user: null, accessToken: null, showImportPrompt: false });
      }
    },

    logoutAll: async () => {
      try {
        await apiRequest('/api/auth/logout-all', { method: 'POST' });
      } finally {
        set({ user: null, accessToken: null, showImportPrompt: false });
      }
    },

    updateSettings: async (settings) => {
      const data = await apiRequest<{ user: User }>('/api/me/settings', {
        method: 'PATCH',
        body: settings,
      });
      set({ user: data.user });
    },
  };
});
