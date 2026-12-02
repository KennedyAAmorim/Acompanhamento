#!/usr/bin/env bash
# Sobe um Postgres local descartável para testes de banco (RLS, triggers).
# Uso: scripts/db-local.sh start|stop
set -euo pipefail
RUN=""; if [ "$(id -u)" = 0 ]; then RUN="runuser -u postgres --"; fi
PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
DIR=${PGDATA_TEST:-/tmp/acomp-pgdata}
PORT=${PGPORT_TEST:-54329}
case "${1:-start}" in
  start)
    if [ ! -d "$DIR" ]; then mkdir -p "$DIR"; [ -n "$RUN" ] && chown postgres "$DIR"; $RUN "$PGBIN/initdb" -D "$DIR" -U postgres --auth=trust >/dev/null; fi
    $RUN "$PGBIN/pg_ctl" -D "$DIR" -o "-p $PORT -k /tmp" -l "$DIR/log" status >/dev/null 2>&1 || \
      $RUN "$PGBIN/pg_ctl" -D "$DIR" -o "-p $PORT -k /tmp" -l "$DIR/log" -w start >/dev/null
    echo "postgres://postgres@localhost:$PORT/postgres" ;;
  stop) $RUN "$PGBIN/pg_ctl" -D "$DIR" stop >/dev/null ;;
esac
