import argparse
import csv
import json
import math
from functools import partial
from pathlib import Path
from tempfile import TemporaryDirectory

import cv2
import numpy as np

intervalo_amostras = 2


def carregar_vagas(caminho):
    with caminho.open(encoding="utf-8") as arquivo:
        return preparar_vagas(json.load(arquivo))


def preparar_vagas(dados):
    if not isinstance(dados, dict) or not dados:
        raise ValueError("Informe ao menos uma vaga no formato de objeto JSON.")

    vagas = {}
    for nome, pontos in dados.items():
        poligono = np.asarray(pontos, dtype=np.float32)
        if (
            poligono.ndim != 2
            or poligono.shape[0] < 3
            or poligono.shape[1] != 2
            or not np.isfinite(poligono).all()
            or cv2.contourArea(poligono) == 0
        ):
            raise ValueError(f"Polígono inválido para a vaga {nome}.")
        vagas[nome] = poligono
    return vagas


def detectar_yolo(modelo, classe_carro, confianca, tamanho, quadro):
    resultado = modelo.predict(
        quadro, imgsz=tamanho, conf=confianca, classes=[classe_carro], device="cpu", verbose=False
    )[0]
    return resultado.boxes.xyxy.cpu().tolist()


def carregar_detector(confianca, tamanho):
    from ultralytics import YOLO

    dados = Path(__file__).resolve().parents[1] / "data"
    modelo = YOLO(str(dados / "yolo26n.pt"))
    classe_carro = next(indice for indice, classe in modelo.names.items() if classe == "car")
    return partial(detectar_yolo, modelo, classe_carro, confianca, tamanho)


def classificar_vagas(vagas, caixas):
    centros = [((x1 + x2) / 2, (y1 + y2) / 2) for x1, y1, x2, y2 in caixas]
    return {
        nome: any(cv2.pointPolygonTest(poligono, centro, False) > 0 for centro in centros)
        for nome, poligono in vagas.items()
    }


def confirmar_mudancas(estados, observacoes, consecutivos):
    for nome, ocupado in observacoes.items():
        if ocupado == estados[nome]:
            consecutivos[nome] = 0
        else:
            consecutivos[nome] += 1
            if consecutivos[nome] >= 3:
                estados[nome] = ocupado
                consecutivos[nome] = 0


def analisar_amostra(quadro, vagas, detectar, estados, consecutivos):
    caixas = detectar(quadro)
    observacoes = classificar_vagas(vagas, caixas)
    if estados is None:
        estados = observacoes.copy()
    else:
        confirmar_mudancas(estados, observacoes, consecutivos)
    return caixas, observacoes, estados


def validar_vagas_no_quadro(vagas, quadro):
    altura, largura = quadro.shape[:2]
    for nome, poligono in vagas.items():
        if (poligono < 0).any() or (poligono >= (largura, altura)).any():
            raise ValueError(f"O polígono da vaga {nome} está fora do quadro.")


def desenhar_ocupacao(quadro, contornos, estados):
    for nome, contorno in contornos.items():
        cor = (0, 0, 255) if estados[nome] else (0, 255, 0)
        cv2.polylines(quadro, [contorno], True, cor, 2)
        posicao = tuple(int(coordenada) for coordenada in contorno[0])
        cv2.putText(quadro, nome, posicao, cv2.FONT_HERSHEY_SIMPLEX, 0.45, cor, 1)

    ocupadas = sum(estados.values())
    texto = f"Livres: {len(estados) - ocupadas}   Ocupadas: {ocupadas}"
    cv2.putText(quadro, texto, (10, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (0, 0, 0), 4)
    cv2.putText(quadro, texto, (10, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (255, 255, 255), 1)


def desenhar_caixas(quadro, caixas, espessura=2):
    for x1, y1, x2, y2 in caixas:
        cv2.rectangle(quadro, (round(x1), round(y1)), (round(x2), round(y2)), (255, 180, 0), espessura)


def salvar_quadro(caminho, quadro, caixas, contornos, estados):
    anotado = quadro.copy()
    desenhar_caixas(anotado, caixas)
    desenhar_ocupacao(anotado, contornos, estados)
    if not cv2.imwrite(str(caminho), anotado):
        raise OSError("Não foi possível salvar o quadro de conferência.")


def processar_video(video, saida, vagas, detectar):
    captura = cv2.VideoCapture(str(video))
    gravador = None
    try:
        fps = captura.get(cv2.CAP_PROP_FPS)
        leu, quadro = captura.read()
        if not leu or not math.isfinite(fps) or fps <= 0:
            raise ValueError("Não foi possível ler o vídeo ou sua taxa de quadros.")

        altura, largura = quadro.shape[:2]
        validar_vagas_no_quadro(vagas, quadro)

        contornos = {nome: np.rint(poligono).astype(np.int32) for nome, poligono in vagas.items()}
        gravador = cv2.VideoWriter(str(saida), cv2.VideoWriter_fourcc(*"mp4v"), fps, (largura, altura))
        if not gravador.isOpened():
            raise ValueError("Não foi possível criar o vídeo de saída.")

        with saida.with_suffix(".csv").open("w", encoding="utf-8", newline="") as arquivo:
            registro = csv.writer(arquivo)
            registro.writerow(["instante_s", "vaga", "observado", "confirmado"])
            estados = None
            consecutivos = dict.fromkeys(vagas, 0)
            amostra = 0
            numero_quadro = 0
            while leu:
                if numero_quadro >= round(amostra * intervalo_amostras * fps):
                    caixas, observacoes, estados = analisar_amostra(
                        quadro, vagas, detectar, estados, consecutivos
                    )
                    if amostra == 0:
                        foto = saida.with_name(f"{saida.stem}_quadro.jpg")
                        salvar_quadro(foto, quadro, caixas, contornos, estados)
                    instante = round(numero_quadro / fps, 3)
                    for nome, ocupado in observacoes.items():
                        registro.writerow([instante, nome, int(ocupado), int(estados[nome])])
                    amostra += 1

                desenhar_ocupacao(quadro, contornos, estados)
                gravador.write(quadro)
                numero_quadro += 1
                leu, quadro = captura.read()
    finally:
        captura.release()
        if gravador is not None:
            gravador.release()


def main():
    parser = argparse.ArgumentParser(description="Marca a ocupação das vagas em um vídeo gravado.")
    parser.add_argument("video", type=Path, help="arquivo de vídeo local")
    parser.add_argument("vagas", type=Path, help="arquivo JSON com os polígonos das vagas")
    parser.add_argument("saida", type=Path, help="caminho de um novo vídeo MP4 anotado")
    parser.add_argument("--confianca", type=float, default=0.50, help="confiança mínima da detecção")
    parser.add_argument("--tamanho", type=int, default=640, help="tamanho de entrada do YOLO26n")
    argumentos = parser.parse_args()

    if not argumentos.video.is_file():
        parser.error("Informe um arquivo de vídeo local existente.")
    if not 0 < argumentos.confianca <= 1:
        parser.error("Informe uma confiança maior que zero e menor ou igual a um.")
    if argumentos.tamanho <= 0:
        parser.error("Informe um tamanho de entrada maior que zero.")
    saida = argumentos.saida
    if saida.suffix.lower() != ".mp4":
        parser.error("Informe um caminho novo com extensão .mp4 para a saída.")

    arquivos = (saida, saida.with_suffix(".csv"), saida.with_name(f"{saida.stem}_quadro.jpg"))
    if any(caminho.exists() or caminho.is_symlink() for caminho in arquivos):
        parser.error("Um dos arquivos de saída já existe. Escolha outro nome para o MP4.")

    try:
        vagas = carregar_vagas(argumentos.vagas)
        detectar = carregar_detector(argumentos.confianca, argumentos.tamanho)
        with TemporaryDirectory(dir=saida.parent) as diretorio:
            temporario = Path(diretorio)
            processar_video(argumentos.video, temporario / saida.name, vagas, detectar)
            for destino in arquivos:
                destino.hardlink_to(temporario / destino.name)
    except (OSError, ValueError, TypeError, ImportError, RuntimeError, cv2.error) as erro:
        parser.exit(1, f"Erro: {erro}\n")
    print(f"Vídeo anotado salvo em {saida}")
    print(f"Estados por vaga em {arquivos[1]}")
    print(f"Quadro de conferência em {arquivos[2]}")


if __name__ == "__main__":
    main()
