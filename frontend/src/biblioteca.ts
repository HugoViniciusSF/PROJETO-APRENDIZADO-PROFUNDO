export type Referencia = { pasta: string; video: string };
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
