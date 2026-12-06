import { useEffect, useState } from "react";
import { ArrowUp, ChevronRight, HelpCircle } from "lucide-react";
import { AppShell } from "../components/AppShell";
import { api, FaqCategory } from "../lib/api";

export function HelpPage() {
  const [categories, setCategories] = useState<FaqCategory[]>([]);
  const [activeQ, setActiveQ] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [input, setInput] = useState("");

  useEffect(() => {
    api.helpFaq().then((res) => setCategories(res.categories)).catch(() => {});
  }, []);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q) return;
    setActiveQ(q);
    setInput("");
    const res = await api.helpAsk(q);
    setAnswer(res.answer);
  };

  return (
    <AppShell showBack backTo="/">
      <div className="max-w-2xl mx-auto flex flex-col gap-6">
        <section className="bg-surface border border-border rounded-xl p-6 shadow-card text-center flex flex-col items-center gap-2">
          <span className="w-12 h-12 rounded-xl bg-accent text-on-accent flex items-center justify-center">
            <HelpCircle className="w-6 h-6" aria-hidden="true" />
          </span>
          <h1 className="font-display text-2xl font-bold text-text m-0">Pusat bantuan</h1>
          <p className="text-sm text-muted m-0">
            Pilih pertanyaan umum di bawah atau ketik pertanyaan tentang cara memakai aplikasi.
          </p>
        </section>

        {activeQ && answer ? (
          <section aria-live="polite" className="flex flex-col gap-3">
            <div className="self-end bg-accent text-on-accent rounded-xl px-4 py-3 text-sm font-semibold max-w-md">
              {activeQ}
            </div>
            <div className="bg-surface border border-border rounded-xl p-5 shadow-card text-sm text-text leading-relaxed">
              {answer}
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveQ(null);
                setAnswer(null);
              }}
              className="self-start h-9 px-4 rounded-pill border border-border-input text-xs font-semibold text-text hover:bg-surface-subtle"
            >
              Lihat semua pertanyaan umum
            </button>
          </section>
        ) : (
          <div className="flex flex-col gap-5">
            {categories.map((cat) => (
              <section key={cat.id} className="flex flex-col gap-2">
                <h2 className="text-sm font-bold text-muted m-0">{cat.title}</h2>
                <div className="flex flex-col gap-2">
                  {cat.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveQ(item.question);
                        setAnswer(item.answer);
                      }}
                      className="bg-surface border border-border rounded-xl px-4 py-3.5 text-left text-sm font-semibold text-text flex items-center justify-between gap-3 hover:border-accent"
                    >
                      <span>{item.question}</span>
                      <ChevronRight className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        <form onSubmit={ask} className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Tanya cara memakai aplikasi…"
            aria-label="Tanya asisten bantuan"
            className="flex-1 h-11 px-4 rounded-pill border border-border-input bg-surface text-sm text-text"
          />
          <button
            type="submit"
            aria-label="Kirim pertanyaan bantuan"
            className="w-11 h-11 rounded-pill bg-accent text-on-accent inline-flex items-center justify-center hover:bg-accent-hover"
          >
            <ArrowUp className="w-5 h-5" aria-hidden="true" />
          </button>
        </form>
      </div>
    </AppShell>
  );
}
