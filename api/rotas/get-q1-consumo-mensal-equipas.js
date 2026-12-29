const express = require("express");
const { obterBd } = require("../lib/db");
const pipelineBase = require("../pipelines/q1-consumo-mensal-equipas.json");

const router = express.Router();

function parseData(valor) {
  if (valor === undefined) return undefined;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

// GET /estatisticas/q1-consumo-mensal-equipas?desde=2026-01-01&ate=2026-02-01&equipaId=T01&apenasAlerta=true
router.get(
  "/estatisticas/q1-consumo-mensal-equipas",
  async (req, res, next) => {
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

      const match = { dataHora: { $ne: null } };
      if (desde || ate) {
        if (desde) match.dataHora.$gte = desde;
        if (ate) match.dataHora.$lt = ate;
      }

      if (req.query.equipaId) {
        match.equipaId = String(req.query.equipaId).trim();
      }

      const pipeline = [{ $match: match }, ...pipelineBase.slice(1)];

      if (String(req.query.apenasAlerta).toLowerCase() === "true") {
        pipeline.push({ $match: { ultrapassou80Pct: true } });
      }

      const dados = await obterBd()
        .collection("gold_pedidos_enriquecidos")
        .aggregate(pipeline)
        .toArray();

      return res.json({
        questao: "Q1",
        filtros: {
          desde: req.query.desde ?? null,
          ate: req.query.ate ?? null,
          equipaId: req.query.equipaId ?? null,
          apenasAlerta: String(req.query.apenasAlerta).toLowerCase() === "true",
        },
        totalRegistos: dados.length,
        dados,
      });
    } catch (err) {
      return next(err);
    }
  },
);

module.exports = router;
