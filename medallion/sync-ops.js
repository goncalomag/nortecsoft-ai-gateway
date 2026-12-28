load("./medallion/_lib/db.js");

(async () => {
  const targetDb = obterDb();
  const agora = new Date();

  const opsPedidos = targetDb.getCollection("ops_pedidos_log");
  const opsAvaliacoes = targetDb.getCollection("ops_avaliacoes");

  const bronzePedidos = targetDb.getCollection("bronze_pedidos");
  const bronzeAvaliacoes = targetDb.getCollection("bronze_avaliacoes");

  // Garantir índices base nas coleções Bronze
  try {
    await bronzePedidos.createIndex({ pedidoId: 1 }, { unique: true });
    await bronzeAvaliacoes.createIndex({ pedidoId: 1 });
    await bronzeAvaliacoes.createIndex(
      { _ficheiro: 1, _linha: 1 },
      { unique: true },
    );
  } catch (e) {
    if (e.codeName !== "IndexOptionsConflict" && e.code !== 85) throw e;
  }

  // 1) Sincronizar ops_pedidos_log -> bronze_pedidos (upsert por pedidoId)
  const pedidosCursor = await opsPedidos
    .find({ pedidoId: { $exists: true, $ne: null, $ne: "" } })
    .toArray();

  let pedidosSynced = 0;
  if (pedidosCursor.length > 0) {
    const bulkPedidos = pedidosCursor.map((doc) => {
      const p = doc.pedido || {};
      const r = doc.resposta || {};

      const bronzeDoc = {
        pedidoId: doc.pedidoId,
        dataHora: doc.dataHora || agora,
        userId: p.userId ?? doc.userId ?? null,
        projetoId: p.projetoId ?? doc.projetoId ?? null,
        tipoTarefa: p.tipoTarefa ?? doc.tipoTarefa ?? null,
        linguagem: p.linguagem ?? doc.linguagem ?? null,
        modeloId: r.modeloId ?? doc.modeloId ?? p.modeloId ?? null,
        templateVersao: p.templateVersao ?? doc.templateVersao ?? "",
        tokensInput: r.tokensInput ?? doc.tokensInput ?? null,
        tokensOutput: r.tokensOutput ?? doc.tokensOutput ?? null,
        latenciaMs: r.latenciaMs ?? doc.latenciaMs ?? null,
        estado: doc.estado ?? null,
        motivoRejeicao: doc.motivoRejeicao ?? doc.motivo ?? null,
        resumo: p.resumo ?? r.resumo ?? doc.resumo ?? null,
        // Metadados de linhagem
        _ficheiro: "api://ops_pedidos_log",
        _origem: "api_gateway",
        _opsId: String(doc._id),
        _ingestedAt: agora,
      };

      return {
        replaceOne: {
          filter: { pedidoId: bronzeDoc.pedidoId },
          replacement: bronzeDoc,
          upsert: true,
        },
      };
    });

    const resPed = await bronzePedidos.bulkWrite(bulkPedidos, {
      ordered: false,
    });
    pedidosSynced =
      (resPed.upsertedCount || 0) +
      (resPed.modifiedCount || 0) +
      (resPed.matchedCount || 0);
  }

  // 2) Sincronizar ops_avaliacoes -> bronze_avaliacoes (upsert por _ficheiro + _linha)
  const avalsCursor = await opsAvaliacoes
    .find({ pedidoId: { $exists: true, $ne: null, $ne: "" } })
    .toArray();

  let avaliacoesSynced = 0;
  if (avalsCursor.length > 0) {
    const bulkAvals = avalsCursor.map((doc) => {
      const m = doc.metricasTestes || {};
      const bronzeDoc = {
        pedidoId: doc.pedidoId,
        dataHora: doc.dataHora || agora,
        resultado: doc.resultado ?? null,
        testesGerados: m.testesGerados ?? doc.testesGerados ?? null,
        testesPassaram: m.testesPassaram ?? doc.testesPassaram ?? null,
        comentario: doc.comentario ?? null,
        // Chave idempotente esperada pelo silver_avaliacoes.js
        _ficheiro: "api://ops_avaliacoes",
        _linha: String(doc._id),
        _origem: "api_gateway",
        _ingestedAt: agora,
      };

      return {
        replaceOne: {
          filter: {
            _ficheiro: bronzeDoc._ficheiro,
            _linha: bronzeDoc._linha,
          },
          replacement: bronzeDoc,
          upsert: true,
        },
      };
    });

    const resAval = await bronzeAvaliacoes.bulkWrite(bulkAvals, {
      ordered: false,
    });
    avaliacoesSynced =
      (resAval.upsertedCount || 0) +
      (resAval.modifiedCount || 0) +
      (resAval.matchedCount || 0);
  }

  printjson({
    ok: true,
    db: targetDb.getName(),
    pedidosOpsLidos: pedidosCursor.length,
    pedidosSynced,
    avaliacoesOpsLidas: avalsCursor.length,
    avaliacoesSynced,
    totalBronzePedidos: await bronzePedidos.countDocuments(),
    totalBronzeAvaliacoes: await bronzeAvaliacoes.countDocuments(),
  });
})();
