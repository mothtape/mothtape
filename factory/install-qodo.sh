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
