// Comunicação com o serviço que simula o modelo (mock-llm), através de HTTP.
// Interface do serviço e exemplos de invocação: ../mock-llm/LEIAME.md e ../mock-llm/exemplos/
const LLM_URL = (process.env.LLM_URL || "http://localhost:4000").replace(
  /\/+$/,
  "",
);
const TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS || 15000);

function criarErroHttp(mensagem, status, codigo, detalhes) {
  const err = new Error(mensagem);
  err.status = status;
  err.codigo = codigo;
  err.detalhes = detalhes;
  return err;
}

// Envia { modeloId, tipoTarefa, prompt } ao modelo e devolve a resposta
// { modeloId, resposta, tokensInput, tokensOutput, latenciaMs, terminadoEm }.
// Deve tratar os erros do serviço (4xx: pedido recusado; serviço indisponível).
async function chamarModelo({ modeloId, tipoTarefa, prompt }) {
  if (
    !modeloId ||
    !tipoTarefa ||
    typeof prompt !== "string" ||
    prompt.trim() === ""
  ) {
    throw criarErroHttp(
      "Parâmetros inválidos para chamarModelo (modeloId, tipoTarefa e prompt são obrigatórios).",
      400,
      "LLM_INPUT_INVALIDO",
    );
  }

  const url = `${LLM_URL}/v1/respostas`;
  let response;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modeloId, tipoTarefa, prompt }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const motivo = err?.name === "TimeoutError" ? "timeout" : "rede";
    throw criarErroHttp(
      `Serviço LLM indisponível em ${url} (${motivo}: ${err?.message || err}).`,
      503,
      "LLM_INDISPONIVEL",
    );
  }

  const texto = await response.text();
  let dados = null;
  if (texto) {
    try {
      dados = JSON.parse(texto);
    } catch {
      dados = { raw: texto };
    }
  }

  if (!response.ok) {
    const detalheMsg =
      (dados &&
        [dados.erro, dados.mensagem || dados.error || dados.message]
          .filter(Boolean)
          .join(": ")) ||
      texto ||
      response.statusText;

    if (response.status >= 400 && response.status < 500) {
      throw criarErroHttp(
        `Pedido recusado pelo mock-llm (${response.status}): ${detalheMsg}`,
        response.status,
        "LLM_PEDIDO_RECUSADO",
        dados,
      );
    }

    throw criarErroHttp(
      `Erro interno no mock-llm (${response.status}): ${detalheMsg}`,
      502,
      "LLM_ERRO_SERVICO",
      dados,
    );
  }

  return {
    modeloId: dados?.modeloId ?? modeloId,
    resposta: dados?.resposta ?? "",
    tokensInput: dados?.tokensInput ?? 0,
    tokensOutput: dados?.tokensOutput ?? 0,
    latenciaMs: dados?.latenciaMs ?? 0,
    terminadoEm: dados?.terminadoEm ?? new Date().toISOString(),
  };
}

module.exports = { chamarModelo };
