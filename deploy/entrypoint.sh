#!/usr/bin/env sh
set -eu

mkdir -p "$QATFA_DATA"
chown -R node:node "$QATFA_DATA" 2>/dev/null || true

provider_pid=''
warp_pid=''
app_pid=''

cleanup() {
  if [ -n "$app_pid" ]; then kill -TERM "$app_pid" 2>/dev/null || true; fi
  if [ -n "$warp_pid" ]; then kill -TERM "$warp_pid" 2>/dev/null || true; fi
  if [ -n "$provider_pid" ]; then kill -TERM "$provider_pid" 2>/dev/null || true; fi
  if [ -n "$app_pid" ]; then wait "$app_pid" 2>/dev/null || true; fi
  if [ -n "$warp_pid" ]; then wait "$warp_pid" 2>/dev/null || true; fi
  if [ -n "$provider_pid" ]; then wait "$provider_pid" 2>/dev/null || true; fi
}
trap cleanup EXIT
trap 'exit 0' INT TERM

# YouTube PO-token provider. Optional: only started when the sidecar is present.
ready=false
if [ -f /opt/bgutil/build/main.js ]; then
  gosu node node /opt/bgutil/build/main.js --host 127.0.0.1 >/tmp/pot.log 2>&1 &
  provider_pid=$!

  for _ in $(seq 1 60); do
    if node -e "fetch('http://127.0.0.1:4416/ping').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then
      ready=true
      break
    fi
    if ! kill -0 "$provider_pid" 2>/dev/null; then
      echo '[qatfa] PO token provider stopped unexpectedly' >&2
      tail -n 10 /tmp/pot.log >&2 2>/dev/null || true
      break
    fi
    sleep 0.2
  done
fi

if [ "$ready" = true ]; then
  echo '[qatfa] PO token provider is ready'
else
  echo '[qatfa] starting without a PO token provider'
fi

# Cloudflare WARP gives yt-dlp a residential-ish egress IP instead of the
# datacenter IP that YouTube often challenges with "confirm you're not a bot".
start_warp() {
  if [ -n "${QATFA_PROXY:-}" ]; then
    echo "[qatfa] using configured proxy"
    return 0
  fi
  if [ "${QATFA_WARP:-1}" = "0" ]; then
    echo '[qatfa] WARP disabled'
    return 0
  fi

  warp_dir="$QATFA_DATA/warp"
  if [ "${QATFA_WARP_RESET:-0}" = "1" ]; then
    echo '[qatfa] resetting the WARP device'
    rm -rf "$warp_dir"
  fi
  mkdir -p "$warp_dir"
  chown -R node:node "$warp_dir" 2>/dev/null || true

  if [ ! -s "$warp_dir/wgcf-account.toml" ]; then
    echo '[qatfa] registering a WARP device'
    if ! gosu node sh -c "cd '$warp_dir' && timeout 45 /usr/local/bin/wgcf register --accept-tos" >>/tmp/warp.log 2>&1; then
      echo '[qatfa] WARP registration failed' >&2
      tail -n 10 /tmp/warp.log >&2 2>/dev/null || true
      return 0
    fi
  fi

  if [ ! -s "$warp_dir/wgcf-profile.conf" ]; then
    if ! gosu node sh -c "cd '$warp_dir' && timeout 45 /usr/local/bin/wgcf generate" >>/tmp/warp.log 2>&1; then
      echo '[qatfa] WARP profile generation failed' >&2
      tail -n 10 /tmp/warp.log >&2 2>/dev/null || true
      return 0
    fi
  fi

  cp "$warp_dir/wgcf-profile.conf" "$warp_dir/wireproxy.conf"
  if ! grep -q '^\[Socks5\]' "$warp_dir/wireproxy.conf"; then
    printf '\n[Socks5]\nBindAddress = 127.0.0.1:25344\n' >>"$warp_dir/wireproxy.conf"
  fi
  chown node:node "$warp_dir/wireproxy.conf" 2>/dev/null || true

  gosu node /usr/local/bin/wireproxy -c "$warp_dir/wireproxy.conf" >>/tmp/warp.log 2>&1 &
  warp_pid=$!

  # The handshake needs a moment; probing too early fails fast and used to
  # exhaust the retry budget before the tunnel was actually usable.
  sleep 6
  for _ in $(seq 1 8); do
    if curl -fsS --max-time 8 --socks5 127.0.0.1:25344 https://api.ipify.org >/tmp/warp.ip 2>/dev/null; then
      if [ "${QATFA_WARP:-1}" = "test" ]; then
        echo "[qatfa] WARP ready for diagnostics ($(cat /tmp/warp.ip)); app stays direct"
        return 0
      fi
      export QATFA_PROXY='socks5://127.0.0.1:25344'
      echo "[qatfa] WARP ready ($(cat /tmp/warp.ip))"
      return 0
    fi
    if ! kill -0 "$warp_pid" 2>/dev/null; then
      break
    fi
    sleep 2
  done

  echo '[qatfa] WARP unavailable; continuing without it' >&2
  tail -n 12 /tmp/warp.log >&2 2>/dev/null || true
}

start_warp

gosu node node server/index.js &
app_pid=$!
wait "$app_pid"
