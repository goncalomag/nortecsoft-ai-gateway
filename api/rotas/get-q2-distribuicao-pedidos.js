const express = require("express");
const { obterBd } = require("../lib/db");
const pipelineBase = require("../pipelines/q2-distribuicao-pedidos.json");

const router = express.Router();

function parseData(valor) {
  if (valor === undefined) return undefined;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

// GET /estatisticas/q2-distribuicao-pedidos?desde=2026-01-01&ate=2026-02-01&tipoTarefa=testes&linguagem=sql&projetoId=P01
router.get("/estatisticas/q2-distribuicao-pedidos", async (req, res, next) => {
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

    if (req.query.tipoTarefa) {
      match.tipoTarefa = String(req.query.tipoTarefa).trim();
    }
    if (req.query.linguagem) {
      match.linguagem = String(req.query.linguagem).trim();
    }
    if (req.query.projetoId) {
      match.projetoId = String(req.query.projetoId).trim();
    }

    const pipeline = [{ $match: match }, ...pipelineBase.slice(1)];

    const linhas = await obterBd()
      .collection("gold_pedidos_enriquecidos")
      .aggregate(pipeline)
      .toArray();

    const totalPedidos = linhas.reduce((acc, item) => acc + item.pedidos, 0);
    const dados = linhas.map((item) => ({
      ...item,
      quotaPct:
        totalPedidos > 0
          ? Number(((item.pedidos / totalPedidos) * 100).toFixed(2))
          : 0,
    }));

    return res.json({
      questao: "Q2",
      filtros: {
        desde: req.query.desde ?? null,
        ate: req.query.ate ?? null,
        tipoTarefa: req.query.tipoTarefa ?? null,
        linguagem: req.query.linguagem ?? null,
        projetoId: req.query.projetoId ?? null,
      },
      totalPedidos,
      totalGrupos: dados.length,
      dados,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
