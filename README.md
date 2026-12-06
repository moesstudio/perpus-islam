# Perpus Islam

Perpustakaan digital kitab klasik (*turats*) dengan pencarian ibarat Arab instan, pembaca teks Arab & makna berbasis kertas nyaman, penanda Stabilo lima warna, dan asisten kajian berujukan kitab.

## Arsitektur

- **Backend (`backend/`)**: Rust (`Axum 0.8`, `Tokio`, `SQLx 0.8` PostgreSQL + fallback snapshot JSON lokal, serta mesin indeks Arab `Tantivy 0.22` dengan normalisasi harakat dan konjungsi).
- **Frontend (`web/`)**: React 18, TypeScript, Vite, Tailwind CSS, PWA Service Worker (`sw.js`), dan `PDF.js` canvas reader.

## Menjalankan Secara Lokal

1. Salin `.env.example` menjadi `.env.local` dan sesuaikan variabel bila perlu.
2. Jalankan backend:
   ```bash
   cd backend
   cargo run --bin turats-api
   ```
3. Jalankan frontend:
   ```bash
   cd web
   npm install
   npm run dev
   ```

## Pengujian

- Backend: `cd backend && cargo test --workspace`
- Frontend E2E: `cd web && npx playwright test`

## License & Copyright

Copyright (c) 2026 Ujang Mustamar.  
Licensed under the [MIT License](LICENSE).
