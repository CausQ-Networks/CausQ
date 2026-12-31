# Upload the forms Worker via the Cloudflare API

This folder is the deploy-ready bundle for Worker `causq-forms`. Use it when
uploading with the Cloudflare REST API instead of Wrangler. Do not add a
Wrangler deploy step to CI.

| File | Purpose |
|---|---|
| `worker.js` | Single bundled ES module |
| `manifest.json` | Main module, compatibility date, vars, secrets, routes |

Do not put secret values in git.

## Bindings

### Plain vars (`manifest.json`)

| Name | Value |
|---|---|
| `FROM_EMAIL` | `hello@causq.com` |
| `FROM_NAME` | `CausQ` |
| `NOTIFY_EMAIL` | `hello@causq.com` |
| `SMTP_HOST` | `smtp.zoho.in` |
| `SMTP_PORT` | `465` |
| `SMTP_USER` | `hello@causq.com` |
| `ML_GROUP_BRIEF` | `189100009366488366` |
| `ML_GROUP_LEADS` | `189100011485660699` |

Optional: `ML_GROUP_CAREERS` if careers applicants should land in their own
MailerLite group.

### Secrets

| Name | Required | Purpose |
|---|---|---|
| `SMTP_PASSWORD` | yes, for real mail | Zoho app-specific password for `SMTP_USER`. If missing, the Worker logs and returns `{ok:true, mocked:true}`. |
| `MAILERLITE_API_KEY` | no | If set, newsletter signups (and contact/apply posts that include an opt-in field) are added to MailerLite. If unset, MailerLite is skipped silently. |

SMTP uses implicit TLS on port 465 (`secureTransport: "on"`), host `smtp.zoho.in`.

## Routes

Attach these after the script exists. They must stay more specific than, and
must not cover, `causq.com/api/prospecting/*` (owned by `causq-prospecting`).

- `causq.com/api/contact*`
- `causq.com/api/subscribe*`
- `causq.com/api/apply*`
- `causq.com/api/roles*`
- `www.causq.com/api/contact*`
- `www.causq.com/api/subscribe*`
- `www.causq.com/api/apply*`
- `www.causq.com/api/roles*`

Do **not** put Cloudflare Access in front of these form routes. The public
contact, subscribe, and careers forms must be able to POST without a login.

No DNS change is required: `causq.com` and `www.causq.com` are already proxied.

## Endpoints

| Method | Path | Body |
|---|---|---|
| `GET` | `/api/contact/health` | none. Returns `{ok:true}` |
| `POST` | `/api/contact` | JSON or form: `name`, `email`, `company`, `orgsize`, `interest`, `message` |
| `POST` | `/api/subscribe` | JSON or form: `email`, optional `name` |
| `POST` | `/api/apply` | JSON or form: `name`, `email`, `role`, `region`, `link`, `message` |
| `GET` | `/api/roles` | none. Returns the careers role list |

Honeypot field: `website` (also accepts `hp`, `company_url`, `fax`, `_gotcha`).
A filled honeypot returns `{ok:true}` and does not send mail.

Success responses are JSON `{ok:true}` (subscribe also includes `message`).
If SMTP is mocked, the body includes `mocked: true`.

## 1. Upload the Worker

```bash
ACCOUNT_ID="your-account-id"
SCRIPT_NAME="causq-forms"

python3 - <<'PY' > /tmp/causq-forms-metadata.json
import json, pathlib
manifest = json.loads(pathlib.Path("manifest.json").read_text())
bindings = []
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
  -F "metadata=@/tmp/causq-forms-metadata.json;type=application/json" \
  -F "worker.js=@worker.js;type=application/javascript+module"
```

The module part name must match `main_module` (`worker.js`).

On later code-only uploads, add `"keep_bindings": ["secret_text"]` to metadata so
existing secrets stay in place.

## 2. Put secrets

```bash
curl -sS -X PUT "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/workers/scripts/$SCRIPT_NAME/secrets" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"SMTP_PASSWORD","text":"paste-zoho-app-password-here","type":"secret_text"}'
```

Repeat for `MAILERLITE_API_KEY` if you want MailerLite capture.

## 3. Attach the routes

```bash
# zone_id is the causq.com zone id
for PATTERN in \
  "causq.com/api/contact*" \
  "causq.com/api/subscribe*" \
  "causq.com/api/apply*" \
  "causq.com/api/roles*" \
  "www.causq.com/api/contact*" \
  "www.causq.com/api/subscribe*" \
  "www.causq.com/api/apply*" \
  "www.causq.com/api/roles*"
do
  curl -sS -X POST "https://api.cloudflare.com/client/v4/zones/$ZONE_ID/workers/routes" \
    -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"pattern\":\"$PATTERN\",\"script\":\"$SCRIPT_NAME\"}"
done
```

## 4. Rebuild the bundle

From `forms-worker/`:

```bash
npm install
npm run build:deploy
npm test
```

## 5. Smoke test (after upload)

```bash
curl -sS https://causq.com/api/contact/health
# {"ok":true}

curl -sS https://causq.com/api/contact \
  -H 'Content-Type: application/json' \
  -d '{"name":"Test","email":"you@example.com","company":"Example","message":"Hello"}'
```
