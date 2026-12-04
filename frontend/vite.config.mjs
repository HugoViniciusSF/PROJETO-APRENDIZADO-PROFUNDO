import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { defineConfig } from "vite";
import { criarBiblioteca, erroApi, lerInstanteDemarcacao, lerPoligonos } from "./biblioteca.mjs";
import { criarRevisao } from "./revisao.mjs";

const executar = promisify(execFile);
const raiz = fileURLToPath(new URL("../", import.meta.url));
const limite = 256 * 1024 * 1024;
const ambiente = join(raiz, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");

function tamanhoValido(req, maximo) {
  const tamanho = Number(req.headers["content-length"]);
  return Number.isSafeInteger(tamanho) && tamanho > 0 && tamanho <= maximo;
}

async function lerFormulario(req) {
  if (!tamanhoValido(req, limite)) throw erroApi(413, "Escolha um vídeo com menos de 256 MB.");
  const contentType = req.headers["content-type"];
  if (!contentType?.startsWith("multipart/form-data;")) throw erroApi(400, "Envie o formulário do editor.");
  try {
    return await new Request("http://localhost", {
      method: "POST",
      headers: { "Content-Type": contentType },
      body: Readable.toWeb(req),
      duplex: "half",
    }).formData();
  } catch {
    throw erroApi(400, "Não foi possível ler o formulário enviado.");
  }
}

async function lerJson(req, maximo, mensagem) {
  if (!tamanhoValido(req, maximo)) throw erroApi(400, mensagem);
  const partes = [];
  for await (const parte of req) partes.push(parte);
  try {
    const dados = JSON.parse(Buffer.concat(partes).toString("utf8"));
    if (!dados || typeof dados !== "object" || Array.isArray(dados)) throw new TypeError();
    return dados;
  } catch {
    throw erroApi(400, mensagem);
  }
}

async function executarPython(script, argumentos, mensagemErro, opcoes = {}) {
  const python = process.env.PYTHON_EXECUTABLE || (existsSync(ambiente) ? ambiente : "python3");
  try {
    return await executar(python, [script, ...argumentos], {
      cwd: raiz,
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
      ...opcoes,
    });
  } catch (erro) {
    const mensagem = erro.stderr?.split("\n").find(linha => linha.startsWith("Erro: "));
    throw erroApi(422, mensagem?.slice(6) ?? mensagemErro);
  }
}

function editorLocal() {
  const biblioteca = criarBiblioteca(join(raiz, "data", "videos"), async (video, manifesto, saida) => {
    await executarPython("src/exportar_video.py", [video, manifesto, saida], "Não foi possível gerar o MP4 anotado.");
    if (process.platform === "darwin") await executar("/usr/bin/chflags", ["-R", "nohidden", dirname(saida)]);
  });
  const revisao = criarRevisao(biblioteca, executarPython);
  let ocupado = false;
  let ultimaExecucao = null;

  async function detectar(formulario, sinal) {
    const pastaSalva = formulario.get("pasta_origem");
    const origem = pastaSalva ? await biblioteca.localizarVideo(pastaSalva, formulario.get("video_origem")) : null;
    const video = formulario.get("video");
    if (!origem && (!(video instanceof File) || !video.size)) throw erroApi(400, "Escolha um vídeo gravado.");
    const vagas = lerPoligonos(formulario.get("vagas"));
    const enquadramento = formulario.get("enquadramento") ?? "inclinado";
    if (enquadramento !== "inclinado" && enquadramento !== "aereo") {
      throw erroApi(400, "Escolha a vista inclinada ou aérea.");
    }
    const pasta = await mkdtemp(join(tmpdir(), "editor-vagas-"));
    try {
      const entrada = origem?.arquivo ?? join(pasta, "video");
      const poligonos = join(pasta, "vagas.json");
      const saida = join(pasta, "previa.json");
      if (!origem) {
        await pipeline(Readable.fromWeb(video.stream()), createWriteStream(entrada), { signal: sinal });
      }
      await writeFile(poligonos, JSON.stringify(vagas), "utf8");
      const argumentos = [entrada, poligonos, saida, "--enquadramento", enquadramento];
      if (enquadramento === "aereo") {
        const campo = formulario.get("referencia_s");
        const referencia = campo === null && origem
          ? (await biblioteca.carregarVagas(origem)).referencia_s : lerInstanteDemarcacao(campo);
        argumentos.push("--referencia-s", String(referencia));
      }
      const assinatura = origem ? await biblioteca.assinarVideo(origem) : null;
      await executarPython("src/previa.py", argumentos,
        "Não foi possível processar o vídeo. Confira o ambiente Python e os pesos do YOLO26n.",
        { signal: sinal, timeout: 300000 });
      const resultado = JSON.parse(await readFile(saida, "utf8"));
      const id = origem ? randomUUID() : null;
      if (origem) {
        await biblioteca.conferirVideo(origem, assinatura);
        ultimaExecucao = {
          id,
          pasta: origem.pasta,
          video: origem.video,
          video_sha256: assinatura,
          enquadramento,
          demarcacao: vagas,
          intervalo_amostras_s: resultado.intervalo_amostras_s,
          parametros: resultado.parametros,
          amostras: resultado.amostras,
          alinhamento: resultado.alinhamento,
        };
      }
      return { ...resultado, id };
    } finally {
      await rm(pasta, { recursive: true, force: true });
    }
  }

  function configurar(servidor) {
    servidor.middlewares.use("/api", (req, res, next) => {
      async function atender() {
        const { pathname, searchParams } = new URL(req.url, "http://localhost");
        function responder(codigo, dados) {
          if (res.destroyed || res.headersSent) return;
          res.writeHead(codigo, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
          res.end(JSON.stringify(dados));
        }
        const metodo = req.method;
        if (metodo === "POST") {
          const origem = req.headers.origin;
          if (origem && origem !== `http://${req.headers.host}` && origem !== `https://${req.headers.host}`) {
            return responder(403, { erro: "Abra o editor no endereço local do Vite." });
          }
        }

        try {
          if (metodo === "GET" && pathname === "/videos") return responder(200, await biblioteca.listar());
          if (["GET", "HEAD"].includes(metodo) && ["/videos/arquivo", "/videos/vagas"].includes(pathname)) {
            const origem = await biblioteca.localizarVideo(searchParams.get("pasta"), searchParams.get("video"));
            if (pathname === "/videos/arquivo") return await biblioteca.servirVideo(req, res, origem);
            return responder(200, await biblioteca.carregarVagas(origem));
          }
          if (metodo === "POST" && pathname === "/videos/vagas") {
            return responder(200, await biblioteca.salvarVagas(await lerFormulario(req)));
          }
          if (metodo === "POST" && pathname === "/videos/resultados") {
            const { id } = await lerJson(req, 1024, "Envie o identificador da execução.");
            const execucao = ultimaExecucao;
            if (!execucao || execucao.id !== id) throw erroApi(409, "Rode a detecção novamente para salvar o resultado.");
            if (execucao.salvando) throw erroApi(409, "O resultado já está sendo salvo.");
            execucao.salvando = true;
            try {
              execucao.saida ??= await biblioteca.salvarResultados(execucao);
              return responder(200, execucao.saida);
            } finally {
              execucao.salvando = false;
            }
          }
          if (metodo === "GET" && pathname === "/revisao") return responder(200, await revisao.listar());
          if (metodo === "GET" && pathname === "/revisao/execucao") {
            return responder(200, await revisao.abrir(searchParams.get("pasta"), searchParams.get("execucao")));
          }
          if (metodo === "GET" && pathname === "/revisao/quadro") {
            const imagem = await revisao.quadro(searchParams.get("pasta"), searchParams.get("execucao"), searchParams.get("indice"));
            if (res.destroyed) return;
            res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store" });
            return res.end(imagem);
          }
          if (metodo === "POST" && pathname === "/revisao/rotulos") {
            const { pasta, execucao, versao, rotulos } = await lerJson(req, 5 * 1024 * 1024, "Envie os rótulos da revisão.");
            return responder(200, await revisao.salvar(pasta, execucao, versao, rotulos));
          }
          if (metodo === "POST" && pathname === "/revisao/avaliacao") {
            const { pasta, execucao, versao } = await lerJson(req, 1024, "Envie a execução e o CSV salvo para avaliar.");
            return responder(200, await revisao.avaliar(pasta, execucao, versao));
          }
          if (metodo === "POST" && pathname === "/deteccao") {
            if (ocupado) throw erroApi(409, "Já há uma detecção em andamento.");
            ocupado = true;
            const cancelamento = new AbortController();
            res.once("close", () => cancelamento.abort());
            try {
              return responder(200, await detectar(await lerFormulario(req), cancelamento.signal));
            } finally {
              ocupado = false;
            }
          }
          next();
        } catch (erro) {
          if (!erro.status && !res.destroyed) servidor.config.logger.error(String(erro));
          responder(erro.status || 500, { erro: erro.status ? erro.message : "Não foi possível acessar os arquivos locais." });
        }
      }

      void atender().catch(erro => servidor.config.logger.error(String(erro)));
    });
  }

  return { name: "editor-local", configureServer: configurar, configurePreviewServer: configurar };
}

export default defineConfig({
  plugins: [editorLocal()],
  build: {
    rollupOptions: {
      input: {
        editor: fileURLToPath(new URL("./index.html", import.meta.url)),
        revisao: fileURLToPath(new URL("./revisao.html", import.meta.url)),
      },
    },
  },
});
