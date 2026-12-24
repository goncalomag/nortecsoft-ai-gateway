load("./medallion/_lib/db.js");

(async () => {
  const targetDb = obterDb();
  const src = targetDb.getCollection("bronze_projetos");
  const dst = targetDb.getCollection("silver_projetos");

  try {
    await dst.createIndex({ projetoId: 1 }, { unique: true });
  } catch (e) {
    if (e.codeName !== "IndexOptionsConflict" && e.code !== 85) throw e;
  }

  const strOrNull = (campo) => ({
    $let: {
      vars: {
        v: { $trim: { input: { $toString: { $ifNull: [campo, ""] } } } },
      },
      in: { $cond: [{ $eq: ["$$v", ""] }, null, "$$v"] },
    },
  });

  const pipeline = [
    {
      $project: {
        _id: 0,
        projetoId: {
          $trim: { input: { $toString: { $ifNull: ["$projetoId", ""] } } },
        },
        nome: { $trim: { input: { $toString: { $ifNull: ["$nome", ""] } } } },
        equipaId: strOrNull("$equipaId"),
        linguagemPrincipal: strOrNull("$linguagemPrincipal"),
        classificacaoDados: strOrNull("$classificacaoDados"),
        _silverAt: "$$NOW",
      },
    },
    { $match: { projetoId: { $ne: "" } } },
    {
      $merge: {
        into: "silver_projetos",
        on: "projetoId",
        whenMatched: "replace",
        whenNotMatched: "insert",
      },
    },
  ];

  await src.aggregate(pipeline).toArray();
  const total = await dst.countDocuments();
  printjson({
    ok: true,
    db: targetDb.getName(),
    colecao: "silver_projetos",
    total,
  });
})();
