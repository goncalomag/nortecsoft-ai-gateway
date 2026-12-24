load("./medallion/_lib/db.js");

(async () => {
  const targetDb = obterDb();
  const src = targetDb.getCollection("bronze_modelos");
  const dst = targetDb.getCollection("silver_modelos");

  try {
    await dst.createIndex({ modeloId: 1 }, { unique: true });
  } catch (e) {
    if (e.codeName !== "IndexOptionsConflict" && e.code !== 85) throw e;
  }

  const numExpr = (campo) => ({
    $convert: {
      input: {
        $replaceAll: {
          input: { $trim: { input: { $toString: { $ifNull: [campo, ""] } } } },
          find: ",",
          replacement: ".",
        },
      },
      to: "double",
      onError: null,
      onNull: null,
    },
  });

  const pipeline = [
    {
      $project: {
        _id: 0,
        modeloId: {
          $trim: { input: { $toString: { $ifNull: ["$modeloId", ""] } } },
        },
        nome: { $trim: { input: { $toString: { $ifNull: ["$nome", ""] } } } },
        fornecedor: {
          $trim: { input: { $toString: { $ifNull: ["$fornecedor", ""] } } },
        },
        precoInputPor1MTokensEUR: numExpr("$precoInputPor1MTokensEUR"),
        precoOutputPor1MTokensEUR: numExpr("$precoOutputPor1MTokensEUR"),
        contextoMaxTokens: numExpr("$contextoMaxTokens"),
        classificacaoMaxDados: {
          $trim: {
            input: { $toString: { $ifNull: ["$classificacaoMaxDados", ""] } },
          },
        },
        latenciaMediaMs: numExpr("$latenciaMediaMs"),
        _silverAt: "$$NOW",
      },
    },
    { $match: { modeloId: { $ne: "" } } },
    {
      $merge: {
        into: "silver_modelos",
        on: "modeloId",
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
    colecao: "silver_modelos",
    total,
  });
})();
