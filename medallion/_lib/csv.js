const fs = require("fs");

function detetarSeparador(linha) {
  const virgulas = (linha.match(/,/g) || []).length;
  const pontoEVirgula = (linha.match(/;/g) || []).length;
  return pontoEVirgula > virgulas ? ";" : ",";
}

function parseLinhaCsv(linha, sep) {
  const cols = [];
  let atual = "";
  let emAspas = false;

  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    if (ch === '"') {
      if (emAspas && linha[i + 1] === '"') {
        atual += '"';
        i++;
      } else {
        emAspas = !emAspas;
      }
    } else if (ch === sep && !emAspas) {
      cols.push(atual);
      atual = "";
    } else {
      atual += ch;
    }
  }
  cols.push(atual);
  return cols;
}

function lerCsv(caminhoFicheiro) {
  let raw = fs.readFileSync(caminhoFicheiro, "utf8");
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);

  const linhas = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (!linhas.length) return [];

  const sep = detetarSeparador(linhas[0]);
  const cabecalhos = parseLinhaCsv(linhas[0], sep).map((h) => h.trim());

  const registos = [];
  for (let i = 1; i < linhas.length; i++) {
    const valores = parseLinhaCsv(linhas[i], sep);
    const doc = {};
    for (let c = 0; c < cabecalhos.length; c++) {
      doc[cabecalhos[c]] = (valores[c] ?? "").trim();
    }
    doc._ficheiro = caminhoFicheiro;
    doc._linha = i + 1;
    registos.push(doc);
  }

  return registos;
}

module.exports = { lerCsv };
