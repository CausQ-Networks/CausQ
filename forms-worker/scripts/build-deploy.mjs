import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const deployDir = join(root, "deploy");
mkdirSync(deployDir, { recursive: true });

const result = await esbuild.build({
  absWorkingDir: root,
  entryPoints: ["src/index.js"],
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  outfile: join(deployDir, "worker.js"),
  external: ["cloudflare:sockets"],
  legalComments: "none",
  logLevel: "info",
});

if (result.errors.length) {
  process.exit(1);
}

const manifest = {
  name: "causq-forms",
  main_module: "worker.js",
  compatibility_date: "2025-01-01",
  compatibility_flags: [],
  bindings: {
    vars: {
      FROM_EMAIL: "hello@causq.com",
      FROM_NAME: "CausQ",
      NOTIFY_EMAIL: "hello@causq.com",
      SMTP_HOST: "smtp.zoho.in",
      SMTP_PORT: "465",
      SMTP_USER: "hello@causq.com",
      ML_GROUP_BRIEF: "189100009366488366",
      ML_GROUP_LEADS: "189100011485660699",
    },
    secrets: ["SMTP_PASSWORD", "MAILERLITE_API_KEY"],
  },
  routes: [
    { pattern: "causq.com/api/contact*", zone_name: "causq.com" },
    { pattern: "causq.com/api/subscribe*", zone_name: "causq.com" },
    { pattern: "causq.com/api/apply*", zone_name: "causq.com" },
    { pattern: "causq.com/api/roles*", zone_name: "causq.com" },
    { pattern: "www.causq.com/api/contact*", zone_name: "causq.com" },
    { pattern: "www.causq.com/api/subscribe*", zone_name: "causq.com" },
    { pattern: "www.causq.com/api/apply*", zone_name: "causq.com" },
    { pattern: "www.causq.com/api/roles*", zone_name: "causq.com" },
  ],
};

writeFileSync(join(deployDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log("Wrote forms-worker/deploy/worker.js and deploy/manifest.json");
