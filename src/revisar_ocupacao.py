import json
import math
import sys
from pathlib import Path

from avaliar_ocupacao import instante_em_ms, ler_rotulos


def ler_revisao(manifesto, arquivo):
    dados = json.loads(manifesto.read_text(encoding="utf-8"))
    rotulos = ler_rotulos(arquivo)
    revisao = []
    for indice, amostra in enumerate(dados["amostras"]):
        instante = instante_em_ms(amostra["instante_s"])
        for vaga in amostra["vagas"]:
            chave = (instante, vaga)
            if chave in rotulos:
                revisao.append([indice, vaga, rotulos.pop(chave)])
    if rotulos:
        raise ValueError("Há rótulos salvos que não correspondem a esta detecção.")
    return revisao


def salvar_quadro_original(video, instante, destino):
    import cv2

    captura = cv2.VideoCapture(str(video))
    try:
        fps = captura.get(cv2.CAP_PROP_FPS)
        if not captura.isOpened() or not math.isfinite(fps) or fps <= 0:
            raise ValueError("Não foi possível abrir o vídeo original.")
        indice = round(instante * fps)
        if indice and not captura.set(cv2.CAP_PROP_POS_FRAMES, indice):
            raise ValueError("Não foi possível localizar o quadro original.")
        leu, quadro = captura.read()
        if not leu or not cv2.imwrite(str(destino), quadro):
            raise ValueError("Não foi possível extrair o quadro original.")
    finally:
        captura.release()


if __name__ == "__main__":
    try:
        modo, *argumentos = sys.argv[1:]
        if modo == "rotulos":
            manifesto, arquivo = map(Path, argumentos)
            print(json.dumps(ler_revisao(manifesto, arquivo)))
        elif modo == "quadro":
            video, instante, destino = argumentos
            salvar_quadro_original(Path(video), float(instante), Path(destino))
    except (OSError, ValueError, KeyError, TypeError, RuntimeError) as erro:
        sys.exit(f"Erro: {erro}")
