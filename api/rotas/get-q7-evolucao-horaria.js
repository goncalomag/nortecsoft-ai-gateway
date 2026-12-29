const express = require("express");
const { obterBd } = require("../lib/db");
const pipelineBase = require("../pipelines/q7-evolucao-horaria.json");

const router = express.Router();

function parseData(valor) {
  if (valor === undefined) return undefined;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatarFaixaHora(hora) {
  const inicio = String(hora).padStart(2, "0");
  const fim = String((hora + 1) % 24).padStart(2, "0");
  return `${inicio}:00-${fim}:00`;
}

// GET /estatisticas/q7-evolucao-horaria?desde=2026-01-01&ate=2026-02-01&modeloId=M1&equipaId=T01
router.get("/estatisticas/q7-evolucao-horaria", async (req, res, next) => {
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

    if (req.query.equipaId) {
      match.equipaId = String(req.query.equipaId).trim();
    }

    const pipeline = [{ $match: match }, ...pipelineBase.slice(1)];

    const resultados = await obterBd()
      .collection("gold_pedidos_enriquecidos")
      .aggregate(pipeline)
      .toArray();

    const dados = resultados.map((r) => ({
      hora: r.hora,
      periodo: formatarFaixaHora(r.hora),
      totalPedidos: r.totalPedidos,
      pedidosRespondidos: r.pedidosRespondidos,
      latenciaMediaMs: r.latenciaMediaMs,
    }));

    const top3PeriodosMaiorProcura = [...dados]
      .sort((a, b) => b.totalPedidos - a.totalPedidos || a.hora - b.hora)
      .slice(0, 3)
      .map((item, idx) => ({
        posicao: idx + 1,
        ...item,
      }));

    return res.json({
      questao: "Q7",
      fusoHorario: "Europe/Lisbon",
      filtros: {
        desde: req.query.desde ?? null,
        ate: req.query.ate ?? null,
        modeloId: req.query.modeloId ?? null,
        equipaId: req.query.equipaId ?? null,
      },
      totalHorasComDados: dados.length,
      top3PeriodosMaiorProcura,
      dados,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
