load("./medallion/_lib/db.js");

(async () => {
  const targetDb = obterDb();
  const src = targetDb.getCollection("bronze_templates");
  const dst = targetDb.getCollection("silver_templates");

  try {
    await dst.createIndex({ templateId: 1 }, { unique: true });
    await dst.createIndex({ tipoTarefaChave: 1, versaoChave: 1 });
  } catch (e) {
    if (e.codeName !== "IndexOptionsConflict" && e.code !== 85) throw e;
  }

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
                            input: { $toLower: "$tipoTarefa" },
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
        templateId: {
          $trim: { input: { $toString: { $ifNull: ["$templateId", ""] } } },
        },
        tipoTarefa: {
          $trim: { input: { $toString: { $ifNull: ["$tipoTarefa", ""] } } },
        },
        versao: {
          $trim: { input: { $toString: { $ifNull: ["$versao", ""] } } },
        },
        dataInicio: {
          $convert: {
            input: {
              $trim: { input: { $toString: { $ifNull: ["$dataInicio", ""] } } },
            },
            to: "date",
            onError: null,
            onNull: null,
          },
        },
        descricao: {
          $trim: { input: { $toString: { $ifNull: ["$descricao", ""] } } },
        },
        _silverAt: "$$NOW",
      },
    },
    {
      $addFields: {
        versaoChave: {
          $let: {
            vars: {
              prefixo: { $toLower: { $substrCP: ["$versao", 0, 1] } },
            },
            in: {
              $cond: [
                { $eq: ["$$prefixo", "v"] },
                { $substrCP: ["$versao", 1, { $strLenCP: "$versao" }] },
                "$versao",
              ],
            },
          },
        },
        tipoTarefaChave: tarefaChaveExpr,
      },
    },
    { $match: { templateId: { $ne: "" } } },
    {
      $merge: {
        into: "silver_templates",
        on: "templateId",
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
    colecao: "silver_templates",
    total,
  });
})();
