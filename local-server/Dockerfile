# ── Rust builder ──
FROM rust:1-alpine AS builder
WORKDIR /app

RUN apk add --no-cache musl-dev

COPY Cargo.toml Cargo.lock* ./
COPY src/ ./src/

RUN cargo build --release

# ── Runtime ──
FROM alpine:3.20
WORKDIR /app

RUN apk add --no-cache ca-certificates

COPY --from=builder /app/target/release/restopro-local-server /app/server

VOLUME /data
RUN mkdir -p /data/uploads
EXPOSE 3001

CMD ["/app/server", "/data/restopro.db"]
