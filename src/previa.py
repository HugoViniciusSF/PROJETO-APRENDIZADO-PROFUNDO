import argparse
import json
import math
import sys
from pathlib import Path

import cv2

from alinhamento import Alinhador, ler_referencia, projetar_vagas
from configuracao import carregar_constantes, ler_numero
from ocupacao import analisar_amostra, carregar_detector, carregar_vagas, validar_vagas_no_quadro


def gerar_previa(video, vagas, enquadramento="inclinado", referencia_s=0):
    intervalo_amostras = ler_numero(carregar_constantes(), "intervalo_amostras_s")
    captura = cv2.VideoCapture(str(video))
    try:
        fps = captura.get(cv2.CAP_PROP_FPS)
        total = captura.get(cv2.CAP_PROP_FRAME_COUNT)
        if not captura.isOpened() or not math.isfinite(fps) or fps <= 0 or not math.isfinite(total) or total < 1:
            raise ValueError("Não foi possível ler os quadros do vídeo.")

        alinhador = None
        if enquadramento == "aereo":
            quadro_referencia, indice_referencia = ler_referencia(captura, fps, referencia_s)
            validar_vagas_no_quadro(vagas, quadro_referencia)
            alinhador = Alinhador(quadro_referencia)

        detectar, parametros = carregar_detector(enquadramento=enquadramento)
        total = int(total)
        amostras = []
        matrizes = []
        estados = None
        consecutivos = dict.fromkeys(vagas, 0)
        passo = max(1, intervalo_amostras * fps)
        quantidade = math.ceil(total / passo)
        indices_amostras = (round(numero * passo) for numero in range(quantidade))
        amostrar = {indice for indice in indices_amostras if indice < total}
        limite = total if alinhador else max(amostrar) + 1
        for indice in range(limite):
            eh_amostra = indice in amostrar
            if not alinhador and not eh_amostra:
                if not captura.grab():
                    raise ValueError("Não foi possível avançar até o próximo quadro amostrado.")
                continue
            leu, quadro = captura.read()
            if not leu:
                raise ValueError("Não foi possível ler um dos quadros do vídeo.")
            vagas_no_quadro = vagas
            if alinhador:
                matriz = alinhador.matriz(quadro, indice / fps)
                matrizes.append(matriz.tolist())
                if not eh_amostra:
                    continue
                vagas_no_quadro = projetar_vagas(vagas, matriz)
            else:
                validar_vagas_no_quadro(vagas, quadro)
            caixas, observadas, estados = analisar_amostra(quadro, vagas_no_quadro, detectar, estados, consecutivos)
            amostras.append({
                "instante_s": indice / fps,
                "caixas": caixas,
                "observadas": observadas,
                "vagas": estados.copy(),
            })
        resultado = {"intervalo_amostras_s": intervalo_amostras, "parametros": parametros, "amostras": amostras}
        if alinhador:
            parametros["alinhamento"] = alinhador.parametros
            resultado["alinhamento"] = {"fps": fps, "referencia_s": indice_referencia / fps, "matrizes": matrizes}
        return resultado
    finally:
        captura.release()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Gera as amostras de detecção para o editor.")
    parser.add_argument("video", type=Path)
    parser.add_argument("vagas", type=Path)
    parser.add_argument("saida", type=Path)
    parser.add_argument("--enquadramento", choices=("inclinado", "aereo"), default="inclinado")
    parser.add_argument("--referencia-s", type=float, default=0)
    argumentos = parser.parse_args()
    try:
        resultado = gerar_previa(argumentos.video, carregar_vagas(argumentos.vagas),
                                argumentos.enquadramento, argumentos.referencia_s)
        argumentos.saida.write_text(json.dumps(resultado, allow_nan=False), encoding="utf-8")
    except ImportError:
        sys.exit("Erro: instale as dependências Python do requirements.txt.")
    except (OSError, TypeError, ValueError, RuntimeError, cv2.error) as erro:
        sys.exit(f"Erro: {erro}")
