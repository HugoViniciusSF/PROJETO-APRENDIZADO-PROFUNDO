export type Ponto = [number, number];

function lado([ax, ay]: Ponto, [bx, by]: Ponto, [cx, cy]: Ponto) {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

export function areaDoPoligono(pontos: Ponto[]) {
  return Math.abs(pontos.reduce((soma, [x, y], i) => {
    const [seguinteX, seguinteY] = pontos[(i + 1) % pontos.length];
    return soma + x * seguinteY - y * seguinteX;
  }, 0)) / 2;
}

export function pontoDentroDoPoligono([x, y]: Ponto, poligono: Ponto[]) {
  let dentro = false;
  for (const [i, [ax, ay]] of poligono.entries()) {
    const [bx, by] = poligono[(i + 1) % poligono.length];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) dentro = !dentro;
  }
  return dentro;
}

export function poligonoSimples(pontos: Ponto[]) {
  if (new Set(pontos.map(ponto => ponto.join(","))).size !== pontos.length || areaDoPoligono(pontos) === 0) return false;
  for (let i = 0; i < pontos.length; i++) {
    const a = pontos[i];
    const b = pontos[(i + 1) % pontos.length];
    for (let j = i + 2; j < pontos.length; j++) {
      if (i === 0 && j === pontos.length - 1) continue;
      const c = pontos[j];
      const d = pontos[(j + 1) % pontos.length];
      const caixasSeTocam = ([0, 1] as const).every(eixo =>
        Math.max(Math.min(a[eixo], b[eixo]), Math.min(c[eixo], d[eixo])) <=
        Math.min(Math.max(a[eixo], b[eixo]), Math.max(c[eixo], d[eixo])));
      if (caixasSeTocam && lado(a, b, c) * lado(a, b, d) <= 0 && lado(c, d, a) * lado(c, d, b) <= 0) return false;
    }
  }
  return true;
}

function sentidoDosCantos(pontos: Ponto[]) {
  if (pontos.length !== 4) return 0;
  const lados = pontos.map((ponto, i) => lado(ponto, pontos[(i + 1) % 4], pontos[(i + 2) % 4]));
  if (lados.every(valor => valor > 0)) return 1;
  if (lados.every(valor => valor < 0)) return -1;
  return 0;
}

export function quadrilateroValido(pontos: Ponto[]) {
  return sentidoDosCantos(pontos) !== 0;
}

function larguraNaFileira(modelo: Ponto[], [ux, uy]: Ponto) {
  const vertices: Ponto[] = modelo.map(([x, y]) => [x * ux + y * uy, y * ux - x * uy]);
  // mede a maior largura paralela à fileira, inclusive para vagas inclinadas
  const larguras = vertices.map(([, altura]) => {
    const cortes: number[] = [];
    for (const [i, [x, y]] of vertices.entries()) {
      const [fimX, fimY] = vertices[(i + 1) % 4];
      if (altura < Math.min(y, fimY) || altura > Math.max(y, fimY)) continue;
      if (y === fimY) cortes.push(x, fimX);
      else cortes.push(x + (fimX - x) * (altura - y) / (fimY - y));
    }
    return Math.max(...cortes) - Math.min(...cortes);
  });
  return Math.max(1, ...larguras);
}

function recortarVaga(vaga: Ponto[], area: Ponto[], sentido: number) {
  for (const [i, inicio] of area.entries()) {
    const fim = area[(i + 1) % area.length];
    const dentro: Ponto[] = [];
    const distancias = vaga.map(ponto => {
      const distancia = lado(inicio, fim, ponto) * sentido;
      return Math.abs(distancia) < 1e-6 ? 0 : distancia;
    });
    for (const [j, ponto] of vaga.entries()) {
      const proximo = (j + 1) % vaga.length;
      const atual = distancias[j];
      const seguinte = distancias[proximo];
      if (atual >= 0) dentro.push(ponto);
      if (atual * seguinte < 0) {
        const proporcao = atual / (atual - seguinte);
        const [x, y] = vaga[proximo];
        dentro.push([ponto[0] + (x - ponto[0]) * proporcao, ponto[1] + (y - ponto[1]) * proporcao]);
      }
    }
    vaga = dentro;
  }
  return vaga.filter(([x, y], i) => {
    const [px, py] = vaga[(i + vaga.length - 1) % vaga.length];
    return Math.hypot(x - px, y - py) > 1e-6;
  });
}

function copiarAoLongoDoEixo(modelo: Ponto[], centro: Ponto, [x1, y1]: Ponto, [x2, y2]: Ponto,
  dentroDaArea: (ponto: Ponto) => boolean, recortar: (vaga: Ponto[]) => Ponto[]) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const comprimento = Math.hypot(dx, dy);
  const direcao: Ponto = [dx / comprimento, dy / comprimento];
  const passo = larguraNaFileira(modelo, direcao);
  const vagas: Ponto[][] = [];
  for (const sentidoCopia of [-1, 1]) {
    const copias: Ponto[][] = [];
    for (let i = 1; ; i++) {
      const distancia = sentidoCopia * i * passo;
      const deslocamentoX = direcao[0] * distancia;
      const deslocamentoY = direcao[1] * distancia;
      if (!dentroDaArea([centro[0] + deslocamentoX, centro[1] + deslocamentoY])) break;
      const copia = recortar(modelo.map(([x, y]) => [x + deslocamentoX, y + deslocamentoY]));
      if (copia.length >= 3 && areaDoPoligono(copia) > 1e-6) copias.push(copia);
    }
    if (sentidoCopia === -1) vagas.push(...copias.reverse(), recortar(modelo));
    else vagas.push(...copias);
  }
  return { vagas, comprimento };
}

export function gerarFileira(area: Ponto[], modelo: Ponto[]) {
  const sentido = sentidoDosCantos(area);
  if (!sentido || !quadrilateroValido(modelo)) return [];
  const centro = modelo.reduce<Ponto>(([sx, sy], [x, y]) => [sx + x / 4, sy + y / 4], [0, 0]);
  const dentroDaArea = (ponto: Ponto) => area.every((inicio, i) => lado(inicio, area[(i + 1) % 4], ponto) * sentido > 1e-6);
  if (!dentroDaArea(centro)) return [];
  const recortar = (vaga: Ponto[]) => recortarVaga(vaga, area, sentido);

  const centros: Ponto[] = area.map(([x, y], i) => {
    const [fimX, fimY] = area[(i + 1) % 4];
    return [(x + fimX) / 2, (y + fimY) / 2];
  });
  const primeiro = copiarAoLongoDoEixo(modelo, centro, centros[3], centros[1], dentroDaArea, recortar);
  const segundo = copiarAoLongoDoEixo(modelo, centro, centros[0], centros[2], dentroDaArea, recortar);
  if (primeiro.vagas.length !== segundo.vagas.length) {
    return primeiro.vagas.length > segundo.vagas.length ? primeiro.vagas : segundo.vagas;
  }
  return primeiro.comprimento >= segundo.comprimento ? primeiro.vagas : segundo.vagas;
}
