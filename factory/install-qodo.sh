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

bin="$HOME/.qodo/bin"
mkdir -p "$bin"
curl -fsSL --proto '=https' --tlsv1.2 "https://get.qodo.ai/releases/${QODO_VERSION}/qodo.mjs" -o "$bin/qodo.mjs.download"
echo "${QODO_SHA256}  $bin/qodo.mjs.download" | sha256sum -c - >/dev/null || {
  echo "install-qodo: qodo.mjs ${QODO_VERSION} does not match the pinned sha256; refusing to run it" >&2
  rm -f "$bin/qodo.mjs.download"
  exit 1
}
mv "$bin/qodo.mjs.download" "$bin/qodo.mjs"
printf '#!/bin/sh\nexec node "%s/qodo.mjs" "$@"\n' "$bin" > "$bin/qodo"
chmod +x "$bin/qodo"
echo "install-qodo: Qodo CLI ${QODO_VERSION} verified (sha256 ${QODO_SHA256})"

# What `qodo login` and Qodo's own installer leave behind, which a CI runner never gets: the
# distribution origin, and the binding of this CLI to Qodo cloud. Without the binding a CLI that
# reads its key from QODO_API_KEY refuses public skill setup ("Public Qodo skill setup is not
# available for this deployment"), which is why the agent had no Qodo skills on the first cloud
# runs. No secrets are written, and an existing login's files are never touched.
home="$HOME/.qodo"
[ -f "$home/update-base-url" ] || printf 'https://get.qodo.ai\n' > "$home/update-base-url"
[ -f "$home/config.json" ] || printf '{"sdkBaseUrl":"%s","authBaseUrl":"https://qodo-platform.qodo.ai"}\n' "${QODO_BASE_URL:-https://sdk.qodo.ai}" > "$home/config.json"
