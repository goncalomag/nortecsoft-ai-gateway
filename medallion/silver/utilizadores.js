load("./medallion/_lib/db.js");

(async () => {
  const targetDb = obterDb();
  const src = targetDb.getCollection("bronze_utilizadores");
  const dst = targetDb.getCollection("silver_utilizadores");

  try {
    await dst.createIndex({ userId: 1 }, { unique: true });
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
        userId: {
          $trim: { input: { $toString: { $ifNull: ["$userId", ""] } } },
        },
        nome: { $trim: { input: { $toString: { $ifNull: ["$nome", ""] } } } },
        email: {
          $toLower: {
            $trim: { input: { $toString: { $ifNull: ["$email", ""] } } },
          },
        },
        equipaId: strOrNull("$equipaId"),
        perfil: strOrNull("$perfil"),
        dataEntrada: {
          $convert: {
            input: {
              $trim: {
                input: { $toString: { $ifNull: ["$dataEntrada", ""] } },
              },
            },
            to: "date",
            onError: null,
            onNull: null,
          },
        },
        _silverAt: "$$NOW",
      },
    },
    { $match: { userId: { $ne: "" } } },
    {
      $merge: {
        into: "silver_utilizadores",
        on: "userId",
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
    colecao: "silver_utilizadores",
    total,
  });
})();
