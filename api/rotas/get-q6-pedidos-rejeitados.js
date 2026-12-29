const express = require("express");
const { obterBd } = require("../lib/db");
const pipelineBase = require("../pipelines/q6-pedidos-rejeitados.json");

const router = express.Router();

function parseData(valor) {
  if (valor === undefined) return undefined;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

// GET /estatisticas/q6-pedidos-rejeitados?desde=2026-01-01&ate=2026-05-01&equipaId=T03&motivo=orcamento_esgotado
router.get("/estatisticas/q6-pedidos-rejeitados", async (req, res, next) => {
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

    const matchBase = {
      dataHora: { $ne: null },
    };

    if (desde || ate) {
      if (desde) matchBase.dataHora.$gte = desde;
      if (ate) matchBase.dataHora.$lt = ate;
    }

    if (req.query.equipaId) {
      matchBase.equipaId = String(req.query.equipaId).trim();
    }

    const motivoFiltro = req.query.motivo
      ? String(req.query.motivo).trim().toLowerCase()
      : null;

    const pipeline = [
      { $match: matchBase },
      ...pipelineBase.slice(1).map((estagio) => {
        if (!estagio.$facet || !motivoFiltro) return estagio;

        return {
          $facet: {
            ...estagio.$facet,
            gruposRejeitados: [
              { $match: { motivoRejeicao: motivoFiltro } },
              ...estagio.$facet.gruposRejeitados,
            ],
          },
        };
      }),
    ];

    const col = obterBd().collection("gold_pedidos_enriquecidos");
    const [resultado] = await col.aggregate(pipeline).toArray();

    let ref = resultado?.mediaGlobal?.[0];
    let baseCalculo = "media_pedidos_respondidos_no_filtro";

    if (!ref || ref.amostraRespondidos === 0) {
      const [refGlobal] = await col
        .aggregate([
          { $match: { dataHora: { $ne: null }, estado: "respondido" } },
          {
            $group: {
              _id: null,
              mediaTokensInput: { $avg: { $ifNull: ["$tokensInput", 0] } },
              mediaTokensOutput: { $avg: { $ifNull: ["$tokensOutput", 0] } },
              mediaCustoEUR: { $avg: { $ifNull: ["$custoEstimadoEUR", 0] } },
              amostraRespondidos: { $sum: 1 },
            },
          },
        ])
        .toArray();

      ref = refGlobal ?? {
        mediaTokensInput: 0,
        mediaTokensOutput: 0,
        mediaCustoEUR: 0,
        amostraRespondidos: 0,
      };
      baseCalculo = "fallback_media_global_respondidos";
    }

    const dados = (resultado?.gruposRejeitados ?? []).map((g) => {
      const qtd = g.pedidosRejeitados;
      const tokensInputEvitadosEst = Math.round(qtd * ref.mediaTokensInput);
      const tokensOutputEvitadosEst = Math.round(qtd * ref.mediaTokensOutput);
      const custoEvitadoEstEUR = Number((qtd * ref.mediaCustoEUR).toFixed(6));

      return {
        semana: g._id.semana,
        equipaId: g._id.equipaId,
        equipaNome: g.equipaNome,
        motivoRejeicao: g._id.motivoRejeicao,
        pedidosRejeitados: qtd,
        tokensInputEvitadosEst,
        tokensOutputEvitadosEst,
        tokensTotalEvitadosEst:
          tokensInputEvitadosEst + tokensOutputEvitadosEst,
        custoEvitadoEstEUR,
      };
    });

    const totalRejeitados = dados.reduce(
      (acc, d) => acc + d.pedidosRejeitados,
      0,
    );
    const totalTokensEvitadosEst = dados.reduce(
      (acc, d) => acc + d.tokensTotalEvitadosEst,
      0,
    );
    const totalCustoEvitadoEstEUR = Number(
      dados.reduce((acc, d) => acc + d.custoEvitadoEstEUR, 0).toFixed(6),
    );

    return res.json({
      questao: "Q6",
      filtros: {
        desde: req.query.desde ?? null,
        ate: req.query.ate ?? null,
        equipaId: req.query.equipaId ?? null,
        motivo: motivoFiltro,
      },
      metodologia: {
        baseCalculo,
        amostraRespondidos: ref.amostraRespondidos,
        mediaTokensInputPorPedido: Number(ref.mediaTokensInput.toFixed(2)),
        mediaTokensOutputPorPedido: Number(ref.mediaTokensOutput.toFixed(2)),
        mediaCustoEURPorPedido: Number(ref.mediaCustoEUR.toFixed(6)),
      },
      resumo: {
        totalRejeitados,
        totalTokensEvitadosEst,
        totalCustoEvitadoEstEUR,
      },
      totalGrupos: dados.length,
      dados,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
