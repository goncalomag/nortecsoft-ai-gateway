const express = require("express");
const { obterBd } = require("../lib/db");
const pipelineBase = require("../pipelines/q10-comparacao-templates.json");

const router = express.Router();

function parseData(valor) {
  if (valor === undefined) return undefined;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

// GET /estatisticas/q10-comparacao-templates?desde=2026-01-01&ate=2026-07-01&tipoTarefa=refatorizacao
router.get("/estatisticas/q10-comparacao-templates", async (req, res, next) => {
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

    if (req.query.tipoTarefa) {
      const tarefa = String(req.query.tipoTarefa).trim().toLowerCase();
      match.$or = [{ tipoTarefaChave: tarefa }, { tipoTarefa: tarefa }];
    }

    const pipeline = [{ $match: match }, ...pipelineBase.slice(1)];

    const linhas = await obterBd()
      .collection("gold_pedidos_enriquecidos")
      .aggregate(pipeline)
      .toArray();

    const mapa = new Map();
    for (const l of linhas) {
      if (!mapa.has(l.tipoTarefa)) {
        mapa.set(l.tipoTarefa, {
          tipoTarefa: l.tipoTarefa,
          v1: null,
          v2: null,
        });
      }
      const { tipoTarefa, versao, ...metricas } = l;
      mapa.get(l.tipoTarefa)[versao] = metricas;
    }

    const dados = Array.from(mapa.values()).map((item) => {
      const diffTokens =
        item.v1?.tokensMediosPorPedido != null &&
        item.v2?.tokensMediosPorPedido != null
          ? Number(
              (
                item.v2.tokensMediosPorPedido - item.v1.tokensMediosPorPedido
              ).toFixed(2),
            )
          : null;

      const diffTaxaAceitacaoPP =
        item.v1?.taxaAceitacaoPct != null && item.v2?.taxaAceitacaoPct != null
          ? Number(
              (item.v2.taxaAceitacaoPct - item.v1.taxaAceitacaoPct).toFixed(2),
            )
          : null;

      return {
        ...item,
        diferencaV2VsV1: {
          tokensMediosPorPedido: diffTokens,
          taxaAceitacaoPP: diffTaxaAceitacaoPP,
        },
      };
    });

    return res.json({
      questao: "Q10",
      filtros: {
        desde: req.query.desde ?? null,
        ate: req.query.ate ?? null,
        tipoTarefa: req.query.tipoTarefa
          ? String(req.query.tipoTarefa).trim().toLowerCase()
          : null,
      },
      totalTiposTarefa: dados.length,
      dados,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
