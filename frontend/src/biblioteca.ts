export type Referencia = { pasta: string; video: string };
export type MatrizAfim = [[number, number, number], [number, number, number]];
export type PastaSalva = {
  nome: string;
  videos: { nome: string; bytes: number }[];
  demarcada: boolean;
};

export async function api<T>(rota: string, opcoes?: RequestInit): Promise<T> {
  const resposta = await fetch(rota, opcoes).catch(() => {
    throw new Error("Não foi possível conectar ao editor. Mantenha o npm run dev em execução e tente novamente.");
  });
  const dados = await resposta.json();
  if (!resposta.ok) throw new Error(dados.erro || "Não foi possível acessar os arquivos locais.");
  return dados as T;
}

export function parametros(ref: Referencia) {
  return new URLSearchParams(ref).toString();
}

export function alinharDesenho(contexto: CanvasRenderingContext2D, [[a, b, x], [c, d, y]]: MatrizAfim) {
  contexto.transform(a, c, b, d, x, y);
}
