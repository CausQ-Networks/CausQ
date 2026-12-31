# CausQ

Marketing website for **CausQ**, a consultancy that helps technology and security
leaders make the enterprise **AI-native**, **modernize the network** it runs on,
and stay **secure for the quantum era**, pitched as one integrated system, not
three disconnected programs. Engineer-led, vendor-agnostic, global / remote-first.

Positioning pillars: **AI & Intelligent Operations**, **Network Modernization**,
**Quantum-era Security**, plus a bench of specialised capabilities (Cybersecurity
& SOC, SASE, Identity & Zero Trust, Data Center & AI Fabric) and Consulting &
Advisory.

Brand accent is the signal teal `#06B6D4` on a near-white paper / deep-night
palette. Type: *Albert Sans* (display), *Hanken Grotesk* (body), *IBM Plex Mono*
(kickers / labels).

## Structure

```
CausQ/
├── index.html              Home
├── what-we-do.html         Capabilities (AI · Network · Quantum + specialised bench)
├── what-we-think.html      Insights / thought leadership
├── who-we-are.html         Company, values, leadership
├── consulting-advisory.html  Consulting & Advisory
├── xsiam-xsoar.html        Cortex XSIAM/XSOAR capability page
├── careers.html            Open roles + application form
├── contact.html            Book-a-briefing form
├── refunds.html            Cancellation & Refund policy (payment-gateway compliance)
├── pitch.html              Unlisted one-page pitch (noindex)
├── pitch-deck.html         Unlisted 16:9 deck with client-side PPTX export (noindex)
├── assets/
│   ├── css/styles.css      Shared, CSS-variable-driven design system
│   ├── js/main.js          Shared behaviour (nav/footer injection, forms, reveals)
│   └── img/                Optimized images (_source/ holds originals)
├── worker/                 Legacy MailerLite/MailerSend forms Worker source
├── forms-worker/           Deploy bundle for Worker "causq-forms" (Zoho SMTP)
├── portal/                 Client portal app (Next.js + Supabase), deploys separately
└── backend/                Rust (Axum) API + SQLite — LOCAL DEV ONLY, not production
```

## View the site

Open `index.html` in a browser. It is a dependency-free static site (hand-written
HTML + one shared CSS file + a small JS file, no build step, no framework). Shared
chrome is injected into `<div id="nav-mount">` and `<div id="footer-mount">` by
`assets/js/main.js`.

## Architecture

- **Frontend:** static HTML/CSS/modern JS. Served from **cPanel** (Namecheap),
  fronted by **Cloudflare** CDN.
- **Forms / email:** a **Cloudflare Worker** (`worker/`) backed by **MailerSend**
  (transactional) and **MailerLite** (contact store / nurture), with Turnstile
  CAPTCHA. The Rust app in `backend/` is local-dev only; the Worker is production.
- **Client portal:** a separate **Next.js + Supabase** app in `portal/`
  (`portal.causq.com`), deployed via its own GitHub Action.
- **Prospecting (internal):** private UI at `causq.com/prospecting/` plus the
  `causq-prospecting` Worker and D1 database. See **Prospecting pipeline** below.

## Deploy

The site and the Worker are **two independent pipelines**:

- **Static site:** push to GitHub `main`; the live cPanel docroot (itself a git
  clone) pulls from there. After changing `styles.css` or `main.js`, bump the
  `?v=` query on the `<link>`/`<script>` tags or Cloudflare serves stale assets.
- **Worker:** `cd worker && wrangler deploy` (direct to Cloudflare, does not go
  through GitHub).

See the in-repo `causq-deployment` skill and `CLAUDE.md` for the full operations
runbook, account inventory, and conventions (including the standing no-em-dashes
copy rule and the go-global, no-geographic-targeting rule).

## Prospecting pipeline

Internal outbound tool at `/prospecting`. Modeled as a later multi-tenant product:
every D1 row carries `workspace_id`. Phase 1 UI is single-workspace (`ws_causq`).
The public marketing site and the forms Worker (`causq.com/api/contact` etc.) are
unchanged. The prospecting API lives on a **separate** Worker at
`causq.com/api/prospecting/*`.

Do not merge this to `main` until you are ready for the static UI to deploy.
Merging deploys the HTML/CSS/JS. The Worker and D1 still need a manual deploy.

### Local run (sample data)

```bash
# API + D1
cd prospecting-worker
cp .dev.vars.example .dev.vars
npm install
npx wrangler d1 migrations apply causq-prospecting --local
npx wrangler dev --port 8788

# UI (another terminal, from the repo root)
python3 -m http.server 8080
# open http://127.0.0.1:8080/prospecting/
```

Without Worker secrets the app seeds sample leads, mocks LLM output, and mocks
Zoho SMTP. Use **Run demo flow** on the dashboard to walk website → ICP → score
→ draft → approve → mocked send → mocked Cal.com booking.

### Production deploy

1. **Create D1** (once):
   ```bash
   cd prospecting-worker
   npx wrangler d1 create causq-prospecting
   ```
   Paste the returned `database_id` into `prospecting-worker/wrangler.toml`.

2. **Apply migrations**:
   ```bash
   npx wrangler d1 migrations apply causq-prospecting --remote
   ```

3. **Set Worker secrets** (never commit these):
   ```bash
   npx wrangler secret put LLM_API_KEY
   npx wrangler secret put SMTP_PASSWORD
   npx wrangler secret put CAL_WEBHOOK_SECRET
   npx wrangler secret put APOLLO_API_KEY          # optional
   npx wrangler secret put CRUSTDATA_API_KEY       # optional
   npx wrangler secret put MAILERSEND_API_KEY      # optional alternate provider
   ```
   Outbound prospecting mail defaults to Zoho SMTP (`smtp.zoho.in:465`) as
   `hello@causq.com`. `SMTP_PASSWORD` is a Zoho app-specific password.
   Optional vars in `wrangler.toml`: `EMAIL_PROVIDER` (`zoho_smtp` or
   `mailersend`), `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `LLM_PROVIDER`,
   `LLM_MODEL`, `CAL_BOOKING_URL`, `TEAM_DOMAIN`.

4. **Deploy the Worker**:
   ```bash
   npx wrangler deploy
   ```
   Or upload the committed bundle in `prospecting-worker/deploy/` with the
   Cloudflare REST API. See `prospecting-worker/deploy/README.md`.
   Confirm the route `causq.com/api/prospecting/*` is attached. It is more
   specific than the forms Worker route `causq.com/api/*`.

5. **Deploy the static UI** by merging to `main` (or copying `prospecting/`
   through the existing cPanel path). `.cpanel.yml` already copies those files.

6. **Cloudflare Access (Zero Trust)** so only the CausQ team can open the tool:
   1. Cloudflare dashboard → **Zero Trust** → **Access controls** → **Applications**.
   2. **Create new application** → **Self-hosted**.
   3. Add public hostname destinations:
      - `causq.com` path `/prospecting*`
      - `causq.com` path `/api/prospecting*`
   4. Add an Allow policy for CausQ team emails (or the `@causq.com` domain).
   5. On the same application, **Destinations** → **Public path overrides**:
      - `/api/prospecting/webhooks/calcom`
      - `/api/prospecting/unsubscribe`
      - `/api/prospecting/health`
   6. Copy the application **AUD** tag and your team domain
      (`https://<team>.cloudflareaccess.com`).
   7. Put them on the Worker (vars or secrets) and redeploy:
      ```bash
      npx wrangler secret put ACCESS_AUD
      npx wrangler secret put TEAM_DOMAIN
      ```
      `TEAM_DOMAIN` must be the full issuer URL, for example
      `https://causq.cloudflareaccess.com`.
   8. The Worker rejects `/api/prospecting/*` requests that lack a valid
      `Cf-Access-Jwt-Assertion` JWT, except the public webhook, unsubscribe, and
      health paths.

7. **Cal.com webhook**:
   1. Cal.com → Settings → Developer → Webhooks → New webhook.
   2. URL: `https://causq.com/api/prospecting/webhooks/calcom`
   3. Event: `BOOKING_CREATED` (optionally `BOOKING_RESCHEDULED` is ignored in v1).
   4. Secret: the same value stored as `CAL_WEBHOOK_SECRET`.
   5. The Worker checks `X-Cal-Signature-256` (HMAC-SHA256 hex of the raw body)
      and marks the matching lead **Booked** by attendee email.

Until Access is configured, keep `ACCESS_AUD` / `TEAM_DOMAIN` unset only in local
dev (`.dev.vars` has `ACCESS_DEV_BYPASS=1`). Production fails closed without them.

## Recent changes

- **Homepage v2 redesign, then reverted (2026-06-12 / 13).** A "Live Grid"
  dark-mode homepage (dark canvas, electric teal, word-cycling headline, animated
  SVG grid, ticker marquee, console cards) was built on `index.html` and shipped as
  an additive CSS/JS layer that left the inner pages untouched. After review it was
  reverted to the prior v1 design. The redesign is preserved in history at commit
  `3bcac8e` / tag `design-v1-checkpoint`.
- **Cancellation & Refund policy page** added for payment-gateway compliance.
- **Client portal Milestone 2** shipped: dashboard + notifications, full invoice
  lifecycle, projects/tasks with health, lightweight CRM, and a staff metrics
  dashboard.
