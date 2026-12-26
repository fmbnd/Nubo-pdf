#!/usr/bin/env bash
# Exercise the packaged server on loopback without changing the machine's trust.
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p "require('./package.json').version")
release="host-package/Nubo-$version-Caddy.zip"
work=$(mktemp -d)
cleanup() {
  if [[ -n "${pid:-}" ]]; then
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
unzip -q "$release" -d "$work/site"
export PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-${XDG_CACHE_HOME:-$HOME/.cache}/ms-playwright}"
export HOME="$work/home" XDG_DATA_HOME="$work/data" XDG_CONFIG_HOME="$work/config"
export NUBO_ROOT="$work/site/public" NUBO_HOST="https://127.0.0.1:5647"

# Keep certificate management and both TCP and UDP listeners local to this test.
{
  printf '{\n admin off\n auto_https disable_redirects\n skip_install_trust\n}\n'
  sed '/^{$NUBO_HOST} {/a\    bind 127.0.0.1' "$work/site/Caddyfile"
} > "$work/Caddyfile"
caddy run --config "$work/Caddyfile" --adapter caddyfile >"$work/caddy.log" 2>&1 &
pid=$!
issuer="$XDG_DATA_HOME/caddy/pki/authorities/local/root.crt"
request() {
  curl --silent --show-error --noproxy '*' --cacert "$issuer" --max-time 5 "$@"
}
for attempt in {1..60}; do
  if [[ -s "$issuer" ]] && request -f "$NUBO_HOST/" -o "$work/home.html" 2>/dev/null; then
    break
  fi
  kill -0 "$pid" 2>/dev/null || break
  sleep 0.25
done
if [[ ! -s "$work/home.html" ]]; then
  cat "$work/caddy.log" >&2
  exit 1
fi
cmp "$work/home.html" dist/index.html
request -f "$NUBO_HOST/editor" -o "$work/editor.html"
cmp "$work/editor.html" dist/editor.html
for path in _headers Caddyfile README.md missing.pdf; do
  [[ $(request -o /dev/null -w '%{http_code}' "$NUBO_HOST/$path") == 404 ]]
done
[[ $(request -X POST -o /dev/null -w '%{http_code}' "$NUBO_HOST/editor.html") == 405 ]]
echo "Static routes, missing files and request methods checked over HTTPS"

# Chromium uses the user's NSS database. This temporary profile trusts only
# the test issuer in addition to the browser's built-in trust store.
db="$HOME/.pki/nssdb"
mkdir -p "$db" "$XDG_DATA_HOME/pki"
ln -s "$db" "$XDG_DATA_HOME/pki/nssdb"
certutil -N -d "sql:$db" --empty-password
certutil -A -d "sql:$db" -n nubo-test -t 'C,,' -i "$issuer"
node scripts/check-host.mjs "$NUBO_HOST/"

# A change to a non-JavaScript asset must also block approval.
printf 'test' >> "$NUBO_ROOT/ocr/por.traineddata.gz"
if node scripts/check-host.mjs "$NUBO_HOST/" >"$work/negative" 2>&1; then
  echo "A changed OCR dictionary was accepted" >&2
  exit 1
fi
grep -F "Cached file differs from build: ocr/por.traineddata.gz" "$work/negative" || {
  cat "$work/negative" >&2
  exit 1
}
echo "The host check rejected the altered test copy as expected"
