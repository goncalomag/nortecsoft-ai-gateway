load("./medallion/_lib/db.js");

(async () => {
  const targetDb = obterDb();
  const src = targetDb.getCollection("bronze_pedidos");
  const dst = targetDb.getCollection("silver_pedidos");

  try {
    await dst.createIndex({ pedidoId: 1 }, { unique: true });
    await dst.createIndex({ projetoId: 1 });
    await dst.createIndex({ modeloId: 1 });
    await dst.createIndex({ estado: 1 });
    await dst.createIndex({ tipoTarefaChave: 1, templateVersaoChave: 1 });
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

  const tarefaChaveExpr = {
    $let: {
      vars: {
        passo1: {
          $replaceAll: {
            input: {
              $replaceAll: {
                input: {
                  $replaceAll: {
                    input: {
                      $replaceAll: {
                        input: {
                          $replaceAll: {
                            input: {
                              $toLower: { $ifNull: ["$tipoTarefa", ""] },
                            },
                            find: "ç",
                            replacement: "c",
                          },
                        },
                        find: "ã",
                        replacement: "a",
                      },
                    },
                    find: "á",
                    replacement: "a",
                  },
                },
                find: "é",
                replacement: "e",
              },
            },
            find: "ê",
            replacement: "e",
          },
        },
      },
      in: {
        $switch: {
          branches: [
            { case: { $eq: ["$$passo1", "refactor"] }, then: "refatorizacao" },
            {
              case: { $eq: ["$$passo1", "refatoracao"] },
              then: "refatorizacao",
            },
            { case: { $eq: ["$$passo1", "correcao"] }, then: "correcao" },
            { case: { $eq: ["$$passo1", "testes"] }, then: "testes" },
          ],
          default: "$$passo1",
        },
      },
    },
  };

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
        userId: strOrNull("$userId"),
        projetoId: strOrNull("$projetoId"),
        tipoTarefa: strOrNull("$tipoTarefa"),
        linguagem: strOrNull("$linguagem"),
        modeloId: strOrNull("$modeloId"),
        templateVersao: {
          $trim: { input: { $toString: { $ifNull: ["$templateVersao", ""] } } },
        },
        tokensInput: numOrNull("$tokensInput"),
        tokensOutput: numOrNull("$tokensOutput"),
        latenciaMs: numOrNull("$latenciaMs"),
        estado: {
          $toLower: {
            $trim: { input: { $toString: { $ifNull: ["$estado", ""] } } },
          },
        },
        motivoRejeicao: strOrNull("$motivoRejeicao"),
        resumo: strOrNull("$resumo"),
        _silverAt: "$$NOW",
      },
    },
    {
      $addFields: {
        templateVersaoChave: {
          $let: {
            vars: {
              prefixo: { $toLower: { $substrCP: ["$templateVersao", 0, 1] } },
            },
            in: {
              $cond: [
                { $eq: ["$$prefixo", "v"] },
                {
                  $substrCP: [
                    "$templateVersao",
                    1,
                    { $strLenCP: "$templateVersao" },
                  ],
                },
                "$templateVersao",
              ],
            },
          },
        },
        tipoTarefaChave: tarefaChaveExpr,
      },
    },
    { $match: { pedidoId: { $ne: "" } } },
    {
      $merge: {
        into: "silver_pedidos",
        on: "pedidoId",
        whenMatched: "replace",
        whenNotMatched: "insert",
      },
    },
  ];

  await src.aggregate(pipeline).toArray();
  const total = await dst.countDocuments();
  const porEstado = await dst
    .aggregate([
      { $group: { _id: "$estado", total: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ])
    .toArray();

  printjson({
    ok: true,
    db: targetDb.getName(),
    colecao: "silver_pedidos",
    total,
    porEstado,
  });
})();
