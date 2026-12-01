FROM brainicism/bgutil-ytdlp-pot-provider:2.0.2 AS pot

# ---------- frontend build ----------
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json vite.config.ts ./
COPY client ./client
RUN npm run build

# ---------- runtime ----------
FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    QATFA_DATA=/data \
    QATFA_HOST=0.0.0.0 \
    PORT=8080

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ffmpeg python3 python3-pip ca-certificates curl tini gosu \
 && pip3 install --no-cache-dir --break-system-packages \
      'yt-dlp[default]==2026.11.23' 'curl-cffi>=0.5.10' bgutil-ytdlp-pot-provider==2.0.2 \
 && curl -fsSL -o /usr/local/bin/wgcf \
      https://github.com/ViRb3/wgcf/releases/download/v2.3.1/wgcf_2.3.1_linux_amd64 \
 && curl -fsSL https://github.com/windtf/wireproxy/releases/download/v1.1.3/wireproxy_linux_amd64.tar.gz \
      | tar -xz -C /usr/local/bin \
 && chmod +x /usr/local/bin/wgcf /usr/local/bin/wireproxy \
 && apt-get clean && rm -rf /var/lib/apt/lists/* \
 && install -d -o node -g node /data

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY server ./server
COPY --from=build /app/dist ./dist
COPY --from=pot /app/build /opt/bgutil/build
COPY --from=pot /app/node_modules /opt/bgutil/node_modules
COPY deploy/entrypoint.sh /usr/local/bin/qatfa-entrypoint
RUN chmod +x /usr/local/bin/qatfa-entrypoint

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/qatfa-entrypoint"]
