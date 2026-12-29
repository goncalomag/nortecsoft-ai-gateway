const express = require("express");
const { obterBd } = require("../lib/db");
const pipelineBase = require("../pipelines/q3-taxa-aceitacao.json");

const router = express.Router();

function parseData(valor) {
  if (valor === undefined) return undefined;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

// GET /estatisticas/q3-taxa-aceitacao?desde=2026-01-01&ate=2026-02-01&modeloId=M1&tipoTarefa=refatorizacao
router.get("/estatisticas/q3-taxa-aceitacao", async (req, res, next) => {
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
      avaliacoesCount: { $gt: 0 },
    };

    if (desde || ate) {
      if (desde) match.dataHora.$gte = desde;
      if (ate) match.dataHora.$lt = ate;
    }

    if (req.query.modeloId) {
      match.modeloId = String(req.query.modeloId).trim();
    }

    if (req.query.tipoTarefa) {
      match.tipoTarefaChave = String(req.query.tipoTarefa).trim().toLowerCase();
    }

    const pipeline = [{ $match: match }, ...pipelineBase.slice(1)];

    const dados = await obterBd()
      .collection("gold_pedidos_enriquecidos")
      .aggregate(pipeline)
      .toArray();

    const totalAvaliados = dados.reduce(
      (acc, item) => acc + item.totalAvaliados,
      0,
    );
    const totalAceites = dados.reduce((acc, item) => acc + item.aceites, 0);
    const totalAceitesComAlteracoes = dados.reduce(
      (acc, item) => acc + item.aceitesComAlteracoes,
      0,
    );
    const totalRejeitados = dados.reduce(
      (acc, item) => acc + item.rejeitados,
      0,
    );
    const totalAceitesGeral = totalAceites + totalAceitesComAlteracoes;

    return res.json({
      questao: "Q3",
      filtros: {
        desde: req.query.desde ?? null,
        ate: req.query.ate ?? null,
        modeloId: req.query.modeloId ?? null,
        tipoTarefa: req.query.tipoTarefa ?? null,
      },
      resumo: {
        totalAvaliados,
        aceites: totalAceites,
        aceitesComAlteracoes: totalAceitesComAlteracoes,
        rejeitados: totalRejeitados,
        aceitesTotal: totalAceitesGeral,
        taxaAceitacaoGlobalPct:
          totalAvaliados > 0
            ? Number(((totalAceitesGeral / totalAvaliados) * 100).toFixed(2))
            : 0,
      },
      totalGrupos: dados.length,
      dados,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
