#!/bin/sh
# Compartir on a host without a disk of its own: everything is fetched from Supabase Storage at the start and copied back all the time.
#   db/        the database, copied by Litestream within seconds of every change
#   files/     uploads, keys, add-ons and set-up values (everything in /pb_data except the database)
#   lock/      which server owns the data - two at the same time (during a deploy) would damage the copy
# It never starts with an empty database if there should be one: rather no server than lost data.
set -eu
for V in SUPABASE_S3_ENDPOINT SUPABASE_S3_REGION SUPABASE_S3_KEY_ID SUPABASE_S3_SECRET; do
  # spaces and quotes that came along when pasting are dropped
  eval "X=\${$V:-}"; X=$(printf %s "$X" | tr -d '[:space:]"'); eval "$V=\$X"; [ -n "$X" ] || { echo "ERRO: falta o valor $V nas definicoes do alojamento."; exit 1; }
done
B="${SUPABASE_BUCKET:-compartir}"; export PORT="${PORT:-10000}"
export RCLONE_CONFIG_SB_TYPE=s3 RCLONE_CONFIG_SB_PROVIDER=Other RCLONE_CONFIG_SB_FORCE_PATH_STYLE=true RCLONE_CONFIG_SB_NO_CHECK_BUCKET=true \
  RCLONE_CONFIG_SB_ENDPOINT="$SUPABASE_S3_ENDPOINT" RCLONE_CONFIG_SB_REGION="$SUPABASE_S3_REGION" \
  RCLONE_CONFIG_SB_ACCESS_KEY_ID="$SUPABASE_S3_KEY_ID" RCLONE_CONFIG_SB_SECRET_ACCESS_KEY="$SUPABASE_S3_SECRET" \
  RCLONE_CONFIG=/dev/null RCLONE_RETRIES=3 RCLONE_LOW_LEVEL_RETRIES=3 RCLONE_CONTIMEOUT=10s RCLONE_TIMEOUT=60s RCLONE_TRANSFERS=2 RCLONE_CHECKERS=4 RCLONE_BUFFER_SIZE=1M RCLONE_LOG_LEVEL=ERROR GOMEMLIMIT=300MiB
R="sb:$B"; DATA=/pb_data; MARK=/tmp/copied; ID="$(date +%s)-$$-$(hostname)"
FILTER="--exclude=/*.db --exclude=/*.db-* --exclude=/.*litestream/** --exclude=/types.d.ts --exclude=/backups/** --exclude=/pinn_tiles/**"   # tiles = map cache, loads again
cat > /tmp/litestream.yml <<Y
dbs:
  - path: $DATA/data.db
    replica:
      type: s3
      bucket: "$B"
      path: db
      endpoint: "$SUPABASE_S3_ENDPOINT"
      region: "$SUPABASE_S3_REGION"
      force-path-style: true
      sync-interval: 2s
Y
export LITESTREAM_ACCESS_KEY_ID="$SUPABASE_S3_KEY_ID" LITESTREAM_SECRET_ACCESS_KEY="$SUPABASE_S3_SECRET"

# name -> content of lock/<name>, empty if it does not exist; an unreachable storage is an error
lock() { L=$(rclone lsf "$R/lock/" 2>/dev/null) || [ $? = 3 ] || return 1; case "$L" in *"$1"*) rclone cat "$R/lock/$1" ;; esac; }
put() { printf %s "$2" | rclone rcat "$R/lock/$1"; }

rclone lsf --max-depth 1 "$R" >/dev/null || { echo "ERRO: sem acesso ao Supabase (bucket \"$B\"). Verifica os valores. Nada foi iniciado."; exit 1; }
PREV=$(lock owner); put owner "$ID"
if [ -n "$PREV" ] && [ "$(lock released)" != "$PREV" ]; then
  echo "O servidor anterior ainda nao entregou os dados - a aguardar"
  for i in $(seq 1 24); do sleep 5; [ "$(lock released)" = "$PREV" ] && break; done
fi
mkdir -p "$DATA"
HAVE=$(lock initialized)   # set once a first copy of the database exists
# A container that is started again still has its old files: the copy in Supabase counts
if [ -n "$HAVE" ]; then rm -rf "$DATA"/data.db* "$DATA"/.data.db*; fi
litestream restore -config /tmp/litestream.yml -if-db-not-exists -if-replica-exists "$DATA/data.db" ||
  { echo "ERRO: a base de dados guardada no Supabase nao pode ser lida. Nada foi iniciado."; exit 1; }
. /usr/local/bin/compartir-anexos; attachments
if [ -n "$HAVE" ]; then
  [ -s "$DATA/data.db" ] || { echo "ERRO: ha dados guardados, mas nao foi possivel recupera-los. Nada foi iniciado."; exit 1; }
  rclone copy $FILTER "$R/files" "$DATA"
fi
# Every start fetches everything again. That is the traffic the free plan of Supabase limits (5 GB a month, December 2026) - say so in the log.
KB=$(du -sk "$DATA" | cut -f1); echo "Dados recebidos do Supabase: cerca de $((KB / 1024 + 1)) MB. O plano gratuito (5 GB por mes) da para cerca de $((5 * 1024 * 1024 / (KB + 1))) arranques destes por mes."
mkdir -p "$DATA/pinn_konfig"; [ -e /pinn_konfig ] || ln -s "$DATA/pinn_konfig" /pinn_konfig
touch "$MARK"

litestream replicate -config /tmp/litestream.yml -exec /usr/local/bin/pinn-start &
APP=$!; RUN=1; OWN=1
SKIP=/none; [ "$COMPARTIR_ANEXOS" = 0 ] || SKIP="$DATA/storage/*"
trap 'RUN=0' TERM INT
copy_new() {
  touch "$MARK.new"
  if [ -n "$(find "$DATA" -type f ! -name '*.db' ! -name '*.db-*' ! -path '*litestream/*' ! -path '*/backups/*' ! -path '*/pinn_tiles/*' ! -path "$SKIP" -newer "$MARK" 2>/dev/null | head -1)" ]; then
    rclone copy $FILTER "$DATA" "$R/files" && mv "$MARK.new" "$MARK" || echo "Aviso: copia dos ficheiros falhou, nova tentativa a seguir"
  fi
}
finish() {   # stop the app, let Litestream copy the rest, hand the data over
  kill -TERM "$APP" 2>/dev/null || true; wait "$APP" 2>/dev/null || true
  # deletions are only carried over here, when nothing changes any more
  rclone sync $FILTER "$DATA" "$R/files" || { echo "Aviso: a ultima copia dos ficheiros falhou"; return 0; }
  put released "$ID"; echo "Dados entregues"
}
N=0
while [ "$RUN" = 1 ] && kill -0 "$APP" 2>/dev/null; do
  sleep 5 & wait $! || true
  N=$((N + 1)); [ "$RUN" = 1 ] || break
  copy_new
  if [ -z "$HAVE" ] && [ $((N % 4)) = 0 ] && [ -n "$(rclone lsf "$R/db/" 2>/dev/null || true)" ]; then put initialized "$ID" && HAVE=1; fi
  # once a minute and with a single request: this runs day and night. The wait above must stay longer than this.
  if [ $((N % 12)) = 0 ]; then
    O=$(rclone cat "$R/lock/owner" 2>/dev/null || true)
    if [ -n "$O" ] && [ "$O" != "$ID" ]; then OWN=0; echo "Outro servidor assumiu - a parar este"; break; fi
  fi
done
finish
# After a hand-over: do not exit, the host would restart this old server and it would take the data back
while [ "$OWN" = 0 ] && [ "$RUN" = 1 ]; do sleep 5 & wait $! || true; done
