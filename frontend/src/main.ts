import { styles } from "./styles.js";
import { alinharDesenho, api, parametros, type MatrizAfim, type PastaSalva, type Referencia } from "./biblioteca.js";
import { areaDoPoligono, gerarFileira, poligonoSimples, pontoDentroDoPoligono, quadrilateroValido, type Ponto } from "./geometria.js";

type Fileira = { etapa: "area" } | { etapa: "modelo"; area: Ponto[] } |
  { etapa: "previa"; area: Ponto[]; vagas: Ponto[][] };
type Arraste = { ponteiro: number; indice: number; clique: Ponto; inicio: Ponto; destino: Ponto };
type Demarcacao = { vagas: Record<string, Ponto[]>; referencia_s: number };
type Amostra = {
  instante_s: number;
  caixas: [number, number, number, number][];
  vagas: Record<string, boolean>;
};
type Alinhamento = { fps: number; matrizes: MatrizAfim[] };

function elemento<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

const estilo = document.createElement("style");
estilo.textContent = styles;
document.head.append(estilo);

const video = elemento<HTMLVideoElement>("video");
const quadro = elemento<HTMLCanvasElement>("quadro");
const resumoOcupacao = elemento("resumo-ocupacao");
const totalLivres = elemento("total-livres");
const totalOcupadas = elemento("total-ocupadas");
const referencia = document.createElement("canvas");
const desenho = quadro.getContext("2d")!;
const imagem = referencia.getContext("2d")!;
const areas = new Map<string, Ponto[]>();
const pontos: Ponto[] = [];
let fixado = false;
let selecionada = "";
let fileira: Fileira | null = null;
let ajustando = false;
let arraste: Arraste | null = null;
let urlVideo = "";
let arquivoAtual: File | null = null;
let origemSalva: Referencia | null = null;
let abrirNoQuadroSalvo = false;
let instanteDemarcacao = 0;
let alterado = false;
let analisando = false;
let salvando = false;
let abrindo = false;
let consultando = false;
let naBiblioteca = false;
let amostras: Amostra[] = [];
let exibida: Amostra | undefined;
let alinhamento: Alinhamento | undefined;
let quadroExibido = -1;
let quadroAgendado = false;
let idExecucao: string | null = null;
let pastas: PastaSalva[] = [];
let opcoes: Referencia[] = [];
let demarcacoesSalvas: Referencia[] = [];
let destinos: Referencia[] = [];

const arquivoVideo = elemento<HTMLInputElement>("arquivo-video");
const arquivoJson = elemento<HTMLInputElement>("arquivo-json");
const botaoFixar = elemento<HTMLButtonElement>("fixar-quadro");
const botaoTrocar = elemento<HTMLButtonElement>("trocar-quadro");
const botaoExportar = elemento<HTMLButtonElement>("exportar");
const botaoAbrir = elemento<HTMLButtonElement>("abrir-video");
const botaoEditarSalva = elemento<HTMLButtonElement>("editar-demarcacao");
const botaoIniciar = elemento<HTMLButtonElement>("iniciar");
const enquadramento = elemento<HTMLSelectElement>("enquadramento");
const botaoImportar = elemento<HTMLButtonElement>("importar");
const botaoFileira = elemento<HTMLButtonElement>("demarcar-fileira");
const botaoAjustar = elemento<HTMLButtonElement>("ajustar-vagas");
const botaoCancelarFileira = elemento<HTMLButtonElement>("cancelar-fileira");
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
const modalDemarcacoes = elemento<HTMLDialogElement>("modal-demarcacoes");
const seletorDemarcacao = elemento<HTMLSelectElement>("demarcacao-salva");
const abrirDemarcacao = elemento<HTMLButtonElement>("abrir-demarcacao");
const infoDemarcacoes = elemento("info-demarcacoes");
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

function temRascunho() {
  return Boolean(fileira || pontos.length || arraste);
}

function limparRascunho() {
  fileira = null;
  ajustando = false;
  arraste = null;
  pontos.length = 0;
}

function atualizarEdicao(editando: boolean) {
  const previa = fileira?.etapa === "previa";
  const individual = !fileira && !ajustando;
  const ajuste = ajustando && editando;
  quadro.classList.toggle("ajustando-pontos", ajuste);
  quadro.classList.toggle("arrastando-ponto", Boolean(arraste));
  botaoFileira.hidden = Boolean(fileira);
  botaoFileira.disabled = !editando || pontos.length > 0 || Boolean(arraste);
  botaoAjustar.hidden = !individual || !areas.size;
  botaoAjustar.disabled = !editando || pontos.length > 0;
  botaoCancelarFileira.hidden = !fileira;
  botaoCancelarFileira.disabled = !editando;
  nomeVaga.hidden = !individual;
  elemento("rotulo-nome-vaga").hidden = !individual;
  nomeVaga.disabled = !editando || !individual;
  botaoDesfazer.hidden = ajustando;
  botaoDesfazer.textContent = previa ? "Voltar ao modelo" : "Desfazer ponto";
  botaoDesfazer.disabled = !editando || (!previa && pontos.length === 0);
  botaoLimpar.hidden = ajustando || previa;
  botaoLimpar.disabled = !editando || pontos.length === 0;

  let acao = "Adicionar vaga";
  let ajuda = "Clique nos cantos da vaga. Marque pelo menos três pontos.";
  let pronta = pontos.length >= 3 && Boolean(nomeVaga.value.trim());
  if (fileira?.etapa === "area") {
    acao = "Confirmar área";
    ajuda = "Marque os quatro cantos da área, em sequência, ao redor de uma única fileira.";
    pronta = pontos.length === 4;
  } else if (fileira?.etapa === "modelo") {
    acao = "Gerar prévia";
    ajuda = "Marque os quatro cantos de uma vaga modelo com o centro dentro da área.";
    pronta = pontos.length === 4;
  } else if (fileira?.etapa === "previa") {
    acao = fileira.vagas.length === 1 ? "Confirmar vaga" : `Confirmar ${fileira.vagas.length} vagas`;
    ajuda = "Confira as vagas em azul. Você pode ajustar os pontos depois de confirmar.";
    pronta = true;
  } else if (ajustando) {
    acao = selecionada ? "Concluir ajuste" : "Adicionar vagas";
    ajuda = selecionada
      ? `Arraste os pontos da vaga ${selecionada} para ajustar o contorno.`
      : "Selecione uma vaga no quadro ou na lista para editar os pontos.";
    pronta = !arraste;
  }
  botaoConcluir.textContent = acao;
  botaoConcluir.disabled = !editando || !pronta;
  elemento("ajuda-pontos").textContent = fixado ? ajuda : "Fixe um quadro para começar a demarcar.";
  for (const botao of lista.querySelectorAll<HTMLButtonElement>(".item-vaga, .remover")) {
    botao.disabled = !editando || temRascunho();
  }
}

function atualizarControles() {
  const ocupado = analisando || salvando || abrindo;
  const editando = fixado && !ocupado && !naBiblioteca;
  const escolhida = videoSalvo.value === "" ? undefined : opcoes[Number(videoSalvo.value)];
  const pronta = Boolean(escolhida && escolhida.pasta === origemSalva?.pasta && escolhida.video === origemSalva.video && !alterado);
  botaoFixar.hidden = fixado || naBiblioteca;
  botaoFixar.textContent = enquadramento.value === "aereo" && areas.size ? "Fixar quadro da demarcação" : "Fixar quadro";
  botaoFixar.disabled = ocupado || video.readyState < 2 || video.seeking || video.hidden;
  botaoFixar.classList.toggle("primario", areas.size === 0);
  botaoTrocar.hidden = !fixado || naBiblioteca;
  botaoTrocar.disabled = ocupado;
  botaoImportar.hidden = !fixado;
  botaoImportar.disabled = !editando || Boolean(arraste);
  botaoExportar.hidden = naBiblioteca || areas.size === 0;
  botaoExportar.disabled = ocupado || areas.size === 0 || temRascunho();
  botaoExportar.textContent = origemSalva && alterado ? "Salvar alterações" : "Exportar JSON";
  botaoExportar.classList.toggle("primario", origemSalva !== null && alterado);
  botaoAbrir.hidden = naBiblioteca;
  botaoAbrir.disabled = ocupado;
  botaoAbrir.classList.toggle("primario", !urlVideo);
  botaoEditarSalva.hidden = naBiblioteca;
  botaoEditarSalva.disabled = ocupado;
  const pronto = video.readyState >= 2 && video.error === null;
  const temVagas = areas.size > 0 && pronto;
  elemento("controles-video").hidden = !pronto || (naBiblioteca && !temVagas);
  elemento("controles-deteccao").hidden = !temVagas;
  elemento("form-vaga").hidden = !fixado;
  elemento("lista-vazia").textContent = fixado ? "Nenhuma vaga adicionada neste quadro." : "Fixe um quadro para começar a demarcação.";
  enquadramento.disabled = ocupado;
  botaoIniciar.disabled = ocupado || !(arquivoAtual || origemSalva) || areas.size === 0 || temRascunho() ||
    video.readyState < 2 || video.error !== null || (naBiblioteca && !pronta);
  botaoIniciar.textContent = analisando ? "Analisando vídeo" : amostras.length ? "Reproduzir detecção" : "Iniciar detecção";
  abaDemarcar.disabled = ocupado;
  abaDetectar.disabled = ocupado;
  videoSalvo.disabled = ocupado || !opcoes.length;
  botaoAbrirSalvo.disabled = ocupado || videoSalvo.value === "";
  botaoSalvarResultados.disabled = ocupado || !pronta || !idExecucao;
  atualizarEdicao(editando);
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
  let pontosAjuste: Ponto[] = [];
  for (const [id, salvos] of areas) {
    const ativa = id === selecionada;
    const movimento = ativa ? arraste : null;
    const poligono = movimento ? salvos.map((ponto, i) => i === movimento.indice ? movimento.destino : ponto) : salvos;
    if (ativa && ajustando) pontosAjuste = poligono;
    tracar(poligono, ativa ? "#fbd973" : "#65e3c0", ativa ? "#f4b62c38" : "#26ce9f30", true, escala);
    if (ajustando && !ativa) continue;
    const [x, y] = poligono[0];
    desenho.lineWidth = 3 * escala;
    desenho.strokeStyle = "#152420";
    desenho.fillStyle = "#ffffff";
    desenho.strokeText(id, x + 4 * escala, y + 16 * escala);
    desenho.fillText(id, x + 4 * escala, y + 16 * escala);
  }

  if (fileira && fileira.etapa !== "area") {
    tracar(fileira.area, "#9fc8ff", "#00000000", true, escala);
  }
  if (fileira?.etapa === "previa") {
    for (const vaga of fileira.vagas) tracar(vaga, "#8dc5ff", "#286fbb55", true, escala);
  } else {
    tracar(pontos, "#ffe18a", "#ffdc7633", pontos.length >= 3, escala);
  }

  for (const ponto of ajustando ? pontosAjuste : pontos) {
    desenho.beginPath();
    desenho.arc(...ponto, (ajustando ? 5 : 3) * escala, 0, 2 * Math.PI);
    desenho.fillStyle = "#ffe18a";
    desenho.fill();
    desenho.strokeStyle = "#152420";
    desenho.lineWidth = 1.5 * escala;
    desenho.stroke();
  }
}

function desenharDeteccao(instanteVideo = video.currentTime) {
  if (fixado || video.hidden || !amostras.length) return;
  const amostra = amostras.filter(item => item.instante_s <= instanteVideo).at(-1) ?? amostras[0];
  const numero = alinhamento
    ? Math.max(0, Math.min(Math.floor(instanteVideo * alinhamento.fps + 0.001), alinhamento.matrizes.length - 1))
    : -1;
  const mudouAmostra = amostra !== exibida;
  if (!mudouAmostra && numero === quadroExibido) return;
  exibida = amostra;
  quadroExibido = numero;
  desenho.clearRect(0, 0, quadro.width, quadro.height);
  const escala = Math.max(1, quadro.width / 900);
  desenho.lineWidth = 2 * escala;
  desenho.strokeStyle = "#6ed5ff";
  for (const [x1, y1, x2, y2] of amostra.caixas) desenho.strokeRect(x1, y1, x2 - x1, y2 - y1);

  desenho.save();
  const matriz = alinhamento?.matrizes[numero];
  if (matriz) alinharDesenho(desenho, matriz);
  let ocupadas = 0;
  for (const [id, poligono] of areas) {
    const ocupada = amostra.vagas[id];
    if (ocupada) ocupadas++;
    tracar(poligono, ocupada ? "#ff7474" : "#65e3c0", ocupada ? "#ed464638" : "#26ce9f30", true, escala / 2);
  }
  desenho.restore();
  if (!mudouAmostra) return;
  totalLivres.textContent = String(areas.size - ocupadas);
  totalOcupadas.textContent = String(ocupadas);
  resumoOcupacao.hidden = false;
  const instante = amostra.instante_s.toFixed(2).replace(".", ",");
  elemento("tempo").textContent = `Amostra em ${instante} s`;
}

function acompanharQuadros() {
  if (quadroAgendado || !alinhamento || !amostras.length || video.paused || !video.requestVideoFrameCallback) return;
  quadroAgendado = true;
  video.requestVideoFrameCallback((_, { mediaTime }) => {
    quadroAgendado = false;
    desenharDeteccao(mediaTime);
    acompanharQuadros();
  });
}

function selecionarVaga(id: string) {
  selecionada = id;
  ajustando = true;
  for (const botao of lista.querySelectorAll<HTMLButtonElement>(".item-vaga")) {
    botao.setAttribute("aria-pressed", String(botao.textContent === id));
  }
  atualizarControles();
  desenhar();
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
    nome.addEventListener("click", () => selecionarVaga(id));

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
      if (selecionada === id) {
        selecionada = "";
        if (!areas.size) ajustando = false;
      }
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

function abrirFonte(nome: string, arquivo: File | null, ref: Referencia | null,
  demarcacao?: Demarcacao, paraEditar = false) {
  video.pause();
  if (urlVideo.startsWith("blob:")) URL.revokeObjectURL(urlVideo);
  urlVideo = arquivo ? URL.createObjectURL(arquivo) : `/api/videos/arquivo?${parametros(ref!)}`;
  arquivoAtual = arquivo;
  origemSalva = ref;
  abrirNoQuadroSalvo = paraEditar;
  enquadramento.value = "inclinado";
  instanteDemarcacao = demarcacao?.referencia_s ?? 0;
  alterado = false;
  fixado = false;
  amostras = [];
  exibida = undefined;
  alinhamento = undefined;
  idExecucao = null;
  selecionada = "";
  areas.clear();
  for (const [id, poligono] of Object.entries(demarcacao?.vagas ?? {})) areas.set(id, poligono);
  limparRascunho();
  proximoNome();
  quadro.hidden = true;
  quadro.classList.remove("sobre-video");
  resumoOcupacao.hidden = true;
  video.hidden = true;
  elemento("vazio").hidden = false;
  elemento("titulo-vazio").textContent = "Abrindo vídeo";
  elemento("texto-vazio").textContent = "Aguarde o primeiro quadro.";
  elemento("tempo").hidden = true;
  elemento("nome-video").textContent = nome;
  elemento("dados-arquivo").hidden = false;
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
  if ((alterado || temRascunho()) && !window.confirm("Abrir outro vídeo descarta as alterações da demarcação atual. Deseja continuar?")) return;
  abrirFonte(arquivo.name, arquivo, null);
});

video.addEventListener("loadeddata", () => {
  if (fixado) return;
  video.hidden = false;
  elemento("vazio").hidden = true;
  elemento("resolucao").textContent = `${video.videoWidth} × ${video.videoHeight} px`;
  atualizarControles();
  if (abrirNoQuadroSalvo) {
    abrirNoQuadroSalvo = false;
    if (!naBiblioteca) {
      ajustando = true;
      fixarNaDemarcacao();
      return;
    }
  }
  avisar(naBiblioteca ? "Vídeo carregado da pasta salva." : "Escolha um instante no vídeo e fixe o quadro.");
});
for (const evento of ["seeking", "seeked"]) video.addEventListener(evento, atualizarControles);
for (const evento of ["timeupdate", "seeked"]) video.addEventListener(evento, () => desenharDeteccao());
video.addEventListener("play", acompanharQuadros);
video.addEventListener("error", () => {
  if (!urlVideo) return;
  video.hidden = true;
  quadro.hidden = true;
  resumoOcupacao.hidden = true;
  elemento("vazio").hidden = false;
  elemento("titulo-vazio").textContent = "Não foi possível abrir o vídeo";
  elemento("texto-vazio").textContent = "Tente outro arquivo ou use MP4 com codec H.264.";
  atualizarControles();
  avisar("O navegador não conseguiu reproduzir este arquivo.", true);
});

function fixarQuadro() {
  video.pause();
  amostras = [];
  exibida = undefined;
  alinhamento = undefined;
  idExecucao = null;
  quadro.classList.remove("sobre-video");
  resumoOcupacao.hidden = true;
  referencia.width = quadro.width = video.videoWidth;
  referencia.height = quadro.height = video.videoHeight;
  imagem.drawImage(video, 0, 0, referencia.width, referencia.height);
  if (!areas.size) instanteDemarcacao = video.currentTime;
  fixado = true;
  elemento("tempo").textContent = `Quadro em ${video.currentTime.toFixed(2).replace(".", ",")} s`;
  elemento("tempo").hidden = false;
  video.hidden = true;
  quadro.hidden = false;
  desenhar();
  atualizarControles();
  avisar(ajustando ? "Demarcação carregada." : "Quadro fixado. Clique nos cantos de uma vaga.");
}

function fixarNaDemarcacao() {
  if (Math.abs(video.currentTime - instanteDemarcacao) > 0.001) {
    const fonte = urlVideo;
    video.pause();
    video.addEventListener("seeked", () => {
      if (urlVideo === fonte && !naBiblioteca && !botaoFixar.disabled) fixarQuadro();
    }, { once: true });
    video.currentTime = instanteDemarcacao;
    atualizarControles();
    return;
  }
  fixarQuadro();
}

botaoFixar.addEventListener("click", () => {
  if (botaoFixar.disabled) return;
  if (enquadramento.value === "aereo" && areas.size) fixarNaDemarcacao();
  else fixarQuadro();
});

botaoTrocar.addEventListener("click", () => {
  if (temRascunho() && !window.confirm("Trocar o quadro descarta a marcação em andamento. Deseja continuar?")) return;
  limparRascunho();
  fixado = false;
  quadro.hidden = true;
  video.hidden = false;
  elemento("tempo").hidden = true;
  atualizarControles();
  avisar("Escolha outro instante e fixe o quadro. As vagas salvas ficam visíveis na próxima demarcação.");
});

function limitarPonto(x: number, y: number): Ponto {
  return [Math.max(0, Math.min(quadro.width - 1, x)), Math.max(0, Math.min(quadro.height - 1, y))];
}

function pontoDoQuadro(evento: PointerEvent): Ponto {
  const tamanho = quadro.getBoundingClientRect();
  const x = Math.round((evento.clientX - tamanho.left) * quadro.width / tamanho.width);
  const y = Math.round((evento.clientY - tamanho.top) * quadro.height / tamanho.height);
  return [x, y];
}

quadro.addEventListener("pointerdown", (evento) => {
  if (!fixado || naBiblioteca || analisando || salvando || abrindo || !evento.isPrimary || evento.button !== 0) return;
  const ponto = pontoDoQuadro(evento);
  if (ajustando) {
    const vertices = areas.get(selecionada) ?? [];
    let menor = 10 * quadro.width / quadro.clientWidth;
    let indice = -1;
    for (const [i, [x, y]] of vertices.entries()) {
      const distancia = Math.hypot(ponto[0] - x, ponto[1] - y);
      if (distancia > menor) continue;
      indice = i;
      menor = distancia;
    }
    if (indice < 0) {
      const vaga = Array.from(areas).reverse().find(([, poligono]) => pontoDentroDoPoligono(ponto, poligono));
      if (vaga) selecionarVaga(vaga[0]);
      return;
    }
    evento.preventDefault();
    quadro.setPointerCapture(evento.pointerId);
    const inicio = vertices[indice];
    arraste = { ponteiro: evento.pointerId, indice, clique: ponto, inicio, destino: inicio };
    atualizarControles();
    return;
  }
  if (fileira?.etapa === "previa" || (fileira && pontos.length >= 4)) return;
  const marcado = limitarPonto(...ponto);
  if (pontos.some(([px, py]) => px === marcado[0] && py === marcado[1])) return;
  pontos.push(marcado);
  desenhar();
  atualizarControles();
  avisar(`${pontos.length} ${pontos.length === 1 ? "ponto marcado" : "pontos marcados"}.`);
});

botaoAjustar.addEventListener("click", () => selecionarVaga(selecionada));

function moverPonto(evento: PointerEvent, movimento: Arraste) {
  const [x, y] = pontoDoQuadro(evento);
  const [primeiroX, primeiroY] = movimento.clique;
  const [origemX, origemY] = movimento.inicio;
  return limitarPonto(origemX + x - primeiroX, origemY + y - primeiroY);
}

quadro.addEventListener("pointermove", evento => {
  if (arraste?.ponteiro !== evento.pointerId) return;
  arraste.destino = moverPonto(evento, arraste);
  desenhar();
});

quadro.addEventListener("pointerup", evento => {
  if (arraste?.ponteiro !== evento.pointerId) return;
  const { indice, inicio } = arraste;
  const destino = moverPonto(evento, arraste);
  arraste = null;
  if (destino[0] !== inicio[0] || destino[1] !== inicio[1]) {
    const atualizada = areas.get(selecionada)!.map((ponto, i) => i === indice ? destino : ponto);
    if (poligonoSimples(atualizada)) {
      areas.set(selecionada, atualizada);
      alterado = true;
      avisar(`Vaga ${selecionada} ajustada.`);
    } else {
      avisar("Os pontos precisam formar um contorno sem cruzamentos. Tente outra posição.", true);
    }
  }
  atualizarControles();
  desenhar();
});

for (const evento of ["pointercancel", "lostpointercapture"] as const) {
  quadro.addEventListener(evento, evento => {
    if (arraste?.ponteiro !== evento.pointerId) return;
    arraste = null;
    atualizarControles();
    desenhar();
  });
}

botaoFileira.addEventListener("click", () => {
  selecionada = "";
  ajustando = false;
  fileira = { etapa: "area" };
  mostrarVagas();
  desenhar();
  avisar("");
});

botaoCancelarFileira.addEventListener("click", () => {
  limparRascunho();
  atualizarControles();
  desenhar();
  botaoFileira.focus();
  avisar("Demarcação da fileira cancelada.");
});

botaoDesfazer.addEventListener("click", () => {
  if (fileira?.etapa === "previa") {
    fileira = { etapa: "modelo", area: fileira.area };
    avisar("");
  } else {
    pontos.pop();
    avisar("Último ponto removido.");
  }
  desenhar();
  atualizarControles();
});
botaoLimpar.addEventListener("click", () => {
  pontos.length = 0;
  desenhar();
  atualizarControles();
  avisar("Pontos em edição removidos.");
});
nomeVaga.addEventListener("input", atualizarControles);

function avancarFileira(rascunho: Fileira) {
  if (rascunho.etapa !== "previa" && !quadrilateroValido(pontos)) {
    avisar("Marque quatro cantos em ordem ao redor do contorno.", true);
    return;
  }
  if (rascunho.etapa === "area") {
    fileira = { etapa: "modelo", area: [...pontos] };
    pontos.length = 0;
    avisar("");
  } else if (rascunho.etapa === "modelo") {
    const vagas = gerarFileira(rascunho.area, [...pontos]);
    if (!vagas.length) {
      avisar("Coloque o centro da vaga modelo dentro da área da fileira.", true);
      return;
    }
    fileira = { etapa: "previa", area: rascunho.area, vagas };
    avisar("");
  } else {
    let numero = 1;
    for (const vaga of rascunho.vagas) {
      while (areas.has(`A${numero}`)) numero++;
      areas.set(`A${numero}`, vaga.map(ponto => limitarPonto(...ponto)));
      numero++;
    }
    alterado = true;
    limparRascunho();
    proximoNome();
    mostrarVagas();
    avisar(rascunho.vagas.length === 1 ? "Vaga adicionada." : `${rascunho.vagas.length} vagas adicionadas.`);
  }
  atualizarControles();
  desenhar();
}

elemento<HTMLFormElement>("form-vaga").addEventListener("submit", (evento) => {
  evento.preventDefault();
  if (botaoConcluir.disabled) return;
  if (fileira) {
    avancarFileira(fileira);
    return;
  }
  if (ajustando) {
    ajustando = false;
    atualizarControles();
    desenhar();
    avisar("");
    return;
  }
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
  if (!arquivo || botaoImportar.disabled) return;
  const fonte = urlVideo;
  try {
    const dados: unknown = JSON.parse(await arquivo.text());
    if (botaoImportar.disabled || fonte !== urlVideo) return;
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
    if ((areas.size || temRascunho()) && !window.confirm("Substituir a demarcação atual pelas vagas do JSON?")) return;
    areas.clear();
    for (const [id, vertices] of importadas) areas.set(id, vertices);
    instanteDemarcacao = video.currentTime;
    alterado = true;
    limparRascunho();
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

function carregarDemarcacao(ref: Referencia) {
  return api<Demarcacao>(`/api/videos/vagas?${parametros(ref)}`);
}

botaoEditarSalva.addEventListener("click", async () => {
  seletorDemarcacao.replaceChildren(new Option("Selecione uma gravação", ""));
  seletorDemarcacao.disabled = true;
  abrirDemarcacao.disabled = true;
  infoDemarcacoes.hidden = false;
  infoDemarcacoes.textContent = "Carregando demarcações salvas.";
  modalDemarcacoes.showModal();
  try {
    await lerCatalogo();
    if (!modalDemarcacoes.open) return;
    demarcacoesSalvas = pastas.filter(pasta => pasta.demarcada)
      .flatMap(pasta => pasta.videos.map(video => ({ pasta: pasta.nome, video: video.nome })));
    for (const [indice, { pasta, video }] of demarcacoesSalvas.entries()) {
      seletorDemarcacao.add(new Option(`${pasta} / ${video}`, String(indice)));
    }
    seletorDemarcacao.disabled = demarcacoesSalvas.length === 0;
    infoDemarcacoes.hidden = demarcacoesSalvas.length > 0;
    infoDemarcacoes.textContent = "Nenhuma demarcação salva.";
  } catch (erro) {
    infoDemarcacoes.textContent = (erro as Error).message;
  }
});

elemento("cancelar-demarcacoes").addEventListener("click", () => modalDemarcacoes.close());
seletorDemarcacao.addEventListener("change", () => {
  abrirDemarcacao.disabled = seletorDemarcacao.value === "";
});

elemento<HTMLFormElement>("form-demarcacoes").addEventListener("submit", async evento => {
  evento.preventDefault();
  if (abrirDemarcacao.disabled) return;
  if ((alterado || temRascunho()) && !window.confirm("Abrir outra demarcação descarta as alterações atuais. Deseja continuar?")) return;
  const ref = demarcacoesSalvas[Number(seletorDemarcacao.value)];
  abrindo = true;
  abrirDemarcacao.disabled = seletorDemarcacao.disabled = true;
  infoDemarcacoes.hidden = false;
  infoDemarcacoes.textContent = "Abrindo a demarcação.";
  atualizarControles();
  try {
    const dados = await carregarDemarcacao(ref);
    if (!modalDemarcacoes.open) return;
    if (!Object.keys(dados.vagas).length) throw new Error("A gravação selecionada ainda não tem vagas salvas.");
    abrirFonte(ref.video, null, ref, dados, true);
    modalDemarcacoes.close();
  } catch (erro) {
    infoDemarcacoes.textContent = (erro as Error).message;
  } finally {
    seletorDemarcacao.disabled = abrirDemarcacao.disabled = false;
    abrindo = false;
    atualizarControles();
  }
});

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
  elemento("titulo-editor").textContent = biblioteca ? "Detecção de ocupação" : "Editor de vagas";
  elemento("titulo-video").textContent = biblioteca ? "Vídeo do estacionamento" : "Quadro de referência";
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
  if ((alterado || temRascunho()) && !window.confirm("Abrir outro vídeo descarta as alterações da demarcação atual. Deseja continuar?")) return;
  abrindo = true;
  atualizarControles();
  try {
    const dados = await carregarDemarcacao(ref);
    abrirFonte(ref.video, null, ref, dados);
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
  envio.append("referencia_s", String(instanteDemarcacao));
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
    alinhamento = undefined;
    idExecucao = null;
    quadro.classList.remove("sobre-video");
    resumoOcupacao.hidden = true;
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

function atualizarConfiguracao() {
  if (!amostras.length) {
    atualizarControles();
    return;
  }
  video.pause();
  amostras = [];
  exibida = undefined;
  alinhamento = undefined;
  idExecucao = null;
  if (!fixado) {
    quadro.hidden = true;
    quadro.classList.remove("sobre-video");
    resumoOcupacao.hidden = true;
    elemento("tempo").hidden = true;
  }
  atualizarControles();
  avisar("Inicie a detecção com a configuração selecionada.");
}

enquadramento.addEventListener("change", atualizarConfiguracao);

botaoIniciar.addEventListener("click", async () => {
  if (botaoIniciar.disabled) return;
  if (!amostras.length) {
    video.pause();
    const envio = new FormData();
    adicionarFonte(envio);
    envio.append("vagas", JSON.stringify(Object.fromEntries(areas)));
    envio.append("enquadramento", enquadramento.value);
    if (enquadramento.value === "aereo") envio.append("referencia_s", String(instanteDemarcacao));
    analisando = true;
    atualizarControles();
    avisar("Analisando os quadros com o YOLO26n. Aguarde a reprodução.");
    try {
      const dados = await api<{ amostras: Amostra[]; alinhamento?: Alinhamento; id: string | null }>(
        "/api/deteccao", { method: "POST", body: envio });
      if (!dados.amostras.length) throw new Error("Não foi possível gerar a prévia da detecção.");
      amostras = dados.amostras;
      alinhamento = dados.alinhamento;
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
  const mensagem = amostras.some(amostra => amostra.caixas.length)
    ? "Caixas azuis indicam automóveis detectados. Vagas livres ficam em verde e ocupadas em vermelho."
    : "O modelo não detectou automóveis neste vídeo. Confira os quadros antes de interpretar as vagas como livres.";
  avisar(mensagem);
  try {
    await video.play();
  } catch {
    avisar(`${mensagem} Use o botão de reprodução do vídeo.`);
  }
});

mostrarVagas();
if (new URLSearchParams(window.location.search).get("modo") === "detectar") void selecionarAba(true);
