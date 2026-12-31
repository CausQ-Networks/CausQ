# Upload the prospecting Worker via the Cloudflare API

This folder is the deploy-ready bundle. Use it when you are uploading with the
Cloudflare REST API instead of Wrangler.

| File | Purpose |
|---|---|
| `worker.js` | Single bundled ES module |
| `manifest.json` | Main module, compatibility date/flags, bindings, routes, crons |
| `schema.sql` | Combined D1 migrations, safe to run once on an empty database |

Replace `REPLACE_WITH_D1_DATABASE_ID` in `manifest.json` after you create the D1
database. Do not put secret values in git.

## 1. Create D1 and apply schema

```bash
# Create the database (once). Copy the returned uuid.
curl -sS "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/d1/database" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"causq-prospecting"}'

# Run the combined schema once on the empty database.
# Split on semicolons if your client cannot send the whole file at once.
curl -sS "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/d1/database/$D1_DATABASE_ID/query" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  --data "$(python3 -c 'import json, pathlib; print(json.dumps({"sql": pathlib.Path("schema.sql").read_text()}))')"
```

If the query API rejects a multi-statement body, apply `schema.sql` with any D1
client that can execute a SQL file, still only once on an empty database.

## 2. Upload the Worker

Build the multipart `metadata` from `manifest.json`: `main_module`,
`compatibility_date`, `compatibility_flags`, the D1 binding, and plain-text vars.
Leave secrets out of this first upload.

```bash
ACCOUNT_ID="your-account-id"
SCRIPT_NAME="causq-prospecting"
D1_DATABASE_ID="paste-d1-uuid-here"

python3 - <<'PY' > /tmp/causq-prospecting-metadata.json
import json, os, pathlib
manifest = json.loads(pathlib.Path("manifest.json").read_text())
d1 = manifest["bindings"]["d1"][0]
bindings = [{"type": "d1", "name": d1["name"], "id": os.environ["D1_DATABASE_ID"]}]
for name, text in manifest["bindings"]["vars"].items():
    bindings.append({"type": "plain_text", "name": name, "text": text})
print(json.dumps({
    "main_module": manifest["main_module"],
    "compatibility_date": manifest["compatibility_date"],
    "compatibility_flags": manifest["compatibility_flags"],
    "bindings": bindings,
}))
PY

curl -sS -X PUT "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/workers/scripts/$SCRIPT_NAME" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -F "metadata=@/tmp/causq-prospecting-metadata.json;type=application/json" \
  -F "worker.js=@worker.js;type=application/javascript+module"
```

The module part name must match `main_module` (`worker.js`).

## 3. Put secrets

```bash
for NAME in LLM_API_KEY SMTP_PASSWORD CAL_WEBHOOK_SECRET APOLLO_API_KEY CRUSTDATA_API_KEY MAILERSEND_API_KEY; do
  echo "Set $NAME with PUT /accounts/$ACCOUNT_ID/workers/scripts/$SCRIPT_NAME/secrets"
done
```

```bash
curl -sS -X PUT "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/workers/scripts/$SCRIPT_NAME/secrets" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"LLM_API_KEY","text":"paste-secret-here","type":"secret_text"}'
```

Repeat for each secret in `manifest.json`. `SMTP_PASSWORD` is the Zoho
app-specific password for `SMTP_USER`. `TEAM_DOMAIN` is a plain var defaulting
to `https://causq.cloudflareaccess.com`. `ACCESS_AUD` is a plain var (the
prospecting Access application audience), not a secret.
`ACCESS_EXTRA_ISSUERS` is a plain var defaulting to
`https://emaanwelfaretrust.cloudflareaccess.com` so tokens issued before the
Zero Trust team rename still verify. `MAILERSEND_API_KEY` is optional and
only used when `EMAIL_PROVIDER=mailersend`.

On later code-only uploads, add `"keep_bindings": ["secret_text"]` to metadata so
existing secrets stay in place.

## 4. Attach the route and cron

The script upload does not set routes or crons. After the Worker exists:

```bash
# Route on the causq.com zone. zone_id is the causq.com zone id.
curl -sS -X POST "https://api.cloudflare.com/client/v4/zones/$ZONE_ID/workers/routes" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"pattern":"causq.com/api/prospecting/*","script":"causq-prospecting"}'

# Weekday 08:00 UTC follow-up draft cron from manifest.json
curl -sS -X PUT "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/workers/scripts/$SCRIPT_NAME/schedules" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '[{"cron":"0 8 * * 1-5"}]'
```

This route is more specific than the forms Worker route `causq.com/api/*`.

## 5. Rebuild the bundle

From `prospecting-worker/`:

```bash
npm install
npm run build:deploy
```
