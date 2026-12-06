# Stage 1: Build lightweight React SPA
FROM node:22-alpine AS web-builder
WORKDIR /build/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# Stage 2: Compile Rust Axum + Tantivy server binary
FROM rust:1.85-bookworm AS rust-builder
WORKDIR /build/backend
COPY backend/Cargo.toml backend/Cargo.lock ./
COPY backend/crates ./crates
COPY backend/migrations ./migrations
RUN cargo build --release --bin turats-api

# Stage 3: Minimal production runtime
FROM debian:bookworm-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --shell /bin/false appuser

WORKDIR /app
COPY --from=rust-builder /build/backend/target/release/turats-api /usr/local/bin/turats-api
COPY --from=web-builder /build/web/dist /app/web-dist
RUN mkdir -p /app/data && chown -R appuser:appuser /app

USER appuser
ENV HOST=0.0.0.0
ENV PORT=8080
ENV STATIC_DIR=/app/web-dist
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8080/healthz || exit 1

CMD ["/usr/local/bin/turats-api"]
