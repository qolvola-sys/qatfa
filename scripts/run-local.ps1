# Runs Qatfa on this Windows machine with its own IP (which YouTube does not
# challenge) instead of a datacenter egress. Use it together with a tunnel.
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$env:NODE_ENV = 'production'
$env:QATFA_DATA = Join-Path $root 'data'
$env:QATFA_HOST = '127.0.0.1'
$env:PORT = '8080'
$env:QATFA_WARP = '0'
$env:QATFA_JS_RUNTIMES = 'node'
$env:QATFA_MAX_CONCURRENT = '2'
$env:QATFA_MAX_FILE_MB = '700'

New-Item -ItemType Directory -Force -Path $env:QATFA_DATA | Out-Null
Write-Output "Qatfa local: http://127.0.0.1:$env:PORT  (data: $env:QATFA_DATA)"
node server/index.js
