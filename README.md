# Field Shift

MVP de recomendação de rotação de culturas para a demonstração de hackathon.
O produtor cadastra um perfil simples da propriedade, visualiza o contexto
climático da NASA e compara cenários de rotação que respondem às prioridades
da safra.

O estado detalhado do escopo está em [docs/MVP_STATUS.md](docs/MVP_STATUS.md).

## Fluxo demonstrável

1. Cadastrar a propriedade, coordenadas, solo, irrigação e cultura atual.
2. Consultar dados climáticos da NASA POWER.
3. Informar as culturas e as datas de cada ciclo.
4. Comparar até três calendários com histórico diário e contexto sazonal.

O resultado é um apoio inicial à conversa técnica — não é uma recomendação
agronômica prescrita.

## Estrutura atual

- `field-shift-backend/`: FastAPI, contratos Pydantic, regras do MVP e cliente NASA POWER.
- `field-shift-frontend/`: React + TypeScript + Vite, formulário e dashboard.
- `docs/`: escopo, estado das entregas e roteiro de apresentação.

No backend, os routers HTTP exercem o papel de handler e chamam serviços e
repositórios. O repositório de fazendas fica em memória de propósito neste
recorte; trocar para PostgreSQL depois não altera os contratos públicos.

## Rodar localmente

Pré-requisitos: Node 20 LTS e Python 3.12+.

### Backend

```bash
cd field-shift-backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
uvicorn main:app --reload
```

A API fica em `http://localhost:8000` e a documentação interativa em
`http://localhost:8000/docs`.


### Frontend

```bash
cd field-shift-frontend
npm install
npm run dev
```

O frontend abre em `http://localhost:5173`; o Vite encaminha `/api` ao backend.

Depois do setup do frontend e da .venv do backend, na raiz use `npm run dev`
para iniciar os dois servidores em conjunto (no PowerShell, `npm.cmd run dev`).

### Testes

```bash
cd field-shift-backend
pytest

cd ../field-shift-frontend
npm run build
```

## Contratos de API

Os schemas Pydantic em `field-shift-backend/app/schemas/` são a fonte da
verdade; os tipos em `field-shift-frontend/src/types/api.ts` os espelham.
Qualquer mudança de contrato deve atualizar os dois no mesmo pull request.

| Método | Rota | Estado no MVP |
| --- | --- | --- |
| `POST` | `/api/v1/farms` | cadastro em memória |
| `GET` | `/api/v1/farms` e `/api/v1/farms/{farm_id}` | consulta em memória |
| `GET` | `/api/v1/environment/climate` | NASA POWER mensal real |
| `GET` | `/api/v1/crops` | catálogo de cinco culturas do MVP |
| `POST` | `/api/v1/rotation/analyze` | comparação de calendários com a série diária da NASA POWER |

### Previsão sazonal para o protótipo educacional

No `field-shift-backend/.env`, defina `ENABLE_NONCOMMERCIAL_SEASONAL=true` e reinicie o backend.
No dashboard da fazenda, selecione **Load seasonal outlook**.
A rota `GET /api/v1/environment/seasonal?latitude=...&longitude=...` consulta o ECMWF
SEAS5 via Open-Meteo apenas quando solicitada e recebe coordenadas aproximadas.
O painel exibe até seis meses de médias do conjunto de cenários e desvios em
relação ao clima do próprio modelo, numa grade regional de cerca de 36 km.
O mês em curso pode vir incluído. Ausência de dado não é zero. O horário da
consulta não representa a data da rodada do modelo.

Esta previsão é separada do histórico NASA POWER e não gera ranking. Os links de ENSO e do boletim brasileiro são referências externas,
não fontes incorporadas ao cálculo. O modo gratuito fica desativado por padrão
e é exclusivo para uso não comercial. Antes de operação comercial, configure
uma fonte comercial licenciada ou use dados abertos adequados com atribuição.

### Comparar rotações com histórico diário

Abra o dashboard da propriedade e preencha as datas reais ou planejadas de cada cultura em
**Comparar calendários de cultivo**. Cada alternativa tem de um a cinco ciclos sem sobreposição.
O motor tenta dez anos-base compartilhados, usando as mesmas datas de calendário e o mesmo
intervalo relativo entre culturas. Pede uma única série diária por local e período, mantida em
cache durante o dia. Janelas com dias faltantes ficam de fora; com menos de cinco amostras
o painel não apresenta o resumo. O detalhe mostra as datas e medidas de cada janela completa.

- [NASA POWER Daily API](https://power.larc.nasa.gov/docs/services/api/temporal/daily/): chuva
  corrigida e máximas/mínimas do ar a 2 m. São dados de grade regional, não medições no talhão.
- Dias secos são dias com chuva abaixo de 1 mm, e dias frios usam mínima abaixo de 0 °C,
  de acordo com as definições climáticas de
  [ETCCDI/Copernicus](https://confluence.ecmwf.int/spaces/CKB/pages/253723990/Climate%2Bextreme%2Bindices%2Band%2Bheat%2Bstress%2Bindicators%2Bderived%2Bfrom%2BCMIP6%2Bglobal%2Bclimate%2Bprojections%2BProduct%2BUser%2BGuide).
  Isso não equivale a deficiência hídrica ou dano por geada.
- Para trigo de sequeiro no RS, quando o usuário informa o fim da maturação, o painel
  compara a chuva nos 20 dias finais com os 185 mm da
  [Portaria SPA/MAPA 407/2026](https://www.gov.br/agricultura/pt-br/assuntos/riscos-seguro/programa-nacional-de-zoneamento-agricola-de-risco-climatico/portarias/safra-vigente/rio-grande-do-sul/PO46D71.PDF#page=2).
  Isso não é uma consulta de enquadramento no ZARC; para isso use o
  [SISZARC](https://www.gov.br/agricultura/pt-br/assuntos/riscos-seguro/programa-nacional-de-zoneamento-agricola-de-risco-climatico/siszarc).
- O painel da previsão sazonal, quando habilitado e carregado, cruza somente os meses
  que coincidem com cada ciclo. As anomalias mensais não são preenchidas, divididas
  em dias ou usadas como probabilidade de ocorrência de um evento.
- Famílias botânicas são exibidas para indicar sucessões da mesma família; nenhuma
  garantia de produtividade, saúde do solo ou controle de pragas é inferida.

A API não retorna pontuação fixa ou dados inventados se um provedor falhar.

### Produção agrícola

A aba **Produção** usa o IBGE/SIDRA: [PAM, tabela 1612](https://sidra.ibge.gov.br/tabela/1612)
para o histórico municipal e [LSPA, tabela 7878](https://sidra.ibge.gov.br/tabela/7878)
para o prognóstico estadual do ano seguinte. Uma média da PAM não é comparada
diretamente ao prognóstico estadual como se fosse a mesma população.
A previsão climática mensal vem de ECMWF SEAS5 via Open-Meteo
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
Não há modelo calibrado de rendimento para talhões.

### Minhas fazendas

Ao voltar do painel, escolha uma fazenda cadastrada ou crie outra. O cadastro
fica em SQLite local (field-shift-backend/instance/farms.sqlite3, ignorado pelo
Git). A aplicação local é de um único usuário. Não publique a API de fazendas
sem autenticação e controle de propriedade dos registros.

A aba Fazenda mostra os dados gerais do cadastro. A aba Clima mostra os meses fechados já publicados do ano atual pela NASA POWER,
anos anteriores completos e a previsão sazonal regional abaixo. O total de chuva
anual é a soma de cada média diária mensal multiplicada pelos dias do mês; a
temperatura média anual também é ponderada pelos dias. Lacunas não viram zeros.
