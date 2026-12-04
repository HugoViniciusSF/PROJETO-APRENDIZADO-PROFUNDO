import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np

from alinhamento import projetar_vagas
from ocupacao import abrir_gravador, contornos_inteiros, desenhar_caixas, desenhar_ocupacao
from ocupacao import preparar_vagas, validar_vagas_no_quadro


def exportar_video(video, saida, vagas, amostras, alinhamento=None):
    captura = cv2.VideoCapture(str(video))
    gravador = None
    try:
        fps = captura.get(cv2.CAP_PROP_FPS)
        leu, quadro = captura.read()
        if not leu or not math.isfinite(fps) or fps <= 0 or not amostras:
            raise ValueError("Não foi possível ler o vídeo e as amostras da detecção.")

        altura, largura = quadro.shape[:2]
        validar_vagas_no_quadro(vagas, quadro)
        contornos = contornos_inteiros(vagas)
        matrizes = None
        if alinhamento:
            matrizes = np.asarray(alinhamento["matrizes"], dtype=np.float64)
            total = int(captura.get(cv2.CAP_PROP_FRAME_COUNT))
            if matrizes.shape != (total, 2, 3) or not np.isfinite(matrizes).all() or not math.isclose(fps, alinhamento["fps"]):
                raise ValueError("O alinhamento salvo não corresponde aos quadros do vídeo.")
        espessura = max(1, round(largura / 900))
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

            if matrizes is not None:
                if numero_quadro >= len(matrizes):
                    raise ValueError("Faltam quadros no alinhamento salvo.")
                contornos = contornos_inteiros(projetar_vagas(vagas, matrizes[numero_quadro]))
            desenhar_caixas(quadro, amostra["caixas"], 2 * espessura)
            desenhar_ocupacao(quadro, contornos, amostra["vagas"], espessura)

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
                (matrizes is not None and len(matrizes) != numero_quadro) or
                conferencia.get(cv2.CAP_PROP_FRAME_COUNT) != numero_quadro):
            raise ValueError("O MP4 foi gravado de forma incompleta. Confira o vídeo de origem e o espaço disponível.")
    finally:
        conferencia.release()


if __name__ == "__main__":
    try:
        entrada, manifesto, saida = map(Path, sys.argv[1:])
        dados = json.loads(manifesto.read_text(encoding="utf-8"))
        exportar_video(entrada, saida, preparar_vagas(dados["demarcacao"]), dados["amostras"], dados.get("alinhamento"))
    except (OSError, ValueError, KeyError, TypeError, ImportError, RuntimeError, cv2.error) as erro:
        sys.exit(f"Erro: {erro}")
