load("./medallion/_lib/db.js");

(async () => {
  const targetDb = obterDb();
  const src = targetDb.getCollection("bronze_avaliacoes");
  const dst = targetDb.getCollection("silver_avaliacoes");

  try {
    await dst.createIndex({ _ficheiro: 1, _linha: 1 }, { unique: true });
    await dst.createIndex({ pedidoId: 1 });
    await dst.createIndex({ resultado: 1 });
  } catch (e) {
    if (e.codeName !== "IndexOptionsConflict" && e.code !== 85) throw e;
  }

  const numOrNull = (campo) => ({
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
        pedidoId: {
          $trim: { input: { $toString: { $ifNull: ["$pedidoId", ""] } } },
        },
        dataHora: {
          $convert: {
            input: {
              $trim: { input: { $toString: { $ifNull: ["$dataHora", ""] } } },
            },
            to: "date",
            onError: null,
            onNull: null,
          },
        },
        resultado: {
          $toLower: {
            $trim: { input: { $toString: { $ifNull: ["$resultado", ""] } } },
          },
        },
        testesGerados: numOrNull("$testesGerados"),
        testesPassaram: numOrNull("$testesPassaram"),
        _ficheiro: {
          $trim: { input: { $toString: { $ifNull: ["$_ficheiro", ""] } } },
        },
        _linha: "$_linha",
        _silverAt: "$$NOW",
      },
    },
    { $match: { pedidoId: { $ne: "" } } },
    {
      $merge: {
        into: "silver_avaliacoes",
        on: ["_ficheiro", "_linha"],
        whenMatched: "replace",
        whenNotMatched: "insert",
      },
    },
  ];

  await src.aggregate(pipeline).toArray();
  const total = await dst.countDocuments();
  const porResultado = await dst
    .aggregate([
      { $group: { _id: "$resultado", total: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ])
    .toArray();

  printjson({
    ok: true,
    db: targetDb.getName(),
    colecao: "silver_avaliacoes",
    total,
    porResultado,
  });
})();
