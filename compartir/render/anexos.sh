# Compartir - attachments straight from Supabase (optional, setting ANEXOS_DIRETOS=1 on the host). Read in by start.sh.
# Off (default): all uploads are fetched at every start. On: they live in the private bucket "<bucket>-anexos" and PocketBase fetches a file
# only when somebody opens it (pb_hooks/attachments.pb.js). lock/anexos = the time of the move; while it exists that bucket is the valid copy.
# Switching off again brings everything back. The former copy in files/storage is removed 7 days after the move.
# Uses R, B, FILTER, lock and put of start.sh.
full() { [ -n "$(rclone lsf --max-depth 1 "$1" 2>/dev/null | head -1)" ]; }
move_all() { rclone sync "$1" "$2" && rclone check --size-only "$1" "$2"; }
attachments() {
  A="sb:$B-anexos"; OLD="$R/files/storage"; export COMPARTIR_ANEXOS=0 COMPARTIR_ANEXOS_BUCKET="$B-anexos"
  SINCE=$(lock anexos) || { echo "ERRO: o Supabase nao respondeu. Nada foi iniciado."; exit 1; }
  if [ "${ANEXOS_DIRETOS:-0}" != 1 ]; then
    [ -n "$SINCE" ] || return 0
    echo "Anexos: a voltar ao modo anterior"
    { ! full "$A" && rclone lsf "$A" >/dev/null; } || move_all "$A" "$OLD" || { echo "ERRO: os anexos nao puderam ser trazidos de volta. Nada foi iniciado."; exit 1; }
    rclone deletefile "$R/lock/anexos"; return 0
  fi
  rclone lsf --max-depth 1 "$A" >/dev/null 2>&1 || rclone mkdir --s3-no-check-bucket=false "$A" || true
  if ! rclone lsf --max-depth 1 "$A" >/dev/null; then
    [ -z "$SINCE" ] || { echo "ERRO: os anexos estao em \"$B-anexos\", que nao responde. Nada foi iniciado."; exit 1; }
    echo "Aviso: nao foi possivel usar \"$B-anexos\". Cria esse bucket privado no Supabase. Por agora fica o modo anterior."; return 0
  fi
  if [ -z "$SINCE" ]; then
    # nothing to move although the new place is filled: keep what is there
    if full "$OLD"; then echo "Anexos: a mudar para \"$B-anexos\""; move_all "$OLD" "$A" || { echo "Aviso: a mudanca dos anexos falhou. Por agora fica o modo anterior."; return 0; }; fi
    SINCE=$(date +%s); put anexos "$SINCE"
  fi
  if [ $(($(date +%s) - SINCE)) -gt 604800 ] && full "$A" && full "$OLD"; then rclone purge "$OLD" && echo "Anexos: copia antiga removida"; fi
  FILTER="$FILTER --exclude=/storage/**"; export COMPARTIR_ANEXOS=1
}
