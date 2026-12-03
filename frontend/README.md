# Editor de vagas

O editor usa Vite e TypeScript para demarcar vagas em um quadro de vídeo gravado. A detecção usa o YOLO26n do projeto e a reprodução mostra as caixas e os estados das vagas sobre o vídeo original.

## Como iniciar

Na raiz do projeto, crie o ambiente Python e instale as dependências na primeira execução.

```bash
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

Inicie o editor e abra o endereço mostrado no terminal. Mantenha `npm run dev` em execução enquanto usar o editor.

```bash
cd frontend
npm ci
npm run dev
```

## Demarcar vagas

1. Abra o vídeo, escolha um instante nos controles de reprodução e clique em **Fixar quadro**.
2. Digite o nome da vaga, clique nos cantos em sequência e selecione **Adicionar vaga**.
3. Repita para as demais vagas. Use **Importar JSON** para abrir uma demarcação do mesmo enquadramento.
4. Clique em **Exportar JSON** para escolher onde salvar a demarcação. Se o vídeo já estiver na biblioteca, o editor sugere a pasta correspondente. **Substituir vagas** atualiza o JSON dessa pasta. **Criar pasta nova** salva o vídeo e `vagas.json` em `data/videos/<nome-da-pasta>/`.

O arquivo associa cada identificador a uma lista de vértices `[x, y]` em pixels do quadro original.

```json
{
  "A1": [[1366, 1836], [1424, 1780], [1526, 1894], [1466, 1954]]
}
```

## Detectar em vídeos salvos

1. Abra **Detectar em vídeos salvos**, selecione a pasta e o vídeo e clique em **Abrir vídeo salvo**.
2. Clique em **Iniciar detecção**. As caixas azuis destacam os veículos. Cada vaga mostra seu nome e o estado **Livre** ou **Ocupada**, com contorno verde ou vermelho.
3. Clique em **Salvar resultados**. Cada execução salva `ocupacao.mp4`, `deteccao.json` e `ocupacao.csv` em uma subpasta própria dentro de `data/videos/<nome-da-pasta>/resultados/`. O MP4 leva as caixas, os contornos e os rótulos da prévia e é exportado sem áudio. O CSV contém o estado observado e o estado confirmado pelo filtro para cada vaga e instante.

O serviço local usa o Python da pasta `.venv` do projeto, quando disponível. Para escolher outro interpretador, defina `PYTHON_EXECUTABLE` antes de iniciar o Vite. A prévia usa a configuração do piloto, com confiança de 0,40, entrada de 1920 e uma amostra a cada dois segundos.

## Revisar uma detecção salva

1. Abra **Revisar detecções**, escolha uma execução salva e clique em **Abrir detecção**.
2. Confira o quadro original e marque **Livre** ou **Ocupada** para cada vaga. Depois de marcar, veja **No quadro**, a observação imediata, e **Estado confirmado**, que muda após três observações seguidas do novo estado. Use **Anterior**, **Próximo** ou o seletor **Instante** para revisar os demais quadros.
3. **Próximo** salva as novas marcações antes de avançar. Use **Salvar CSV** para gravar sem mudar de quadro, inclusive no último instante. Ao recarregar a página, você volta à mesma detecção e ao quadro em que parou.
4. Quando todos os pares de vaga e instante estiverem revisados e salvos, clique em **Avaliar** para executar o script Python e ver as métricas.

O `rotulos.csv` e o `avaliacao.json` ficam na subpasta `revisao/` da execução escolhida. A tela mostra F1, recall, precisão, acurácia, os totais de acertos e erros e a quantidade de rótulos por estado. O JSON também registra as matrizes de confusão e os erros por vaga e instante.

## Arquivos de cada vídeo

Use uma pasta por gravação em `data/videos/`. Guarde o vídeo, as vagas em JSON e os rótulos da gravação juntos. As saídas da inferência ficam na subpasta `resultados/`.

```text
data/
├── yolo26n.pt
└── videos/
    ├── video_1/
    │   └── video_1.mp4
    └── video_2/
        ├── video_2.mp4
        ├── video_2_piloto.mp4
        ├── video_2_vagas.json
        ├── video_2_rotulos.csv
        └── resultados/
```

Para usar uma demarcação na inferência, volte à raiz do projeto. Com as dependências Python instaladas, execute:

```bash
python src/ocupacao.py data/videos/video_2/video_2_piloto.mp4 data/videos/video_2/video_2_vagas.json data/videos/video_2/resultados/ocupacao_piloto.mp4 --tamanho 1920 --confianca 0.40
```
