const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const scriptArg = process.argv[2];
if (!scriptArg) {
  console.error("Uso: node medallion/_lib/run.js <caminho/script.js>");
  process.exit(1);
}

const candidatosEnv = [path.resolve("api/.env"), path.resolve(".env")];
const envPath = candidatosEnv.find((p) => fs.existsSync(p));
if (!envPath) {
  console.error("Não encontrei api/.env nem .env");
  process.exit(1);
}

const env = {};
for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
  const idx = trimmed.indexOf("=");
  const key = trimmed.slice(0, idx).trim();
  const val = trimmed
    .slice(idx + 1)
    .trim()
    .replace(/^["']|["']$/g, "");
  env[key] = val;
}

const uri = env.MONGODB_URI || env.MONGO_URI;
if (!uri) {
  console.error("Falta MONGODB_URI em " + envPath);
  process.exit(1);
}

const mongoshBin =
  process.env.MONGOSH_BIN ||
  "C:\\Users\\xipin\\AppData\\Local\\Programs\\mongosh\\mongosh.exe";

const res = spawnSync(mongoshBin, [uri, "--quiet", "--file", scriptArg], {
  stdio: "inherit",
  env: {
    ...process.env,
    DB_NAME: env.DB_NAME || "nortecsoft",
  },
});

process.exit(res.status ?? 1);
