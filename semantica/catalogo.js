(() => {
  const obterDbLocal = () => {
    if (typeof obterDb === "function") return obterDb();
    const nomeDb =
      (typeof process !== "undefined" && process.env && process.env.DB_NAME) ||
      "nortecsoft";
    return db.getSiblingDB(nomeDb);
  };

  const targetDb = obterDbLocal();
  const col = targetDb.getCollection("semantic_catalog");

  const doc = {
    _id: "nortecsoft_medallion_v1",
    tipo: "CatalogoDados",
    padrao: "DCAT / JSON-LD simplificado",
    versao: "1.0.0",
    atualizadoEm: new Date(),
    descricao:
      "Catálogo de dados do pipeline Medallion para análise de consumo, custo e qualidade de IA.",
    regrasNegocio: {
      custoCacheEUR: 0,
      fusoHorario: "UTC",
      fallbacksIntegridade: ["SEM_EQUIPA", "SEM_TEMPLATE"],
    },
    colecoes: [
      {
        nome: "gold_pedidos_enriquecidos",
        camada: "gold",
        grao: "1 documento por pedidoId",
        chavePrimaria: "pedidoId",
        camposChave: [
          "dataHora",
          "estado",
          "motivoRejeicao",
          "tipoTarefa",
          "linguagem",
          "modeloId",
          "equipaId",
          "templateId",
          "tokensInput",
          "tokensOutput",
          "latenciaMs",
          "custoEstimadoEUR",
          "avaliacoesCount",
          "ultimoResultadoAvaliacao",
          "testesGeradosTotal",
          "testesPassaramTotal",
          "_goldAt",
        ],
      },
      {
        nome: "silver_pedidos",
        camada: "silver",
        grao: "1 documento por pedidoId",
        chavePrimaria: "pedidoId",
        watermarkCampo: "dataHora",
        timestampEscrita: "_silverAt",
      },
      {
        nome: "silver_avaliacoes",
        camada: "silver",
        grao: "1 documento por avaliacaoId",
        chavePrimaria: "avaliacaoId",
        watermarkCampo: "dataHora",
        timestampEscrita: "_silverAt",
      },
      {
        nome: "medallion_state",
        camada: "controlo",
        grao: "1 documento por pipeline (_id)",
        chavePrimaria: "_id",
        camposChave: ["ultimaDataHora", "ultimaSilverAt", "atualizadoEm"],
      },
    ],
  };

  col.replaceOne({ _id: doc._id }, doc, { upsert: true });

  printjson({
    ok: true,
    db: targetDb.getName(),
    colecao: "semantic_catalog",
    id: doc._id,
    totalColecoes: doc.colecoes.length,
  });
})();
