#!/bin/bash
# Compartir - does the data survive on a host without a disk? Real containers, MinIO plays Supabase Storage. Runs in GitHub Actions.
set -euo pipefail
docker network create ct >/dev/null
docker run -d --name s3 --network ct -e MINIO_ROOT_USER=chave -e MINIO_ROOT_PASSWORD=segredo-de-teste minio/minio server /d >/dev/null
sleep 3; docker run --rm --network ct --entrypoint sh minio/mc -c 'mc alias set m http://s3:9000 chave segredo-de-teste >/dev/null && mc mb m/compartir'
U=http://127.0.0.1:8099
start() { n=$1; port=$2; shift 2; docker run -d --name "$n" --network ct -p "$port:10000" -e SUPABASE_S3_ENDPOINT=http://s3:9000 -e SUPABASE_S3_REGION=us-east-1 \
  -e SUPABASE_S3_KEY_ID=chave -e SUPABASE_S3_SECRET="${SECRET:-segredo-de-teste}" -e PINN_ADMIN_SENHA=senha-inicial-1 --memory 512m "$@" ct >/dev/null; }
up() { for i in $(seq 1 "${2:-60}"); do curl -fsS "http://127.0.0.1:$1/api/health" >/dev/null 2>&1 && { echo "  pronto em ~${i}s"; return; }; sleep 1; done; docker ps -a; for c in a b c d; do docker logs "$c" 2>&1 | tail -30; done; exit 1; }
api() { curl -sS -H 'Content-Type: application/json' -H 'X-Forwarded-For: 8.8.8.8' ${T:+-H "Authorization: $T"} "$@"; }
login() { T= api -X POST "http://127.0.0.1:$1/api/pinn/login" -d "{\"mainAdmin\":true,\"username\":\"Admin\",\"password\":\"$2\"}" | jq -r '.token // empty'; }
create() { api -X POST "http://127.0.0.1:$1/api/pinn/families/create" -d "{\"name\":\"$2\",\"adminName\":\"Teste\",\"adminPassword\":\"senha-familia-1\"}" | jq -e .success >/dev/null; }
has() { api "http://127.0.0.1:$1/api/pinn/families" | grep -q "$2" || { echo "FALHOU: falta $2"; docker logs "$3" | tail -40; exit 1; }; echo "  ok: $2 esta la"; }

echo "1. primeiro arranque"; start a 8099; up 8099
[ -z "$(login 8099 Admin)" ] || { echo "FALHOU: Admin/Admin entrou"; exit 1; }
T=$(login 8099 senha-inicial-1); [ -n "$T" ] || { echo "FALHOU: login"; docker logs a | tail -30; exit 1; }
create 8099 FamiliaUm; docker exec a sh -c 'mkdir -p /pb_data/storage/x && echo ola > /pb_data/storage/x/foto.txt'
docker stats --no-stream --format '  memoria: {{.MemUsage}}' a; sleep 25

echo "2. adormecer (paragem normal) e acordar noutro disco"; create 8099 FamiliaDois
time docker stop -t 30 a >/dev/null; docker logs a 2>&1 | grep -q "Dados entregues" || { docker logs a | tail -30; exit 1; }
start b 8099; docker rm a >/dev/null 2>&1 || true; up 8099
T=$(login 8099 senha-inicial-1); has 8099 FamiliaUm b; has 8099 FamiliaDois b
[ "$(docker exec b cat /pb_data/storage/x/foto.txt)" = ola ] && echo "  ok: ficheiro enviado"
docker exec b test -L /pinn_konfig && echo "  ok: configuracao"

echo "3. atualizacao: o novo arranca com o antigo ligado"; create 8099 FamiliaTres; start c 8100; up 8100 120
T=$(login 8100 senha-inicial-1); has 8100 FamiliaTres c
curl -fsS -m 3 http://127.0.0.1:8099/api/health >/dev/null 2>&1 && { echo "FALHOU: o antigo continua a servir"; exit 1; }; echo "  ok: o antigo parou"
docker stop -t 30 b >/dev/null

echo "4. falha brusca"; create 8100 FamiliaQuatro; sleep 6; docker kill c >/dev/null; start d 8101; up 8101 150
T=$(login 8101 senha-inicial-1); has 8101 FamiliaUm d; has 8101 FamiliaQuatro d; docker stop -t 30 d >/dev/null

echo "5. nunca arrancar vazio"; SECRET=errado start e 8102; sleep 25
[ "$(docker inspect -f '{{.State.Running}}' e)" = false ] || { echo "FALHOU: arrancou com chave errada"; exit 1; }; docker logs e 2>&1 | tail -1
docker run --rm --network ct --entrypoint sh minio/mc -c 'mc alias set m http://s3:9000 chave segredo-de-teste >/dev/null && mc rm -r --force m/compartir/db >/dev/null'
start f 8103; sleep 25; [ "$(docker inspect -f '{{.State.Running}}' f)" = false ] || { echo "FALHOU: arrancou vazio"; exit 1; }; docker logs f 2>&1 | tail -1
echo "TUDO OK"
