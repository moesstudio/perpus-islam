import React, { createContext, useContext, useEffect, useState } from "react";
import { api, getStoredToken, PublicUser, setStoredToken, UserReadingPreference } from "../lib/api";
import { UiLocale } from "../lib/i18n";

interface AppContextValue {
  user: PublicUser | null;
  preferences: UserReadingPreference;
  locale: UiLocale;
  theme: "light" | "dark";
  booting: boolean;
  gateBanner: string | null;
  setGateBanner: (msg: string | null) => void;
  setLocale: (locale: UiLocale) => Promise<void>;
  toggleTheme: () => void;
  refreshUser: () => Promise<void>;
  updateUserLocal: (user: PublicUser | null) => void;
  updatePreferences: (patch: Partial<UserReadingPreference> & { reset?: boolean }) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const DEFAULT_PREF: UserReadingPreference = {
  user_id: "",
  pdf_night_mode: false,
  catalog_columns: 2,
  arabic_font_family: "uthmanic",
  arabic_font_scale_pct: 100,
  prefer_harakat: true,
};

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [preferences, setPreferences] = useState<UserReadingPreference>(DEFAULT_PREF);
  const [locale, setLocaleState] = useState<UiLocale>(() => {
    const saved = localStorage.getItem("turats_locale");
    return saved === "ar" || saved === "en" ? saved : "id";
  });
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    localStorage.getItem("turats_theme") === "dark" ? "dark" : "light"
  );
  const [booting, setBooting] = useState(true);
  const [gateBanner, setGateBanner] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("turats_theme", theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
    localStorage.setItem("turats_locale", locale);
  }, [locale]);

  const refreshUser = async () => {
    if (!getStoredToken()) {
      setUser(null);
      return;
    }
    try {
      const [{ user: me }, { preferences: prefs }] = await Promise.all([
        api.me(),
        api.preferences(),
      ]);
      setUser(me);
      setPreferences(prefs);
      setLocaleState(me.locale);
    } catch {
      setStoredToken(null);
      setUser(null);
    }
  };

  useEffect(() => {
    const start = Date.now();
    refreshUser().finally(() => {
      const elapsed = Date.now() - start;
      const delay = Math.max(0, 350 - elapsed);
      setTimeout(() => setBooting(false), delay);
    });
  }, []);

  const toggleTheme = () => setTheme((prev) => (prev === "dark" ? "light" : "dark"));

  const setLocale = async (next: UiLocale) => {
    setLocaleState(next);
    if (user) {
      const res = await api.patchMe({ locale: next });
      setUser(res.user);
    }
  };

  const updatePreferences = async (patch: Partial<UserReadingPreference> & { reset?: boolean }) => {
    if (user) {
      const res = await api.updatePreferences(patch);
      setPreferences(res.preferences);
    } else if (patch.reset) {
      setPreferences(DEFAULT_PREF);
    } else {
      setPreferences((prev) => ({ ...prev, ...patch }));
    }
  };

  const logout = async () => {
    try {
      await api.logout();
    } finally {
      setStoredToken(null);
      setUser(null);
      setPreferences(DEFAULT_PREF);
    }
  };

  const logoutAll = async () => {
    try {
      await api.logoutAll();
    } finally {
      setStoredToken(null);
      setUser(null);
      setPreferences(DEFAULT_PREF);
    }
  };

  const deleteAccount = async () => {
    await api.deleteAccount();
    setStoredToken(null);
    setUser(null);
    setPreferences(DEFAULT_PREF);
  };

  return (
    <AppContext.Provider
      value={{
        user,
        preferences,
        locale,
        theme,
        booting,
        gateBanner,
        setGateBanner,
        setLocale,
        toggleTheme,
        refreshUser,
        updateUserLocal: setUser,
        updatePreferences,
        logout,
        logoutAll,
        deleteAccount,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used inside AppProvider");
  }
  return ctx;
}
