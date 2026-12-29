(() => {
  const obterDbLocal = () => {
    if (typeof obterDb === "function") return obterDb();
    const nomeDb =
      (typeof process !== "undefined" && process.env && process.env.DB_NAME) ||
      "nortecsoft";
    return db.getSiblingDB(nomeDb);
  };

  const targetDb = obterDbLocal();
  const bronzePedidos = targetDb.getCollection("bronze_pedidos");
  const bronzeAvals = targetDb.getCollection("bronze_avaliacoes");
  const silverPedidos = targetDb.getCollection("silver_pedidos");
  const silverAvals = targetDb.getCollection("silver_avaliacoes");
  const gold = targetDb.getCollection("gold_pedidos_enriquecidos");
  const stateCol = targetDb.getCollection("medallion_state");
  const dqvCol = targetDb.getCollection("semantic_dqv_snapshots");
  const provCol = targetDb.getCollection("semantic_provenance");

  const registadoEm = new Date();
  const watermarks = stateCol.find({}).toArray();
  const ultimoDqv =
    dqvCol.find({}).sort({ geradoEm: -1 }).limit(1).toArray()[0] || null;

  const doc = {
    tipo: "RegistoProvinencia",
    padrao: "W3C PROV-O (JSON-LD simplificado)",
    registadoEm,
    baseDados: targetDb.getName(),
    referenciaUltimoDQV: ultimoDqv
      ? { id: ultimoDqv._id, geradoEm: ultimoDqv.geradoEm }
      : null,
    agentes: [
      {
        id: "agent:api_rest",
        tipo: "prov:SoftwareAgent",
        nome: "API REST de pedidos (Express)",
      },
      {
        id: "agent:mongosh_runner",
        tipo: "prov:SoftwareAgent",
        nome: "medallion/_lib/run.js + mongosh",
      },
      {
        id: "agent:silver_pedidos",
        tipo: "prov:SoftwareAgent",
        nome: "medallion/silver/pedidos.js",
      },
      {
        id: "agent:silver_avaliacoes",
        tipo: "prov:SoftwareAgent",
        nome: "medallion/silver/avaliacoes.js",
      },
      {
        id: "agent:gold_pedidos",
        tipo: "prov:SoftwareAgent",
        nome: "medallion/gold/pedidos_enriquecidos.js",
      },
      {
        id: "agent:dqv_script",
        tipo: "prov:SoftwareAgent",
        nome: "semantica/dqv.js",
      },
    ],
    entidades: [
      {
        id: "entity:bronze_pedidos",
        colecao: "bronze_pedidos",
        contagem: bronzePedidos.countDocuments(),
      },
      {
        id: "entity:bronze_avaliacoes",
        colecao: "bronze_avaliacoes",
        contagem: bronzeAvals.countDocuments(),
      },
      {
        id: "entity:silver_pedidos",
        colecao: "silver_pedidos",
        contagem: silverPedidos.countDocuments(),
      },
      {
        id: "entity:silver_avaliacoes",
        colecao: "silver_avaliacoes",
        contagem: silverAvals.countDocuments(),
      },
      {
        id: "entity:gold_pedidos_enriquecidos",
        colecao: "gold_pedidos_enriquecidos",
        contagem: gold.countDocuments(),
      },
      {
        id: "entity:medallion_state",
        colecao: "medallion_state",
        contagem: watermarks.length,
      },
    ],
    atividades: [
      {
        id: "activity:silver_incremental",
        tipo: "prov:Activity",
        gerou: ["entity:silver_pedidos", "entity:silver_avaliacoes"],
        usou: [
          "entity:bronze_pedidos",
          "entity:bronze_avaliacoes",
          "entity:medallion_state",
        ],
        associadaA: ["agent:silver_pedidos", "agent:silver_avaliacoes"],
      },
      {
        id: "activity:gold_enriquecimento",
        tipo: "prov:Activity",
        gerou: ["entity:gold_pedidos_enriquecidos"],
        usou: [
          "entity:silver_pedidos",
          "entity:silver_avaliacoes",
          "entity:medallion_state",
        ],
        associadaA: ["agent:gold_pedidos"],
      },
      {
        id: "activity:avaliacao_dqv",
        tipo: "prov:Activity",
        gerou: ["entity:semantic_dqv_snapshots"],
        usou: ["entity:gold_pedidos_enriquecidos", "entity:medallion_state"],
        associadaA: ["agent:dqv_script"],
      },
    ],
    watermarksAtuais: watermarks,
  };

  const res = provCol.insertOne(doc);

  printjson({
    ok: true,
    db: targetDb.getName(),
    colecao: "semantic_provenance",
    insertedId: res.insertedId,
    entidadesCount: doc.entidades.length,
    atividadesCount: doc.atividades.length,
    temReferenciaDQV: Boolean(doc.referenciaUltimoDQV),
  });
})();
