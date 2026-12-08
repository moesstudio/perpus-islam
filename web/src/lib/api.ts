export interface PublicUser {
  id: string;
  name: string;
  email: string;
  locale: "id" | "ar" | "en";
  role: "user" | "super_admin";
  tier: "free" | "pro";
  ai_daily_used: number;
  ai_daily_limit: number;
  ai_balance_credits: number;
  translate_quota_used: number;
  translate_quota_limit: number;
  download_quota_used: number;
  download_quota_limit: number;
}

export interface UserReadingPreference {
  user_id: string;
  pdf_night_mode: boolean;
  catalog_columns: 2 | 3;
  arabic_font_family: "uthmanic" | "naskh" | "amiri" | "scheherazade";
  arabic_font_scale_pct: number;
  prefer_harakat: boolean;
}

export interface Fan {
  id: string;
  slug: string;
  name: string;
  sort_order: number;
  color_token: string;
  book_count: number;
}

export interface Author {
  id: string;
  slug: string;
  name_latin: string;
  name_arabic: string;
  bio: string;
  book_count: number;
  fan_count: number;
}

export interface Book {
  id: string;
  slug: string;
  title_latin: string;
  title_arabic: string;
  author_id: string;
  author_slug: string;
  author_name: string;
  fan_id: string;
  fan_slug: string;
  fan_name: string;
  mazhab: string;
  format_type: "teks" | "makna" | "terjemah";
  has_digital_text: boolean;
  has_makna: boolean;
  access_tier: "free" | "pro";
  total_volumes: number;
  total_pages: number;
  total_digital_sheets: number;
  edition_info: string;
  relation_note: string;
  source_info: string;
  license_note: string;
  file_size_bytes: number;
  cover_palette: string;
  read_count: number;
  is_featured: boolean;
}

export interface BookPage {
  id: string;
  book_id: string;
  volume_number: number;
  page_number: number;
  sheet_number: number;
  chapter_title: string;
  content_arabic_raw: string;
  has_harakat: boolean;
  content_with_harakat_cached: string;
  translation_id_cached: string;
  db_has_harakat?: boolean;
  db_has_translation?: boolean;
}

export type StabiloColor = "yellow" | "green" | "pink" | "blue" | "orange";

export interface BookHighlight {
  id: string;
  user_id: string;
  book_id: string;
  reader_mode: "text" | "pdf_makna";
  page_or_sheet_number: number;
  color: StabiloColor;
  selection_payload: Record<string, unknown>;
  created_at: string;
}

export interface AiCitation {
  book_id: string;
  slug: string;
  title_latin: string;
  title_arabic: string;
  volume: number;
  page: number;
  sheet: number;
  excerpt: string;
}

export interface AiConversation {
  id: string;
  scope_type: string;
  scope_book_id?: string | null;
  title: string;
  last_active_at: string;
  expires_at: string;
}

export interface AiMessage {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  citations: AiCitation[];
  created_at: string;
}

export interface FaqCategory {
  id: string;
  title: string;
  items: { id: string; question: string; answer: string }[];
}

const TOKEN_KEY = "turats_auth_token";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const token = getStoredToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
  });

  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new ApiError(res.status, data.error || "Terjadi kendala pada server.");
  }
  return data as T;
}

export const api = {
  home: () =>
    request<{
      stats: { total_books: number; total_authors: number; total_fans: number; total_pages: number };
      continue_reading: { book: Book; last_volume: number; last_page: number; last_sheet: number } | null;
      recent_reads?: { book: Book; last_volume: number; last_page: number; last_sheet: number; updated_at?: string }[];
      free_books: Book[];
      most_read: Book[];
      syafii_books: Book[];
      popular_fans: Fan[];
      featured_authors: Author[];
    }>("/api/v1/home"),

  books: (params: { q?: string; fan?: string; mazhab?: string; digital_only?: boolean; page?: number; per_page?: number }) => {
    const sp = new URLSearchParams();
    if (params.q) sp.set("q", params.q);
    if (params.fan && params.fan !== "all") sp.set("fan", params.fan);
    if (params.mazhab && params.mazhab !== "all") sp.set("mazhab", params.mazhab);
    if (params.digital_only) sp.set("digital_only", "true");
    if (params.page) sp.set("page", String(params.page));
    if (params.per_page) sp.set("per_page", String(params.per_page));
    return request<{ items: Book[]; total: number; page: number; per_page: number; total_pages: number }>(`/api/v1/books?${sp.toString()}`);
  },

  bookDetail: (slug: string) =>
    request<{
      book: Book;
      author: Author;
      fan: Fan;
      is_bookmarked: boolean;
      last_read?: { last_volume: number; last_page: number; last_sheet: number } | null;
      recommendations: Book[];
    }>(`/api/v1/books/${encodeURIComponent(slug)}`),

  createBookRequest: (payload: { requested_title: string; requested_author?: string; notes?: string }) =>
    request<{ id: string; status: string }>("/api/v1/book-requests", { method: "POST", body: JSON.stringify(payload) }),

  authors: (params: { q?: string; sort?: string }) => {
    const sp = new URLSearchParams();
    if (params.q) sp.set("q", params.q);
    if (params.sort) sp.set("sort", params.sort);
    return request<{ total: number; items: { author: Author; fan_names: string[]; preview_books: Book[] }[] }>(`/api/v1/authors?${sp.toString()}`);
  },

  authorDetail: (slug: string) =>
    request<{ author: Author; books: Book[] }>(`/api/v1/authors/${encodeURIComponent(slug)}`),

  fans: (params: { q?: string; sort?: string }) => {
    const sp = new URLSearchParams();
    if (params.q) sp.set("q", params.q);
    if (params.sort) sp.set("sort", params.sort);
    return request<{ total_books: number; items: { fan: Fan; preview_books: Book[] }[] }>(`/api/v1/fans?${sp.toString()}`);
  },

  searchIbarat: (q: string) =>
    request<{
      query: string;
      total_matches: number;
      pro_locked_count: number;
      results: {
        rank: number;
        book_id: string;
        slug: string;
        title_latin: string;
        title_arabic: string;
        access_tier: "free" | "pro";
        volume: number;
        page: number;
        sheet: number;
        locked: boolean;
        excerpt: string | null;
      }[];
    }>(`/api/v1/search/ibarat?q=${encodeURIComponent(q)}`),

  aiConversations: () => request<{ conversations: AiConversation[] }>("/api/v1/ai/conversations"),
  createAiConversation: (payload: { title?: string; scope_book_id?: string }) =>
    request<{ conversation: AiConversation }>("/api/v1/ai/conversations", { method: "POST", body: JSON.stringify(payload) }),
  aiMessages: (id: string) =>
    request<{ conversation: AiConversation; messages: AiMessage[] }>(`/api/v1/ai/conversations/${id}/messages`),
  askAi: (convId: string, question: string) =>
    request<{ user_message: AiMessage; assistant_message: AiMessage; user: PublicUser }>(
      `/api/v1/ai/conversations/${convId}/messages`,
      { method: "POST", body: JSON.stringify({ question }) }
    ),

  bookSheets: (slug: string, sheet?: number) =>
    request<{
      book: Book;
      total_sheets: number;
      current_sheet: number;
      saved_sheet?: number;
      is_bookmarked?: boolean;
      sheets: BookPage[];
      volumes?: { volume: number; label: string; start_sheet: number; end_sheet: number; chapter_count: number }[];
      chapters?: { title: string; volume?: number; sheet: number; end_sheet?: number; page: number }[];
    }>(
      `/api/v1/books/${encodeURIComponent(slug)}/sheets${sheet ? `?sheet=${sheet}` : ""}`
    ),
  translateSheet: (slug: string, sheet: number) =>
    request<{ sheet: number; translation_id: string; quota_remaining: number }>(
      `/api/v1/books/${encodeURIComponent(slug)}/sheets/${sheet}/translate`,
      { method: "POST" }
    ),
  harakatSheet: (slug: string, sheet: number) =>
    request<{ sheet: number; content_with_harakat: string; source?: string; note?: string; quota_remaining: number }>(
      `/api/v1/books/${encodeURIComponent(slug)}/sheets/${sheet}/harakat`,
      { method: "POST" }
    ),
  mapChapters: (slug: string) =>
    request<{
      volumes?: { volume: number; label: string; start_sheet: number; end_sheet: number; chapter_count: number }[];
      chapters: { title: string; volume?: number; sheet: number; end_sheet?: number; page: number }[];
    }>(
      `/api/v1/books/${encodeURIComponent(slug)}/chapters/map`,
      { method: "POST" }
    ),
  pdfInfo: (slug: string, download = false) =>
    request<{
      book: Book;
      total_pages: number;
      pages: BookPage[];
      file_size_bytes: number;
      pdf_url: string;
      pdf_source: "r2" | "local_generated";
    }>(`/api/v1/books/${encodeURIComponent(slug)}/pdf-url${download ? "?download=true" : ""}`),

  highlights: (slug: string, mode: "text" | "pdf_makna") =>
    request<{ highlights: BookHighlight[] }>(`/api/v1/books/${encodeURIComponent(slug)}/highlights?mode=${mode}`),
  createHighlight: (
    slug: string,
    payload: { reader_mode: "text" | "pdf_makna"; page_or_sheet_number: number; color: StabiloColor; selection_payload: Record<string, unknown> }
  ) =>
    request<{ highlight: BookHighlight }>(`/api/v1/books/${encodeURIComponent(slug)}/highlights`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteHighlight: (id: string) =>
    request<{ deleted: boolean }>(`/api/v1/highlights/${id}`, { method: "DELETE" }),

  collections: () =>
    request<{ items: { collection: { id: string; last_volume: number; last_page: number }; book: Book }[] }>("/api/v1/collections"),
  saveCollection: (bookId: string, position?: { last_volume?: number; last_page?: number; last_sheet?: number }) =>
    request<{ saved: boolean; last_volume?: number; last_page?: number; last_sheet?: number }>(
      `/api/v1/collections/${encodeURIComponent(bookId)}`,
      { method: "POST", body: JSON.stringify(position ?? {}) }
    ),
  removeCollection: (bookId: string) =>
    request<{ saved: boolean }>(`/api/v1/collections/${encodeURIComponent(bookId)}`, { method: "DELETE" }),

  heartbeat: (payload: { book_id: string; delta_seconds: number; volume: number; page: number; sheet: number }) =>
    request<{ today_seconds: number; activity_date: string }>("/api/v1/reading-activity/heartbeat", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  register: (payload: { name: string; email: string; password: string; promoter_code?: string }) =>
    request<{ token: string; user: PublicUser }>("/api/v1/auth/register", { method: "POST", body: JSON.stringify(payload) }),
  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: PublicUser }>("/api/v1/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  logout: () => request<{ ok: boolean }>("/api/v1/auth/logout", { method: "POST" }),
  logoutAll: () => request<{ ok: boolean }>("/api/v1/auth/logout-all", { method: "POST" }),
  forgotPassword: (email: string) =>
    request<{ ok: boolean; message: string }>("/api/v1/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) }),
  resetPassword: (token: string, new_password: string) =>
    request<{ ok: boolean }>("/api/v1/auth/reset-password", { method: "POST", body: JSON.stringify({ token, new_password }) }),

  me: () => request<{ user: PublicUser }>("/api/v1/me"),
  deleteAccount: () => request<{ deleted: boolean }>("/api/v1/me", { method: "DELETE" }),
  patchMe: (payload: { name?: string; locale?: "id" | "ar" | "en"; new_password?: string }) =>
    request<{ user: PublicUser }>("/api/v1/me", { method: "PATCH", body: JSON.stringify(payload) }),
  preferences: () => request<{ preferences: UserReadingPreference }>("/api/v1/me/preferences"),
  updatePreferences: (payload: Partial<UserReadingPreference> & { reset?: boolean }) =>
    request<{ preferences: UserReadingPreference }>("/api/v1/me/preferences", { method: "PUT", body: JSON.stringify(payload) }),
  activity: () =>
    request<{
      days_14: { date: string; minutes: number; seconds: number }[];
      books_read: number;
      total_minutes: number;
      streak_days: number;
      download_quota: { used: number; limit: number; remaining: number };
    }>("/api/v1/me/activity"),
  clearHistory: () => request<{ cleared: boolean }>("/api/v1/me/reading-history", { method: "DELETE" }),

  checkoutPro: (payload: {
    customer_name: string;
    customer_email: string;
    phone_country: string;
    phone: string;
    payment_method: "qris" | "va";
    plan?: "monthly" | "annual";
    idempotency_key: string;
  }) => request<{ order: { id: string; status: string }; user: PublicUser; note: string }>("/api/v1/payments/checkout", { method: "POST", body: JSON.stringify(payload) }),

  helpFaq: () => request<{ categories: FaqCategory[] }>("/api/v1/help/faq"),
  helpAsk: (question: string) =>
    request<{ answer: string }>("/api/v1/help/ask", { method: "POST", body: JSON.stringify({ question }) }),

  adminOverview: () =>
    request<{
      totals: {
        users_total: number;
        users_pro: number;
        users_super_admin: number;
        books_total: number;
        authors_total: number;
        fans_total: number;
        pages_total: number;
        ai_conversations_total: number;
        ai_messages_total: number;
        highlights_total: number;
        orders_total: number;
        orders_paid: number;
        book_requests_total: number;
      };
      system: {
        database: string;
        llm_configured: boolean;
        llm_provider: string;
        google_oauth_configured: boolean;
        payment_provider: string;
        resend_configured: boolean;
        r2_configured: boolean;
      };
      recent_orders: AdminOrder[];
      recent_book_requests: AdminBookRequest[];
      dead_letters: { job_name: string; error_message: string; failed_at: string }[];
    }>("/api/v1/admin/overview"),

  adminListUsers: (q?: string) =>
    request<{ total: number; items: AdminUserRow[] }>(
      `/api/v1/admin/users${q ? `?q=${encodeURIComponent(q)}` : ""}`
    ),
  adminUpdateUser: (
    id: string,
    payload: { tier?: "free" | "pro"; role?: "user" | "super_admin"; name?: string; reset_quotas?: boolean }
  ) =>
    request<{ user: PublicUser }>(`/api/v1/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  adminRevokeSessions: (id: string) =>
    request<{ revoked_sessions: number }>(`/api/v1/admin/users/${id}/revoke-sessions`, { method: "POST" }),
  adminDeleteUser: (id: string) =>
    request<{ deleted: boolean }>(`/api/v1/admin/users/${id}`, { method: "DELETE" }),

  adminListBooks: () =>
    request<{ books: Book[]; authors: Author[]; fans: Fan[] }>("/api/v1/admin/books"),
  adminCreateBook: (payload: AdminCreateBookPayload) =>
    request<{ book: Book }>("/api/v1/admin/books", { method: "POST", body: JSON.stringify(payload) }),
  adminUpdateBook: (
    id: string,
    payload: { title_latin?: string; title_arabic?: string; mazhab?: string; edition_info?: string; is_featured?: boolean }
  ) =>
    request<{ book: Book }>(`/api/v1/admin/books/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  adminDeleteBook: (id: string) =>
    request<{ deleted: boolean }>(`/api/v1/admin/books/${encodeURIComponent(id)}`, { method: "DELETE" }),
  adminListBookPages: (id: string) =>
    request<{ book: Book; pages: BookPage[] }>(`/api/v1/admin/books/${encodeURIComponent(id)}/pages`),
  adminCreateBookPage: (bookId: string, payload: AdminCreatePagePayload) =>
    request<{ page: BookPage }>(`/api/v1/admin/books/${encodeURIComponent(bookId)}/pages`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  adminDeleteBookPage: (bookId: string, pageId: string) =>
    request<{ deleted: boolean }>(
      `/api/v1/admin/books/${encodeURIComponent(bookId)}/pages/${encodeURIComponent(pageId)}`,
      { method: "DELETE" }
    ),
  adminImportBooksJson: (books: AdminCreateBookPayload[]) =>
    request<{ imported_count: number; slugs: string[] }>("/api/v1/admin/books/import-json", {
      method: "POST",
      body: JSON.stringify({ books }),
    }),

  adminListOrders: () => request<{ orders: AdminOrder[] }>("/api/v1/admin/orders"),
  adminMarkOrderPaid: (id: string) =>
    request<{ order: AdminOrder }>(`/api/v1/admin/orders/${id}/mark-paid`, { method: "POST" }),

  adminListBookRequests: () => request<{ items: AdminBookRequest[] }>("/api/v1/admin/book-requests"),
  adminUpdateBookRequest: (id: string, status: "pending" | "approved" | "completed" | "rejected") =>
    request<{ item: AdminBookRequest }>(`/api/v1/admin/book-requests/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  adminGetSettings: () => request<AdminSystemSettings>("/api/v1/admin/settings"),
  adminUpdateSettings: (payload: Partial<{
    llm_provider: "gemini" | "openai";
    gemini_model: string;
    openai_model: string;
    openai_base_url: string;
    gemini_api_key: string;
    openai_api_key: string;
    payment_provider: "sandbox" | "midtrans" | "xendit";
    announcement_banner: string;
  }>) =>
    request<AdminSystemSettings>("/api/v1/admin/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
};

export interface AdminUserRow extends PublicUser {
  pro_activated_at: string | null;
  created_at: string;
  active_sessions: number;
  google_connected: boolean;
}

export interface AdminOrder {
  id: string;
  user_id: string;
  order_type: string;
  amount_minor: number;
  currency: string;
  customer_name: string;
  customer_email: string;
  payment_method: string;
  status: string;
  paid_at: string | null;
  created_at: string;
}

export interface AdminBookRequest {
  id: string;
  user_id: string | null;
  requested_title: string;
  requested_author: string | null;
  notes: string | null;
  status: string;
  created_at: string;
}

export interface AdminCreatePagePayload {
  sheet_number?: number;
  volume_number?: number;
  page_number?: number;
  chapter_title: string;
  content_arabic_raw: string;
  content_with_harakat_cached?: string;
  translation_id_cached?: string;
}

export interface AdminCreateBookPayload {
  title_latin: string;
  title_arabic: string;
  author_name: string;
  author_name_arabic?: string;
  fan_name: string;
  mazhab?: string;
  edition_info?: string;
  initial_pages?: AdminCreatePagePayload[];
}

export interface AdminSystemSettings {
  llm_provider: "gemini" | "openai";
  gemini_model: string;
  openai_model: string;
  openai_base_url: string;
  gemini_api_key_configured: boolean;
  gemini_api_key_masked: string | null;
  openai_api_key_configured: boolean;
  openai_api_key_masked: string | null;
  payment_provider: "sandbox" | "midtrans" | "xendit";
  google_oauth_configured: boolean;
  resend_configured: boolean;
  announcement_banner: string;
}
