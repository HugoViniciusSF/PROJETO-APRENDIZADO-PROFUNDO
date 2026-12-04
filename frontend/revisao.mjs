import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { erroApi, lerPoligonos } from "./biblioteca.mjs";

const nomeExecucao = /^deteccao-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-[a-f0-9]{8}$/;

async function verificarTipo(caminho, tipo) {
  try {
    if (!(await lstat(caminho))[tipo]()) throw erroApi(409, "A pasta ou o arquivo da revisão não é válido.");
    return true;
  } catch (erro) {
    if (erro.code === "ENOENT") return false;
    throw erro;
  }
}

async function lerArquivo(caminho) {
  return await verificarTipo(caminho, "isFile") ? readFile(caminho, "utf8") : null;
}

function versaoDoCsv(csv) {
  return csv === null ? null : createHash("sha256").update(csv).digest("hex");
}

function montarCsv(amostras, rotulos) {
  if (!Array.isArray(rotulos) || !rotulos.length) throw erroApi(400, "Marque pelo menos uma vaga antes de salvar.");
  const pares = new Map();
  for (const linha of rotulos) {
    if (!Array.isArray(linha) || linha.length !== 3) throw erroApi(400, "Os rótulos da revisão são inválidos.");
    const [indice, vaga, ocupada] = linha;
    const chave = JSON.stringify([indice, vaga]);
    if (!Number.isInteger(indice) || !amostras[indice] || typeof vaga !== "string" ||
        !Object.hasOwn(amostras[indice].vagas, vaga) || typeof ocupada !== "boolean" || pares.has(chave)) {
      throw erroApi(400, "Cada vaga e instante da execução deve receber um único estado.");
    }
    pares.set(chave, ocupada);
  }
  const linhas = ["instante_s,vaga,ocupada"];
  amostras.forEach((amostra, indice) => {
    for (const vaga of Object.keys(amostra.vagas)) {
      const ocupada = pares.get(JSON.stringify([indice, vaga]));
      if (ocupada === undefined) continue;
      linhas.push(`${amostra.instante_s},"${vaga.replaceAll('"', '""')}",${Number(ocupada)}`);
    }
  });
  return linhas.join("\n") + "\n";
}

export function criarRevisao(biblioteca, executarPython) {
  const emEdicao = new Set();

  async function lerExecucao(diretorio, pasta, id) {
    if (typeof id !== "string" || !nomeExecucao.test(id)) throw erroApi(400, "Escolha uma detecção salva.");
    const resultados = join(diretorio, "resultados");
    const execucao = join(resultados, id);
    if (!(await verificarTipo(resultados, "isDirectory")) || !(await verificarTipo(execucao, "isDirectory"))) {
      throw erroApi(404, "A detecção escolhida não foi encontrada.");
    }
    const manifesto = join(execucao, "deteccao.json");
    const texto = await lerArquivo(manifesto);
    if (!texto) throw erroApi(404, "A detecção escolhida não tem arquivo de previsões.");
    let dados;
    try {
      dados = JSON.parse(texto);
    } catch {
      throw erroApi(422, "O arquivo de previsões da detecção é inválido.");
    }
    if (dados?.pasta !== pasta || typeof dados.video !== "string" || !Array.isArray(dados.amostras) || !dados.amostras.length) {
      throw erroApi(422, "A detecção escolhida não tem os dados necessários para a revisão.");
    }
    return { dados, manifesto, revisao: join(execucao, "revisao"), caminho: `data/videos/${pasta}/resultados/${id}/revisao` };
  }

  async function listar() {
    const { pastas } = await biblioteca.listar();
    const lista = [];
    for (const pasta of pastas) {
      const { diretorio } = await biblioteca.localizarPasta(pasta.nome);
      const resultados = join(diretorio, "resultados");
      if (!(await verificarTipo(resultados, "isDirectory"))) continue;
      const itens = await readdir(resultados, { withFileTypes: true });
      for (const item of itens) {
        if (!item.isDirectory() || !nomeExecucao.test(item.name)) continue;
        let dados;
        try {
          ({ dados } = await lerExecucao(diretorio, pasta.nome, item.name));
        } catch (erro) {
          if (erro.status === 404 || erro.status === 422) continue;
          throw erro;
        }
        if (pasta.videos.some(video => video.nome === dados.video)) {
          lista.push({ pasta: pasta.nome, execucao: item.name, video: dados.video, instantes: dados.amostras.length });
        }
      }
    }
    return lista.sort((a, b) => b.execucao.localeCompare(a.execucao));
  }

  async function localizar(pasta, id) {
    const { diretorio } = await biblioteca.localizarPasta(pasta);
    const execucao = await lerExecucao(diretorio, pasta, id);
    const origem = await biblioteca.localizarVideo(pasta, execucao.dados.video);
    await biblioteca.conferirVideo(origem, execucao.dados.video_sha256);
    const demarcacao = lerPoligonos(JSON.stringify(execucao.dados.demarcacao));
    const quantidadeVagas = Object.keys(demarcacao).length;
    const { alinhamento } = execucao.dados;
    const amostras = execucao.dados.amostras.map(({ instante_s, vagas, observadas }) => {
      if (!Number.isFinite(instante_s) || instante_s < 0 || !vagas || !observadas ||
          Object.keys(vagas).length !== quantidadeVagas || Object.keys(observadas).length !== quantidadeVagas ||
          Object.entries(vagas).some(([vaga, valor]) => !Object.hasOwn(demarcacao, vaga) ||
            !Object.hasOwn(observadas, vaga) || typeof valor !== "boolean" || typeof observadas[vaga] !== "boolean")) {
        throw erroApi(422, "A execução salva tem estados de ocupação inválidos.");
      }
      const matriz = alinhamento?.matrizes?.[Math.round(instante_s * alinhamento.fps)];
      if (alinhamento && (!Array.isArray(matriz) || matriz.length !== 2 || matriz.some(linha =>
        !Array.isArray(linha) || linha.length !== 3 || !linha.every(Number.isFinite)))) {
        throw erroApi(422, "O alinhamento salvo para este quadro é inválido.");
      }
      return { instante_s, vagas, observadas, matriz };
    });
    return { ...execucao, origem, demarcacao, amostras };
  }

  async function lerCsv(execucao) {
    if (!(await verificarTipo(execucao.revisao, "isDirectory"))) return null;
    return lerArquivo(join(execucao.revisao, "rotulos.csv"));
  }

  async function abrir(pasta, id) {
    const execucao = await localizar(pasta, id);
    const csv = await lerCsv(execucao);
    const versao = versaoDoCsv(csv);
    let rotulos = [];
    let avaliacao = null;
    if (csv !== null) {
      const { stdout } = await executarPython("src/revisar_ocupacao.py",
        ["rotulos", execucao.manifesto, join(execucao.revisao, "rotulos.csv")], "Não foi possível ler os rótulos salvos.",
        { maxBuffer: 5 * 1024 * 1024 });
      if (versaoDoCsv(await lerCsv(execucao)) !== versao) throw erroApi(409, "Os rótulos mudaram em outra aba. Reabra a detecção.");
      rotulos = JSON.parse(stdout);
      const arquivo = await lerArquivo(join(execucao.revisao, "avaliacao.json"));
      if (arquivo) {
        const salva = JSON.parse(arquivo);
        if (salva.versao_rotulos === versao) avaliacao = salva;
      }
    }
    const confirmacao = execucao.dados.parametros?.amostras_para_confirmar;
    return { video: execucao.dados.video, demarcacao: execucao.demarcacao, amostras: execucao.amostras,
      amostras_para_confirmar: Number.isSafeInteger(confirmacao) && confirmacao > 0 ? confirmacao : null,
      rotulos, versao, avaliacao };
  }

  async function quadro(pasta, id, numero) {
    const { diretorio } = await biblioteca.localizarPasta(pasta);
    const { dados } = await lerExecucao(diretorio, pasta, id);
    const indice = typeof numero === "string" && /^\d+$/.test(numero) ? Number(numero) : -1;
    const amostra = dados.amostras[indice];
    if (!amostra) throw erroApi(404, "O quadro da detecção não foi encontrado.");
    if (!Number.isFinite(amostra.instante_s) || amostra.instante_s < 0) {
      throw erroApi(422, "O instante da detecção é inválido.");
    }
    const origem = await biblioteca.localizarVideo(pasta, dados.video);
    await biblioteca.conferirVideo(origem, dados.video_sha256);
    const temporario = await mkdtemp(join(tmpdir(), "quadro-vagas-"));
    try {
      const saida = join(temporario, "quadro.jpg");
      await executarPython("src/revisar_ocupacao.py", ["quadro", origem.arquivo, String(amostra.instante_s), saida],
        "Não foi possível carregar o quadro original.", { timeout: 30000 });
      await biblioteca.conferirVideo(origem, dados.video_sha256);
      return await readFile(saida);
    } finally {
      await rm(temporario, { recursive: true, force: true });
    }
  }

  async function alterar(pasta, id, versao, acao) {
    const execucao = await localizar(pasta, id);
    if (emEdicao.has(execucao.revisao)) throw erroApi(409, "A revisão está sendo salva ou avaliada.");
    emEdicao.add(execucao.revisao);
    try {
      const atual = versaoDoCsv(await lerCsv(execucao));
      if (atual !== versao) throw erroApi(409, "Os rótulos mudaram em outra aba. Reabra a detecção antes de continuar.");
      return await acao(execucao);
    } finally {
      emEdicao.delete(execucao.revisao);
    }
  }

  async function salvar(pasta, id, versao, rotulos) {
    return alterar(pasta, id, versao, async execucao => {
      const csv = montarCsv(execucao.amostras, rotulos);
      if (!(await verificarTipo(execucao.revisao, "isDirectory"))) await mkdir(execucao.revisao);
      const temporario = join(execucao.revisao, `.rotulos-${randomUUID()}.tmp`);
      try {
        await writeFile(temporario, csv, { flag: "wx" });
        await rename(temporario, join(execucao.revisao, "rotulos.csv"));
        return { versao: versaoDoCsv(csv), caminho: `${execucao.caminho}/rotulos.csv` };
      } finally {
        await rm(temporario, { force: true });
      }
    });
  }

  async function avaliar(pasta, id, versao) {
    return alterar(pasta, id, versao, async execucao => {
      if (!versao) throw erroApi(400, "Salve o CSV da revisão antes de avaliar.");
      const temporario = join(execucao.revisao, `.avaliacao-${randomUUID()}.tmp`);
      try {
        const rotulos = join(execucao.revisao, "rotulos.csv");
        await executarPython("src/avaliar_ocupacao.py", [execucao.manifesto, rotulos, temporario],
          "Não foi possível calcular as métricas da detecção.");
        const avaliacao = JSON.parse(await readFile(temporario, "utf8"));
        if (avaliacao.pares_avaliados !== avaliacao.previsoes_disponiveis) {
          throw erroApi(400, "Revise todas as vagas da execução e salve o CSV antes de avaliar.");
        }
        avaliacao.versao_rotulos = versao;
        await writeFile(temporario, JSON.stringify(avaliacao, null, 2) + "\n");
        await rename(temporario, join(execucao.revisao, "avaliacao.json"));
        return { avaliacao, caminho: `${execucao.caminho}/avaliacao.json` };
      } finally {
        await rm(temporario, { force: true });
      }
    });
  }

  return { listar, abrir, quadro, salvar, avaliar };
}
