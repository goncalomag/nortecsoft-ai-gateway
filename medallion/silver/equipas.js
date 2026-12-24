load("./medallion/_lib/db.js");

(async () => {
  const targetDb = obterDb();
  const src = targetDb.getCollection("bronze_equipas");
  const dst = targetDb.getCollection("silver_equipas");

  try {
    await dst.createIndex({ equipaId: 1 }, { unique: true });
  } catch (e) {
    if (e.codeName !== "IndexOptionsConflict" && e.code !== 85) throw e;
  }

  const pipeline = [
    {
      $project: {
        _id: 0,
        equipaId: {
          $trim: { input: { $toString: { $ifNull: ["$equipaId", ""] } } },
        },
        nome: { $trim: { input: { $toString: { $ifNull: ["$nome", ""] } } } },
        departamento: {
          $trim: { input: { $toString: { $ifNull: ["$departamento", ""] } } },
        },
        orcamentoMensalEUR: {
          $convert: {
            input: {
              $replaceAll: {
                input: {
                  $trim: {
                    input: {
                      $toString: { $ifNull: ["$orcamentoMensalEUR", ""] },
                    },
                  },
                },
                find: ",",
                replacement: ".",
              },
            },
            to: "double",
            onError: null,
            onNull: null,
          },
        },
        modelosAutorizados: {
          $filter: {
            input: {
              $map: {
                input: {
                  $split: [
                    {
                      $trim: {
                        input: {
                          $toString: { $ifNull: ["$modelosAutorizados", ""] },
                        },
                      },
                    },
                    "|",
                  ],
                },
                as: "m",
                in: { $trim: { input: "$$m" } },
              },
            },
            as: "m",
            cond: { $ne: ["$$m", ""] },
          },
        },
        _silverAt: "$$NOW",
      },
    },
    { $match: { equipaId: { $ne: "" } } },
    {
      $merge: {
        into: "silver_equipas",
        on: "equipaId",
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
    colecao: "silver_equipas",
    total,
  });
})();
