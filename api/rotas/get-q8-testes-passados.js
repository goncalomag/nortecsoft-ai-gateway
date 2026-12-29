const express = require("express");
const { obterBd } = require("../lib/db");
const pipelineBase = require("../pipelines/q8-testes-passados.json");

const router = express.Router();

function parseData(valor) {
  if (valor === undefined) return undefined;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

// GET /estatisticas/q8-testes-passados?desde=2026-01-01&ate=2026-02-01&linguagem=sql&modeloId=M1
router.get("/estatisticas/q8-testes-passados", async (req, res, next) => {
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

    if (req.query.modeloId) {
      match.modeloId = String(req.query.modeloId).trim();
    }

    if (req.query.linguagem) {
      const lang = String(req.query.linguagem).trim().toLowerCase();
      match.$or = [{ linguagemChave: lang }, { linguagem: lang }];
    }

    const pipeline = [{ $match: match }, ...pipelineBase.slice(1)];

    const dados = await obterBd()
      .collection("gold_pedidos_enriquecidos")
      .aggregate(pipeline)
      .toArray();

    const totalTestesGerados = dados.reduce(
      (acc, d) => acc + d.totalTestesGerados,
      0,
    );
    const totalTestesPassados = dados.reduce(
      (acc, d) => acc + d.totalTestesPassados,
      0,
    );
    const pctGlobalTestesPassados =
      totalTestesGerados > 0
        ? Number(((totalTestesPassados / totalTestesGerados) * 100).toFixed(2))
        : 0;

    return res.json({
      questao: "Q8",
      filtros: {
        desde: req.query.desde ?? null,
        ate: req.query.ate ?? null,
        linguagem: req.query.linguagem ?? null,
        modeloId: req.query.modeloId ?? null,
      },
      resumo: {
        totalGrupos: dados.length,
        totalTestesGerados,
        totalTestesPassados,
        totalTestesFalhados: totalTestesGerados - totalTestesPassados,
        pctGlobalTestesPassados,
      },
      dados,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
