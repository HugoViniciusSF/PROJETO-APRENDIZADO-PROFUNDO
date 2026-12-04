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

### Demarcar uma fileira

1. Com o quadro fixado, clique em **Demarcar fileira**. Marque, em sequência, os quatro cantos da `AREA_VAGAS` ao redor de uma única fileira e clique em **Confirmar área**.
2. Marque os quatro cantos de uma vaga modelo, com o centro dentro da área, e clique em **Gerar prévia**. O editor conserva a inclinação e inclui as cópias cujo centro fica dentro da fileira. Os contornos nas bordas são recortados no limite da área. Confira a prévia e confirme.
3. Para corrigir uma vaga, clique no nome dela na lista e arraste os pontos amarelos. Clique em **Concluir ajuste** para voltar à demarcação.

### Editar uma demarcação salva

1. Na aba **Demarcar vagas**, clique em **Editar demarcação salva** e escolha a gravação. O editor abre o quadro de referência com os contornos.
2. Selecione uma vaga no quadro ou na lista e arraste os pontos amarelos. Use **Remover** na lista para excluir uma vaga. **Concluir ajuste** volta à demarcação para acrescentar vagas.
3. Clique em **Salvar alterações** e confirme **Substituir vagas** na pasta da gravação.

O arquivo associa cada identificador a uma lista de vértices `[x, y]` em pixels do quadro original.

```json
{
  "A1": [[1366, 1836], [1424, 1780], [1526, 1894], [1466, 1954]]
}
```

## Detectar em vídeos salvos

1. Abra **Detectar em vídeos salvos**, selecione a pasta e o vídeo e clique em **Abrir vídeo salvo**.
2. Em **Enquadramento**, selecione **Vista aérea** para gravações feitas de cima. Para as demais gravações, use o padrão **Vista inclinada**. Clique em **Iniciar detecção**. As caixas azuis destacam os veículos, e o canto superior direito mostra o total de vagas livres e ocupadas.
3. Clique em **Salvar resultados**. Cada execução salva `ocupacao.mp4`, `deteccao.json` e `ocupacao.csv` em uma subpasta própria dentro de `data/videos/<nome-da-pasta>/resultados/`. O MP4 leva as caixas, os contornos e os totais da prévia e é exportado sem áudio. O CSV contém o estado observado e o estado confirmado pelo filtro para cada vaga e instante.

O serviço local usa o Python da pasta `.venv` do projeto, quando disponível. Para escolher outro interpretador, defina `PYTHON_EXECUTABLE` antes de iniciar o Vite. Os parâmetros da prévia ficam em [constants.js](../constants.js). Para testar outro valor, salve o arquivo e inicie uma nova detecção. Se já houver uma prévia aberta, reabra o vídeo salvo primeiro. O `deteccao.json` registra o enquadramento, o intervalo de amostragem e a configuração usada.

Na vista aérea, o alinhamento acompanha o movimento da câmera em cada quadro. O editor guarda automaticamente o instante da demarcação em `quadro_vagas.json` e usa o primeiro quadro para demarcações antigas sem essa informação. O `vagas.json` guarda os identificadores e as coordenadas. O `deteccao.json` registra o instante usado na execução e as transformações do vídeo.

## Revisar uma detecção salva

1. Abra **Revisar detecções**, escolha uma execução salva e clique em **Abrir detecção**.
2. Confira o quadro original e marque **Livre** ou **Ocupada** para cada vaga. Depois de marcar, veja **No quadro**, a observação imediata, e **Estado confirmado**, que segue o filtro temporal usado na detecção salva. Use **Anterior**, **Próximo** ou o seletor **Instante** para revisar os demais quadros.
3. **Próximo** salva as novas marcações antes de avançar. Use **Salvar CSV** para gravar sem mudar de quadro, inclusive no último instante. Ao recarregar a página, você volta à mesma detecção e ao quadro em que parou.
4. Quando todos os pares de vaga e instante estiverem revisados e salvos, clique em **Avaliar** para executar o script Python e ver as métricas.

O `rotulos.csv` e o `avaliacao.json` ficam na subpasta `revisao/` da execução escolhida. A tela mostra F1, recall, precisão, acurácia, os totais de acertos e erros e a quantidade de rótulos por estado. O JSON também registra as matrizes de confusão e os erros por vaga e instante.

A revisão compara a assinatura SHA-256 do arquivo atual com a que foi registrada na detecção. Se o vídeo for substituído, restaure o original para reabrir a revisão. Para revisar uma execução antiga gravada sem assinatura, salve uma nova detecção com o vídeo original. Seus CSVs e relatórios anteriores continuam na pasta da execução antiga.

## Arquivos de cada vídeo

Use uma pasta por gravação em `data/videos/`. Guarde o vídeo, as vagas em JSON e os rótulos da gravação juntos. As saídas da inferência ficam na subpasta `resultados/`.

```text
data/
├── yolo26n.pt
├── yolo26n-obb.pt
└── videos/
    └── video_2_teste/
        ├── video_2.mp4
        ├── vagas.json
        └── resultados/<execucao>/
            ├── deteccao.json
            ├── ocupacao.csv
            ├── ocupacao.mp4
            └── revisao/
                ├── rotulos.csv
                └── avaliacao.json
```

Para usar uma demarcação na inferência, volte à raiz do projeto. Com as dependências Python instaladas, execute:

```bash
.venv/bin/python src/ocupacao.py \
  data/videos/video_2_teste/video_2.mp4 \
  data/videos/video_2_teste/vagas.json \
  "${TMPDIR:-/tmp}/ocupacao-video2.mp4"
```

O comando salva o MP4, um CSV de ocupação e um quadro anotado. Para uma gravação feita de cima, use `--enquadramento aereo`. Informe `--referencia-s` quando as vagas foram demarcadas depois do primeiro quadro.
