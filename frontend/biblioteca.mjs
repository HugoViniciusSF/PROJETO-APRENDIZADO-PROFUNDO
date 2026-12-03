import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, stat, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const tiposVideo = new Map([
  [".mp4", "video/mp4"], [".m4v", "video/mp4"], [".mov", "video/quicktime"],
  [".webm", "video/webm"], [".avi", "video/x-msvideo"], [".mkv", "video/x-matroska"],
]);

export function erroApi(status, mensagem) {
  return Object.assign(new Error(mensagem), { status });
}

function nomePasta(nome) {
  if (typeof nome !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(nome)) {
    throw erroApi(400, "Use letras, números, hífen ou sublinhado no nome da pasta.");
  }
  return nome;
}

function tipoVideo(nome) {
  return typeof nome === "string" && !nome.startsWith(".") &&
    !/[\\/\u0000-\u001f]/u.test(nome) && tiposVideo.get(extname(nome).toLowerCase());
}

export function lerPoligonos(texto) {
  if (typeof texto !== "string" || texto.length > 65536) {
    throw erroApi(400, "Envie um JSON com as vagas demarcadas.");
  }
  let vagas;
  try {
    vagas = JSON.parse(texto);
  } catch {
    throw erroApi(400, "O JSON das vagas é inválido.");
  }
  if (!vagas || typeof vagas !== "object" || Array.isArray(vagas) || Object.keys(vagas).length === 0 ||
    Object.entries(vagas).some(([id, pontos]) =>
      !id.trim() || !Array.isArray(pontos) || pontos.length < 3 || pontos.some(ponto =>
        !Array.isArray(ponto) || ponto.length !== 2 || ponto.some(valor => !Number.isFinite(valor) || valor < 0)))) {
    throw erroApi(400, "Cada vaga deve ter um nome e pelo menos três pares de coordenadas.");
  }
  return vagas;
}

async function hash(fluxo) {
  const soma = createHash("sha256");
  for await (const parte of fluxo) soma.update(parte);
  return soma.digest("hex");
}

function json(dados) {
  return JSON.stringify(dados, null, 2) + "\n";
}

function gerarCsv(amostras) {
  const linhas = ["instante_s,vaga,observado,confirmado"];
  for (const amostra of amostras) {
    for (const [id, ocupado] of Object.entries(amostra.vagas)) {
      const texto = /^[=+@-]/.test(id) ? "'" + id : id;
      const nome = '"' + texto.replaceAll('"', '""') + '"';
      linhas.push([amostra.instante_s, nome, Number(amostra.observadas[id]), Number(ocupado)].join(","));
    }
  }
  return linhas.join("\n") + "\n";
}

export function criarBiblioteca(base, exportarVideo) {
  async function localizarPasta(pasta) {
    const diretorio = join(base, nomePasta(pasta));
    let itens;
    try {
      if (!(await lstat(diretorio)).isDirectory()) throw erroApi(404, "Pasta de vídeo não encontrada.");
      itens = await readdir(diretorio, { withFileTypes: true });
    } catch (erro) {
      if (erro.code === "ENOENT") throw erroApi(404, "Pasta de vídeo não encontrada.");
      throw erro;
    }
    const arquivos = itens.filter(item => item.isFile()).map(item => item.name);
    const vagas = ["vagas.json", `${pasta}_vagas.json`].find(nome => arquivos.includes(nome));
    return { diretorio, arquivos, vagas };
  }

  async function localizarVideo(pasta, video) {
    const dados = await localizarPasta(pasta);
    if (!tipoVideo(video) || !dados.arquivos.includes(video)) {
      throw erroApi(404, "O vídeo escolhido não está nessa pasta.");
    }
    return { ...dados, arquivo: join(dados.diretorio, video), pasta, video };
  }

  async function listar() {
    await mkdir(base, { recursive: true });
    const diretorios = await readdir(base, { withFileTypes: true });
    const nomes = diretorios.filter(item => item.isDirectory() && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(item.name))
      .map(item => item.name).sort();
    const pastas = [];
    for (const nome of nomes) {
      const { diretorio, arquivos, vagas } = await localizarPasta(nome);
      const videos = [];
      for (const arquivo of arquivos.filter(tipoVideo).sort()) {
        videos.push({ nome: arquivo, bytes: (await stat(join(diretorio, arquivo))).size });
      }
      pastas.push({ nome, videos, demarcada: Boolean(vagas) });
    }
    return { pastas };
  }

  async function carregarVagas(dados) {
    return dados.vagas ? lerPoligonos(await readFile(join(dados.diretorio, dados.vagas), "utf8")) : {};
  }

  async function salvarVagas(formulario) {
    const modo = formulario.get("modo");
    const pasta = nomePasta(formulario.get("pasta"));
    const vagas = lerPoligonos(formulario.get("vagas"));
    const arquivo = formulario.get("video");
    const pastaOrigem = formulario.get("pasta_origem");
    const videoOrigem = formulario.get("video_origem");
    const origem = pastaOrigem ? await localizarVideo(pastaOrigem, videoOrigem) : null;
    const arquivoLocal = arquivo instanceof File && arquivo.size && tipoVideo(arquivo.name) ? arquivo : null;
    if (!origem && !arquivoLocal) throw erroApi(400, "Escolha um arquivo de vídeo válido.");

    if (modo === "substituir") {
      const destino = await localizarVideo(pasta, formulario.get("video_destino"));
      if (origem?.arquivo !== destino.arquivo) {
        const fluxo = origem ? createReadStream(origem.arquivo) : Readable.fromWeb(arquivoLocal.stream());
        if (await hash(fluxo) !== await hash(createReadStream(destino.arquivo))) {
          throw erroApi(409, "O vídeo selecionado é diferente do arquivo salvo. Escolha uma pasta nova.");
        }
      }
      const nome = destino.vagas ?? "vagas.json";
      const temporario = join(destino.diretorio, `.vagas-${randomUUID()}.tmp`);
      try {
        await writeFile(temporario, json(vagas), { flag: "wx" });
        await rename(temporario, join(destino.diretorio, nome));
      } finally {
        await rm(temporario, { force: true });
      }
      return { pasta, video: destino.video, arquivoVagas: nome };
    }

    if (modo !== "nova") throw erroApi(400, "Escolha como salvar a demarcação.");
    const video = origem?.video ?? arquivoLocal.name;
    const destino = join(base, pasta);
    await mkdir(base, { recursive: true });
    const temporario = await mkdtemp(join(base, ".gravacao-"));
    let reservada = false;
    let pronta = false;
    try {
      if (origem) await copyFile(origem.arquivo, join(temporario, video));
      else await pipeline(Readable.fromWeb(arquivoLocal.stream()), createWriteStream(join(temporario, video)));
      await writeFile(join(temporario, "vagas.json"), json(vagas));
      try {
        await mkdir(destino);
        reservada = true;
      } catch (erro) {
        if (erro.code === "EEXIST") throw erroApi(409, "Já existe uma pasta com esse nome. Escolha outro nome ou use a opção de substituir.");
        throw erro;
      }
      await rename(temporario, destino);
      pronta = true;
      return { pasta, video, arquivoVagas: "vagas.json" };
    } finally {
      if (!pronta) {
        await rm(temporario, { recursive: true, force: true });
        if (reservada) await rmdir(destino);
      }
    }
  }

  async function servirVideo(req, res, dados) {
    const { size } = await stat(dados.arquivo);
    const cabecalhos = {
      "Accept-Ranges": "bytes",
      "Content-Type": tipoVideo(dados.video),
      "Cache-Control": "no-store",
    };
    let inicio = 0;
    let fim = size - 1;
    const range = req.headers.range;
    if (range) {
      const trecho = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (trecho?.[1]) {
        inicio = Number(trecho[1]);
        if (trecho[2]) fim = Math.min(fim, Number(trecho[2]));
      } else if (trecho?.[2]) {
        inicio = Math.max(0, size - Number(trecho[2]));
      }
      if (!trecho || (!trecho[1] && !trecho[2]) || !Number.isSafeInteger(inicio) || inicio > fim) {
        res.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
        return;
      }
      cabecalhos["Content-Range"] = `bytes ${inicio}-${fim}/${size}`;
    }
    cabecalhos["Content-Length"] = Math.max(0, fim - inicio + 1);
    res.writeHead(range ? 206 : 200, cabecalhos);
    if (req.method === "HEAD" || !size) return res.end();
    await pipeline(createReadStream(dados.arquivo, { start: inicio, end: fim }), res);
  }

  async function salvarResultados(execucao) {
    const dados = await localizarVideo(execucao.pasta, execucao.video);
    const resultados = join(dados.diretorio, "resultados");
    await mkdir(resultados, { recursive: true });
    if (!(await lstat(resultados)).isDirectory()) throw erroApi(409, "A pasta de resultados não é válida.");
    const instante = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
    const nome = `deteccao-${instante}-${execucao.id.slice(0, 8)}`;
    const temporario = await mkdtemp(join(resultados, ".deteccao-"));
    try {
      const { pasta, video, demarcacao, amostras } = execucao;
      const manifesto = join(temporario, "deteccao.json");
      await writeFile(manifesto, json({ pasta, video, demarcacao, amostras }));
      await writeFile(join(temporario, "ocupacao.csv"), gerarCsv(amostras));
      await exportarVideo(dados.arquivo, manifesto, join(temporario, "ocupacao.mp4"));
      await rename(temporario, join(resultados, nome));
      return { caminho: `data/videos/${pasta}/resultados/${nome}` };
    } finally {
      await rm(temporario, { recursive: true, force: true });
    }
  }

  return { listar, localizarPasta, localizarVideo, carregarVagas, salvarVagas, servirVideo, salvarResultados };
}
