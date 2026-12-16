#!/usr/bin/env bash
# Local-only stand-in for `supabase start`, for machines that cannot pull the
# Supabase Postgres image. Uses the system Postgres 16, the Supabase Auth image
# and a PostgREST binary. Prefer `npx supabase start` wherever it works.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
STACK="$ROOT/.local-stack"
HERE="$ROOT/scripts/local-stack"
JWT_SECRET="super-secret-jwt-token-with-at-least-32-characters-long"
mkdir -p "$STACK"

# Works as root (containers) and as a normal user with sudo (CI runners, laptops).
SUDO=""; [ "$(id -u)" = 0 ] || SUDO="sudo"
PGV="$(ls /etc/postgresql 2>/dev/null | sort -n | tail -1)"
$SUDO pg_ctlcluster "${PGV:-16}" main start 2>/dev/null || true
until pg_isready -q -h 127.0.0.1; do sleep 0.5; done
PSQL="psql -v ON_ERROR_STOP=1 -q -h 127.0.0.1 -U postgres -d postgres"
export PGPASSWORD=postgres
if [ -n "$SUDO" ]; then
  sudo -u postgres psql -q -c "alter role postgres password 'postgres'"
else
  su postgres -c "psql -q -c \"alter role postgres password 'postgres'\""
fi

# PostgREST is a single file; fetch it once.
if [ ! -x "$STACK/postgrest" ]; then
  curl -fsSL -o "$STACK/pgrst.tar.xz" https://github.com/PostgREST/postgrest/releases/download/v13.0.4/postgrest-v13.0.4-linux-static-x86-64.tar.xz
  tar -xJf "$STACK/pgrst.tar.xz" -C "$STACK"
fi

if [ "${1:-}" = "--reset" ] || ! $PSQL -tAc "select 1 from pg_roles where rolname='authenticator'" | grep -q 1; then
  docker rm -f ascend-auth >/dev/null 2>&1 || true
  pkill -f "$STACK/postgrest" 2>/dev/null || true
  $PSQL -c "drop schema if exists auth cascade; drop schema if exists storage cascade; drop schema if exists extensions cascade; drop schema public cascade; create schema public;"
  $PSQL -c "drop owned by supabase_auth_admin cascade" 2>/dev/null || true
  for r in authenticator anon authenticated service_role supabase_auth_admin; do
    $PSQL -c "drop owned by $r cascade" 2>/dev/null || true
    $PSQL -c "drop role if exists $r"
  done
  $PSQL -f "$HERE/bootstrap.sql"
  FRESH=1
fi

docker rm -f ascend-auth >/dev/null 2>&1 || true
docker run -d --name ascend-auth --network host \
  -e GOTRUE_API_HOST=127.0.0.1 -e GOTRUE_API_PORT=9999 -e API_EXTERNAL_URL=http://127.0.0.1:54321/auth/v1 \
  -e GOTRUE_DB_DRIVER=postgres \
  -e GOTRUE_DB_DATABASE_URL="postgres://supabase_auth_admin:postgres@127.0.0.1:5432/postgres" \
  -e GOTRUE_SITE_URL=http://127.0.0.1:3000 -e GOTRUE_URI_ALLOW_LIST="http://127.0.0.1:3000/**,http://localhost:3000/**" \
  -e GOTRUE_JWT_SECRET="$JWT_SECRET" -e GOTRUE_JWT_EXP=3600 -e GOTRUE_JWT_AUD=authenticated \
  -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_JWT_ADMIN_ROLES=service_role \
  -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true -e GOTRUE_DISABLE_SIGNUP=false \
  supabase/gotrue:v2.199.0 >/dev/null
until curl -sf http://127.0.0.1:9999/health >/dev/null; do sleep 1; done

if [ "${FRESH:-}" = 1 ]; then
  for f in "$ROOT"/supabase/migrations/*.sql; do echo "applying $(basename "$f")"; $PSQL -f "$f" 2>&1 | grep -v NOTICE || true; done
  $PSQL -f "$ROOT/supabase/seed.sql"
fi

pkill -f "$STACK/postgrest" 2>/dev/null || true
# Wait for the old one to let go of its port before starting the new one.
while pgrep -f "$STACK/postgrest" >/dev/null; do sleep 0.2; done
PGRST_DB_URI="postgres://authenticator:postgres@127.0.0.1:5432/postgres" PGRST_DB_SCHEMAS=public \
PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET="$JWT_SECRET" PGRST_SERVER_PORT=3001 PGRST_SERVER_HOST=127.0.0.1 \
  nohup "$STACK/postgrest" >"$STACK/postgrest.log" 2>&1 &
pkill -f "$HERE/gateway.mjs" 2>/dev/null || true
while pgrep -f "$HERE/gateway.mjs" >/dev/null; do sleep 0.2; done
nohup node "$HERE/gateway.mjs" >"$STACK/gateway.log" 2>&1 &
sleep 2
echo "local stack up: http://127.0.0.1:54321"
