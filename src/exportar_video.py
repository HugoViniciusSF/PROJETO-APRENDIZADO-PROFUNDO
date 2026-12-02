import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from ocupacao import desenhar_caixas, preparar_vagas, validar_vagas_no_quadro


def sobrepoe(retangulo, outro):
    x, y, largura, altura = retangulo
    a, b, w, h = outro
    return x < a + w and a < x + largura and y < b + h and b < y + altura


def preparar_rotulos(contornos, estados, fonte, margem, largura, altura):
    limites = {nome: cv2.boundingRect(contorno) for nome, contorno in contornos.items()}
    posicoes = []
    rotulos = []
    for nome, (x, y, w, h) in limites.items():
        estado = "Ocupada" if estados[nome] else "Livre"
        texto = f"{nome} · {estado}"
        esquerda, topo, direita, base = fonte.getbbox(texto)
        imagem = Image.new("RGB", (direita - esquerda + 2 * margem, base - topo + 2 * margem), (23, 37, 33))
        ImageDraw.Draw(imagem).text((margem - esquerda, margem - topo), texto, font=fonte, fill="white")
        etiqueta = cv2.cvtColor(np.asarray(imagem), cv2.COLOR_RGB2BGR)
        if imagem.width > largura or imagem.height > altura:
            proporcao = min(largura / imagem.width, altura / imagem.height)
            novo_tamanho = (max(1, int(imagem.width * proporcao)), max(1, int(imagem.height * proporcao)))
            etiqueta = cv2.resize(etiqueta, novo_tamanho, interpolation=cv2.INTER_AREA)

        alt, larg = etiqueta.shape[:2]
        centro = (x + w // 2, y + h // 2)
        direito, esquerdo = x + w + margem, x - larg - margem
        meio = centro[1] - alt // 2
        candidatos = [(direito, meio), (esquerdo, meio),
                      (centro[0] - larg // 2, y - alt - margem), (centro[0] - larg // 2, y + h + margem)]
        for nivel in range(1, 5):
            distancia = nivel * (alt + margem)
            candidatos.extend((lado, meio + deslocamento) for lado in (direito, esquerdo)
                              for deslocamento in (-distancia, distancia))
        retangulos = [(max(0, min(largura - larg, a)), max(0, min(altura - alt, b)), larg, alt)
                      for a, b in candidatos]
        livres = [r for r in retangulos if not any(sobrepoe(r, outro) for outro in posicoes)]
        posicao = next((r for r in livres if not any(sobrepoe(r, limite) for limite in limites.values())),
                       (livres or retangulos)[0])
        posicoes.append(posicao)
        a, b, _, _ = posicao
        borda = (max(a, min(a + larg - 1, centro[0])), max(b, min(b + alt - 1, centro[1])))
        rotulos.append((posicao, centro, borda, etiqueta))
    return rotulos


def abrir_gravador(saida, fps, tamanho):
    if cv2.videoio_registry.hasBackend(cv2.CAP_AVFOUNDATION):
        gravador = cv2.VideoWriter(str(saida), cv2.CAP_AVFOUNDATION, cv2.VideoWriter_fourcc(*"avc1"), fps, tamanho)
        if gravador.isOpened():
            return gravador
        gravador.release()
    gravador = cv2.VideoWriter(str(saida), cv2.VideoWriter_fourcc(*"mp4v"), fps, tamanho)
    if not gravador.isOpened():
        gravador.release()
        raise ValueError("Não foi possível criar o MP4 anotado.")
    return gravador


def exportar_video(video, saida, vagas, amostras):
    captura = cv2.VideoCapture(str(video))
    gravador = None
    try:
        fps = captura.get(cv2.CAP_PROP_FPS)
        leu, quadro = captura.read()
        if not leu or not math.isfinite(fps) or fps <= 0 or not amostras:
            raise ValueError("Não foi possível ler o vídeo e as amostras da detecção.")

        altura, largura = quadro.shape[:2]
        validar_vagas_no_quadro(vagas, quadro)
        contornos = {nome: np.rint(poligono).astype(np.int32) for nome, poligono in vagas.items()}
        fonte = ImageFont.load_default(size=max(12, min(48, round(largura / 85))))
        espessura = max(2, round(largura / 450))
        margem = max(4, round(largura / 260))
        instantes = [round(amostra["instante_s"] * fps) for amostra in amostras]
        if instantes[0] != 0:
            raise ValueError("A detecção precisa começar no primeiro quadro do vídeo.")
        gravador = abrir_gravador(saida, fps, (largura, altura))
        indice = -1
        numero_quadro = 0

        while leu:
            if indice + 1 < len(amostras) and numero_quadro >= instantes[indice + 1]:
                indice += 1
                amostra = amostras[indice]
                estados = amostra["vagas"]
                rotulos = preparar_rotulos(contornos, estados, fonte, margem, largura, altura)

            desenhar_caixas(quadro, amostra["caixas"], espessura)
            for nome, contorno in contornos.items():
                cor = (116, 116, 255) if estados[nome] else (192, 227, 101)
                cv2.polylines(quadro, [contorno], True, cor, espessura, cv2.LINE_AA)
            for _, centro, borda, _ in rotulos:
                cv2.line(quadro, centro, borda, (33, 37, 23), espessura, cv2.LINE_AA)
                cv2.line(quadro, centro, borda, (255, 255, 255), max(1, espessura // 3), cv2.LINE_AA)
            for (x, y, larg, alt), _, _, etiqueta in rotulos:
                quadro[y:y + alt, x:x + larg] = etiqueta

            gravador.write(quadro)
            numero_quadro += 1
            leu, quadro = captura.read()
    finally:
        captura.release()
        if gravador is not None:
            gravador.release()

    conferencia = cv2.VideoCapture(str(saida))
    try:
        if (indice + 1 != len(amostras) or not conferencia.isOpened() or
                conferencia.get(cv2.CAP_PROP_FRAME_COUNT) != numero_quadro):
            raise ValueError("O MP4 foi gravado de forma incompleta. Confira o vídeo de origem e o espaço disponível.")
    finally:
        conferencia.release()


if __name__ == "__main__":
    try:
        entrada, manifesto, saida = map(Path, sys.argv[1:])
        dados = json.loads(manifesto.read_text(encoding="utf-8"))
        exportar_video(entrada, saida, preparar_vagas(dados["demarcacao"]), dados["amostras"])
    except (OSError, ValueError, ImportError, RuntimeError, cv2.error) as erro:
        sys.exit(f"Erro: {erro}")
