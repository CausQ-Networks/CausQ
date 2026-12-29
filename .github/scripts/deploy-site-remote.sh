#!/usr/bin/env bash
# Pull the cPanel Git clone of CausQ and run its .cpanel.yml deployment.
# Exit 2 means no matching cPanel repository exists, so the caller should rsync.
set -euo pipefail

DEPLOYPATH="${DEPLOYPATH:-/home/tufadsas/causq.com}"
EXPECTED_SHA="${EXPECTED_SHA:-}"

uapi_bin=""
if command -v uapi >/dev/null 2>&1; then
  uapi_bin="$(command -v uapi)"
elif [ -x /usr/local/cpanel/bin/uapi ]; then
  uapi_bin="/usr/local/cpanel/bin/uapi"
fi

if [ -z "$uapi_bin" ]; then
  echo "uapi is not available on this host. Falling back to rsync."
  exit 2
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 is required to read cPanel UAPI output." >&2
  exit 1
fi

retrieve_json="$("$uapi_bin" --output=json VersionControl retrieve)"
repo_root="$(
  RETRIEVE_JSON="$retrieve_json" python3 - <<'PY'
import json, os, sys

payload = json.loads(os.environ["RETRIEVE_JSON"])
result = payload.get("result") or payload
if result.get("status") != 1:
    errors = result.get("errors") or ["VersionControl retrieve failed"]
    print("\n".join(str(e) for e in errors), file=sys.stderr)
    sys.exit(1)

matches = []
for repo in result.get("data") or []:
    source = repo.get("source_repository") or {}
    url = str(source.get("url") or "").rstrip("/").lower()
    name = str(repo.get("name") or "").lower()
    if url.endswith("/causq.git") or url.endswith("/causq") or name in {"causq", "causq.com"}:
        matches.append(repo)

if not matches:
    sys.exit(2)
if len(matches) > 1:
    roots = ", ".join(r.get("repository_root", "?") for r in matches)
    print("More than one cPanel repository looks like CausQ: " + roots, file=sys.stderr)
    sys.exit(1)

root = matches[0].get("repository_root")
if not root:
    print("Matched cPanel repository has no repository_root.", file=sys.stderr)
    sys.exit(1)
print(root)
PY
)" || {
  status=$?
  if [ "$status" -eq 2 ]; then
    echo "No cPanel Git repository cloned from CausQ. Falling back to rsync."
    exit 2
  fi
  exit "$status"
}

echo "cPanel repository: $repo_root"

if [ -n "$(git -C "$repo_root" status --porcelain)" ]; then
  echo "cPanel repository has local changes. Deployment needs a clean tree." >&2
  git -C "$repo_root" status --porcelain >&2
  exit 1
fi

update_json="$("$uapi_bin" --output=json VersionControl update repository_root="$repo_root" branch=main)"
UPDATE_JSON="$update_json" python3 - <<'PY'
import json, os, sys
payload = json.loads(os.environ["UPDATE_JSON"])
result = payload.get("result") or payload
if result.get("status") != 1:
    errors = result.get("errors") or ["VersionControl update failed"]
    print("\n".join(str(e) for e in errors), file=sys.stderr)
    sys.exit(1)
print("Pulled main into the cPanel repository.")
PY

deployed_sha="$(git -C "$repo_root" rev-parse HEAD)"
echo "Repository HEAD: $deployed_sha"
if [ -n "$EXPECTED_SHA" ] && [ "$deployed_sha" != "$EXPECTED_SHA" ]; then
  echo "Pulled commit $deployed_sha does not match expected $EXPECTED_SHA." >&2
  exit 1
fi

deploy_json="$("$uapi_bin" --output=json VersionControlDeployment create repository_root="$repo_root")"
DEPLOY_JSON="$deploy_json" python3 - <<'PY'
import json, os, sys
payload = json.loads(os.environ["DEPLOY_JSON"])
result = payload.get("result") or payload
if result.get("status") != 1:
    errors = result.get("errors") or ["VersionControlDeployment create failed"]
    print("\n".join(str(e) for e in errors), file=sys.stderr)
    sys.exit(1)
print("cPanel deployment finished.")
PY

if [ ! -f "$DEPLOYPATH/index.html" ]; then
  echo "Deployed docroot is missing $DEPLOYPATH/index.html." >&2
  exit 1
fi
if ! grep -q 'glass-scene.js' "$DEPLOYPATH/index.html"; then
  echo "Deployed homepage is missing the redesign marker glass-scene.js." >&2
  exit 1
fi

echo "Deployed commit: $deployed_sha"
