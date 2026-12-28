load("./medallion/_lib/db.js");

(async () => {
  const targetDb = obterDb();
  const src = targetDb.getCollection("bronze_avaliacoes");
  const dst = targetDb.getCollection("silver_avaliacoes");
  const stateCol = targetDb.getCollection("medallion_state");

  const fullRefresh = String(process.env.FULL_REFRESH || "") === "1";
  const stateId = "silver_avaliacoes";
  const prevState = fullRefresh
    ? null
    : await stateCol.findOne({ _id: stateId });
  const watermark = prevState?.ultimaDataHora
    ? new Date(prevState.ultimaDataHora)
    : null;

  try {
    await dst.createIndex({ _ficheiro: 1, _linha: 1 }, { unique: true });
    await dst.createIndex({ pedidoId: 1 });
    await dst.createIndex({ resultado: 1 });
    await dst.createIndex({ _silverAt: 1 });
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

  const matchIncremental = watermark
    ? [
        {
          $match: {
            $expr: {
              $gte: [
                {
                  $convert: {
                    input: "$dataHora",
                    to: "date",
                    onError: new Date(0),
                    onNull: new Date(0),
                  },
                },
                new Date(watermark.getTime() - 1000),
              ],
            },
          },
        },
      ]
    : [];

  const pipeline = [
    ...matchIncremental,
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

  const candidatos = watermark
    ? await src.aggregate([...matchIncremental, { $count: "n" }]).toArray()
    : [];
  await src.aggregate(pipeline).toArray();

  const maxDoc = await dst
    .find({ dataHora: { $ne: null } }, { _id: 0, dataHora: 1 })
    .sort({ dataHora: -1 })
    .limit(1)
    .toArray();

  const novoWatermark = maxDoc[0]?.dataHora || watermark || new Date();
  await stateCol.updateOne(
    { _id: stateId },
    { $set: { ultimaDataHora: novoWatermark, atualizadoEm: new Date() } },
    { upsert: true },
  );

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
    modo: watermark ? "incremental" : "full",
    watermarkAnterior: watermark,
    novoWatermark,
    candidatosBronze: watermark ? (candidatos[0]?.n ?? 0) : total,
    total,
    porResultado,
  });
})();
