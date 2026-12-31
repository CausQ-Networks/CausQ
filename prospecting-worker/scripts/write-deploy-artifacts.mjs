import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const deployDir = join(root, "deploy");
const bundleDir = join(deployDir, "bundle");
mkdirSync(deployDir, { recursive: true });

const bundleFiles = existsSync(bundleDir) ? readdirSync(bundleDir) : [];
const moduleFile = bundleFiles.find((name) => name.endsWith(".js") && !name.endsWith(".js.map"));
if (!moduleFile) {
  throw new Error("No bundled JS found in deploy/bundle. Run wrangler deploy --dry-run --outdir deploy/bundle first.");
}

const bundled = readFileSync(join(bundleDir, moduleFile), "utf8").replace(/\n\/\/# sourceMappingURL=.*\s*$/, "\n");
writeFileSync(join(deployDir, "worker.js"), bundled);

const migrationsDir = join(root, "migrations");
const migrationFiles = readdirSync(migrationsDir)
  .filter((name) => name.endsWith(".sql"))
  .sort();
const schema = [
  "-- Combined D1 schema for causq-prospecting.",
  "-- Safe to run once on an empty database.",
  "-- Source migrations, in order:",
  ...migrationFiles.map((name) => `--   ${name}`),
  "",
  ...migrationFiles.map((name) => `-- >>> ${name}\n${readFileSync(join(migrationsDir, name), "utf8").trim()}\n`),
].join("\n");
writeFileSync(join(deployDir, "schema.sql"), schema);

const manifest = {
  name: "causq-prospecting",
  main_module: "worker.js",
  compatibility_date: "2025-01-01",
  compatibility_flags: [],
  bindings: {
    d1: [
      {
        name: "DB",
        database_name: "causq-prospecting",
        database_id: "REPLACE_WITH_D1_DATABASE_ID",
      },
    ],
    vars: {
      FROM_EMAIL: "hello@causq.com",
      FROM_NAME: "CausQ",
      NOTIFY_EMAIL: "hello@causq.com",
      CAL_BOOKING_URL: "https://cal.com/causq/30min",
      LLM_PROVIDER: "openai",
      LLM_MODEL: "gpt-4o-mini",
      LLM_BASE_URL: "https://api.openai.com/v1",
      DEFAULT_WORKSPACE_ID: "ws_causq",
      DAILY_SEND_CAP: "40",
      EMAIL_PROVIDER: "zoho_smtp",
      SMTP_HOST: "smtp.zoho.in",
      SMTP_PORT: "465",
      SMTP_USER: "hello@causq.com",
      TEAM_DOMAIN: "https://causq.cloudflareaccess.com",
      ACCESS_REQUIRED: "true",
      ACCESS_AUD: "b1779f470feda32b263a16c0886a14033a48f67201a308e327616581f13441d9",
      ACCESS_EXTRA_ISSUERS: "https://emaanwelfaretrust.cloudflareaccess.com",
    },
    secrets: [
      "LLM_API_KEY",
      "SMTP_PASSWORD",
      "MAILERSEND_API_KEY",
      "CAL_WEBHOOK_SECRET",
      "APOLLO_API_KEY",
      "CRUSTDATA_API_KEY",
    ],
  },
  routes: [
    {
      pattern: "causq.com/api/prospecting/*",
      zone_name: "causq.com",
    },
  ],
  crons: ["0 8 * * 1-5", "*/15 7-18 * * 1-5"],
};

writeFileSync(join(deployDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Wrote deploy/worker.js from ${moduleFile}`);
console.log("Wrote deploy/manifest.json and deploy/schema.sql");
