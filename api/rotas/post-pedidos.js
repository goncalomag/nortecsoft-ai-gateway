const express = require("express");
const crypto = require("crypto");
const { obterBd } = require("../lib/db");
const { validarXML, transformarXML } = require("../lib/xml");
const { chamarModelo } = require("../lib/llm");

const politicasPipeline = require("../pipelines/politicas-pedido.json");
const cachePipeline = require("../pipelines/cache-exata.json");

const router = express.Router();

function arredondarCusto(valor) {
  return Number(Number(valor || 0).toFixed(6));
}

function humanizarErrosXsd(erros = []) {
  return erros.map((tecnico) => {
    const matchCampo = tecnico.match(/Element '\{[^}]+\}([^']+)':/);
    const matchValor = tecnico.match(/The value '([^']+)'/);
    const campo = matchCampo ? matchCampo[1] : null;
    const valorRecebido = matchValor ? matchValor[1] : null;

    let problema = "Estrutura ou tipo de dados incompatível com o esquema XSD.";
    if (campo === "pedidoId" && tecnico.includes("pattern")) {
      problema =
        "Formato inválido. Deve começar por 'R' seguido de 6 dígitos (ex.: R000001).";
    } else if (tecnico.includes("pattern")) {
      problema = `O valor '${valorRecebido ?? ""}' não respeita o formato obrigatório do campo '${campo ?? "XML"}'.`;
    } else if (tecnico.includes("enumeration")) {
      problema = `O valor '${valorRecebido ?? ""}' não pertence à lista de valores permitidos para '${campo ?? "XML"}'.`;
    } else if (
      tecnico.includes("Missing child element") ||
      tecnico.includes("Expected is")
    ) {
      problema =
        "Falta um campo obrigatório ou está fora da ordem esperada no XML.";
    }

    return {
      campo,
      valorRecebido,
      problema,
    };
  });
}

function construirPrompt(pedido) {
  const partes = [
    `Tarefa: ${pedido.tipoTarefa}`,
    `Linguagem: ${pedido.contexto?.linguagem || ""}`,
  ];
  if (pedido.contexto?.ficheirosOrigem?.length) {
    partes.push(`Ficheiros: ${pedido.contexto.ficheirosOrigem.join(", ")}`);
  }
  if (pedido.detalhesTarefa?.dados) {
    partes.push(`Detalhes: ${JSON.stringify(pedido.detalhesTarefa.dados)}`);
  }
  if (pedido.contexto?.excertosCodigo?.length) {
    partes.push(`Codigo:\n${pedido.contexto.excertosCodigo.join("\n---\n")}`);
  }
  return partes.join("\n");
}

function hashPedidoNormalizado(pedido, prompt) {
  const payload = JSON.stringify({
    tipoTarefa: (pedido.tipoTarefa || "").trim().toLowerCase(),
    linguagem: (pedido.contexto?.linguagem || "").trim().toLowerCase(),
    modeloId: (pedido.restricoes?.modeloPretendido || "").trim(),
    templateVersao: String(pedido.templateVersao ?? "").trim(),
    prompt: prompt.trim(),
  });
  return crypto.createHash("sha256").update(payload).digest("hex");
}

function isDuplicateKeyError(err) {
  return err && (err.code === 11000 || err.codeName === "DuplicateKey");
}

router.post("/pedidos", async (req, res) => {
  const xml = typeof req.body === "string" ? req.body.trim() : "";
  const db = obterBd();
  const agora = new Date();

  // 0. Guarda rápida contra corpo vazio ou não-XML
  if (!xml || !xml.startsWith("<")) {
    await db.collection("ops_pedidos_log").insertOne({
      dataHora: agora,
      estado: "rejeitado",
      motivoRejeicao: "corpo_nao_xml",
      contentType: req.headers["content-type"] || null,
      xmlOriginal: xml,
    });
    return res.status(400).json({
      estado: "rejeitado",
      motivo: "corpo_nao_xml",
      mensagem:
        "Envia o corpo em XML válido com o cabeçalho Content-Type: application/xml.",
    });
  }

  // 1. Validação XSD
  const validacao = await validarXML(xml, "pedido-v1.xsd");
  if (!validacao.valido) {
    const detalhes = humanizarErrosXsd(validacao.erros);
    await db.collection("ops_pedidos_log").insertOne({
      dataHora: agora,
      estado: "rejeitado",
      motivoRejeicao: "xsd_invalido",
      errosValidacao: validacao.erros,
      detalhesValidacao: detalhes,
      xmlOriginal: xml,
    });
    return res.status(400).json({
      estado: "rejeitado",
      motivo: "xsd_invalido",
      mensagem:
        "O documento XML não respeita o esquema (XSD) e foi rejeitado antes de chamar o modelo.",
      detalhes,
      errosTecnicos: validacao.erros,
    });
  }

  // 2. Conversão XSLT -> JSON
  let pedido;
  try {
    pedido = transformarXML(xml, "pedido-v1-para-json.xsl");
  } catch (err) {
    await db.collection("ops_pedidos_log").insertOne({
      dataHora: agora,
      estado: "rejeitado",
      motivoRejeicao: "xslt_erro",
      mensagem: err.message,
      xmlOriginal: xml,
    });
    return res.status(422).json({
      estado: "rejeitado",
      motivo: "xslt_erro",
      mensagem:
        "Não foi possível transformar o XML para o formato interno do gateway.",
      detalheTecnico: err.message,
    });
  }

  // 2b. Unicidade do pedidoId
  const pedidoJaExiste = await db
    .collection("ops_pedidos_log")
    .findOne(
      { pedidoId: pedido.pedidoId },
      { projection: { _id: 1, estado: 1, dataHora: 1 } },
    );

  if (pedidoJaExiste) {
    return res.status(409).json({
      estado: "rejeitado",
      motivo: "pedidoId_duplicado",
      mensagem: `Já existe um pedido registado com pedidoId '${pedido.pedidoId}'. Usa um novo ID.`,
      existente: {
        estado: pedidoJaExiste.estado,
        dataHora: pedidoJaExiste.dataHora,
      },
    });
  }

  const modeloId = pedido.restricoes?.modeloPretendido;
  const classificacaoPedido = pedido.restricoes?.classificacaoDados;

  // 3. Políticas (pipeline MongoDB sobre coleções operacionais)
  const equipaPipeline = [
    { $match: { equipaId: pedido.equipaId } },
    ...politicasPipeline,
  ];
  const [politicaFinal] = await db
    .collection("ops_equipas")
    .aggregate(equipaPipeline, {
      let: {
        modeloId,
        projetoId: pedido.projetoId,
        classificacaoPedido,
      },
    })
    .toArray();

  if (!politicaFinal || !politicaFinal.permitido) {
    const motivo = !politicaFinal
      ? "equipa_desconhecida"
      : politicaFinal.motivo;
    try {
      await db.collection("ops_pedidos_log").insertOne({
        pedidoId: pedido.pedidoId,
        dataHora: agora,
        estado: "rejeitado",
        motivoRejeicao: motivo,
        pedido,
        xmlOriginal: xml,
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        return res.status(409).json({
          estado: "rejeitado",
          motivo: "pedidoId_duplicado",
          mensagem: `Já existe um pedido registado com pedidoId '${pedido.pedidoId}'.`,
        });
      }
      throw err;
    }
    return res.status(403).json({ estado: "rejeitado", motivo });
  }

  // 4. Cache exata (pipeline MongoDB)
  const prompt = construirPrompt(pedido);
  const cacheKey = hashPedidoNormalizado(pedido, prompt);
  const [cached] = await db
    .collection("ops_cache")
    .aggregate([{ $match: { cacheKey } }, ...cachePipeline, { $limit: 1 }])
    .toArray();

  if (cached) {
    try {
      await db.collection("ops_pedidos_log").insertOne({
        pedidoId: pedido.pedidoId,
        dataHora: agora,
        estado: "cache",
        cacheKey,
        pedido,
        resposta: cached.resposta,
        custoEUR: 0,
        xmlOriginal: xml,
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        return res.status(409).json({
          estado: "rejeitado",
          motivo: "pedidoId_duplicado",
          mensagem: `Já existe um pedido registado com pedidoId '${pedido.pedidoId}'.`,
        });
      }
      throw err;
    }
    return res.status(200).json({
      estado: "cache",
      cacheHit: true,
      custoEUR: 0,
      ...cached.resposta,
    });
  }

  // 5. Chamada ao mock-llm
  let llmRes;
  try {
    llmRes = await chamarModelo({
      modeloId,
      tipoTarefa: pedido.tipoTarefa,
      prompt,
    });
  } catch (err) {
    const codigo = err.codigo || "LLM_INDISPONIVEL";
    try {
      await db.collection("ops_pedidos_log").insertOne({
        pedidoId: pedido.pedidoId,
        dataHora: agora,
        estado: "erro_llm",
        motivoRejeicao: codigo,
        mensagem: err.message,
        pedido,
        xmlOriginal: xml,
      });
    } catch (insertErr) {
      if (isDuplicateKeyError(insertErr)) {
        return res.status(409).json({
          estado: "rejeitado",
          motivo: "pedidoId_duplicado",
          mensagem: `Já existe um pedido registado com pedidoId '${pedido.pedidoId}'.`,
        });
      }
      throw insertErr;
    }
    return res.status(err.status || 503).json({
      estado: "erro_llm",
      motivo: codigo,
      mensagem: err.message,
    });
  }

  // 6. Custo arredondado, cache, consumo e registo
  const custoBruto =
    ((llmRes.tokensInput || 0) / 1_000_000) *
      (politicaFinal.precoInputPor1M || 0) +
    ((llmRes.tokensOutput || 0) / 1_000_000) *
      (politicaFinal.precoOutputPor1M || 0);
  const custoEUR = arredondarCusto(custoBruto);

  await db.collection("ops_cache").updateOne(
    { cacheKey },
    {
      $setOnInsert: { cacheKey, criadoEm: agora },
      $set: { resposta: llmRes, atualizadoEm: agora },
    },
    { upsert: true },
  );

  await db
    .collection("ops_equipas")
    .updateOne(
      { equipaId: pedido.equipaId },
      { $inc: { consumoMesAtualEUR: custoEUR }, $set: { atualizadoEm: agora } },
    );

  try {
    await db.collection("ops_pedidos_log").insertOne({
      pedidoId: pedido.pedidoId,
      dataHora: agora,
      estado: "respondido",
      cacheKey,
      pedido,
      resposta: llmRes,
      custoEUR,
      xmlOriginal: xml,
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      return res.status(409).json({
        estado: "rejeitado",
        motivo: "pedidoId_duplicado",
        mensagem: `Já existe um pedido registado com pedidoId '${pedido.pedidoId}'.`,
      });
    }
    throw err;
  }

  return res.status(200).json({
    estado: "respondido",
    cacheHit: false,
    custoEUR,
    ...llmRes,
  });
});

module.exports = router;
