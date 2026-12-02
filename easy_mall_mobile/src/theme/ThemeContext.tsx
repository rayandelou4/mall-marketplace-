import React, { createContext, useContext, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemeMode = "light" | "dark";

export interface ThemeTokens {
  mode: ThemeMode;
  pageBg: string;
  cardBg: string;
  cardAltBg: string;
  headerBg: string;
  inputBg: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  danger: string;
  dangerBg: string;
  tabBarBg: string;
  overlayBg: string;
}

const LIGHT_THEME: ThemeTokens = {
  mode: "light",
  pageBg: "#F8FAFC",
  cardBg: "#FFFFFF",
  cardAltBg: "#F1F5F9",
  headerBg: "#FFFFFF",
  inputBg: "#FFFFFF",
  border: "#E2E8F0",
  borderStrong: "#CBD5E1",
  textPrimary: "#0F172A",
  textSecondary: "#475569",
  textMuted: "#64748B",
  accent: "#4F46E5",
  accentSoft: "#EEF2FF",
  accentText: "#FFFFFF",
  success: "#059669",
  successBg: "#ECFDF5",
  warning: "#D97706",
  warningBg: "#FFFBEB",
  danger: "#E11D48",
  dangerBg: "#FFF1F2",
  tabBarBg: "#FFFFFF",
  overlayBg: "rgba(15, 23, 42, 0.55)",
};

const DARK_THEME: ThemeTokens = {
  mode: "dark",
  pageBg: "#0B1120",
  cardBg: "#111827",
  cardAltBg: "#1E293B",
  headerBg: "#0F172A",
  inputBg: "#1E293B",
  border: "#1E293B",
  borderStrong: "#334155",
  textPrimary: "#F8FAFC",
  textSecondary: "#CBD5E1",
  textMuted: "#94A3B8",
  accent: "#6366F1",
  accentSoft: "rgba(99, 102, 241, 0.16)",
  accentText: "#FFFFFF",
  success: "#34D399",
  successBg: "rgba(16, 185, 129, 0.16)",
  warning: "#FBBF24",
  warningBg: "rgba(245, 158, 11, 0.16)",
  danger: "#FB7185",
  dangerBg: "rgba(244, 63, 94, 0.16)",
  tabBarBg: "#0F172A",
  overlayBg: "rgba(2, 6, 23, 0.72)",
};

const STORAGE_KEY = "mall_theme_mode";

interface ThemeContextValue {
  theme: ThemeMode;
  t: ThemeTokens;
  toggleTheme: () => void;
  setTheme: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("light");

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (saved === "light" || saved === "dark") {
          setThemeState(saved);
        }
      })
      .catch(() => {});
  }, []);

  function setTheme(mode: ThemeMode) {
    setThemeState(mode);
    AsyncStorage.setItem(STORAGE_KEY, mode).catch(() => {});
  }

  function toggleTheme() {
    setTheme(theme === "dark" ? "light" : "dark");
  }

  const t = theme === "dark" ? DARK_THEME : LIGHT_THEME;

  return (
    <ThemeContext.Provider value={{ theme, t, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme() must be used inside <ThemeProvider>.");
  return ctx;
}
