(() => {
  const obterDbLocal = () => {
    if (typeof obterDb === "function") return obterDb();
    const nomeDb =
      (typeof process !== "undefined" && process.env && process.env.DB_NAME) ||
      "nortecsoft";
    return db.getSiblingDB(nomeDb);
  };

  const targetDb = obterDbLocal();
  const gold = targetDb.getCollection("gold_pedidos_enriquecidos");
  const silverPedidos = targetDb.getCollection("silver_pedidos");
  const silverAvals = targetDb.getCollection("silver_avaliacoes");
  const stateCol = targetDb.getCollection("medallion_state");
  const outCol = targetDb.getCollection("semantic_dqv_snapshots");

  const geradoEm = new Date();
  const totalGold = gold.countDocuments();
  const totalSilverPedidos = silverPedidos.countDocuments();
  const totalSilverAvals = silverAvals.countDocuments();

  const pct = (parte, total) =>
    total > 0 ? Number(((parte / total) * 100).toFixed(2)) : 0;

  const porEstado = gold
    .aggregate([
      { $group: { _id: "$estado", total: { $sum: 1 } } },
      { $sort: { total: -1 } },
    ])
    .toArray()
    .map((r) => ({
      estado: r._id ?? "null",
      total: r.total,
      percentagem: pct(r.total, totalGold),
    }));

  const rejeitadosTotal =
    porEstado.find((e) => e.estado === "rejeitado")?.total ?? 0;

  const rejeicoesPorMotivo = gold
    .aggregate([
      { $match: { estado: "rejeitado" } },
      {
        $group: {
          _id: { $ifNull: ["$motivoRejeicao", "SEM_MOTIVO"] },
          total: { $sum: 1 },
        },
      },
      { $sort: { total: -1 } },
    ])
    .toArray()
    .map((r) => ({
      motivo: r._id,
      total: r.total,
      percentagemSobreRejeitados: pct(r.total, rejeitadosTotal),
      percentagemSobreTotalGold: pct(r.total, totalGold),
    }));

  const semEquipa = gold.countDocuments({ equipaId: "SEM_EQUIPA" });
  const semTemplate = gold.countDocuments({ templateId: "SEM_TEMPLATE" });
  const comDataHora = gold.countDocuments({ dataHora: { $ne: null } });
  const comTokensInput = gold.countDocuments({ tokensInput: { $ne: null } });
  const comCusto = gold.countDocuments({ custoEstimadoEUR: { $ne: null } });

  const watermarks = stateCol.find({}).toArray();

  const doc = {
    tipo: "AvaliacaoQualidadeDQV",
    padrao: "W3C DQV (adaptado)",
    geradoEm,
    baseDados: targetDb.getName(),
    volumetria: {
      silver_pedidos: totalSilverPedidos,
      silver_avaliacoes: totalSilverAvals,
      gold_pedidos_enriquecidos: totalGold,
    },
    completudeGold: {
      equipaResolvidaPct: pct(totalGold - semEquipa, totalGold),
      templateResolvidoPct: pct(totalGold - semTemplate, totalGold),
      dataHoraPct: pct(comDataHora, totalGold),
      tokensInputPct: pct(comTokensInput, totalGold),
      custoEstimadoEURPct: pct(comCusto, totalGold),
      contagensFallback: { semEquipa, semTemplate },
    },
    distribuicaoEstadoGold: porEstado,
    rejeicoesPorMotivo,
    frescuraWatermarks: watermarks,
  };

  const res = outCol.insertOne(doc);

  printjson({
    ok: true,
    db: targetDb.getName(),
    colecao: "semantic_dqv_snapshots",
    insertedId: res.insertedId,
    totalGold,
    completudeGold: doc.completudeGold,
    rejeicoesPorMotivoCount: rejeicoesPorMotivo.length,
  });
})();
