import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { ErrorBanner, SkeletonGrid } from "../components/StateViews";
import { useApp } from "../context/AppContext";
import { api } from "../lib/api";

export function ActivityPage() {
  const { user, setGateBanner } = useApp();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{
    days_14: { date: string; minutes: number; seconds: number }[];
    books_read: number;
    total_minutes: number;
    streak_days: number;
    download_quota: { used: number; limit: number; remaining: number };
  } | null>(null);

  useEffect(() => {
    if (!user) {
      setGateBanner("Masuk terlebih dahulu untuk melihat statistik aktivitas baca.");
      navigate("/profil");
      return;
    }
    setLoading(true);
    api
      .activity()
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat aktivitas."))
      .finally(() => setLoading(false));
  }, [user?.id]);

  const maxMinutes = data ? Math.max(10, ...data.days_14.map((d) => d.minutes)) : 10;

  return (
    <AppShell showBack backTo="/profil">
      <div className="max-w-2xl mx-auto flex flex-col gap-6">
        <h1 className="font-display text-2xl font-bold text-text m-0">Aktivitas baca</h1>
        {error && <ErrorBanner message={error} />}
        {loading && <SkeletonGrid count={2} />}

        {!loading && data && (
          <>
            <section className="bg-surface border border-border rounded-xl p-6 shadow-card flex flex-col gap-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-base font-bold text-text m-0">Menit membaca 14 hari terakhir</h2>
                <span className="text-xs text-muted tabular-nums">{data.total_minutes} menit total</span>
              </div>
              <div className="grid grid-cols-14 items-end gap-1.5 h-32 pt-2" style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}>
                {data.days_14.map((day) => {
                  const pct = day.minutes > 0 ? Math.max(16, Math.round((day.minutes / maxMinutes) * 100)) : 10;
                  return (
                    <div
                      key={day.date}
                      title={`${day.date}: ${day.minutes} menit`}
                      style={{ height: `${pct}%` }}
                      className={`rounded-sm ${day.minutes > 0 ? "bg-accent" : "bg-surface-subtle"}`}
                    />
                  );
                })}
              </div>
            </section>

            <section className="grid grid-cols-3 gap-3">
              {[
                { val: data.books_read, lbl: "Kitab dibaca" },
                { val: data.total_minutes, lbl: "Menit membaca" },
                { val: data.streak_days, lbl: "Hari beruntun" },
              ].map((m) => (
                <div key={m.lbl} className="bg-surface border border-border rounded-xl p-4 shadow-card text-center flex flex-col gap-1">
                  <span className="text-2xl font-bold text-accent tabular-nums">{m.val}</span>
                  <span className="text-xs text-muted">{m.lbl}</span>
                </div>
              ))}
            </section>

            <section className="bg-surface border border-border rounded-xl p-5 shadow-card flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-text m-0">Unduhan PDF kitab</h2>
                <p className="text-xs text-muted m-0 tabular-nums">
                  Tanpa batas · Gratis penuh ({data.download_quota.used} kali diunduh)
                </p>
              </div>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
