const express = require("express");
const { obterBd } = require("../lib/db");
const pipelineBase = require("../pipelines/q5-top-programadores.json");

const router = express.Router();

function parseData(valor) {
  if (valor === undefined) return undefined;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

// GET /estatisticas/q5-top-programadores?desde=2026-01-01&ate=2026-02-01&equipaId=T01
router.get("/estatisticas/q5-top-programadores", async (req, res, next) => {
  try {
    const desde = parseData(req.query.desde);
    const ate = parseData(req.query.ate);

    if (desde === null || ate === null) {
      return res.status(400).json({
        erro: "parametros_invalidos",
        mensagem: "desde e ate têm de ser datas válidas (ex.: AAAA-MM-DD)",
      });
    }

    if (desde && ate && desde >= ate) {
      return res.status(400).json({
        erro: "intervalo_invalido",
        mensagem: "desde tem de ser anterior a ate",
      });
    }

    const match = {
      dataHora: { $ne: null },
    };

    if (desde || ate) {
      if (desde) match.dataHora.$gte = desde;
      if (ate) match.dataHora.$lt = ate;
    }

    if (req.query.equipaId) {
      match.equipaId = String(req.query.equipaId).trim();
    }

    const pipeline = [{ $match: match }, ...pipelineBase.slice(1)];

    const dados = await obterBd()
      .collection("gold_pedidos_enriquecidos")
      .aggregate(pipeline)
      .toArray();

    return res.json({
      questao: "Q5",
      filtros: {
        desde: req.query.desde ?? null,
        ate: req.query.ate ?? null,
        equipaId: req.query.equipaId ?? null,
      },
      totalDevolvidos: dados.length,
      dados,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
