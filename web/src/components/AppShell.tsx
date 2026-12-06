import React from "react";
import {
  ArrowLeft,
  Compass,
  HelpCircle,
  Home,
  LayoutGrid,
  MessageSquare,
  Moon,
  Search,
  Sun,
  User as UserIcon,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { t } from "../lib/i18n";

export function AppShell({
  children,
  showBack = false,
  backTo,
  hideNav = false,
}: {
  children: React.ReactNode;
  showBack?: boolean;
  backTo?: string;
  hideNav?: boolean;
}) {
  const { locale, theme, toggleTheme } = useApp();
  const location = useLocation();
  const navigate = useNavigate();

  const handleBack = () => {
    if (backTo) {
      navigate(backTo);
    } else {
      navigate(-1);
    }
  };

  const navItems = [
    { to: "/", label: t(locale, "navHome"), icon: Home, match: (p: string) => p === "/" },
    {
      to: "/katalog",
      label: t(locale, "navCatalog"),
      icon: Compass,
      match: (p: string) => p.startsWith("/katalog") || p.startsWith("/pengarang") || p.startsWith("/kitab"),
    },
    {
      to: "/tanya",
      label: t(locale, "navAi"),
      icon: MessageSquare,
      center: true,
      match: (p: string) => p.startsWith("/tanya"),
    },
    { to: "/fan", label: t(locale, "navFan"), icon: LayoutGrid, match: (p: string) => p.startsWith("/fan") },
    {
      to: "/profil",
      label: t(locale, "navProfile"),
      icon: UserIcon,
      match: (p: string) => p.startsWith("/profil") || p.startsWith("/koleksi") || p.startsWith("/pro"),
    },
  ];

  return (
    <div className="min-h-dvh bg-bg text-text flex flex-col">
      {!hideNav && (
        <div className="sticky top-0 z-20 pt-3 px-4">
          <header
            role="banner"
            className="liquid-glass max-w-[1200px] mx-auto min-h-[58px] px-4 py-2 rounded-xl flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2 min-w-0">
              {showBack && (
                <button
                  type="button"
                  onClick={handleBack}
                  aria-label="Kembali"
                  className="w-10 h-10 rounded-md flex items-center justify-center text-text hover:bg-surface-subtle transition-colors"
                >
                  <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                </button>
              )}
              <Link
                to="/"
                className="inline-flex items-center gap-2.5 text-text no-underline font-display text-lg font-bold min-h-[44px]"
              >
                <img
                  src="/brand-mark.png"
                  alt="Logo Perpus Islam"
                  className="w-9 h-9 rounded-md object-cover shadow-card shrink-0"
                />
                <span className="truncate">{t(locale, "brand")}</span>
              </Link>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                aria-pressed={theme === "dark"}
                className="liquid-glass-strong h-10 px-3.5 rounded-pill border border-border text-sm font-semibold text-text inline-flex items-center gap-2 hover:bg-surface transition-colors"
              >
                {theme === "dark" ? (
                  <Sun className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Moon className="w-4 h-4" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">
                  {theme === "dark" ? t(locale, "lightMode") : t(locale, "darkMode")}
                </span>
              </button>

              <Link
                to="/katalog"
                aria-label="Cari di katalog"
                className="w-10 h-10 rounded-md flex items-center justify-center text-text hover:bg-surface-subtle transition-colors"
              >
                <Search className="w-5 h-5" aria-hidden="true" />
              </Link>
            </div>
          </header>
        </div>
      )}

      <main className={`flex-1 w-full max-w-[1200px] mx-auto px-4 pt-6 ${hideNav ? "pb-10" : "pb-28"}`}>
        {children}
      </main>

      {!hideNav && (
        <>
          <Link
            to="/bantuan"
            className="hidden md:inline-flex fixed right-6 bottom-6 z-40 liquid-glass-strong h-11 px-4 rounded-pill items-center gap-2 text-sm font-semibold text-text border border-border hover:bg-surface transition-colors no-underline"
          >
            <HelpCircle className="w-4 h-4 text-accent" aria-hidden="true" />
            <span>{t(locale, "help")}</span>
          </Link>

          <div className="fixed inset-x-0 bottom-4 z-40 px-4 pointer-events-none">
            <nav
              aria-label="Navigasi utama"
              className="pointer-events-auto liquid-glass-strong max-w-[480px] mx-auto h-[66px] px-2 rounded-pill grid grid-cols-5 items-center gap-1"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = item.match(location.pathname);
                if (item.center) {
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      aria-current={active ? "page" : undefined}
                      className="h-[52px] rounded-pill bg-accent text-on-accent shadow-glass -translate-y-1.5 flex flex-col items-center justify-center gap-0.5 text-xs font-semibold no-underline hover:bg-accent-hover transition-colors"
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                      <span>{item.label}</span>
                    </Link>
                  );
                }
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-current={active ? "page" : undefined}
                    className={`h-[52px] rounded-pill flex flex-col items-center justify-center gap-0.5 text-xs font-semibold no-underline transition-colors ${
                      active
                        ? "text-accent bg-surface-subtle"
                        : "text-muted hover:text-text hover:bg-surface-subtle"
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </>
      )}
    </div>
  );
}
