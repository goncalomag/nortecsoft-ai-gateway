const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const args = new Set(process.argv.slice(2));
const withBronze = args.has("--with-bronze");
const skipSemantic = args.has("--skip-semantic");
const dryRun = args.has("--dry-run");

const runner = path.join("medallion", "_lib", "run.js");

const etapas = [
  {
    nome: "Sync Ops -> Bronze",
    script: "medallion/sync-ops.js",
    opcional: false,
  },
  ...(withBronze
    ? [
        {
          nome: "Bronze Pedidos (CSV)",
          script: "medallion/bronze/pedidos.js",
          opcional: true,
        },
        {
          nome: "Bronze Avaliações (CSV)",
          script: "medallion/bronze/avaliacoes.js",
          opcional: true,
        },
      ]
    : []),
  {
    nome: "Silver Pedidos (incremental)",
    script: "medallion/silver/pedidos.js",
    opcional: false,
  },
  {
    nome: "Silver Avaliações (incremental)",
    script: "medallion/silver/avaliacoes.js",
    opcional: false,
  },
  {
    nome: "Gold Pedidos Enriquecidos (incremental)",
    script: "medallion/gold/pedidos_enriquecidos.js",
    opcional: false,
  },
  ...(!skipSemantic
    ? [
        {
          nome: "Semântica: Catálogo",
          script: "semantica/catalogo.js",
          opcional: false,
        },
        { nome: "Semântica: DQV", script: "semantica/dqv.js", opcional: false },
        {
          nome: "Semântica: Proveniência (PROV-O)",
          script: "semantica/proveniencia.js",
          opcional: false,
        },
      ]
    : []),
];

const ts = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const fmtMs = (ms) => `${(ms / 1000).toFixed(2)}s`;

function verificarScript(scriptPath) {
  const full = path.resolve(scriptPath);
  if (!fs.existsSync(full)) {
    throw new Error(`Ficheiro não encontrado: ${scriptPath}`);
  }
}

console.log("==========================================================");
console.log(`[${ts()}] INÍCIO DO FECHO DE DIA (NortecSoft Medallion)`);
console.log(
  `Opções: withBronze=${withBronze} | skipSemantic=${skipSemantic} | dryRun=${dryRun}`,
);
console.log("==========================================================\n");

const inicioTotal = Date.now();
const resumo = [];

for (let i = 0; i < etapas.length; i++) {
  const etapa = etapas[i];
  const prefixo = `[${i + 1}/${etapas.length}] ${etapa.nome}`;

  try {
    verificarScript(etapa.script);
  } catch (err) {
    console.error(`[${ts()}] ${prefixo} -> ERRO: ${err.message}`);
    process.exit(1);
  }

  console.log(`[${ts()}] ${prefixo} -> A executar (${etapa.script})...`);

  if (dryRun) {
    console.log(`[${ts()}] ${prefixo} -> [DRY-RUN] Ignorado.\n`);
    resumo.push({ etapa: etapa.nome, duracaoMs: 0, status: "dry-run" });
    continue;
  }

  const t0 = Date.now();
  const res = spawnSync(process.execPath, [runner, etapa.script], {
    stdio: "inherit",
    env: process.env,
  });
  const duracaoMs = Date.now() - t0;

  if (res.error) {
    console.error(`\n[${ts()}] ${prefixo} -> FALHOU (${res.error.message})`);
    process.exit(1);
  }

  if ((res.status ?? 1) !== 0) {
    console.error(
      `\n[${ts()}] ${prefixo} -> FALHOU (código ${res.status}) após ${fmtMs(duracaoMs)}`,
    );
    process.exit(res.status ?? 1);
  }

  console.log(`[${ts()}] ${prefixo} -> OK em ${fmtMs(duracaoMs)}\n`);
  resumo.push({ etapa: etapa.nome, duracaoMs, status: "ok" });
}

const totalMs = Date.now() - inicioTotal;
console.log("==========================================================");
console.log(`[${ts()}] FECHO DE DIA CONCLUÍDO em ${fmtMs(totalMs)}`);
console.table(
  resumo.map((r) => ({
    Etapa: r.etapa,
    Estado: r.status,
    Duração: fmtMs(r.duracaoMs),
  })),
);
console.log("==========================================================");
