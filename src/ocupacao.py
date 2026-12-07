import argparse
import csv
import json
import math
from bisect import bisect_left
from functools import partial
from pathlib import Path
from tempfile import TemporaryDirectory

import cv2
import numpy as np

from alinhamento import Alinhador, ler_referencia, projetar_vagas
from configuracao import carregar_constantes, ler_grupo, ler_numero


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


def detectar_yolo(modelo, classes, parametros, quadro):
    orientadas = modelo.task == "obb"
    resultado = modelo.predict(
        quadro, imgsz=parametros["tamanho_entrada"], conf=parametros["confianca_minima"],
        classes=classes, device=parametros["dispositivo"], verbose=False, max_det=parametros["max_deteccoes"],
    )[0]
    caixas = resultado.obb if orientadas else resultado.boxes
    return caixas.xyxy.cpu().tolist()


def carregar_detector(confianca=None, tamanho=None, enquadramento="inclinado"):
    from ultralytics import YOLO, __version__

    if enquadramento not in ("aereo", "inclinado"):
        raise ValueError("Escolha a vista inclinada ou aérea.")
    constantes = carregar_constantes()
    vista = ler_grupo(ler_grupo(constantes, "vistas"), enquadramento)
    pesos = vista.get("pesos")
    veiculos = vista.get("classes")
    dispositivo = constantes.get("dispositivo")
    if not isinstance(pesos, str) or not pesos.endswith(".pt") or "/" in pesos or "\\" in pesos:
        raise ValueError(f"Informe o nome do arquivo de pesos da vista {enquadramento} em constants.js.")
    if not isinstance(veiculos, list) or not veiculos or any(not isinstance(classe, str) or not classe.strip() for classe in veiculos):
        raise ValueError(f"Informe as classes de veículos da vista {enquadramento} em constants.js.")
    veiculos = set(veiculos)
    if not isinstance(dispositivo, str) or not dispositivo.strip():
        raise ValueError("Informe o dispositivo em constants.js.")
    confianca = ler_numero(vista, "confianca_minima", maximo=1) if confianca is None else confianca
    # permite definir a escala de entrada por vista ou usar o valor global
    origem_tamanho = vista if "tamanho_entrada" in vista else constantes
    tamanho = ler_numero(origem_tamanho, "tamanho_entrada", 1, inteiro=True) if tamanho is None else tamanho
    max_deteccoes = ler_numero(vista, "max_deteccoes", 1, inteiro=True)

    dados = Path(__file__).resolve().parents[1] / "data"
    caminho = dados / pesos
    if not caminho.is_file():
        raise ValueError(f"Coloque os pesos em data/{pesos} para usar esta vista.")
    modelo = YOLO(str(caminho))
    classes = [indice for indice, classe in modelo.names.items() if classe in veiculos]
    if len(classes) != len(veiculos):
        raise ValueError(f"Os pesos de data/{pesos} não têm as classes de veículos esperadas.")
    parametros = {
        "pesos": pesos,
        "classes": sorted(veiculos),
        "confianca_minima": confianca,
        "tamanho_entrada": tamanho,
        "max_deteccoes": max_deteccoes,
        "amostras_para_confirmar": ler_numero(constantes, "amostras_para_confirmar", 1, inteiro=True),
        "dispositivo": dispositivo,
        "ultralytics": __version__,
        "opencv": cv2.__version__,
    }
    return partial(detectar_yolo, modelo, classes, parametros), parametros


def classificar_vagas(vagas, caixas):
    centros = sorted(((x1 + x2) / 2, (y1 + y2) / 2) for x1, y1, x2, y2 in caixas)
    abscissas = [x for x, _ in centros]
    ocupacao = {}
    for nome, poligono in vagas.items():
        x, y, largura, altura = cv2.boundingRect(poligono)
        inicio = bisect_left(abscissas, x)
        fim = bisect_left(abscissas, x + largura, lo=inicio)
        ocupacao[nome] = any(
            y <= centro[1] < y + altura and cv2.pointPolygonTest(poligono, centro, False) > 0
            for centro in centros[inicio:fim]
        )
    return ocupacao


def confirmar_mudancas(estados, observacoes, consecutivos):
    amostras_para_confirmar = ler_numero(carregar_constantes(), "amostras_para_confirmar", 1, inteiro=True)
    for nome, ocupado in observacoes.items():
        if ocupado == estados[nome]:
            consecutivos[nome] = 0
        else:
            consecutivos[nome] += 1
            if consecutivos[nome] >= amostras_para_confirmar:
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


def desenhar_ocupacao(quadro, contornos, estados, espessura=2):
    for nome, contorno in contornos.items():
        cor = (116, 116, 255) if estados[nome] else (192, 227, 101)
        cv2.polylines(quadro, [contorno], True, cor, espessura, cv2.LINE_AA)

    ocupadas = sum(estados.values())
    altura, largura = quadro.shape[:2]
    margem = max(1, round(min(largura, 2 * altura) / 110))
    escala = margem / 12
    fonte = cv2.FONT_HERSHEY_SIMPLEX
    traco = max(1, round(escala * 2))
    texto_livres = f"Livres {len(estados) - ocupadas}"
    texto_ocupadas = f"Ocupadas {ocupadas}"
    (largura_livres, altura_texto), base = cv2.getTextSize(texto_livres, fonte, escala, traco)
    (largura_ocupadas, _), _ = cv2.getTextSize(texto_ocupadas, fonte, escala, traco)
    x = largura - largura_livres - largura_ocupadas - 5 * margem
    y = 2 * margem + altura_texto
    cv2.rectangle(quadro, (x, margem), (largura - margem, y + base + margem), (33, 37, 23), -1)
    divisoria = x + largura_livres + 2 * margem
    cv2.line(quadro, (divisoria, 2 * margem), (divisoria, y + base), (108, 113, 110), traco)
    cv2.putText(quadro, texto_livres, (x + margem, y), fonte, escala, (202, 235, 121), traco, cv2.LINE_AA)
    cv2.putText(quadro, texto_ocupadas, (divisoria + margem, y), fonte, escala, (150, 150, 255), traco, cv2.LINE_AA)


def desenhar_caixas(quadro, caixas, espessura=2):
    for x1, y1, x2, y2 in caixas:
        cv2.rectangle(quadro, (round(x1), round(y1)), (round(x2), round(y2)), (255, 180, 0), espessura)


def salvar_quadro(caminho, quadro, caixas, contornos, estados):
    anotado = quadro.copy()
    desenhar_caixas(anotado, caixas)
    desenhar_ocupacao(anotado, contornos, estados)
    if not cv2.imwrite(str(caminho), anotado):
        raise OSError("Não foi possível salvar o quadro de conferência.")


def contornos_inteiros(vagas):
    return {nome: np.rint(poligono).astype(np.int32) for nome, poligono in vagas.items()}


def abrir_gravador(saida, fps, tamanho):
    codecs = []
    # o codificador nativo descarta a parte fracionária do fps
    if fps == round(fps) and cv2.videoio_registry.hasBackend(cv2.CAP_AVFOUNDATION):
        codecs.append((cv2.CAP_AVFOUNDATION, "avc1"))
    codecs.extend([(cv2.CAP_FFMPEG, "avc1"), (cv2.CAP_ANY, "mp4v")])
    for backend, codec in codecs:
        gravador = cv2.VideoWriter(str(saida), backend, cv2.VideoWriter_fourcc(*codec), fps, tamanho)
        if gravador.isOpened():
            return gravador
        gravador.release()
    raise ValueError("Não foi possível criar o MP4 anotado.")


def processar_video(video, saida, vagas, detectar, enquadramento="inclinado", referencia_s=0):
    intervalo_amostras = ler_numero(carregar_constantes(), "intervalo_amostras_s")
    captura = cv2.VideoCapture(str(video))
    gravador = None
    try:
        fps = captura.get(cv2.CAP_PROP_FPS)
        leu, quadro = captura.read()
        if not leu or not math.isfinite(fps) or fps <= 0:
            raise ValueError("Não foi possível ler o vídeo ou sua taxa de quadros.")

        altura, largura = quadro.shape[:2]
        alinhador = None
        if enquadramento == "aereo":
            referencia, _ = ler_referencia(captura, fps, referencia_s)
            validar_vagas_no_quadro(vagas, referencia)
            alinhador = Alinhador(referencia)
        else:
            validar_vagas_no_quadro(vagas, quadro)

        contornos = contornos_inteiros(vagas)
        gravador = abrir_gravador(saida, fps, (largura, altura))

        with saida.with_suffix(".csv").open("w", encoding="utf-8", newline="") as arquivo:
            registro = csv.writer(arquivo)
            registro.writerow(["instante_s", "vaga", "observado", "confirmado"])
            estados = None
            consecutivos = dict.fromkeys(vagas, 0)
            amostra = 0
            numero_quadro = 0
            passo = max(1, intervalo_amostras * fps)
            while leu:
                instante = numero_quadro / fps
                vagas_no_quadro = vagas
                if alinhador:
                    vagas_no_quadro = projetar_vagas(vagas, alinhador.matriz(quadro, instante))
                    contornos = contornos_inteiros(vagas_no_quadro)
                if numero_quadro >= round(amostra * passo):
                    caixas, observacoes, estados = analisar_amostra(
                        quadro, vagas_no_quadro, detectar, estados, consecutivos
                    )
                    if amostra == 0:
                        foto = saida.with_name(f"{saida.stem}_quadro.jpg")
                        salvar_quadro(foto, quadro, caixas, contornos, estados)
                    for nome, ocupado in observacoes.items():
                        registro.writerow([round(instante, 3), nome, int(ocupado), int(estados[nome])])
                    amostra += 1

                desenhar_caixas(quadro, caixas)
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
    parser.add_argument("--confianca", type=float, help="confiança mínima da detecção")
    parser.add_argument("--tamanho", type=int, help="tamanho de entrada do YOLO26n")
    parser.add_argument("--enquadramento", choices=("inclinado", "aereo"), default="inclinado",
                        help="vista da câmera na gravação")
    parser.add_argument("--referencia-s", type=float, default=0, help="instante da demarcação na vista aérea")
    argumentos = parser.parse_args()

    if not argumentos.video.is_file():
        parser.error("Informe um arquivo de vídeo local existente.")
    if argumentos.confianca is not None and not 0 < argumentos.confianca <= 1:
        parser.error("Informe uma confiança maior que zero e menor ou igual a um.")
    if argumentos.tamanho is not None and argumentos.tamanho <= 0:
        parser.error("Informe um tamanho de entrada maior que zero.")
    saida = argumentos.saida
    if saida.suffix.lower() != ".mp4":
        parser.error("Informe um caminho novo com extensão .mp4 para a saída.")

    arquivos = (saida, saida.with_suffix(".csv"), saida.with_name(f"{saida.stem}_quadro.jpg"))
    if any(caminho.exists() or caminho.is_symlink() for caminho in arquivos):
        parser.error("Um dos arquivos de saída já existe. Escolha outro nome para o MP4.")

    try:
        vagas = carregar_vagas(argumentos.vagas)
        detectar, _ = carregar_detector(argumentos.confianca, argumentos.tamanho, argumentos.enquadramento)
        with TemporaryDirectory(dir=saida.parent) as diretorio:
            temporario = Path(diretorio)
            processar_video(argumentos.video, temporario / saida.name, vagas, detectar,
                            argumentos.enquadramento, argumentos.referencia_s)
            for destino in arquivos:
                destino.hardlink_to(temporario / destino.name)
    except (OSError, ValueError, TypeError, ImportError, RuntimeError, cv2.error) as erro:
        parser.exit(1, f"Erro: {erro}\n")
    print(f"Vídeo anotado salvo em {saida}")
    print(f"Estados por vaga em {arquivos[1]}")
    print(f"Quadro de conferência em {arquivos[2]}")


if __name__ == "__main__":
    main()
