// Funções de tratamento de XML. Exemplos de utilização das bibliotecas no LEIAME.md.
const fs = require("fs");
const path = require("path");
const { validateXML } = require("xmllint-wasm"); // validação XSD
const SaxonJS = require("saxon-js"); // transformações XSLT 3.0

const PASTA_XSD = path.join(__dirname, "..", "xsd");
const PASTA_XSLT = path.join(__dirname, "..", "xslt");

function lerFicheiroUtf8(pasta, nomeFicheiro) {
  const caminho = path.join(pasta, nomeFicheiro);
  return fs.readFileSync(caminho, "utf8");
}

// Valida o documento xml (texto) com o XSD indicado (nome do ficheiro na pasta xsd).
// Deve devolver { valido: true|false, erros: [mensagens] }.
async function validarXML(xml, ficheiroXsd) {
  if (typeof xml !== "string" || xml.trim() === "") {
    return { valido: false, erros: ["Documento XML vazio ou inválido."] };
  }

  const schemaConteudo = lerFicheiroUtf8(PASTA_XSD, ficheiroXsd);
  const preload = [];

  if (ficheiroXsd !== "comuns-v1.xsd") {
    const comunsPath = path.join(PASTA_XSD, "comuns-v1.xsd");
    if (fs.existsSync(comunsPath)) {
      preload.push({
        fileName: "comuns-v1.xsd",
        contents: fs.readFileSync(comunsPath, "utf8"),
      });
    }
  }

  const resultado = await validateXML({
    xml: [{ fileName: "documento.xml", contents: xml }],
    schema: [{ fileName: ficheiroXsd, contents: schemaConteudo }],
    preload,
  });

  const erros = (resultado.errors || []).map((err) =>
    typeof err === "string" ? err : err.message || String(err),
  );

  return {
    valido: Boolean(resultado.valid),
    erros,
  };
}

// Converte o documento xml (texto) num objeto JavaScript com a folha XSLT indicada
// (nome do ficheiro na pasta xslt; a folha produz JSON com <xsl:output method="json"/>).
function transformarXML(xml, ficheiroXsl) {
  if (typeof xml !== "string" || xml.trim() === "") {
    throw new Error("Documento XML vazio para transformação XSLT.");
  }

  const xsl = lerFicheiroUtf8(PASTA_XSLT, ficheiroXsl);

  const output = SaxonJS.XPath.evaluate(
    "transform(map{'stylesheet-text': $xsl, 'source-node': parse-xml($xml), 'delivery-format': 'serialized'})?output",
    [],
    { params: { xsl, xml } },
  );

  const textoJson = Array.isArray(output) ? output.join("") : String(output);
  return JSON.parse(textoJson);
}

module.exports = { validarXML, transformarXML };
