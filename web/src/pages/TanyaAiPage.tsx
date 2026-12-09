import { Fragment, useEffect, useState } from "react";
import { ArrowUp, BookOpen, Crown, History, Plus, X } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { ErrorBanner } from "../components/StateViews";
import { useApp } from "../context/AppContext";
import { AiConversation, AiMessage, api } from "../lib/api";

const SUGGESTED = [
  "Apa saja yang membatalkan wudhu di Fathul Qarib?",
  "Jelaskan hukum fail dalam Alfiyah Ibnu Malik",
  "Apa tafsir ayat Kursi menurut Tafsir al-Jalalain?",
  "Apa syarat shalat menurut Fathul Muin?",
];

function renderInlineMarkdown(text: string): (string | JSX.Element)[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-text">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={idx} className="px-1 py-0.5 rounded bg-surface-subtle text-xs font-mono">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function MarkdownMessage({ content }: { content: string }) {
  const lines = content.split("\n");
  const blocks: JSX.Element[] = [];
  let listItems: { ordered: boolean; text: string }[] = [];

  const flushList = (keyBase: number) => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    const Tag = isOrdered ? "ol" : "ul";
    blocks.push(
      <Tag
        key={`list-${keyBase}`}
        className={`${isOrdered ? "list-decimal" : "list-disc"} pl-5 my-1 flex flex-col gap-1 text-sm leading-relaxed`}
      >
        {listItems.map((item, i) => (
          <li key={i}>{renderInlineMarkdown(item.text)}</li>
        ))}
      </Tag>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      return;
    }
    if (/^---+$/.test(line)) {
      flushList(idx);
      blocks.push(<hr key={`hr-${idx}`} className="border-border my-1" />);
      return;
    }
    const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      flushList(idx);
      const level = hMatch[1].length;
      blocks.push(
        <div
          key={`h-${idx}`}
          className={`${
            level === 1 ? "text-base" : level === 2 ? "text-[15px]" : "text-sm"
          } font-bold text-accent mt-1.5`}
        >
          {renderInlineMarkdown(hMatch[2])}
        </div>
      );
      return;
    }
    const ulMatch = line.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (listItems.length > 0 && listItems[0].ordered) flushList(idx);
      listItems.push({ ordered: false, text: ulMatch[1] });
      return;
    }
    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) flushList(idx);
      listItems.push({ ordered: true, text: olMatch[1] });
      return;
    }
    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="text-sm m-0 leading-relaxed">
        {renderInlineMarkdown(line)}
      </p>
    );
  });
  flushList(lines.length);

  return <div className="flex flex-col gap-2">{blocks}</div>;
}

export function TanyaAiPage() {
  const { user, setGateBanner, updateUserLocal } = useApp();
  const navigate = useNavigate();

  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    if (!user) {
      setGateBanner("Masuk atau buat akun terlebih dahulu untuk memakai Tanya AI.");
      navigate("/profil");
      return;
    }
    api
      .aiConversations()
      .then((res) => setConversations(res.conversations))
      .catch(() => {});
  }, [user?.id]);

  const openConversation = async (id: string) => {
    setActiveConvId(id);
    setHistoryOpen(false);
    const res = await api.aiMessages(id);
    setMessages(res.messages);
  };

  const startNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
    setErr(null);
    setHistoryOpen(false);
  };

  const sendQuestion = async (rawQ: string) => {
    const q = rawQ.trim();
    if (!q || sending) return;
    setErr(null);
    setSending(true);
    try {
      let convId = activeConvId;
      if (!convId) {
        const created = await api.createAiConversation({ title: q.slice(0, 48) });
        convId = created.conversation.id;
        setActiveConvId(convId);
        setConversations((prev) => [created.conversation, ...prev]);
      }
      const res = await api.askAi(convId, q);
      setMessages((prev) => [...prev, res.user_message, res.assistant_message]);
      if (res.user) updateUserLocal(res.user);
      setQuestion("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal memproses Tanya AI.");
    } finally {
      setSending(false);
    }
  };

  if (!user) return null;

  return (
    <AppShell>
      <div className="max-w-2xl mx-auto flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="h-9 px-3.5 rounded-pill bg-surface border border-border text-xs font-semibold text-text inline-flex items-center gap-1.5 hover:bg-surface-subtle"
          >
            <History className="w-4 h-4" aria-hidden="true" />
            <span>Riwayat</span>
          </button>

          <button
            type="button"
            onClick={startNewChat}
            className="h-9 px-3.5 rounded-pill bg-surface border border-border text-xs font-semibold text-text inline-flex items-center gap-1.5 hover:bg-surface-subtle"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Obrolan baru</span>
          </button>
        </div>

        {user && user.tier !== "pro" ? (
          <section className="bg-surface border border-border rounded-xl p-6 sm:p-8 shadow-card flex flex-col items-center text-center gap-4">
            <span className="w-12 h-12 rounded-xl bg-gold-surface text-gold flex items-center justify-center">
              <Crown className="w-6 h-6" aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-1.5 max-w-lg">
              <h1 className="font-display text-2xl font-bold text-text m-0">Tanya AI berujukan kitab</h1>
              <p className="text-sm text-muted m-0">
                Membaca seluruh kitab, pencarian ibarat Arab, daftar isi, Stabilo lima warna, dan unduhan PDF 100% gratis.
                Fitur kecerdasan buatan (Tanya AI 20x/hari, Terjemah AI, Harakat AI, dan Pemetaan Pasal AI) tersedia melalui Paket Pro AI.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/pro"
                className="h-11 px-6 rounded-pill bg-accent text-on-accent text-sm font-bold inline-flex items-center gap-2 no-underline hover:bg-accent-hover transition-colors"
              >
                <Crown className="w-4 h-4" aria-hidden="true" />
                <span>Lihat Paket Pro AI</span>
              </Link>
              <Link
                to="/ibarat"
                className="h-11 px-5 rounded-pill border border-border-input text-text text-sm font-semibold inline-flex items-center no-underline hover:bg-surface-subtle transition-colors"
              >
                Gunakan Cari Ibarat Gratis
              </Link>
            </div>
          </section>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 text-xs text-muted tabular-nums">
              <span>
                {user ? `${Math.max(0, user.ai_daily_limit - user.ai_daily_used)} dari ${user.ai_daily_limit} pertanyaan hari ini` : ""}
              </span>
            </div>

            {messages.length === 0 ? (
              <section className="flex flex-col gap-4">
                <div className="bg-surface border border-border rounded-xl p-6 shadow-card text-center flex flex-col items-center gap-2">
                  <span className="w-12 h-12 rounded-xl bg-accent text-on-accent flex items-center justify-center">
                    <BookOpen className="w-6 h-6" aria-hidden="true" />
                  </span>
                  <h1 className="font-display text-2xl font-bold text-text m-0">Tanya AI berujukan kitab</h1>
                  <p className="text-sm text-muted m-0 max-w-lg">
                    Sebutkan nama kitab di pertanyaan Anda (misalnya Fathul Qarib) agar pencarian difokuskan ke kitab tersebut. Jawaban menyertakan kutipan sumber yang dapat langsung dibuka.
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  {SUGGESTED.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => sendQuestion(s)}
                      className="bg-surface border border-border rounded-xl px-4 py-3 text-left text-sm font-semibold text-text hover:border-accent"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </section>
            ) : null}
          </>
        )}

        {(!user || user.tier === "pro") && messages.length > 0 && (
          <div className="flex flex-col gap-4" aria-live="polite">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-xl p-4 flex flex-col gap-3 ${
                  msg.role === "user"
                    ? "self-end bg-accent text-on-accent max-w-md"
                    : "bg-surface border border-border text-text shadow-card"
                }`}
              >
                {msg.role === "user" ? (
                  <p className="text-sm m-0 whitespace-pre-line leading-relaxed">{msg.content}</p>
                ) : (
                  <MarkdownMessage content={msg.content} />
                )}
                {msg.citations && msg.citations.length > 0 && (
                  <div className="pt-2 border-t border-border flex flex-col gap-2">
                    <span className="text-xs font-bold text-muted">Sumber rujukan kitab:</span>
                    {msg.citations.map((cit, i) => (
                      <Link
                        key={i}
                        to={`/teks/${cit.slug}?sheet=${cit.sheet}`}
                        className="rounded-lg bg-paper-reader border border-border p-3 no-underline text-text hover:border-accent flex flex-col gap-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-bold text-accent">
                          <span>{cit.title_latin}</span>
                          <span className="tabular-nums">Juz {cit.volume} Hlm {cit.page}</span>
                        </div>
                        <p lang="ar" dir="rtl" className="font-arabic-naskh text-sm text-muted m-0 line-clamp-2">
                          {cit.excerpt}
                        </p>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {err && <ErrorBanner message={err} />}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(question);
          }}
          className="flex items-center gap-2 pt-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Tulis pertanyaan Anda…"
            aria-label="Pertanyaan Tanya AI"
            className="flex-1 h-11 px-4 rounded-pill border border-border-input bg-surface text-sm text-text"
          />
          <button
            type="submit"
            disabled={sending}
            aria-label="Kirim pertanyaan"
            className="w-11 h-11 rounded-pill bg-accent text-on-accent inline-flex items-center justify-center hover:bg-accent-hover disabled:opacity-50"
          >
            <ArrowUp className="w-5 h-5" aria-hidden="true" />
          </button>
        </form>
      </div>

      {historyOpen && (
        <div className="fixed inset-0 z-[60] bg-text/30 flex items-center justify-center p-4" onClick={() => setHistoryOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="history-title"
            className="liquid-glass-strong w-full max-w-md max-h-[70dvh] rounded-xl p-5 flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 id="history-title" className="text-lg font-bold text-text m-0">Riwayat obrolan</h2>
              <button type="button" onClick={() => setHistoryOpen(false)} aria-label="Tutup" className="w-9 h-9 rounded-md flex items-center justify-center">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-muted m-0">Obrolan terhapus otomatis setelah 30 hari tidak dipakai.</p>
            <div className="overflow-y-auto flex flex-col gap-2">
              {conversations.length === 0 ? (
                <p className="text-sm text-muted m-0 py-4 text-center">Belum ada obrolan tersimpan.</p>
              ) : (
                conversations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => openConversation(c.id)}
                    className="p-3 rounded-lg bg-surface border border-border text-left text-sm font-semibold text-text hover:border-accent"
                  >
                    {c.title}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
