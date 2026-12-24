load("./medallion/_lib/db.js");

(async () => {
  const { lerCsv } = require("./medallion/_lib/csv.js");
  const targetDb = obterDb();
  const col = targetDb.getCollection("bronze_templates");

  const ficheiro = "dados/templates.csv";
  const linhas = lerCsv(ficheiro);
  const agora = new Date();

  try {
    await col.createIndex({ templateId: 1 }, { unique: true });
  } catch (e) {
    if (e.codeName !== "IndexOptionsConflict" && e.code !== 85) throw e;
  }

  let gravados = 0;
  for (const row of linhas) {
    const doc = {
      ...row,
      _ficheiro: ficheiro,
      _ingestedAt: agora,
    };

    await col.replaceOne({ templateId: doc.templateId }, doc, { upsert: true });
    gravados++;
  }

  const total = await col.countDocuments();
  printjson({
    ok: true,
    db: targetDb.getName(),
    colecao: "bronze_templates",
    gravados,
    total,
  });
})();
