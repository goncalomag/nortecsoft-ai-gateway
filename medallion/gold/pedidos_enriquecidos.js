load("./medallion/_lib/db.js");

(async () => {
  const targetDb = obterDb();
  const src = targetDb.getCollection("silver_pedidos");
  const avalsCol = targetDb.getCollection("silver_avaliacoes");
  const dst = targetDb.getCollection("gold_pedidos_enriquecidos");
  const stateCol = targetDb.getCollection("medallion_state");

  const fullRefresh = String(process.env.FULL_REFRESH || "") === "1";
  const stateId = "gold_pedidos_enriquecidos";
  const prevState = fullRefresh
    ? null
    : await stateCol.findOne({ _id: stateId });
  const watermark = prevState?.ultimaSilverAt
    ? new Date(prevState.ultimaSilverAt)
    : null;

  try {
    await dst.createIndex({ pedidoId: 1 }, { unique: true });
    await dst.createIndex({ equipaId: 1 });
    await dst.createIndex({ modeloId: 1 });
    await dst.createIndex({ estado: 1 });
    await dst.createIndex({ dataHora: -1 });
    await src.createIndex({ _silverAt: 1 });
    await avalsCol.createIndex({ _silverAt: 1 });
  } catch (e) {
    if (e.codeName !== "IndexOptionsConflict" && e.code !== 85) throw e;
  }

  const matchIncremental = [];
  if (watermark) {
    const corte = new Date(watermark.getTime() - 1000);
    const idsAvaliacoes = await avalsCol.distinct("pedidoId", {
      _silverAt: { $gte: corte },
    });

    if (idsAvaliacoes.length > 0) {
      const idsPedidosAlterados = await src.distinct("pedidoId", {
        _silverAt: { $gte: corte },
      });
      const idsAlvo = [...new Set([...idsPedidosAlterados, ...idsAvaliacoes])];
      matchIncremental.push({
        $match: { pedidoId: { $in: idsAlvo } },
      });
    } else {
      matchIncremental.push({
        $match: { _silverAt: { $gte: corte } },
      });
    }
  }

  const pipeline = [
    ...matchIncremental,
    {
      $lookup: {
        from: "silver_projetos",
        localField: "projetoId",
        foreignField: "projetoId",
        as: "projetoDoc",
      },
    },
    { $unwind: { path: "$projetoDoc", preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: "silver_utilizadores",
        localField: "userId",
        foreignField: "userId",
        as: "userDoc",
      },
    },
    { $unwind: { path: "$userDoc", preserveNullAndEmptyArrays: true } },
    {
      $addFields: {
        equipaIdResolvido: {
          $ifNull: ["$projetoDoc.equipaId", "$userDoc.equipaId"],
        },
      },
    },
    {
      $lookup: {
        from: "silver_equipas",
        localField: "equipaIdResolvido",
        foreignField: "equipaId",
        as: "equipaDoc",
      },
    },
    { $unwind: { path: "$equipaDoc", preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: "silver_modelos",
        localField: "modeloId",
        foreignField: "modeloId",
        as: "modeloDoc",
      },
    },
    { $unwind: { path: "$modeloDoc", preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: "silver_templates",
        let: { tarefa: "$tipoTarefaChave", ver: "$templateVersaoChave" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$tipoTarefaChave", "$$tarefa"] },
                  { $eq: ["$versaoChave", "$$ver"] },
                ],
              },
            },
          },
          { $limit: 1 },
        ],
        as: "templateDoc",
      },
    },
    { $unwind: { path: "$templateDoc", preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: "silver_avaliacoes",
        localField: "pedidoId",
        foreignField: "pedidoId",
        as: "avals",
      },
    },
    {
      $addFields: {
        avaliacoesCount: { $size: "$avals" },
        ultimoResultadoAvaliacao: {
          $let: {
            vars: {
              ordenadas: {
                $sortArray: {
                  input: "$avals",
                  sortBy: { dataHora: -1, _linha: -1 },
                },
              },
            },
            in: {
              $ifNull: [{ $arrayElemAt: ["$$ordenadas.resultado", 0] }, null],
            },
          },
        },
        testesGeradosTotal: { $sum: "$avals.testesGerados" },
        testesPassaramTotal: { $sum: "$avals.testesPassaram" },
        custoEstimadoEUR: {
          $cond: [
            { $eq: ["$estado", "cache"] },
            0,
            {
              $add: [
                {
                  $multiply: [
                    { $divide: [{ $ifNull: ["$tokensInput", 0] }, 1000000] },
                    { $ifNull: ["$modeloDoc.precoInputPor1MTokensEUR", 0] },
                  ],
                },
                {
                  $multiply: [
                    { $divide: [{ $ifNull: ["$tokensOutput", 0] }, 1000000] },
                    { $ifNull: ["$modeloDoc.precoOutputPor1MTokensEUR", 0] },
                  ],
                },
              ],
            },
          ],
        },
      },
    },
    {
      $project: {
        _id: 0,
        pedidoId: 1,
        dataHora: 1,
        estado: 1,
        motivoRejeicao: 1,
        tipoTarefa: 1,
        tipoTarefaChave: 1,
        linguagem: 1,
        resumo: 1,
        tokensInput: 1,
        tokensOutput: 1,
        latenciaMs: 1,
        custoEstimadoEUR: { $round: ["$custoEstimadoEUR", 6] },
        userId: 1,
        utilizadorNome: "$userDoc.nome",
        utilizadorPerfil: "$userDoc.perfil",
        projetoId: 1,
        projetoNome: "$projetoDoc.nome",
        classificacaoDados: "$projetoDoc.classificacaoDados",
        equipaId: { $ifNull: ["$equipaIdResolvido", "SEM_EQUIPA"] },
        equipaNome: { $ifNull: ["$equipaDoc.nome", "Sem equipa"] },
        departamento: "$equipaDoc.departamento",
        orcamentoMensalEUR: "$equipaDoc.orcamentoMensalEUR",
        modeloId: 1,
        modeloNome: "$modeloDoc.nome",
        fornecedor: "$modeloDoc.fornecedor",
        templateId: { $ifNull: ["$templateDoc.templateId", "SEM_TEMPLATE"] },
        templateVersao: 1,
        avaliacoesCount: 1,
        ultimoResultadoAvaliacao: 1,
        testesGeradosTotal: 1,
        testesPassaramTotal: 1,
        _goldAt: "$$NOW",
      },
    },
    {
      $merge: {
        into: "gold_pedidos_enriquecidos",
        on: "pedidoId",
        whenMatched: "replace",
        whenNotMatched: "insert",
      },
    },
  ];

  const candidatos = watermark
    ? await src.aggregate([...matchIncremental, { $count: "n" }]).toArray()
    : [];
  await src.aggregate(pipeline, { allowDiskUse: true }).toArray();

  const maxSilver = await src
    .find({ _silverAt: { $ne: null } }, { _id: 0, _silverAt: 1 })
    .sort({ _silverAt: -1 })
    .limit(1)
    .toArray();

  const novoWatermark = maxSilver[0]?._silverAt || watermark || new Date();
  await stateCol.updateOne(
    { _id: stateId },
    { $set: { ultimaSilverAt: novoWatermark, atualizadoEm: new Date() } },
    { upsert: true },
  );

  const total = await dst.countDocuments();
  const semEquipa = await dst.countDocuments({ equipaId: "SEM_EQUIPA" });
  const semTemplate = await dst.countDocuments({ templateId: "SEM_TEMPLATE" });

  printjson({
    ok: true,
    db: targetDb.getName(),
    colecao: "gold_pedidos_enriquecidos",
    modo: watermark ? "incremental" : "full",
    watermarkAnterior: watermark,
    novoWatermark,
    candidatosSilver: watermark ? (candidatos[0]?.n ?? 0) : total,
    total,
    semEquipa,
    semTemplate,
  });
})();
