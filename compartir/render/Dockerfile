# Compartir on a free host without a disk of its own (Render): database and files live in Supabase Storage, see start.sh.
# Built from the repository folder: docker build -f compartir/render/Dockerfile .   (upper part = docker/Dockerfile)
FROM alpine:3.20

# The versions come from docker-compose.yaml (PocketBase) and pinn-setup.sh (libraries) – the workflow passes them on,
# the values here are only the defaults for a build by hand.
ARG PB_VERSION=0.40.3
ARG PDFJS_VERSION=4.10.38
ARG TESSERACT_VERSION=5.1.1
ARG TESSERACT_CORE_VERSION=5.1.1
ARG TESSERACT_DEU_VERSION=1.0.0

RUN set -e; \
    apk add --no-cache ca-certificates tzdata curl su-exec rclone; \
    case "$(uname -m)" in \
      x86_64) A=amd64 ;; aarch64) A=arm64 ;; armv7l) A=armv7 ;; \
      *) echo "Unknown architecture: $(uname -m)"; exit 1 ;; \
    esac; \
    Z="pocketbase_${PB_VERSION}_linux_${A}.zip"; \
    U="https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}"; \
    cd /tmp; \
    curl -fsSL -O "$U/$Z"; \
    curl -fsSL -O "$U/checksums.txt"; \
    grep " $Z" checksums.txt > checksum.txt; \
    sha256sum -c checksum.txt; \
    unzip -o "$Z" pocketbase -d /usr/local/bin; \
    chmod +x /usr/local/bin/pocketbase; \
    rm -f /tmp/*; \
    /usr/local/bin/pocketbase --version

# PDF reader and text recognition for documents (the same files pinn-setup.sh downloads)
COPY docker/fetch-libs.sh /tmp/fetch-libs.sh
RUN sh /tmp/fetch-libs.sh /pb_public/vendor && rm -f /tmp/fetch-libs.sh

COPY pb_hooks /pb_hooks
COPY pb_public /pb_public
COPY docker/entrypoint.sh /usr/local/bin/pinn-start
RUN chmod +x /usr/local/bin/pinn-start

# Litestream copies every change of the database to Supabase
ARG LITESTREAM_VERSION=0.5.21
RUN set -e; cd /tmp; \
    F="litestream-${LITESTREAM_VERSION}-linux-x86_64.tar.gz"; \
    U="https://github.com/benbjohnson/litestream/releases/download/v${LITESTREAM_VERSION}"; \
    curl -fsSL -O "$U/$F"; curl -fsSL -O "$U/checksums.txt"; \
    grep " $F\$" checksums.txt | sha256sum -c -; \
    tar -xzf "$F" -C /usr/local/bin litestream; rm -f /tmp/*; litestream version

COPY compartir/render/anexos.sh /usr/local/bin/compartir-anexos
COPY compartir/render/start.sh /usr/local/bin/compartir-start
RUN chmod +x /usr/local/bin/compartir-start
# Render sits behind Cloudflare: both may name the real visitor
ENV PINN_BETRIEB=image TZ=Europe/Lisbon PINN_PROXY_NETZE=privat,cloudflare
EXPOSE 10000
ENTRYPOINT ["/usr/local/bin/compartir-start"]
