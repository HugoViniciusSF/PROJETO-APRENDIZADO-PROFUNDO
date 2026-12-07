export default {
  "intervalo_amostras_s": 1, // segundos entre os quadros analisados pelo yolo
  "amostras_para_confirmar": 3, // observações seguidas para confirmar uma mudança de estado
  "tamanho_entrada": 1920, // tamanho de entrada do yolo em pixels
  "dispositivo": "cpu", // dispositivo usado na inferência
  "vistas": { // configurações de detecção por enquadramento
    "inclinado": { // gravações com vista inclinada
      "pesos": "yolo26n.pt", // arquivo de pesos pré-treinados na pasta data
      "tamanho_entrada": 1920, // tamanho de entrada na vista inclinada em pixels
      "confianca_minima": 0.15, // menor confiança aceita para detectar um veículo
      "classes": ["car"], // classes que contam como veículos
      "max_deteccoes": 500 // limite de veículos detectados por quadro
    },
    "aereo": { // gravações vistas de cima
      "pesos": "yolo26n-obb.pt", // arquivo de pesos pré-treinados na pasta data
      "tamanho_entrada": 960, // tamanho de entrada na vista aérea em pixels
      "confianca_minima": 0.10, // menor confiança aceita para detectar um veículo
      "classes": ["small vehicle", "large vehicle"], // classes que contam como veículos
      "max_deteccoes": 500 // limite de veículos detectados por quadro
    }
  },
  "alinhamento": { // parâmetros para compensar o movimento da câmera aérea
    "largura_maxima_px": 960, // largura máxima da imagem usada para alinhar
    "max_pontos": 1400, // limite de pontos rastreados no quadro de referência
    "qualidade_minima": 0.01, // qualidade mínima para selecionar um ponto de referência
    "distancia_entre_pontos_px": 7, // distância mínima entre os pontos selecionados
    "min_pontos": 12, // quantidade mínima de pontos para aceitar o alinhamento
    "proporcao_concordante": 0.5, // fração mínima de pontos que concordam com o alinhamento
    "tolerancia_reprojecao_px": 1.5 // erro máximo em pixels para um ponto concordar com o alinhamento
  }
};
