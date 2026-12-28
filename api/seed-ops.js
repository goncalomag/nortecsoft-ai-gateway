// Bootstrap das coleções operacionais (ops_*) a partir da carga inicial Silver.
// Executar apenas 1 vez, ou quando precisar repor o estado das coleções ops_*.
//   node api/seed-ops.js
require("dotenv").config({
  path: require("path").join(__dirname, ".env"),
  quiet: true,
});
const { ligar, obterBd } = require("./lib/db");

function mesAtualChave() {
  const agora = new Date();
  const ano = agora.getUTCFullYear();
  const mes = String(agora.getUTCMonth() + 1).padStart(2, "0");
  return `${ano}-${mes}`;
}

async function seed() {
  await ligar();
  const db = obterBd();
  const mesRef = mesAtualChave();

  // 1. ops_equipas
  const equipas = await db.collection("silver_equipas").find({}).toArray();
  if (equipas.length > 0) {
    const opsEquipas = db.collection("ops_equipas");
    await opsEquipas.createIndex({ equipaId: 1 }, { unique: true });

    const ops = equipas.map((eq) => ({
      updateOne: {
        filter: { equipaId: eq.equipaId },
        update: {
          $set: {
            equipaId: eq.equipaId,
            nome: eq.nome ?? null,
            departamento: eq.departamento ?? null,
            orcamentoMensalEUR: Number(eq.orcamentoMensalEUR ?? 0),
            modelosAutorizados: Array.isArray(eq.modelosAutorizados)
              ? eq.modelosAutorizados
              : [],
            atualizadoEm: new Date(),
          },
          $setOnInsert: {
            consumoMesAtualEUR: 0,
            mesReferencia: mesRef,
          },
        },
        upsert: true,
      },
    }));
    await opsEquipas.bulkWrite(ops, { ordered: false });
  }

  // 2. ops_modelos
  const modelos = await db.collection("silver_modelos").find({}).toArray();
  if (modelos.length > 0) {
    const opsModelos = db.collection("ops_modelos");
    await opsModelos.createIndex({ modeloId: 1 }, { unique: true });

    const ops = modelos.map((m) => ({
      updateOne: {
        filter: { modeloId: m.modeloId },
        update: {
          $set: {
            modeloId: m.modeloId,
            nome: m.nome ?? null,
            fornecedor: m.fornecedor ?? null,
            precoInputPor1M: Number(
              m.precoInputPor1MTokensEUR ?? m.precoInputPor1M ?? 0,
            ),
            precoOutputPor1M: Number(
              m.precoOutputPor1MTokensEUR ?? m.precoOutputPor1M ?? 0,
            ),
            classificacaoMaxDados: m.classificacaoMaxDados ?? "interno",
            contextoMaxTokens: Number(m.contextoMaxTokens ?? 0),
            latenciaMediaMs: Number(m.latenciaMediaMs ?? 0),
            atualizadoEm: new Date(),
          },
        },
        upsert: true,
      },
    }));
    await opsModelos.bulkWrite(ops, { ordered: false });
  }

  // 3. ops_projetos
  const projetos = await db.collection("silver_projetos").find({}).toArray();
  if (projetos.length > 0) {
    const opsProjetos = db.collection("ops_projetos");
    await opsProjetos.createIndex({ projetoId: 1 }, { unique: true });

    const ops = projetos.map((p) => ({
      updateOne: {
        filter: { projetoId: p.projetoId },
        update: {
          $set: {
            projetoId: p.projetoId,
            nome: p.nome ?? null,
            equipaId: p.equipaId ?? null,
            linguagemPrincipal: p.linguagemPrincipal ?? null,
            classificacaoDados: p.classificacaoDados ?? "interno",
            atualizadoEm: new Date(),
          },
        },
        upsert: true,
      },
    }));
    await opsProjetos.bulkWrite(ops, { ordered: false });
  }

  // 4. Índices de cache e auditoria operacional
  await db
    .collection("ops_cache")
    .createIndex({ cacheKey: 1 }, { unique: true });
  await db.collection("ops_pedidos_log").createIndex({ dataHora: -1 });
  await db.collection("ops_pedidos_log").createIndex({ pedidoId: 1 });

  console.log(
    JSON.stringify({
      ok: true,
      mesReferencia: mesRef,
      equipas: equipas.length,
      modelos: modelos.length,
      projetos: projetos.length,
    }),
  );

  process.exit(0);
}

seed().catch((err) => {
  console.error("Erro no seed-ops:", err);
  process.exit(1);
});
