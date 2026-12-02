#!/bin/sh
# Installs one pinned release of the Qodo CLI for a CI job, and refuses anything else.
#
# Not `curl https://get.qodo.ai | sh`: that runs whatever script the server returns at that
# moment, inside a job that holds the factory's secrets, and the installer checks the CLI
# against a manifest from the same server. Here the version and its sha256 live in this
# repository, so a changed download fails the job before anything runs. To upgrade, change
# both values from https://get.qodo.ai/releases/<version>/release.json in a reviewed PR.
set -eu

QODO_VERSION="2.9.1"
QODO_SHA256="6d85de0ddb8fc1b665822ce9c775612e7d32ee29c496aeed8333b86d253a4852"

# Linux and Git Bash have GNU sha256sum; macOS ships shasum instead. Both print "<hex>  -"
# for standard input. Chosen before the download, so a machine with neither fetches nothing.
if command -v sha256sum >/dev/null 2>&1; then
  sha256_of_stdin() { sha256sum; }
elif command -v shasum >/dev/null 2>&1; then
  sha256_of_stdin() { shasum -a 256; }
else
  echo "install-qodo: found neither sha256sum nor shasum to check the download; install one and run again" >&2
  exit 1
fi

bin="$HOME/.qodo/bin"
mkdir -p "$bin"
curl -fsSL --proto '=https' --tlsv1.2 "https://get.qodo.ai/releases/${QODO_VERSION}/qodo.mjs" -o "$bin/qodo.mjs.download"
# A checker that fails prints no hash, which never equals the pin: that is refused too.
actual=$(sha256_of_stdin < "$bin/qodo.mjs.download") || actual=""
if [ "${actual%% *}" != "$QODO_SHA256" ]; then
  echo "install-qodo: qodo.mjs ${QODO_VERSION} does not match the pinned sha256; refusing to run it" >&2
  rm -f "$bin/qodo.mjs.download"
  exit 1
fi
mv "$bin/qodo.mjs.download" "$bin/qodo.mjs"
printf '#!/bin/sh\nexec node "%s/qodo.mjs" "$@"\n' "$bin" > "$bin/qodo"
chmod +x "$bin/qodo"
echo "install-qodo: Qodo CLI ${QODO_VERSION} verified (sha256 ${QODO_SHA256})"

# What `qodo login` and Qodo's own installer leave behind, which a CI runner never gets: the
# distribution origin, and the binding of this CLI to Qodo cloud. Without the binding a CLI that
# reads its key from QODO_API_KEY refuses public skill setup ("Public Qodo skill setup is not
# available for this deployment"), which is why the agent had no Qodo skills on the first cloud
# runs. No secrets are written, and an existing login's files are never touched.
#
# The CLI honours the binding only when its sdkBaseUrl is the endpoint the run's QODO_API_KEY is
# paired with, so this must see the same QODO_BASE_URL as the steps that call qodo. And only Qodo's
# hosted cloud is bound: its public skills exist for that cloud alone (the CLI's own test: https,
# a *.qodo.ai or *.codium.ai host, not single-tenant *.st.*), and claiming Qodo cloud's auth for any
# other deployment would be false. Such a runner gets no config.json, as before.
home="$HOME/.qodo"
[ -f "$home/update-base-url" ] || printf 'https://get.qodo.ai\n' > "$home/update-base-url"
sdk="${QODO_BASE_URL:-https://sdk.qodo.ai}"
host=""
case "$sdk" in
  # Not a URL this script can write into a JSON string as is: a quote, a backslash, or a newline or
  # other control character (a GitHub variable may span lines).
  *'"'* | *\\* | *[[:cntrl:]]*) ;;
  https://*) host=$(printf '%s' "${sdk#https://}" | tr 'A-Z' 'a-z') ;;
esac
host="${host%%[/?#]*}"
host="${host##*@}"
host="${host%%:*}"
case "$host" in
  *.st.qodo.ai | *.st.codium.ai | "") cloud=no ;;
  *.qodo.ai | *.codium.ai) cloud=yes ;;
  *) cloud=no ;;
esac
if [ -f "$home/config.json" ]; then
  :
elif [ "$cloud" = yes ]; then
  printf '{"sdkBaseUrl":"%s","authBaseUrl":"https://qodo-platform.qodo.ai"}\n' "$sdk" > "$home/config.json"
else
  echo "install-qodo: QODO_BASE_URL (host '${host:-none}') is not Qodo's hosted cloud; no cloud binding written, so Qodo's public skills stay unavailable"
  [ -n "$host" ] || echo "install-qodo: QODO_BASE_URL must be one https URL on one line, without quotes, backslashes or control characters"
fi
