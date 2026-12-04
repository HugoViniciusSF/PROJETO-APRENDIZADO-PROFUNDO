import { alinharDesenho, api, type MatrizAfim } from "./biblioteca.js";
import { styles } from "./styles.js";
import "./revisao.css";

type Ponto = [number, number];
type Execucao = { pasta: string; execucao: string; video: string; instantes: number };
type Rotulo = [indice: number, vaga: string, ocupada: boolean];
type Amostra = { instante_s: number; vagas: Record<string, boolean>; observadas: Record<string, boolean>; matriz?: MatrizAfim };
type Medidas = {
  f1: number | null;
  recall: number | null;
  precisao?: number | null;
  acuracia?: number | null;
  total_acertos?: number;
  total_erros?: number;
};
type Avaliacao = {
  pares_avaliados: number;
  instantes_avaliados?: number;
  vagas_avaliadas?: number;
  rotulos_por_estado?: { livres: number; ocupadas: number };
  sem_filtro: Medidas;
  com_filtro: Medidas;
};
type Revisao = {
  demarcacao: Record<string, Ponto[]>;
  amostras: Amostra[];
  amostras_para_confirmar: number | null;
  rotulos: Rotulo[];
  versao: string | null;
  avaliacao: Avaliacao | null;
};

function elemento<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

const estilo = document.createElement("style");
estilo.textContent = styles;
document.head.append(estilo);

const seletor = elemento<HTMLSelectElement>("execucao-revisao");
const abrir = elemento<HTMLButtonElement>("abrir-execucao");
const statusRevisao = elemento("status-revisao");
const statusRotulos = elemento("status-rotulos");
const imagem = elemento<HTMLImageElement>("imagem-quadro");
const canvas = elemento<HTMLCanvasElement>("contornos-quadro");
const desenho = canvas.getContext("2d")!;
const estadoQuadro = elemento("estado-quadro");
const instantes = elemento<HTMLSelectElement>("instante-quadro");
const anterior = elemento<HTMLButtonElement>("anterior-quadro");
const proximo = elemento<HTMLButtonElement>("proximo-quadro");
const salvar = elemento<HTMLButtonElement>("salvar-rotulos");
const avaliar = elemento<HTMLButtonElement>("avaliar-revisao");
const painelMetricas = elemento("painel-metricas");
const lista = elemento<HTMLUListElement>("vagas-revisao");
const numeros = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const porcentagem = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 2 });
const datas = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const nomeObservado = "No quadro";
const nomeConfirmado = "Estado confirmado";

let execucoes: Execucao[] = [];
let selecionada: Execucao | null = null;
let dados: Revisao | null = null;
let indice = 0;
let total = 0;
let vagaAtiva = "";
let quadroPronto = false;
let alterado = false;
let ocupado = false;
const rotulos = new Map<string, Rotulo>();
const marcadasPorInstante = new Map<number, number>();

function avisar(lugar: HTMLElement, texto: string, erro = false) {
  lugar.textContent = texto;
  lugar.classList.toggle("erro", erro);
}

function chave(numero: number, vaga: string) {
  return JSON.stringify([numero, vaga]);
}

function registrarRotulo(rotulo: Rotulo) {
  const [numero, vaga] = rotulo;
  const id = chave(numero, vaga);
  if (!rotulos.has(id)) marcadasPorInstante.set(numero, (marcadasPorInstante.get(numero) ?? 0) + 1);
  rotulos.set(id, rotulo);
}

function descreverInstante(amostra: Amostra, numero: number) {
  const revisadas = marcadasPorInstante.get(numero) ?? 0;
  return `${numeros.format(amostra.instante_s)} s · ${revisadas}/${Object.keys(amostra.vagas).length} revisadas`;
}

function atualizarProgresso() {
  salvar.disabled = ocupado || !alterado || !rotulos.size;
  avaliar.disabled = ocupado || alterado || !dados?.versao || rotulos.size !== total;
  elemento("progresso-revisao").textContent = `${rotulos.size} de ${total} revisados`;
}

function atualizarControles() {
  seletor.disabled = ocupado || !execucoes.length;
  abrir.disabled = seletor.disabled || !seletor.value;
  anterior.disabled = ocupado || indice === 0;
  proximo.disabled = ocupado || !dados || indice >= dados.amostras.length - 1;
  instantes.disabled = ocupado || !dados;
  for (const botao of lista.querySelectorAll("button")) botao.disabled = ocupado || !quadroPronto;
  atualizarProgresso();
}

function desenharVagas() {
  if (!dados || !quadroPronto) return;
  desenho.clearRect(0, 0, canvas.width, canvas.height);
  desenho.save();
  const matriz = dados.amostras[indice].matriz;
  if (matriz) alinharDesenho(desenho, matriz);
  const escala = canvas.width / Math.max(imagem.clientWidth, 1);
  const vagas = Object.entries(dados.demarcacao);
  for (const [vaga, pontos] of vagas) {
    desenho.beginPath();
    desenho.moveTo(...pontos[0]);
    for (const ponto of pontos.slice(1)) desenho.lineTo(...ponto);
    desenho.closePath();
    desenho.strokeStyle = vaga === vagaAtiva ? "#ffdc76" : "#f2f7f5";
    desenho.lineWidth = (vaga === vagaAtiva ? 3 : 1.5) * escala;
    desenho.stroke();
  }
  for (const [vaga, pontos] of vagas) {
    const [x, y] = pontos[0];
    desenho.font = `650 ${12 * escala}px system-ui`;
    desenho.lineWidth = 3 * escala;
    desenho.strokeStyle = "#152522";
    desenho.fillStyle = vaga === vagaAtiva ? "#ffdc76" : "#fff";
    desenho.strokeText(vaga, x + 3 * escala, Math.max(12 * escala, y - 4 * escala));
    desenho.fillText(vaga, x + 3 * escala, Math.max(12 * escala, y - 4 * escala));
  }
  desenho.restore();
}

function mostrarVagas(amostra: Amostra) {
  const numero = indice;
  lista.replaceChildren(...Object.keys(amostra.vagas).map(vaga => {
    const linha = document.createElement("li");
    const controles = document.createElement("div");
    controles.className = "vaga-rotulo";
    const nome = document.createElement("strong");
    nome.textContent = vaga;
    const acoes = document.createElement("div");
    acoes.className = "acoes-vaga";
    const previsoes = document.createElement("p");
    previsoes.className = "ajuda vaga-previsoes";
    const botoes = [false, true].map(ocupada => {
      const botao = document.createElement("button");
      botao.type = "button";
      botao.className = ocupada ? "estado-ocupada" : "estado-livre";
      botao.textContent = ocupada ? "Ocupada" : "Livre";
      botao.setAttribute("aria-label", `Marcar ${vaga} como ${botao.textContent}`);
      botao.addEventListener("click", () => {
        if (ocupado || !quadroPronto) return;
        const id = chave(numero, vaga);
        if (rotulos.get(id)?.[2] === ocupada) return;
        registrarRotulo([numero, vaga, ocupada]);
        alterado = true;
        painelMetricas.hidden = true;
        avisar(statusRotulos, "Há rótulos para salvar.");
        instantes.options[numero].textContent = descreverInstante(amostra, numero);
        atualizarLinha();
        atualizarProgresso();
      });
      return botao;
    });

    function atualizarLinha() {
      const marcado = rotulos.get(chave(numero, vaga))?.[2];
      botoes[0].setAttribute("aria-pressed", String(marcado === false));
      botoes[1].setAttribute("aria-pressed", String(marcado === true));
      previsoes.hidden = marcado === undefined;
      previsoes.textContent = marcado === undefined ? "" :
        `${nomeObservado} · ${amostra.observadas[vaga] ? "Ocupada" : "Livre"} | ${nomeConfirmado} · ${amostra.vagas[vaga] ? "Ocupada" : "Livre"}`;
    }

    function destacar() {
      if (vagaAtiva === vaga) return;
      vagaAtiva = vaga;
      desenharVagas();
    }

    linha.addEventListener("pointerenter", destacar);
    linha.addEventListener("focusin", destacar);
    acoes.append(...botoes);
    controles.append(nome, acoes);
    linha.append(controles, previsoes);
    atualizarLinha();
    return linha;
  }));
}

async function mostrarQuadro(numero: number) {
  if (!dados || !selecionada || !dados.amostras[numero]) return;
  indice = numero;
  instantes.value = String(numero);
  const amostra = dados.amostras[numero];
  vagaAtiva = Object.keys(amostra.vagas)[0] ?? "";
  quadroPronto = false;
  imagem.hidden = true;
  canvas.hidden = true;
  estadoQuadro.hidden = false;
  estadoQuadro.textContent = "Carregando quadro";
  elemento("indice-quadro").textContent = `${numero + 1} de ${dados.amostras.length} · ${numeros.format(amostra.instante_s)} s`;
  mostrarVagas(amostra);
  ocupado = true;
  atualizarControles();
  const parametros = new URLSearchParams({ pasta: selecionada.pasta, execucao: selecionada.execucao, indice: String(numero) });
  try {
    imagem.src = `/api/revisao/quadro?${parametros}`;
    await imagem.decode();
    canvas.width = imagem.naturalWidth;
    canvas.height = imagem.naturalHeight;
    imagem.hidden = false;
    canvas.hidden = false;
    estadoQuadro.hidden = true;
    quadroPronto = true;
    desenharVagas();
    history.replaceState(null, "", `?${parametros}`);
  } catch {
    estadoQuadro.textContent = "Não foi possível carregar o quadro original. Reabra a detecção para tentar novamente.";
  } finally {
    ocupado = false;
    atualizarControles();
  }
}

function linhaComparacao(nome: string, valores: (number | null | undefined)[], formato: Intl.NumberFormat) {
  const linha = document.createElement("tr");
  const rotulo = document.createElement("th");
  rotulo.scope = "row";
  rotulo.textContent = nome;
  linha.append(rotulo);
  for (const valor of valores) linha.insertCell().textContent = valor == null ? "—" : formato.format(valor);
  return linha;
}

function mostrarAvaliacao(resultado: Avaliacao | null) {
  painelMetricas.hidden = resultado === null;
  if (!resultado) return;
  const observada = resultado.sem_filtro;
  const confirmada = resultado.com_filtro;
  const metricas = [
    { nome: "F1", observada: observada.f1, confirmada: confirmada.f1, formato: porcentagem },
    { nome: "Recall", observada: observada.recall, confirmada: confirmada.recall, formato: porcentagem },
    { nome: "Precisão", observada: observada.precisao, confirmada: confirmada.precisao, formato: porcentagem },
    { nome: "Acurácia", observada: observada.acuracia, confirmada: confirmada.acuracia, formato: porcentagem },
    { nome: "Acertos", observada: observada.total_acertos, confirmada: confirmada.total_acertos, formato: numeros },
    { nome: "Erros", observada: observada.total_erros, confirmada: confirmada.total_erros, formato: numeros },
  ];
  elemento("metricas-revisao").replaceChildren(...metricas
    .filter(metrica => metrica.observada !== undefined || metrica.confirmada !== undefined)
    .map(metrica => linhaComparacao(metrica.nome, [metrica.observada, metrica.confirmada], metrica.formato)));

  const cobertura = [`${numeros.format(resultado.pares_avaliados)} pares avaliados`];
  if (resultado.instantes_avaliados !== undefined) cobertura.push(`${numeros.format(resultado.instantes_avaliados)} instantes`);
  if (resultado.vagas_avaliadas !== undefined) cobertura.push(`${numeros.format(resultado.vagas_avaliadas)} vagas`);
  elemento("cobertura-revisao").textContent = cobertura.join(" · ");
  const distribuicao = elemento("distribuicao-revisao");
  const estados = resultado.rotulos_por_estado;
  distribuicao.hidden = !estados;
  distribuicao.textContent = estados ? `Rótulos da revisão · ${numeros.format(estados.livres)} livres · ${numeros.format(estados.ocupadas)} ocupadas` : "";
}

function descreverExecucao(execucao: Execucao) {
  const id = execucao.execucao;
  const data = new Date(`${id.slice(9, 19)}T${id.slice(20, 28).replaceAll("-", ":")}Z`);
  const momento = Number.isNaN(data.getTime()) ? id : datas.format(data);
  return `${execucao.pasta} / ${execucao.video} · ${momento}`;
}

async function carregarExecucoes() {
  try {
    execucoes = await api<Execucao[]>("/api/revisao");
    seletor.replaceChildren(new Option(execucoes.length ? "Selecione uma detecção" : "Nenhuma detecção salva", ""));
    execucoes.forEach((execucao, i) => {
      const quantidade = execucao.instantes === 1 ? "instante" : "instantes";
      seletor.add(new Option(`${descreverExecucao(execucao)} · ${execucao.instantes} ${quantidade}`, String(i)));
    });
    if (!execucoes.length) avisar(statusRevisao, "Salve uma detecção no editor para iniciar a revisão.");
    const endereco = new URLSearchParams(window.location.search);
    const retomada = execucoes.findIndex(item => item.pasta === endereco.get("pasta") && item.execucao === endereco.get("execucao"));
    if (retomada >= 0) {
      seletor.value = String(retomada);
      const quadro = endereco.get("indice");
      await abrirExecucao(execucoes[retomada], quadro === null ? undefined : Number(quadro));
    }
  } catch (erro) {
    seletor.replaceChildren(new Option("Detecções indisponíveis", ""));
    avisar(statusRevisao, (erro as Error).message, true);
  }
  atualizarControles();
}

async function abrirExecucao(execucao: Execucao, quadro?: number) {
  ocupado = true;
  atualizarControles();
  avisar(statusRevisao, "Abrindo a detecção salva.");
  try {
    const parametros = new URLSearchParams({ pasta: execucao.pasta, execucao: execucao.execucao });
    dados = await api<Revisao>(`/api/revisao/execucao?${parametros}`);
    const confirmacao = dados.amostras_para_confirmar;
    let regra = " Uma mudança precisa se repetir na sequência de amostras da execução.";
    if (confirmacao === 1) regra = " Uma mudança aparece na primeira observação.";
    else if (confirmacao) regra = ` Uma mudança precisa aparecer em ${numeros.format(confirmacao)} amostras seguidas.`;
    elemento("regra-confirmacao").textContent = regra;
    selecionada = execucao;
    rotulos.clear();
    marcadasPorInstante.clear();
    for (const rotulo of dados.rotulos) registrarRotulo(rotulo);
    total = dados.amostras.reduce((soma, amostra) => soma + Object.keys(amostra.vagas).length, 0);
    alterado = false;
    instantes.replaceChildren(...dados.amostras.map((amostra, i) => new Option(descreverInstante(amostra, i), String(i))));
    elemento("navegacao-quadros").hidden = false;
    elemento("painel-revisao").hidden = false;
    const quantidade = rotulos.size === 1 ? "1 marcação recuperada" : `${rotulos.size} marcações recuperadas`;
    avisar(statusRotulos, dados.versao ? `${quantidade} do CSV salvo.` : "");
    avisar(statusRevisao, "");
    mostrarAvaliacao(dados.avaliacao);
    const ultimoRevisado = dados.rotulos.reduce((ultimo, [numero]) => Math.max(ultimo, numero), 0);
    await mostrarQuadro(quadro !== undefined && dados.amostras[quadro] ? quadro : ultimoRevisado);
  } catch (erro) {
    avisar(statusRevisao, (erro as Error).message, true);
  } finally {
    ocupado = false;
    atualizarControles();
  }
}

async function gravar(acao: "rotulos" | "avaliacao") {
  if (ocupado || !selecionada || !dados) return false;
  const corpo = { pasta: selecionada.pasta, execucao: selecionada.execucao, versao: dados.versao };
  ocupado = true;
  atualizarControles();
  try {
    const resposta = await api<{ versao?: string; avaliacao?: Avaliacao; caminho: string }>(`/api/revisao/${acao}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(acao === "rotulos" ? { ...corpo, rotulos: [...rotulos.values()] } : corpo),
    });
    if (resposta.versao) {
      dados.versao = resposta.versao;
      alterado = false;
      avisar(statusRotulos, `CSV salvo em ${resposta.caminho}.`);
    }
    if (resposta.avaliacao) {
      mostrarAvaliacao(resposta.avaliacao);
      avisar(statusRotulos, `Avaliação salva em ${resposta.caminho}.`);
    }
    return true;
  } catch (erro) {
    avisar(statusRotulos, (erro as Error).message, true);
    return false;
  } finally {
    ocupado = false;
    atualizarControles();
  }
}

elemento<HTMLFormElement>("abrir-revisao").addEventListener("submit", evento => {
  evento.preventDefault();
  if (abrir.disabled) return;
  if (alterado && !window.confirm("Há rótulos sem salvar. Deseja abrir a detecção mesmo assim?")) return;
  void abrirExecucao(execucoes[Number(seletor.value)]);
});
seletor.addEventListener("change", atualizarControles);
instantes.addEventListener("change", () => void mostrarQuadro(Number(instantes.value)));
anterior.addEventListener("click", () => void mostrarQuadro(indice - 1));
proximo.addEventListener("click", async () => {
  if (proximo.disabled) return;
  if (alterado && !(await gravar("rotulos"))) return;
  await mostrarQuadro(indice + 1);
});
salvar.addEventListener("click", () => void gravar("rotulos"));
avaliar.addEventListener("click", () => void gravar("avaliacao"));
new ResizeObserver(desenharVagas).observe(imagem);
window.addEventListener("beforeunload", evento => { if (alterado) evento.preventDefault(); });
void carregarExecucoes();
