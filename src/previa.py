import json
import math
import sys
from pathlib import Path

import cv2

from ocupacao import analisar_amostra, carregar_detector, carregar_vagas, intervalo_amostras
from ocupacao import validar_vagas_no_quadro


def gerar_previa(video, vagas):
    captura = cv2.VideoCapture(str(video))
    try:
        fps = captura.get(cv2.CAP_PROP_FPS)
        total = captura.get(cv2.CAP_PROP_FRAME_COUNT)
        if not captura.isOpened() or not math.isfinite(fps) or fps <= 0 or not math.isfinite(total) or total < 1:
            raise ValueError("Não foi possível ler os quadros do vídeo.")

        detectar = carregar_detector(0.40, 1920)
        amostras = []
        estados = None
        consecutivos = dict.fromkeys(vagas, 0)
        for numero in range(math.ceil(total / (intervalo_amostras * fps))):
            indice = round(numero * intervalo_amostras * fps)
            if indice >= total:
                break
            if numero and not captura.set(cv2.CAP_PROP_POS_FRAMES, indice):
                raise ValueError("Não foi possível localizar um dos quadros do vídeo.")
            leu, quadro = captura.read()
            if not leu:
                raise ValueError("Não foi possível ler um dos quadros do vídeo.")
            validar_vagas_no_quadro(vagas, quadro)
            caixas, observadas, estados = analisar_amostra(quadro, vagas, detectar, estados, consecutivos)
            amostras.append({
                "instante_s": indice / fps,
                "caixas": caixas,
                "observadas": observadas,
                "vagas": estados.copy(),
            })
        return {"amostras": amostras}
    finally:
        captura.release()


if __name__ == "__main__":
    try:
        video, json_vagas, saida = map(Path, sys.argv[1:])
        resultado = gerar_previa(video, carregar_vagas(json_vagas))
        saida.write_text(json.dumps(resultado, allow_nan=False), encoding="utf-8")
    except ImportError:
        sys.exit("Erro: instale as dependências Python do requirements.txt.")
    except (OSError, TypeError, ValueError, RuntimeError, cv2.error) as erro:
        sys.exit(f"Erro: {erro}")
