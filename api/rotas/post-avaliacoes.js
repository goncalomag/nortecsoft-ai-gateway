const express = require("express");
const { obterBd } = require("../lib/db");
const { validarXML, transformarXML } = require("../lib/xml");

const router = express.Router();

function humanizarErrosXsd(erros = []) {
  return erros.map((tecnico) => {
    const matchCampo = tecnico.match(/Element '\{[^}]+\}([^']+)':/);
    const matchValor = tecnico.match(/The value '([^']+)'/);
    const matchEsperado = tecnico.match(
      /Expected is \(\s*\{[^}]+\}([^)\s]+)\s*\)/,
    );
    const campo = matchCampo ? matchCampo[1] : null;
    const valorRecebido = matchValor ? matchValor[1] : null;

    let problema =
      "Estrutura ou tipo de dados incompatível com o esquema XSD da avaliação.";

    if (tecnico.includes("This element is not expected") && matchEsperado) {
      const esperado = matchEsperado[1];
      problema = `O campo '${campo ?? "XML"}' apareceu fora da ordem ou faltou '${esperado}' antes dele.`;
    } else if (campo === "pedidoId" && tecnico.includes("pattern")) {
      problema =
        "Formato inválido. O pedidoId deve começar por 'R' seguido de 6 dígitos (ex.: R000001).";
    } else if (tecnico.includes("pattern")) {
      problema = `O valor '${valorRecebido ?? ""}' não respeita o formato obrigatório do campo '${campo ?? "XML"}'.`;
    } else if (tecnico.includes("enumeration")) {
      problema = `O valor '${valorRecebido ?? ""}' não é um resultado/opção permitida para '${campo ?? "XML"}'.`;
    } else if (
      tecnico.includes("nonNegativeInteger") ||
      tecnico.includes("ContagemNaoNegativa")
    ) {
      problema = `O campo '${campo ?? "XML"}' tem de ser um número inteiro igual ou maior que zero.`;
    } else if (
      tecnico.includes("Missing child element") ||
      tecnico.includes("Expected is")
    ) {
      problema =
        "Falta um campo obrigatório ou está fora da ordem esperada no XML de avaliação.";
    }

    return {
      campo,
      valorRecebido,
      problema,
    };
  });
}

router.post("/avaliacoes", async (req, res) => {
  const xml = typeof req.body === "string" ? req.body.trim() : "";
  const db = obterBd();
  const agora = new Date();

  if (!xml || !xml.startsWith("<")) {
    return res.status(400).json({
      estado: "rejeitado",
      motivo: "corpo_nao_xml",
      mensagem:
        "Envia o corpo em XML válido com o cabeçalho Content-Type: application/xml.",
    });
  }

  // 1. Validação XSD
  const validacao = await validarXML(xml, "avaliacao-v1.xsd");
  if (!validacao.valido) {
    const detalhes = humanizarErrosXsd(validacao.erros);
    return res.status(400).json({
      estado: "rejeitado",
      motivo: "xsd_invalido",
      mensagem: "O XML de avaliação não respeita o esquema (XSD).",
      detalhes,
      errosTecnicos: validacao.erros,
    });
  }

  // 2. Conversão XSLT -> JSON
  let avaliacao;
  try {
    const raw = transformarXML(xml, "avaliacao-v1-para-json.xsl");
    avaliacao = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch (err) {
    return res.status(422).json({
      estado: "rejeitado",
      motivo: "xslt_erro",
      mensagem: "Não foi possível transformar o XML de avaliação para JSON.",
      detalheTecnico: err.message,
    });
  }

  // 3. Coerência de métricas (se existirem)
  const metricas = avaliacao.metricasTestes;
  if (
    metricas &&
    Number(metricas.testesPassaram) > Number(metricas.testesGerados)
  ) {
    return res.status(400).json({
      estado: "rejeitado",
      motivo: "metricas_inconsistentes",
      mensagem: "testesPassaram não pode ser superior a testesGerados.",
    });
  }

  // 4. Referência ao pedido original
  const pedidoExistente = await db
    .collection("ops_pedidos_log")
    .findOne(
      { pedidoId: avaliacao.pedidoId },
      { projection: { _id: 1, estado: 1, "pedido.tipoTarefa": 1 } },
    );

  if (!pedidoExistente) {
    return res.status(404).json({
      estado: "rejeitado",
      motivo: "pedido_nao_encontrado",
      mensagem: `Não existe nenhum pedido registado com pedidoId '${avaliacao.pedidoId}'.`,
    });
  }

  const tipoTarefaOriginal = pedidoExistente.pedido?.tipoTarefa;
  if (
    avaliacao.metricasTestes &&
    tipoTarefaOriginal &&
    tipoTarefaOriginal !== "testes"
  ) {
    return res.status(400).json({
      estado: "rejeitado",
      motivo: "metricas_nao_aplicaveis",
      mensagem: `As métricas de testes só se aplicam a pedidos do tipo 'testes' (o pedido ${avaliacao.pedidoId} é de '${tipoTarefaOriginal}').`,
    });
  }

  // 5. Persistência
  const doc = {
    ...avaliacao,
    pedidoEstadoReferencia: pedidoExistente.estado ?? null,
    recebidoEm: agora,
    xmlOriginal: xml,
  };

  const resultadoInsert = await db.collection("ops_avaliacoes").insertOne(doc);

  return res.status(201).json({
    estado: "registado",
    id: resultadoInsert.insertedId,
    pedidoId: avaliacao.pedidoId,
    resultado: avaliacao.resultado,
  });
});

module.exports = router;
