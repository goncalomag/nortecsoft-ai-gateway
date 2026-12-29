const express = require("express");
const { obterBd } = require("../lib/db");
const pipelineBase = require("../pipelines/q9-peso-cache.json");

const router = express.Router();

function parseData(valor) {
  if (valor === undefined) return undefined;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

// GET /estatisticas/q9-peso-cache?desde=2026-01-01&ate=2026-07-01&equipaId=T01&modeloId=M1
router.get("/estatisticas/q9-peso-cache", async (req, res, next) => {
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

    if (req.query.modeloId) {
      match.modeloId = String(req.query.modeloId).trim();
    }

    const pipeline = [{ $match: match }, ...pipelineBase.slice(1)];

    const [resultado] = await obterBd()
      .collection("gold_pedidos_enriquecidos")
      .aggregate(pipeline)
      .toArray();

    const refGlobal = resultado?.mediaGlobal?.[0] ?? {
      mediaTokensInput: 0,
      mediaTokensOutput: 0,
      mediaCustoEUR: 0,
      amostraRespondidos: 0,
    };

    const dados = (resultado?.porMes ?? []).map((m) => {
      const temAmostraMes = m.amostraRespondidosMes > 0;
      const mediaIn = temAmostraMes
        ? m.tokensInputRespondidos / m.amostraRespondidosMes
        : refGlobal.mediaTokensInput;
      const mediaOut = temAmostraMes
        ? m.tokensOutputRespondidos / m.amostraRespondidosMes
        : refGlobal.mediaTokensOutput;
      const mediaCusto = temAmostraMes
        ? m.custoRespondidosEUR / m.amostraRespondidosMes
        : refGlobal.mediaCustoEUR;

      const tokensInputPoupadosEst = Math.round(m.pedidosCache * mediaIn);
      const tokensOutputPoupadosEst = Math.round(m.pedidosCache * mediaOut);
      const custoPoupadoEstEUR = Number(
        (m.pedidosCache * mediaCusto).toFixed(6),
      );

      const pctCacheSobreTotal =
        m.totalPedidos > 0
          ? Number(((m.pedidosCache / m.totalPedidos) * 100).toFixed(2))
          : 0;

      const baseRespondidos = m.pedidosRespondidos + m.pedidosCache;
      const pctCacheSobreRespondidos =
        baseRespondidos > 0
          ? Number(((m.pedidosCache / baseRespondidos) * 100).toFixed(2))
          : 0;

      return {
        mes: m._id,
        totalPedidos: m.totalPedidos,
        pedidosCache: m.pedidosCache,
        pedidosRespondidosModelo: m.amostraRespondidosMes,
        pctCacheSobreTotal,
        pctCacheSobreRespondidos,
        tokensInputPoupadosEst,
        tokensOutputPoupadosEst,
        tokensTotalPoupadosEst:
          tokensInputPoupadosEst + tokensOutputPoupadosEst,
        custoPoupadoEstEUR,
      };
    });

    const totalPedidos = dados.reduce((acc, d) => acc + d.totalPedidos, 0);
    const totalPedidosCache = dados.reduce((acc, d) => acc + d.pedidosCache, 0);
    const totalTokensPoupadosEst = dados.reduce(
      (acc, d) => acc + d.tokensTotalPoupadosEst,
      0,
    );
    const totalCustoPoupadoEstEUR = Number(
      dados.reduce((acc, d) => acc + d.custoPoupadoEstEUR, 0).toFixed(6),
    );

    return res.json({
      questao: "Q9",
      fusoHorario: "Europe/Lisbon",
      filtros: {
        desde: req.query.desde ?? null,
        ate: req.query.ate ?? null,
        equipaId: req.query.equipaId ?? null,
        modeloId: req.query.modeloId ?? null,
      },
      metodologia: {
        baseCalculo:
          "media_mensal_pedidos_respondidos_sem_cache_com_fallback_global",
        amostraGlobalRespondidos: refGlobal.amostraRespondidos,
        mediaGlobalTokensInput: Number(refGlobal.mediaTokensInput.toFixed(2)),
        mediaGlobalTokensOutput: Number(refGlobal.mediaTokensOutput.toFixed(2)),
        mediaGlobalCustoEUR: Number(refGlobal.mediaCustoEUR.toFixed(6)),
      },
      resumo: {
        totalMeses: dados.length,
        totalPedidos,
        totalPedidosCache,
        pctGlobalCacheSobreTotal:
          totalPedidos > 0
            ? Number(((totalPedidosCache / totalPedidos) * 100).toFixed(2))
            : 0,
        totalTokensPoupadosEst,
        totalCustoPoupadoEstEUR,
      },
      dados,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
