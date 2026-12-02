import { styles } from "./styles.js";
import { api, parametros, type PastaSalva, type Referencia } from "./biblioteca.js";

type Ponto = [number, number];
type Retangulo = { x: number; y: number; largura: number; altura: number };
type Amostra = {
  instante_s: number;
  caixas: [number, number, number, number][];
  vagas: Record<string, boolean>;
};

function elemento<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

const estilo = document.createElement("style");
estilo.textContent = styles;
document.head.append(estilo);

const video = elemento<HTMLVideoElement>("video");
const quadro = elemento<HTMLCanvasElement>("quadro");
const referencia = document.createElement("canvas");
const desenho = quadro.getContext("2d")!;
const imagem = referencia.getContext("2d")!;
const areas = new Map<string, Ponto[]>();
const pontos: Ponto[] = [];
let fixado = false;
let selecionada = "";
let urlVideo = "";
let arquivoAtual: File | null = null;
let origemSalva: Referencia | null = null;
let alterado = false;
let analisando = false;
let salvando = false;
let abrindo = false;
let consultando = false;
let naBiblioteca = false;
let amostras: Amostra[] = [];
let exibida: Amostra | undefined;
let idExecucao: string | null = null;
let pastas: PastaSalva[] = [];
let opcoes: Referencia[] = [];
let destinos: Referencia[] = [];

const arquivoVideo = elemento<HTMLInputElement>("arquivo-video");
const arquivoJson = elemento<HTMLInputElement>("arquivo-json");
const botaoFixar = elemento<HTMLButtonElement>("fixar-quadro");
const botaoTrocar = elemento<HTMLButtonElement>("trocar-quadro");
const botaoExportar = elemento<HTMLButtonElement>("exportar");
const botaoAbrir = elemento<HTMLButtonElement>("abrir-video");
const botaoIniciar = elemento<HTMLButtonElement>("iniciar");
const botaoImportar = elemento<HTMLButtonElement>("importar");
const botaoDesfazer = elemento<HTMLButtonElement>("desfazer");
const botaoLimpar = elemento<HTMLButtonElement>("limpar-pontos");
const botaoConcluir = elemento<HTMLButtonElement>("concluir");
const nomeVaga = elemento<HTMLInputElement>("nome-vaga");
const status = elemento("status");
const lista = elemento<HTMLUListElement>("lista-vagas");
const abaDemarcar = elemento<HTMLButtonElement>("aba-demarcar");
const abaDetectar = elemento<HTMLButtonElement>("aba-detectar");
const videoSalvo = elemento<HTMLSelectElement>("video-salvo");
const botaoAbrirSalvo = elemento<HTMLButtonElement>("abrir-salvo");
const botaoSalvarResultados = elemento<HTMLButtonElement>("salvar-resultados");
const modal = elemento<HTMLDialogElement>("modal-salvar");
const modoExistente = elemento<HTMLInputElement>("modo-existente");
const modoNovo = elemento<HTMLInputElement>("modo-novo");
const destinoExistente = elemento<HTMLSelectElement>("destino-existente");
const nomePasta = elemento<HTMLInputElement>("nome-pasta");
const confirmarSalvar = elemento<HTMLButtonElement>("confirmar-salvar");
const cancelarSalvar = elemento<HTMLButtonElement>("cancelar-salvar");

function avisar(texto: string, erro = false) {
  status.textContent = texto;
  status.classList.toggle("erro", erro);
}

function atualizarControles() {
  const ocupado = analisando || salvando || abrindo;
  const editando = fixado && !ocupado && !naBiblioteca;
  const escolhida = videoSalvo.value === "" ? undefined : opcoes[Number(videoSalvo.value)];
  const pronta = Boolean(escolhida && escolhida.pasta === origemSalva?.pasta && escolhida.video === origemSalva.video && !alterado);
  botaoFixar.hidden = fixado || naBiblioteca;
  botaoFixar.disabled = ocupado || video.readyState < 2 || video.seeking || video.hidden;
  botaoTrocar.hidden = !fixado || naBiblioteca;
  botaoTrocar.disabled = ocupado;
  botaoImportar.disabled = !editando;
  nomeVaga.disabled = !editando;
  botaoDesfazer.disabled = !editando || pontos.length === 0;
  botaoLimpar.disabled = botaoDesfazer.disabled;
  botaoConcluir.disabled = !editando || pontos.length < 3 || !nomeVaga.value.trim();
  botaoExportar.hidden = naBiblioteca;
  botaoExportar.disabled = ocupado || areas.size === 0 || pontos.length > 0;
  botaoAbrir.hidden = naBiblioteca;
  botaoAbrir.disabled = ocupado;
  botaoIniciar.disabled = ocupado || !(arquivoAtual || origemSalva) || areas.size === 0 || pontos.length > 0 ||
    video.readyState < 2 || video.error !== null || (naBiblioteca && !pronta);
  botaoIniciar.textContent = analisando ? "Analisando vídeo" : amostras.length ? "Reproduzir detecção" : "Iniciar detecção";
  abaDemarcar.disabled = ocupado;
  abaDetectar.disabled = ocupado;
  videoSalvo.disabled = ocupado || !opcoes.length;
  botaoAbrirSalvo.disabled = ocupado || videoSalvo.value === "";
  botaoSalvarResultados.disabled = ocupado || !pronta || !idExecucao;
  for (const botao of lista.querySelectorAll<HTMLButtonElement>(".remover")) botao.disabled = !editando;
  elemento("ajuda-pontos").textContent = fixado
    ? "Clique nos cantos da vaga. Marque pelo menos três pontos."
    : "Fixe um quadro para começar a demarcar.";
}

function proximoNome() {
  let numero = 1;
  while (areas.has(`A${numero}`)) numero++;
  nomeVaga.value = `A${numero}`;
}

function tracar(poligono: Ponto[], cor: string, preenchimento: string, fechar: boolean, escala: number) {
  if (!poligono.length) return;
  desenho.beginPath();
  desenho.moveTo(...poligono[0]);
  for (const ponto of poligono.slice(1)) desenho.lineTo(...ponto);
  if (fechar) {
    desenho.closePath();
    desenho.fillStyle = preenchimento;
    desenho.fill();
  }
  desenho.lineJoin = "round";
  desenho.lineWidth = 2 * escala;
  desenho.strokeStyle = cor;
  desenho.stroke();
}

function desenhar() {
  if (!fixado) return;
  desenho.drawImage(referencia, 0, 0);
  const escala = Math.max(1, quadro.width / 900);
  desenho.font = `600 ${14 * escala}px system-ui`;
  for (const [id, poligono] of areas) {
    const ativa = id === selecionada;
    tracar(poligono, ativa ? "#fbd973" : "#65e3c0", ativa ? "#f4b62c38" : "#26ce9f30", true, escala);
    const [x, y] = poligono[0];
    desenho.lineWidth = 3 * escala;
    desenho.strokeStyle = "#152420";
    desenho.fillStyle = "#ffffff";
    desenho.strokeText(id, x + 4 * escala, y + 16 * escala);
    desenho.fillText(id, x + 4 * escala, y + 16 * escala);
  }

  tracar(pontos, "#ffe18a", "#ffdc7633", pontos.length >= 3, escala);
  for (const ponto of pontos) {
    desenho.beginPath();
    desenho.arc(...ponto, 3 * escala, 0, 2 * Math.PI);
    desenho.fillStyle = "#ffe18a";
    desenho.fill();
  }
}

function sobrepostos(a: Retangulo, b: Retangulo) {
  return a.x < b.x + b.largura && b.x < a.x + a.largura &&
    a.y < b.y + b.altura && b.y < a.y + a.altura;
}

function desenharRotulos(estados: Amostra["vagas"]) {
  if (!quadro.clientWidth) return;
  const escala = quadro.width / quadro.clientWidth;
  const margem = 5 * escala;
  const altura = 20 * escala;
  const limiteY = Math.max(0, quadro.height - altura - 28 * escala);
  const limites = Array.from(areas, ([id, poligono]) => {
    const xs = poligono.map(([x]) => x);
    const ys = poligono.map(([, y]) => y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { id, x, y, largura: Math.max(...xs) - x, altura: Math.max(...ys) - y };
  });
  const rotulos: Retangulo[] = [];

  desenho.save();
  desenho.font = `600 ${12 * escala}px system-ui`;
  desenho.textBaseline = "middle";
  for (const vaga of limites) {
    const texto = `${vaga.id} · ${estados[vaga.id] ? "Ocupada" : "Livre"}`;
    const largura = Math.min(quadro.width, desenho.measureText(texto).width + 2 * margem);
    const centroX = vaga.x + vaga.largura / 2;
    const centroY = vaga.y + vaga.altura / 2;
    const direita = vaga.x + vaga.largura + margem;
    const esquerda = vaga.x - largura - margem;
    const meio = centroY - altura / 2;
    const passo = altura + margem;
    const candidatos = [
      [direita, meio],
      [esquerda, meio],
      [centroX - largura / 2, vaga.y - altura - margem],
      [centroX - largura / 2, vaga.y + vaga.altura + margem],
    ];
    for (let nivel = 1; nivel <= 4; nivel++) {
      const distancia = nivel * passo;
      candidatos.push([direita, meio - distancia], [esquerda, meio - distancia],
        [direita, meio + distancia], [esquerda, meio + distancia]);
    }
    const posicoes = candidatos.map(([x, y]) => ({
      x: Math.max(0, Math.min(quadro.width - largura, x)),
      y: Math.max(0, Math.min(limiteY, y)),
      largura,
      altura,
    }));
    const livres = posicoes.filter(posicao => rotulos.every(outro => !sobrepostos(posicao, outro)));
    const rotulo = livres.find(posicao => limites.every(limite => !sobrepostos(posicao, limite))) ?? livres[0] ?? posicoes[0];
    rotulos.push(rotulo);

    desenho.beginPath();
    desenho.moveTo(centroX, centroY);
    desenho.lineTo(Math.max(rotulo.x, Math.min(rotulo.x + largura, centroX)),
      Math.max(rotulo.y, Math.min(rotulo.y + altura, centroY)));
    desenho.strokeStyle = "#172521";
    desenho.lineWidth = 3 * escala;
    desenho.stroke();
    desenho.strokeStyle = "#ffffff";
    desenho.lineWidth = escala;
    desenho.stroke();
    desenho.fillStyle = "#172521";
    desenho.fillRect(rotulo.x, rotulo.y, largura, altura);
    desenho.fillStyle = "#ffffff";
    desenho.fillText(texto, rotulo.x + margem, rotulo.y + altura / 2, largura - 2 * margem);
  }
  desenho.restore();
}

function desenharDeteccao() {
  if (fixado || !amostras.length) return;
  const amostra = amostras.filter(item => item.instante_s <= video.currentTime).at(-1) ?? amostras[0];
  if (amostra === exibida) return;
  exibida = amostra;
  desenho.clearRect(0, 0, quadro.width, quadro.height);
  const escala = Math.max(1, quadro.width / 900);
  desenho.lineWidth = 2 * escala;
  desenho.strokeStyle = "#6ed5ff";
  for (const [x1, y1, x2, y2] of amostra.caixas) desenho.strokeRect(x1, y1, x2 - x1, y2 - y1);

  let ocupadas = 0;
  for (const [id, poligono] of areas) {
    const ocupada = amostra.vagas[id];
    if (ocupada) ocupadas++;
    tracar(poligono, ocupada ? "#ff7474" : "#65e3c0", ocupada ? "#ed464638" : "#26ce9f30", true, escala);
  }
  desenharRotulos(amostra.vagas);
  const instante = amostra.instante_s.toFixed(2).replace(".", ",");
  elemento("tempo").textContent = `Amostra em ${instante} s · Livres: ${areas.size - ocupadas} · Ocupadas: ${ocupadas}`;
}

function mostrarVagas() {
  elemento("contagem").textContent = areas.size === 1 ? "1 vaga demarcada" : `${areas.size} vagas demarcadas`;
  elemento("lista-vazia").hidden = areas.size > 0;
  lista.replaceChildren();
  for (const [id, poligono] of areas) {
    const item = document.createElement("li");
    const nome = document.createElement("button");
    nome.type = "button";
    nome.className = "item-vaga";
    nome.textContent = id;
    nome.setAttribute("aria-pressed", String(selecionada === id));
    nome.addEventListener("click", () => {
      selecionada = id;
      for (const botao of lista.querySelectorAll(".item-vaga")) {
        botao.setAttribute("aria-pressed", String(botao === nome));
      }
      desenhar();
    });

    const detalhe = document.createElement("span");
    detalhe.textContent = `${poligono.length} pontos`;
    const remover = document.createElement("button");
    remover.type = "button";
    remover.className = "discreto remover";
    remover.textContent = "Remover";
    remover.setAttribute("aria-label", `Remover vaga ${id}`);
    remover.addEventListener("click", () => {
      areas.delete(id);
      alterado = true;
      if (selecionada === id) selecionada = "";
      if (!pontos.length) proximoNome();
      mostrarVagas();
      desenhar();
      avisar(`Vaga ${id} removida.`);
    });
    item.append(nome, detalhe, remover);
    lista.append(item);
  }
  atualizarControles();
}

function areaDoPoligono(poligono: Ponto[]) {
  return Math.abs(poligono.reduce((soma, [x, y], i) => {
    const [seguinteX, seguinteY] = poligono[(i + 1) % poligono.length];
    return soma + x * seguinteY - y * seguinteX;
  }, 0)) / 2;
}

function abrirFonte(nome: string, arquivo: File | null, ref: Referencia | null, vagas: Record<string, Ponto[]> = {}) {
  video.pause();
  if (urlVideo.startsWith("blob:")) URL.revokeObjectURL(urlVideo);
  urlVideo = arquivo ? URL.createObjectURL(arquivo) : `/api/videos/arquivo?${parametros(ref!)}`;
  arquivoAtual = arquivo;
  origemSalva = ref;
  alterado = false;
  fixado = false;
  amostras = [];
  exibida = undefined;
  idExecucao = null;
  selecionada = "";
  areas.clear();
  for (const [id, poligono] of Object.entries(vagas)) areas.set(id, poligono);
  pontos.length = 0;
  proximoNome();
  quadro.hidden = true;
  quadro.classList.remove("sobre-video");
  video.hidden = true;
  elemento("vazio").hidden = false;
  elemento("titulo-vazio").textContent = "Abrindo vídeo";
  elemento("texto-vazio").textContent = "Aguarde o primeiro quadro.";
  elemento("tempo").hidden = true;
  elemento("nome-video").textContent = nome;
  elemento("resolucao").textContent = "";
  video.src = urlVideo;
  video.load();
  mostrarVagas();
  avisar("");
}

botaoAbrir.addEventListener("click", () => arquivoVideo.click());
arquivoVideo.addEventListener("change", () => {
  const arquivo = arquivoVideo.files?.[0];
  arquivoVideo.value = "";
  if (!arquivo || analisando || salvando) return;
  if ((alterado || pontos.length) && !window.confirm("Abrir outro vídeo descarta as alterações da demarcação atual. Deseja continuar?")) return;
  abrirFonte(arquivo.name, arquivo, null);
});

video.addEventListener("loadeddata", () => {
  if (fixado) return;
  video.hidden = false;
  elemento("vazio").hidden = true;
  elemento("resolucao").textContent = `${video.videoWidth} × ${video.videoHeight} px`;
  atualizarControles();
  avisar(naBiblioteca ? "Vídeo carregado da pasta salva." : "Escolha um instante no vídeo e fixe o quadro.");
});
for (const evento of ["seeking", "seeked"]) video.addEventListener(evento, atualizarControles);
for (const evento of ["timeupdate", "seeked"]) video.addEventListener(evento, desenharDeteccao);
new ResizeObserver(() => {
  if (!quadro.classList.contains("sobre-video")) return;
  exibida = undefined;
  desenharDeteccao();
}).observe(video);
video.addEventListener("error", () => {
  if (!urlVideo) return;
  video.hidden = true;
  quadro.hidden = true;
  elemento("vazio").hidden = false;
  elemento("titulo-vazio").textContent = "Não foi possível abrir o vídeo";
  elemento("texto-vazio").textContent = "Tente outro arquivo ou use MP4 com codec H.264.";
  atualizarControles();
  avisar("O navegador não conseguiu reproduzir este arquivo.", true);
});

botaoFixar.addEventListener("click", () => {
  if (botaoFixar.disabled) return;
  video.pause();
  amostras = [];
  exibida = undefined;
  idExecucao = null;
  quadro.classList.remove("sobre-video");
  referencia.width = quadro.width = video.videoWidth;
  referencia.height = quadro.height = video.videoHeight;
  imagem.drawImage(video, 0, 0, referencia.width, referencia.height);
  fixado = true;
  elemento("tempo").textContent = `Quadro em ${video.currentTime.toFixed(2).replace(".", ",")} s`;
  elemento("tempo").hidden = false;
  video.hidden = true;
  quadro.hidden = false;
  desenhar();
  atualizarControles();
  avisar("Quadro fixado. Clique nos cantos de uma vaga.");
});

botaoTrocar.addEventListener("click", () => {
  if (pontos.length && !window.confirm("Trocar o quadro descarta os pontos da vaga em edição. Deseja continuar?")) return;
  pontos.length = 0;
  fixado = false;
  quadro.hidden = true;
  video.hidden = false;
  elemento("tempo").hidden = true;
  atualizarControles();
  avisar("Escolha outro instante e fixe o quadro. As vagas salvas ficam visíveis na próxima demarcação.");
});

quadro.addEventListener("pointerdown", (evento) => {
  if (!fixado || analisando || evento.button !== 0) return;
  const tamanho = quadro.getBoundingClientRect();
  const x = Math.round((evento.clientX - tamanho.left) * quadro.width / tamanho.width);
  const y = Math.round((evento.clientY - tamanho.top) * quadro.height / tamanho.height);
  const ponto: Ponto = [Math.max(0, Math.min(quadro.width - 1, x)), Math.max(0, Math.min(quadro.height - 1, y))];
  if (pontos.some(([px, py]) => px === ponto[0] && py === ponto[1])) return;
  pontos.push(ponto);
  desenhar();
  atualizarControles();
  avisar(`${pontos.length} ${pontos.length === 1 ? "ponto marcado" : "pontos marcados"}.`);
});

botaoDesfazer.addEventListener("click", () => {
  pontos.pop();
  desenhar();
  atualizarControles();
  avisar("Último ponto removido.");
});
botaoLimpar.addEventListener("click", () => {
  pontos.length = 0;
  desenhar();
  atualizarControles();
  avisar("Pontos da vaga em edição removidos.");
});
nomeVaga.addEventListener("input", atualizarControles);

elemento<HTMLFormElement>("form-vaga").addEventListener("submit", (evento) => {
  evento.preventDefault();
  if (botaoConcluir.disabled) return;
  const id = nomeVaga.value.trim();
  if (areas.has(id)) {
    avisar("Esse nome já está em uso. Escolha outro para a vaga.", true);
    nomeVaga.focus();
    return;
  }
  if (areaDoPoligono(pontos) === 0) {
    avisar("Marque pontos que formem uma área.", true);
    return;
  }

  areas.set(id, [...pontos]);
  alterado = true;
  pontos.length = 0;
  selecionada = id;
  proximoNome();
  mostrarVagas();
  desenhar();
  avisar(`Vaga ${id} adicionada.`);
});

botaoImportar.addEventListener("click", () => arquivoJson.click());
arquivoJson.addEventListener("change", async () => {
  const arquivo = arquivoJson.files?.[0];
  arquivoJson.value = "";
  if (!arquivo || !fixado || analisando) return;
  const fonte = urlVideo;
  try {
    const dados: unknown = JSON.parse(await arquivo.text());
    if (!fixado || analisando || fonte !== urlVideo) return;
    if (typeof dados !== "object" || !dados || Array.isArray(dados) || Object.keys(dados).length === 0) {
      throw new Error("Use um JSON com o nome e os pontos de cada vaga.");
    }
    const importadas = new Map<string, Ponto[]>();
    for (const [id, vertices] of Object.entries(dados)) {
      if (!id.trim() || !Array.isArray(vertices) || vertices.length < 3 ||
        !vertices.every((p: unknown) => Array.isArray(p) && p.length === 2 &&
          Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
          p[0] >= 0 && p[0] < quadro.width && p[1] >= 0 && p[1] < quadro.height) ||
        areaDoPoligono(vertices as Ponto[]) === 0) {
        throw new Error(`A vaga ${id || "sem nome"} tem pontos inválidos para este quadro.`);
      }
      importadas.set(id, vertices as Ponto[]);
    }
    if ((areas.size || pontos.length) && !window.confirm("Substituir a demarcação atual pelas vagas do JSON?")) return;
    areas.clear();
    for (const [id, vertices] of importadas) areas.set(id, vertices);
    alterado = true;
    pontos.length = 0;
    selecionada = "";
    proximoNome();
    mostrarVagas();
    desenhar();
    avisar(`${areas.size} ${areas.size === 1 ? "vaga importada" : "vagas importadas"}.`);
  } catch (erro) {
    avisar(erro instanceof SyntaxError ? "Não foi possível ler este arquivo JSON." : (erro as Error).message, true);
  }
});

function atualizarModal() {
  const substituir = modoExistente.checked;
  const destino = destinos[Number(destinoExistente.value)];
  const jaDemarcada = pastas.some(pasta => pasta.nome === destino?.pasta && pasta.demarcada);
  const ocupado = consultando || salvando;
  modoNovo.disabled = ocupado;
  modoExistente.disabled = ocupado || !destinos.length;
  destinoExistente.disabled = ocupado || !substituir;
  nomePasta.disabled = ocupado || substituir;
  nomePasta.required = !substituir;
  confirmarSalvar.disabled = ocupado;
  cancelarSalvar.disabled = salvando;
  if (salvando) confirmarSalvar.textContent = "Salvando";
  else if (jaDemarcada && substituir) confirmarSalvar.textContent = "Substituir vagas";
  else confirmarSalvar.textContent = substituir ? "Salvar vagas nesta pasta" : "Salvar vídeo e vagas";
}

async function lerCatalogo() {
  pastas = (await api<{ pastas: PastaSalva[] }>("/api/videos")).pastas;
}

function mostrarCatalogo() {
  opcoes = [];
  videoSalvo.replaceChildren(new Option("Selecione uma gravação", ""));
  for (const pasta of pastas) {
    if (!pasta.videos.length) continue;
    const grupo = document.createElement("optgroup");
    grupo.label = pasta.nome;
    for (const video of pasta.videos) {
      const indice = opcoes.push({ pasta: pasta.nome, video: video.nome }) - 1;
      grupo.append(new Option(video.nome, String(indice)));
    }
    videoSalvo.append(grupo);
  }
  if (origemSalva) {
    const indice = opcoes.findIndex(ref => ref.pasta === origemSalva?.pasta && ref.video === origemSalva.video);
    if (indice >= 0) videoSalvo.value = String(indice);
  }
  elemento("info-biblioteca").textContent = opcoes.length
    ? "Abra uma gravação com vagas salvas para executar a detecção."
    : "Nenhuma gravação salva. Use a aba de demarcação para adicionar um vídeo.";
  atualizarControles();
}

async function selecionarAba(biblioteca: boolean) {
  naBiblioteca = biblioteca;
  abaDemarcar.setAttribute("aria-pressed", String(!biblioteca));
  abaDetectar.setAttribute("aria-pressed", String(biblioteca));
  elemento("painel-vagas").hidden = biblioteca;
  elemento("painel-biblioteca").hidden = !biblioteca;
  atualizarControles();
  if (!biblioteca) return;
  try {
    await lerCatalogo();
    mostrarCatalogo();
  } catch (erro) {
    avisar((erro as Error).message, true);
  }
}

abaDemarcar.addEventListener("click", () => void selecionarAba(false));
abaDetectar.addEventListener("click", () => void selecionarAba(true));
videoSalvo.addEventListener("change", atualizarControles);
botaoAbrirSalvo.addEventListener("click", async () => {
  if (botaoAbrirSalvo.disabled) return;
  const ref = opcoes[Number(videoSalvo.value)];
  if ((alterado || pontos.length) && !window.confirm("Abrir outro vídeo descarta as alterações da demarcação atual. Deseja continuar?")) return;
  abrindo = true;
  atualizarControles();
  try {
    const dados = await api<{ vagas: Record<string, Ponto[]> }>(`/api/videos/vagas?${parametros(ref)}`);
    abrirFonte(ref.video, null, ref, dados.vagas);
    elemento("info-biblioteca").textContent = areas.size
      ? `Pasta: ${ref.pasta}. ${areas.size} vagas carregadas.`
      : "Este vídeo ainda precisa de uma demarcação. Abra a aba Demarcar vagas.";
  } catch (erro) {
    avisar((erro as Error).message, true);
  } finally {
    abrindo = false;
    atualizarControles();
  }
});

botaoExportar.addEventListener("click", async () => {
  if (botaoExportar.disabled || consultando) return;
  const mensagem = elemento("mensagem-modal");
  destinos = [];
  destinoExistente.replaceChildren();
  elemento("opcao-existente").hidden = true;
  modoNovo.checked = true;
  const arquivo = arquivoAtual?.name ?? origemSalva?.video ?? "video";
  const base = arquivo.replace(/\.[^.]+$/, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^[_-]+/, "").slice(0, 58) || "video";
  nomePasta.value = base;
  mensagem.textContent = "Verificando as pastas salvas.";
  consultando = true;
  atualizarModal();
  modal.showModal();
  try {
    await lerCatalogo();
    if (!modal.open) return;
    destinos = pastas.flatMap(pasta => pasta.videos.filter(video =>
      (origemSalva?.pasta === pasta.nome && origemSalva.video === video.nome) ||
      (arquivoAtual?.name === video.nome && arquivoAtual.size === video.bytes)
    ).map(video => ({ pasta: pasta.nome, video: video.nome })));
    for (const [indice, destino] of destinos.entries()) {
      destinoExistente.add(new Option(`${destino.pasta} / ${destino.video}`, String(indice)));
      if (destino.pasta === origemSalva?.pasta && destino.video === origemSalva.video) {
        destinoExistente.value = String(indice);
      }
    }
    elemento("opcao-existente").hidden = destinos.length === 0;
    modoExistente.checked = destinos.length > 0;
    let sugestao = base;
    for (let i = 2; pastas.some(pasta => pasta.nome.toLowerCase() === sugestao.toLowerCase()); i++) {
      sugestao = `${base}_${i}`;
    }
    nomePasta.value = sugestao;
    mensagem.textContent = destinos.length ? "Há um possível vídeo correspondente na biblioteca." : "";
  } catch {
    mensagem.textContent = "Não foi possível listar as pastas. Confira se o serviço local está ativo.";
  } finally {
    consultando = false;
    atualizarModal();
  }
});

modoExistente.addEventListener("change", atualizarModal);
modoNovo.addEventListener("change", atualizarModal);
destinoExistente.addEventListener("change", atualizarModal);
cancelarSalvar.addEventListener("click", () => modal.close());
modal.addEventListener("cancel", evento => { if (salvando) evento.preventDefault(); });

function adicionarFonte(envio: FormData) {
  if (origemSalva) {
    envio.append("pasta_origem", origemSalva.pasta);
    envio.append("video_origem", origemSalva.video);
  } else if (arquivoAtual) {
    envio.append("video", arquivoAtual);
  }
}

elemento<HTMLFormElement>("form-salvar").addEventListener("submit", async evento => {
  evento.preventDefault();
  if (confirmarSalvar.disabled) return;
  const envio = new FormData();
  adicionarFonte(envio);
  envio.append("vagas", JSON.stringify(Object.fromEntries(areas)));
  if (modoExistente.checked) {
    const destino = destinos[Number(destinoExistente.value)];
    envio.append("modo", "substituir");
    envio.append("pasta", destino.pasta);
    envio.append("video_destino", destino.video);
  } else {
    envio.append("modo", "nova");
    envio.append("pasta", nomePasta.value.trim());
  }
  salvando = true;
  atualizarControles();
  atualizarModal();
  elemento("mensagem-modal").textContent = "Salvando os arquivos no projeto.";
  try {
    const dados = await api<Referencia & { arquivoVagas: string }>("/api/videos/vagas", { method: "POST", body: envio });
    origemSalva = { pasta: dados.pasta, video: dados.video };
    alterado = false;
    amostras = [];
    idExecucao = null;
    quadro.classList.remove("sobre-video");
    if (!fixado) {
      quadro.hidden = true;
      elemento("tempo").hidden = true;
    }
    modal.close();
    avisar(`Demarcação salva em data/videos/${dados.pasta}/${dados.arquivoVagas}.`);
  } catch (erro) {
    elemento("mensagem-modal").textContent = (erro as Error).message;
  } finally {
    salvando = false;
    atualizarModal();
    atualizarControles();
  }
});

botaoSalvarResultados.addEventListener("click", async () => {
  if (!idExecucao || botaoSalvarResultados.disabled) return;
  salvando = true;
  atualizarControles();
  botaoSalvarResultados.textContent = "Gerando MP4";
  avisar("Exportando o vídeo anotado. Aguarde o salvamento dos resultados.");
  try {
    const dados = await api<{ caminho: string }>("/api/videos/resultados", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: idExecucao }),
    });
    idExecucao = null;
    avisar(`MP4, JSON e CSV salvos em ${dados.caminho}.`);
  } catch (erro) {
    avisar((erro as Error).message, true);
  } finally {
    salvando = false;
    botaoSalvarResultados.textContent = "Salvar resultados";
    atualizarControles();
  }
});

botaoIniciar.addEventListener("click", async () => {
  if (botaoIniciar.disabled) return;
  if (!amostras.length) {
    video.pause();
    const envio = new FormData();
    adicionarFonte(envio);
    envio.append("vagas", JSON.stringify(Object.fromEntries(areas)));
    analisando = true;
    atualizarControles();
    avisar("Analisando os quadros com o YOLO26n. Aguarde a reprodução.");
    try {
      const dados = await api<{ amostras: Amostra[]; id: string | null }>("/api/deteccao", { method: "POST", body: envio });
      if (!dados.amostras.length) throw new Error("Não foi possível gerar a prévia da detecção.");
      amostras = dados.amostras;
      idExecucao = dados.id;
    } catch (erro) {
      avisar(erro instanceof Error ? erro.message : "Não foi possível iniciar a detecção.", true);
      return;
    } finally {
      analisando = false;
      atualizarControles();
    }
  }

  fixado = false;
  exibida = undefined;
  quadro.width = video.videoWidth;
  quadro.height = video.videoHeight;
  quadro.classList.add("sobre-video");
  video.hidden = false;
  quadro.hidden = false;
  elemento("tempo").hidden = false;
  video.currentTime = 0;
  desenharDeteccao();
  atualizarControles();
  avisar("Caixas azuis indicam automóveis detectados. Vagas livres ficam em verde e ocupadas em vermelho.");
  try {
    await video.play();
  } catch {
    avisar("Use o controle de reprodução do vídeo para ver as detecções.");
  }
});

mostrarVagas();
