load("./medallion/_lib/db.js");

(async () => {
  const { lerCsv } = require("./medallion/_lib/csv.js");
  const targetDb = obterDb();
  const col = targetDb.getCollection("bronze_pedidos");

  const ficheiro = "dados/pedidos.csv";
  const linhas = lerCsv(ficheiro);
  const agora = new Date();

  try {
    await col.createIndex({ pedidoId: 1 }, { unique: true });
  } catch (e) {
    if (e.codeName !== "IndexOptionsConflict" && e.code !== 85) throw e;
  }

  const tamanhoLote = 1000;
  let gravados = 0;

  for (let i = 0; i < linhas.length; i += tamanhoLote) {
    const lote = linhas.slice(i, i + tamanhoLote);
    const ops = lote.map((row) => {
      const doc = {
        ...row,
        _ficheiro: ficheiro,
        _ingestedAt: agora,
      };
      return {
        replaceOne: {
          filter: { pedidoId: doc.pedidoId },
          replacement: doc,
          upsert: true,
        },
      };
    });

    const res = await col.bulkWrite(ops, { ordered: false });
    gravados +=
      (res.upsertedCount || 0) +
      (res.modifiedCount || 0) +
      (res.matchedCount || 0);
  }

  const total = await col.countDocuments();
  printjson({
    ok: true,
    db: targetDb.getName(),
    colecao: "bronze_pedidos",
    linhasLidas: linhas.length,
    gravados,
    total,
  });
})();
