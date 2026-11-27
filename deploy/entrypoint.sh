#!/usr/bin/env sh
set -eu

mkdir -p "$QATFA_DATA"
chown -R node:node "$QATFA_DATA" 2>/dev/null || true

provider_pid=''
app_pid=''

cleanup() {
  if [ -n "$app_pid" ]; then kill -TERM "$app_pid" 2>/dev/null || true; fi
  if [ -n "$provider_pid" ]; then kill -TERM "$provider_pid" 2>/dev/null || true; fi
  if [ -n "$app_pid" ]; then wait "$app_pid" 2>/dev/null || true; fi
  if [ -n "$provider_pid" ]; then wait "$provider_pid" 2>/dev/null || true; fi
}
trap cleanup EXIT
trap 'exit 0' INT TERM

# YouTube PO-token provider. Keeps datacenter IPs working.
gosu node node /opt/bgutil/build/main.js --host 127.0.0.1 >/tmp/pot.log 2>&1 &
provider_pid=$!

ready=false
for _ in $(seq 1 60); do
  if node -e "fetch('http://127.0.0.1:4416/ping').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then
    ready=true
    break
  fi
  if ! kill -0 "$provider_pid" 2>/dev/null; then
    echo '[qatfa] PO token provider stopped unexpectedly' >&2
    cat /tmp/pot.log >&2 2>/dev/null || true
    break
  fi
  sleep 0.2
done

if [ "$ready" = true ]; then
  echo '[qatfa] PO token provider is ready'
else
  echo '[qatfa] starting without a PO token provider' >&2
fi

gosu node node server/index.js &
app_pid=$!
wait "$app_pid"
