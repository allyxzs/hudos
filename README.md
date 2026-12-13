<div align="center">
  <img src="https://raw.githubusercontent.com/allyxzs/hudos/main/public/assets/hudos-mark.svg" width="58" alt="Símbolo do HUD-OS" />
  <h1>HUD-OS</h1>
  <p><strong>Sinais ganham forma.</strong></p>
  <p>Um terminal em tela cheia que transforma comandos, métricas e eventos de agentes em movimento no campo de partículas.</p>
  <p>
    <img src="https://img.shields.io/badge/runtime-Node.js_20%2B-101418?style=flat-square" alt="Node.js 20+" />
    <img src="https://img.shields.io/badge/renderização-WebGL_%2B_GLSL-514077?style=flat-square" alt="WebGL e GLSL" />
    <img src="https://img.shields.io/badge/fluxo-WebSocket-327891?style=flat-square" alt="WebSocket" />
  </p>
</div>

---

## Um olhar pelo campo

O HUD-OS dá movimento à atividade do sistema. O campo de partículas, calculado por um shader WebGL, recebe impulsos de comandos, métricas do host e eventos enviados por agentes ou aplicações. A interface fica escura e silenciosa; a cor aparece quando um sinal atravessa o campo.

<p align="center">
  <img src="https://raw.githubusercontent.com/allyxzs/hudos/main/docs/previews/hudos-overview.png" width="100%" alt="HUD-OS em tela cheia com terminal, campo de partículas e telemetria ao vivo" />
</p>

### Três leituras da mesma máquina

| Terminal de comandos | Telemetria e agentes |
| --- | --- |
| ![Prévia do terminal HUD-OS](https://raw.githubusercontent.com/allyxzs/hudos/main/docs/previews/hudos-terminal.png) | ![Prévia do painel de telemetria HUD-OS](https://raw.githubusercontent.com/allyxzs/hudos/main/docs/previews/hudos-telemetry.png) |

### Veja um evento atravessar o HUD

<p align="center">
  <img src="https://raw.githubusercontent.com/allyxzs/hudos/main/docs/previews/hudos-tour.gif" width="100%" alt="Animação do campo de partículas respondendo a comandos e eventos de agentes" />
</p>

> As imagens e o GIF são prévias visuais desenhadas pelo script do projeto, não capturas de um host em execução. No HUD-OS ativo, as métricas vêm do processo Node e do sistema operacional.

## O que o HUD-OS faz

- **Campo de partículas na GPU:** 14.800 pontos são posicionados e animados em um vertex shader WebGL. Cada evento injeta energia; o movimento do cursor curva o campo ao redor dele.
- **Fluxo WebSocket:** as métricas chegam uma vez por segundo; comandos e telemetria externa aparecem como eventos em tempo real.
- **Terminal restrito:** comandos locais para ler o sistema, consultar agentes de demonstração e injetar pulsos. O terminal nunca executa texto arbitrário no shell.
- **Rastro do sistema:** carga média de CPU, memória, RSS e heap do processo, PID, uptime e estado do barramento de agentes.
- **API para agentes:** conecte um orquestrador ou aplicação a `POST /api/events` para traduzir a atividade em um pulso visível.
- **Duas formas de renderizar:** WebGL é o caminho principal; um canvas 2D mantém o campo visível se o WebGL não iniciar.
- **Tela cheia e layout adaptável:** a interface prioriza desktop, mas se organiza em telas menores.
- **Sem pacotes em execução:** servidor e WebSocket usam módulos nativos do Node; o navegador desenha com WebGL, sem Three.js ou arquivos externos.

## Executar

Requisito: Node.js 20 ou superior. Não é necessário rodar `npm install`.

```bash
cd hudos
npm run dev
```

Abra [http://127.0.0.1:4177](http://127.0.0.1:4177). `npm start` executa o servidor sem reinício automático. Pressione **Ctrl/⌘ + K** para focar o terminal; use o botão no topo para preencher a tela.

### Docker

```bash
docker compose up --build
```

O serviço usa a porta `4177`. O Compose vincula o servidor a `0.0.0.0` dentro do contêiner; configure `HUDOS_API_KEY` antes de expor a API além de uma máquina ou rede privada confiável.

## Comandos disponíveis

| Comando | O que mostra |
| --- | --- |
| `help` | Lista os comandos locais |
| `sysinfo` | Host, plataforma, núcleos, carga, memória e uptime |
| `processes` | PID, RSS, heap e CPU amostrada do processo HUD-OS |
| `agents` | IDs, funções, estado e carga ilustrativa dos agentes de demonstração |
| `agent atlas <tarefa>` | Emite eventos de início e conclusão de uma tarefa **simulada** |
| `api metrics` | Resposta atual do endpoint de métricas em JSON |
| `pulse 0.8` | Injeta um pulso de teste; valores entre `0.1` e `1.0` |
| `echo <texto>` | Adiciona uma nota local ao terminal |
| `whoami`, `time`, `clear` | Dados da sessão, horário e limpeza do histórico local |

O terminal só reconhece esses comandos. Ele não envia texto para `exec`, para um shell ou para um provedor de modelos.

## API HTTP e WebSocket

### Endpoints

| Método | Caminho | Resultado |
| --- | --- | --- |
| `GET` | `/api/health` | Estado do serviço e do fluxo |
| `GET` | `/api/metrics` | Métricas do host e do processo HUD-OS |
| `GET` | `/api/agents` | Resumo do barramento de agentes |
| `POST` | `/api/events` | Envia um evento de telemetria aos HUDs conectados |
| WebSocket | `/stream` | Eventos `hello`, `metric`, `flow`, `agent_update` e `command_result` |

Envie atividade de um orquestrador ou aplicação:

```bash
curl -X POST http://127.0.0.1:4177/api/events \
  -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $HUDOS_API_KEY" \
  -d '{
    "kind": "agent",
    "source": "planner/atlas",
    "label": "resumindo 18 documentos",
    "intensity": 0.76,
    "tokens": 1840,
    "phase": "start"
  }'
```

Valores aceitos para `kind`: `agent`, `api`, `process` e `command`. `intensity` é limitada a `0.04–1.0`; `tokens` é opcional e limitado a `0–200000`. O corpo JSON tem tamanho máximo pequeno e uma resposta `202 Accepted` retorna o ID do evento. Se `HUDOS_API_KEY` estiver configurada, envie-a como bearer token. `HUDOS_CORS_ORIGINS` aceita uma lista separada por vírgulas de origens de navegador; por padrão, chamadas cross-origin são bloqueadas.

O WebSocket envia um estado inicial e, depois, um pacote `metric` por segundo. Exemplo de evento:

```json
{
  "type": "flow",
  "kind": "agent",
  "source": "planner/atlas",
  "label": "resumindo 18 documentos",
  "intensity": 0.76,
  "tokens": 1840,
  "phase": "start"
}
```

## Como os sinais movem o campo

Cada evento aumenta por um breve período o nível de energia do campo. O vertex shader usa esse valor para alterar raio, deriva angular e brilho das partículas; o tipo do evento escolhe sua família de cor. O cursor aplica uma força local.

Essa visualização é uma leitura expressiva de telemetria: **ela não mede pensamentos privados nem a carga cognitiva de um agente**. As tarefas e a carga dos agentes incluídos são demonstrativas; o console não chama um LLM. Um orquestrador real pode enviar as próprias métricas pela API.

A CPU usa a carga média de um minuto do host dividida pela quantidade de núcleos lógicos. A memória vem das APIs de sistema do Node; RSS, heap e CPU do processo descrevem o próprio HUD-OS. Em contêiner, os valores do host podem diferir dos limites do contêiner.

## Configuração

| Variável | Padrão | Função |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Endereço de escuta HTTP |
| `PORT` | `4177` | Porta HTTP e WebSocket |
| `HUDOS_API_KEY` | vazia | Bearer token exigido por `POST /api/events` quando definido |
| `HUDOS_CORS_ORIGINS` | vazia | Origens de navegador permitidas, separadas por vírgula; `*` permite qualquer origem |

Vincular o servidor a `0.0.0.0` o torna acessível a outros dispositivos da rede. Configure uma chave antes. As tarefas de demonstração são simuladas e os comandos locais continuam restritos.

## Mapa do projeto

```text
hudos/
├── server.mjs                # HTTP, WebSocket, métricas e comandos permitidos
├── public/
│   ├── index.html            # Estrutura do HUD fullscreen
│   ├── styles.css            # Terminal preto de alto contraste
│   ├── app.js                # Shader WebGL, cliente de stream e interações
│   └── assets/hudos-mark.svg # Símbolo HUD-OS
├── scripts/create_previews.py
├── docs/previews/            # Prévias em PNG e GIF animado
├── Dockerfile
└── compose.yaml
```

Para recriar as imagens do README, instale Pillow apenas para esse script e execute:

```bash
python -m pip install Pillow
python scripts/create_previews.py
```

## Licença

MIT. Consulte [LICENSE](LICENSE).
