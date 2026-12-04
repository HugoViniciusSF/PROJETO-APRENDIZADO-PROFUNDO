import math

import cv2
import numpy as np

from configuracao import carregar_constantes, ler_grupo, ler_numero


class Alinhador:
    def __init__(self, quadro):
        self.parametros = ler_grupo(carregar_constantes(), "alinhamento")
        largura_maxima = ler_numero(self.parametros, "largura_maxima_px", 1, inteiro=True)
        self.min_pontos = ler_numero(self.parametros, "min_pontos", 3, inteiro=True)
        self.proporcao = ler_numero(self.parametros, "proporcao_concordante", 0, 1)
        self.tolerancia = ler_numero(self.parametros, "tolerancia_reprojecao_px")
        altura, largura = quadro.shape[:2]
        escala = min(1, largura_maxima / largura)
        self.tamanho = (round(largura * escala), max(1, round(altura * escala)))
        self.escala_x = self.tamanho[0] / largura
        self.escala_y = self.tamanho[1] / altura
        self.referencia = self.cinza(quadro)
        self.pontos = cv2.goodFeaturesToTrack(
            self.referencia, maxCorners=ler_numero(self.parametros, "max_pontos", self.min_pontos, inteiro=True),
            qualityLevel=ler_numero(self.parametros, "qualidade_minima", maximo=1),
            minDistance=ler_numero(self.parametros, "distancia_entre_pontos_px", 0),
        )
        if self.pontos is None or len(self.pontos) < self.min_pontos:
            raise ValueError("O quadro da demarcação tem poucos pontos visíveis para alinhar as vagas.")

    def cinza(self, quadro):
        reduzido = cv2.resize(quadro, self.tamanho, interpolation=cv2.INTER_AREA)
        return cv2.cvtColor(reduzido, cv2.COLOR_BGR2GRAY)

    def matriz(self, quadro, instante):
        destinos, status, _ = cv2.calcOpticalFlowPyrLK(self.referencia, self.cinza(quadro), self.pontos, None)
        erro = f"Não foi possível alinhar as vagas no instante {instante:.2f} s."
        if status is None or status.sum() < self.min_pontos:
            raise ValueError(erro)
        validos = status.ravel() == 1
        matriz, inliers = cv2.estimateAffine2D(self.pontos[validos], destinos[validos], ransacReprojThreshold=self.tolerancia)
        if matriz is None or not np.isfinite(matriz).all() or inliers.sum() < max(self.min_pontos, validos.sum() * self.proporcao):
            raise ValueError(erro)

        # converte o deslocamento da imagem reduzida para o quadro original
        matriz[0, 1] *= self.escala_y / self.escala_x
        matriz[1, 0] *= self.escala_x / self.escala_y
        matriz[:, 2] /= (self.escala_x, self.escala_y)
        return matriz


def ler_referencia(captura, fps, instante):
    total = captura.get(cv2.CAP_PROP_FRAME_COUNT)
    # tolera até meio quadro de diferença na duração exibida pelo navegador
    if not math.isfinite(total) or total < 1 or not 0 <= instante <= (total + 0.5) / fps:
        raise ValueError("Informe o instante em que as vagas foram demarcadas.")
    indice = min(round(instante * fps), int(total) - 1)
    posicao = captura.get(cv2.CAP_PROP_POS_FRAMES)
    if not captura.set(cv2.CAP_PROP_POS_FRAMES, indice):
        raise ValueError("Não foi possível localizar o quadro da demarcação.")
    leu, quadro = captura.read()
    if not leu or not captura.set(cv2.CAP_PROP_POS_FRAMES, posicao):
        raise ValueError("Não foi possível ler o quadro da demarcação.")
    return quadro, indice


def projetar_vagas(vagas, matriz):
    return {nome: cv2.transform(poligono.reshape(-1, 1, 2), matriz).reshape(-1, 2)
            for nome, poligono in vagas.items()}
