import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppProvider, useApp } from "./context/AppContext";
import { ActivityPage } from "./pages/ActivityPage";
import { AuthorDetailPage } from "./pages/AuthorDetailPage";
import { BookDetailPage } from "./pages/BookDetailPage";
import { CatalogPage } from "./pages/CatalogPage";
import { CollectionsPage } from "./pages/CollectionsPage";
import { FanPage } from "./pages/FanPage";
import { HelpPage } from "./pages/HelpPage";
import { HomePage } from "./pages/HomePage";
import { IbaratSearchPage } from "./pages/IbaratSearchPage";
import { LandingPage } from "./pages/LandingPage";
import { LanguagePage } from "./pages/LanguagePage";
import { PdfMaknaReaderPage } from "./pages/PdfMaknaReaderPage";
import { PrivacyPolicyPage } from "./pages/PrivacyPolicyPage";
import { ProUpgradePage } from "./pages/ProUpgradePage";
import { ProfilePage } from "./pages/ProfilePage";
import { ReadingSettingsPage } from "./pages/ReadingSettingsPage";
import { TanyaAiPage } from "./pages/TanyaAiPage";
import { TermsPage } from "./pages/TermsPage";
import { TextReaderPage } from "./pages/TextReaderPage";

const AdminDashboardPage = lazy(() =>
  import("./pages/AdminDashboardPage").then((m) => ({ default: m.AdminDashboardPage }))
);

function AppRoutes() {
  const { booting } = useApp();

  if (booting) {
    return (
      <div className="min-h-dvh bg-bg text-text flex flex-col items-center justify-center gap-4 p-6">
        <img
          src="/brand-mark.png"
          alt="Logo Perpus Islam"
          className="w-16 h-16 rounded-xl object-cover shadow-glass"
        />
        <div className="font-display text-lg font-bold tracking-wide">Perpus Islam</div>
        <div className="w-40 h-1.5 rounded-pill bg-surface-subtle overflow-hidden">
          <div className="w-2/3 h-full bg-accent animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/landing" element={<LandingPage />} />
      <Route path="/katalog" element={<CatalogPage />} />
      <Route path="/fan" element={<FanPage />} />
      <Route path="/pengarang/:slug" element={<AuthorDetailPage />} />
      <Route path="/kitab/:slug" element={<BookDetailPage />} />
      <Route path="/teks/:slug" element={<TextReaderPage />} />
      <Route path="/baca/:slug" element={<PdfMaknaReaderPage />} />
      <Route path="/ibarat" element={<IbaratSearchPage />} />
      <Route path="/tanya" element={<TanyaAiPage />} />
      <Route path="/koleksi" element={<CollectionsPage />} />
      <Route path="/bantuan" element={<HelpPage />} />
      <Route path="/profil" element={<ProfilePage />} />
      <Route path="/profil/bahasa" element={<LanguagePage />} />
      <Route path="/profil/aktivitas" element={<ActivityPage />} />
      <Route path="/profil/tampilan" element={<ReadingSettingsPage />} />
      <Route path="/pro" element={<ProUpgradePage />} />
      <Route path="/privasi" element={<PrivacyPolicyPage />} />
      <Route path="/ketentuan" element={<TermsPage />} />
      <Route
        path="/admin"
        element={
          <Suspense fallback={<div className="p-8 text-center text-sm text-muted">Memuat Dashboard Super Admin...</div>}>
            <AdminDashboardPage />
          </Suspense>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProvider>
  );
}
