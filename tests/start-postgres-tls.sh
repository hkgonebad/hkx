#!/bin/sh
set -eu

: "${DATABASE_SERVER_CERT:?DATABASE_SERVER_CERT is required}"
: "${DATABASE_SERVER_KEY:?DATABASE_SERVER_KEY is required}"

umask 077
cert_dir=/tmp/portfolio-tls
mkdir -p "$cert_dir"
chmod 700 "$cert_dir"
chown postgres:postgres "$cert_dir"
printf '%s\n' "$DATABASE_SERVER_CERT" > "$cert_dir/server.crt"
printf '%s\n' "$DATABASE_SERVER_KEY" > "$cert_dir/server.key"
chown postgres:postgres "$cert_dir/server.crt" "$cert_dir/server.key"
chmod 600 "$cert_dir/server.crt" "$cert_dir/server.key"
unset DATABASE_SERVER_CERT DATABASE_SERVER_KEY PGPORT

exec docker-entrypoint.sh postgres --port=5432 \
  -c ssl=on \
  -c ssl_cert_file="$cert_dir/server.crt" \
  -c ssl_key_file="$cert_dir/server.key"