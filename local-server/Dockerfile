# ── Rust builder ──
FROM rust:1-alpine AS builder
WORKDIR /app

RUN apk add --no-cache musl-dev

COPY Cargo.toml Cargo.lock* ./
COPY src/ ./src/

RUN cargo build --release

# ── Runtime ──
FROM alpine:3.20 AS runner
WORKDIR /app

RUN apk add --no-cache ca-certificates

COPY --from=builder /app/target/release/restopro-local-server /app/server

VOLUME /data
RUN mkdir -p /data/uploads
EXPOSE 3001

CMD ["/app/server", "/data/restopro.db"]

# ── Development (compila al iniciar, permite bind mount del código) ──
FROM rust:1-alpine AS dev
WORKDIR /app

RUN apk add --no-cache musl-dev

VOLUME /data
RUN mkdir -p /data/uploads
EXPOSE 3001

ENV LOCAL_SERVER_PORT=3001
ENV UPLOAD_DIR=/data/uploads

CMD ["sh", "-c", "cargo build --release && ./target/release/restopro-local-server /data/restopro.db"]
