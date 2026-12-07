# Monitoramento de Vagas em Estacionamentos com Visão Computacional

Projeto prático da disciplina de Aprendizado Profundo (IMD / UFRN), desenvolvido por Gabriel Costa e Hugo Vinicius.

## Objetivo

Identificar vagas livres e ocupadas em gravações de estacionamento nas vistas inclinada e aérea, gerando vídeo anotado, registros de ocupação e métricas de avaliação.

## Como funciona

1. O sistema amostra quadros do vídeo em intervalos regulares e, na vista aérea, alinha os polígonos para compensar o movimento da câmera.
2. Os veículos são detectados com os pesos pré-treinados da família YOLO26n: `data/yolo26n.pt` na vista inclinada e `data/yolo26n-obb.pt` na vista aérea.
3. Uma vaga é considerada ocupada quando o centro de pelo menos um veículo detectado cai dentro do seu polígono.
4. Um filtro temporal exige amostras consecutivas antes de confirmar a mudança de estado entre livre e ocupada.

## Como executar

Crie o ambiente Python na raiz do projeto e instale as dependências:

```bash
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

Inicie o editor local:

```bash
cd frontend
npm ci
npm run dev
```

Os parâmetros de detecção, filtro temporal e alinhamento podem ser ajustados em [constants.js](constants.js). O passo a passo completo de demarcação, inferência e revisão está em [frontend/README.md](frontend/README.md).

## Tecnologias

- Python, Ultralytics (YOLO26n) e OpenCV para detecção, alinhamento e processamento de vídeo.
- Vite e TypeScript para o editor local.

## Estrutura do projeto

```text
.
├── src/          # detecção, alinhamento, classificação e avaliação
├── frontend/     # editor de vagas, prévia e revisão de resultados
├── data/         # pesos pré-treinados, vídeos, demarcações e resultados
└── constants.js  # parâmetros de detecção, filtro temporal e alinhamento
```
