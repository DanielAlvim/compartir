#!/bin/bash
# Compartir - does the data survive on a host without a disk? Real containers, "rclone serve s3" plays Supabase Storage. Runs in GitHub Actions.
set -euo pipefail
docker network create ct >/dev/null
docker run -d --name s3 --network ct --entrypoint sh ct -c 'mkdir -p /s3/compartir && exec rclone serve s3 --auth-key chave,segredo-de-teste --addr :9000 /s3' >/dev/null
sleep 3
start() { n=$1; port=$2; shift 2; docker run -d --name "$n" --network ct -p "$port:10000" -e SUPABASE_S3_ENDPOINT=" http://s3:9000 " -e SUPABASE_S3_REGION=us-east-1 \
  -e SUPABASE_S3_KEY_ID=chave -e SUPABASE_S3_SECRET="${SECRET:-segredo-de-teste}" -e PINN_ADMIN_SENHA=senha-inicial-1 --memory 512m "$@" ct >/dev/null; }
up() { for i in $(seq 1 "${2:-60}"); do curl -fsS "http://127.0.0.1:$1/api/health" >/dev/null 2>&1 && { echo "  pronto em ~${i}s"; return; }; sleep 1; done; docker ps -a; for c in $(docker ps -aq); do docker logs "$c" 2>&1 | tail -30; done; exit 1; }
api() { curl -sS -H 'Content-Type: application/json' -H 'X-Forwarded-For: 8.8.8.8' ${T:+-H "Authorization: $T"} "$@"; }
login() { T= api -X POST "http://127.0.0.1:$1/api/pinn/login" -d "{\"mainAdmin\":true,\"username\":\"Admin\",\"password\":\"$2\"}" | jq -r '.token // empty'; }
create() { api -X POST "http://127.0.0.1:$1/api/pinn/families/create" -d "{\"name\":\"$2\",\"adminName\":\"Teste\",\"adminPassword\":\"senha-familia-1\"}" | jq -e .success >/dev/null; }
has() { api "http://127.0.0.1:$1/api/pinn/families" | grep -q "$2" || { echo "FALHOU: falta $2"; docker logs "$3" | tail -40; exit 1; }; echo "  ok: $2 esta la"; }

echo "1. primeiro arranque"; start srv-a 8099; up 8099
[ -z "$(login 8099 Admin)" ] || { echo "FALHOU: Admin/Admin entrou"; exit 1; }
T=$(login 8099 senha-inicial-1); [ -n "$T" ] || { echo "FALHOU: login"; docker logs srv-a | tail -30; exit 1; }
create 8099 FamiliaUm; docker exec srv-a sh -c 'mkdir -p /pb_data/storage/x && echo ola > /pb_data/storage/x/foto.txt'
docker stats --no-stream --format '  memoria: {{.MemUsage}}' srv-a; sleep 25

echo "2. adormecer (paragem normal) e acordar noutro disco"; create 8099 FamiliaDois
time docker stop -t 30 srv-a >/dev/null; docker logs srv-a 2>&1 | grep "Dados entregues" >/dev/null || { docker logs srv-a | tail -30; exit 1; }
start srv-b 8099; docker rm srv-a >/dev/null 2>&1 || true; up 8099
T=$(login 8099 senha-inicial-1); has 8099 FamiliaUm srv-b; has 8099 FamiliaDois srv-b
[ "$(docker exec srv-b cat /pb_data/storage/x/foto.txt)" = ola ] && echo "  ok: ficheiro enviado"
docker exec srv-b test -L /pinn_konfig && echo "  ok: configuracao"

echo "3. atualizacao: o novo arranca com o antigo ligado"; create 8099 FamiliaTres; start srv-c 8100; up 8100 200
T=$(login 8100 senha-inicial-1); has 8100 FamiliaTres srv-c
curl -fsS -m 3 http://127.0.0.1:8099/api/health >/dev/null 2>&1 && { echo "FALHOU: o antigo continua a servir"; exit 1; }; echo "  ok: o antigo parou"
docker stop -t 30 srv-b >/dev/null

echo "4. falha brusca"; create 8100 FamiliaQuatro; sleep 6; docker kill srv-c >/dev/null; start srv-d 8101; up 8101 200
T=$(login 8101 senha-inicial-1); has 8101 FamiliaUm srv-d; has 8101 FamiliaQuatro srv-d; docker stop -t 30 srv-d >/dev/null

echo "5. anexos diretos: ligar, arrancar sem os descarregar, desligar"
start srv-g 8104 -e ANEXOS_DIRETOS=1; up 8104 200
[ "$(docker exec s3 cat /s3/compartir-anexos/x/foto.txt)" = ola ] || { echo "FALHOU: o anexo nao mudou"; docker logs srv-g | tail -20; exit 1; }
docker exec srv-g test ! -e /pb_data/storage/x || { echo "FALHOU: o arranque descarregou anexos"; exit 1; }
T=$(login 8104 senha-inicial-1); has 8104 FamiliaQuatro srv-g; docker stop -t 30 srv-g >/dev/null
docker exec s3 test -e /s3/compartir/files/storage/x/foto.txt || { echo "FALHOU: a copia antiga desapareceu"; exit 1; }
start srv-h 8105; up 8105 200; [ "$(docker exec srv-h cat /pb_data/storage/x/foto.txt)" = ola ] || { echo "FALHOU: o anexo nao voltou"; exit 1; }
docker stop -t 30 srv-h >/dev/null; echo "  ok: mudam, ficam fora do arranque e voltam"

echo "6. nunca arrancar vazio"
refuses() {   # refuses <container> <port>: it must end by itself without ever answering
  for i in $(seq 1 60); do
    curl -fsS -m 1 "http://127.0.0.1:$2/api/health" >/dev/null 2>&1 && { echo "FALHOU: $1 arrancou"; docker logs "$1" 2>&1 | tail -15; exit 1; }
    [ "$(docker inspect -f '{{.State.Running}}' "$1")" = false ] && { M=$(docker logs "$1" 2>&1 | grep ERRO) || { echo "FALHOU: parou sem explicar"; docker logs "$1" 2>&1 | tail -15; exit 1; }; echo "  ok ao fim de ~${i}s: $M"; return; }
    sleep 1
  done
  echo "FALHOU: $1 nao desistiu"; docker logs "$1" 2>&1 | tail -15; exit 1
}
SECRET=errado start srv-e 8102; refuses srv-e 8102
docker exec s3 sh -c 'rm -rf /s3/compartir/db'
start srv-f 8103; refuses srv-f 8103
echo "TUDO OK"
