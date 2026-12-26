#!/bin/sh
# Compartir - installs or updates on an Ubuntu server. Started by ENVIAR_PARA_ORACLE.bat: sudo sh instalar.sh <package.tar.gz>
set -eu
PKG=$1; DIR=/opt/compartir
[ "$(id -u)" -eq 0 ] || { echo "Usa sudo."; exit 1; }
# Small machine (VM.Standard.E2.1.Micro, 1 GB): 2 GB of swap, so that installing and backups do not run out of memory
if [ "$(awk '/^MemTotal/{print $2}' /proc/meminfo)" -lt 2000000 ] && [ -z "$(swapon --show --noheadings)" ]; then
  echo "A criar memoria de reserva (2 GB)..."
  fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap /swapfile; swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
if ! docker compose version >/dev/null 2>&1; then
  echo "A instalar o Docker (alguns minutos)..."
  apt-get update -q; DEBIAN_FRONTEND=noninteractive apt-get install -yq docker.io docker-compose-v2
  systemctl enable --now docker
fi
mkdir -p "$DIR"; cd "$DIR"
TOP=$(tar -tzf "$PKG" | head -1 | cut -d/ -f1)
case "$TOP" in pinn-[0-9]*) ;; *) echo "Pacote inesperado: $TOP"; exit 1 ;; esac
rm -rf "./$TOP"; tar -xzf "$PKG"
cp "$TOP/compartir/oracle/docker-compose.override.yaml" docker-compose.override.yaml
[ -f .env ] || cp "$TOP/env.txt" .env
# Never start with the unencrypted port open to the internet: check the merged configuration first
PORTS=$(docker compose --project-directory "$DIR" -f "$TOP/docker-compose.yaml" -f docker-compose.override.yaml config --format json |
  python3 -c 'import json,sys; print(" ".join(sorted("%s:%s" % (p.get("host_ip","*"), p["published"]) for s in json.load(sys.stdin)["services"].values() for p in s.get("ports",[]))))')
echo "Portas: $PORTS"
[ "$PORTS" = "*:443 *:443 127.0.0.1:8090" ] || { echo "ERRO: portas inesperadas. Nada foi iniciado."; exit 1; }
sh "$TOP/pinn-setup.sh"
rm -f "$PKG"
echo; echo "Pronto. Segue o passo seguinte do GUIA_ORACLE.md."
