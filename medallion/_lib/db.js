// Helper de ligação para scripts executados no mongosh
function obterDb() {
  const nomeDb =
    (typeof process !== "undefined" && process.env && process.env.DB_NAME) ||
    "nortecsoft";
  return db.getSiblingDB(nomeDb);
}
