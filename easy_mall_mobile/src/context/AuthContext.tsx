import React, { createContext, useContext, useEffect, useState } from "react";
import {
  deleteMyAccountApi,
  fetchMeApi,
  googleLoginApi,
  loginApi,
  logoutApi,
  registerApi,
  resendVerificationApi,
  updateMeApi,
  verifyEmailApi,
} from "../api/auth";
import {
  clearSessionTokens,
  getRefreshToken,
  initApiClient,
  setSessionTokens,
} from "../lib/apiClient";
import {
  registerDeviceForPushNotifications,
  unregisterDevicePushToken,
} from "../lib/pushNotifications";
import { useTheme } from "../theme/ThemeContext";
import type { User } from "../types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (identifier: string, password: string) => Promise<User>;
  loginWithGoogle: (payload: { id_token?: string; access_token?: string }) => Promise<{
    user: User;
    is_new_user?: boolean;
  }>;
  register: (payload: Record<string, unknown>) => Promise<User>;
  verifyEmail: (email: string, code: string) => Promise<{ detail: string }>;
  resendVerification: (email: string) => Promise<{ detail: string }>;
  updateMe: (payload: Partial<User>) => Promise<User>;
  refreshProfile: () => Promise<User | null>;
  logout: () => Promise<void>;
  deleteAccount: (payload: { password?: string; confirmation?: string }) => Promise<{ detail: string }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setTheme } = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { refresh } = await initApiClient();
        if (!refresh) {
          if (active) setLoading(false);
          return;
        }
        const me = await fetchMeApi();
        if (active) {
          setUser(me);
          if (me.theme_preference === "dark" || me.theme_preference === "light") {
            setTheme(me.theme_preference);
          }
        }
      } catch {
        await clearSessionTokens();
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    registerDeviceForPushNotifications().catch(() => {});
  }, [user?.id]);

  async function login(identifier: string, password: string): Promise<User> {
    const data = await loginApi({ identifier, password });
    await setSessionTokens({ access: data.access, refresh: data.refresh });
    setUser(data.user);
    if (data.user?.theme_preference === "dark" || data.user?.theme_preference === "light") {
      setTheme(data.user.theme_preference);
    }
    return data.user;
  }

  async function loginWithGoogle(payload: { id_token?: string; access_token?: string }) {
    const data = await googleLoginApi(payload);
    await setSessionTokens({ access: data.access, refresh: data.refresh });
    setUser(data.user);
    if (data.user?.theme_preference === "dark" || data.user?.theme_preference === "light") {
      setTheme(data.user.theme_preference);
    }
    return { user: data.user, is_new_user: data.is_new_user };
  }

  async function register(payload: Record<string, unknown>): Promise<User> {
    const data = await registerApi(payload);
    return data.user;
  }

  async function verifyEmail(email: string, code: string) {
    return verifyEmailApi({ email, code });
  }

  async function resendVerification(email: string) {
    return resendVerificationApi(email);
  }

  async function updateMe(payload: Partial<User>): Promise<User> {
    const updated = await updateMeApi(payload);
    setUser(updated);
    return updated;
  }

  async function refreshProfile(): Promise<User | null> {
    try {
      const me = await fetchMeApi();
      setUser(me);
      return me;
    } catch {
      return null;
    }
  }

  async function logout() {
    const refresh = getRefreshToken();
    await unregisterDevicePushToken();
    try {
      await logoutApi(refresh);
    } catch {
      // Clear local session regardless
    } finally {
      await clearSessionTokens();
      setUser(null);
    }
  }

  async function deleteAccount(payload: { password?: string; confirmation?: string }) {
    await unregisterDevicePushToken();
    const res = await deleteMyAccountApi({ ...payload, refresh: getRefreshToken() });
    await clearSessionTokens();
    setUser(null);
    return res;
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        login,
        loginWithGoogle,
        register,
        verifyEmail,
        resendVerification,
        updateMe,
        refreshProfile,
        logout,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth() must be used inside <AuthProvider>.");
  return ctx;
}
