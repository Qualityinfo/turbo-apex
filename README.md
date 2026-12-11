<div align="center">

# 🏎️ TURBO APEX 16

### Corrida Arcade 16-Bit Retrô 2.5D no Navegador

[![HTML5](https://img.shields.io/badge/HTML5-Canvas_2.5D-E34F26?style=for-the-badge&logo=html5&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API)
[![JavaScript](https://img.shields.io/badge/JavaScript-ES_Modules-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![PWA](https://img.shields.io/badge/PWA-Instal%C3%A1vel_Offline-00E5FF?style=for-the-badge&logo=pwa&logoColor=black)](https://web.dev/progressive-web-apps/)
[![Zero Dependencies](https://img.shields.io/badge/Depend%C3%AAncias-Zero-32FF7E?style=for-the-badge)](#)
[![Multiplayer](https://img.shields.io/badge/Multiplayer-2P_Local_%2B_LAN-FF3B6B?style=for-the-badge)](#)

*Inspirado nos clássicos **Top Gear**, **OutRun** e **Pixel Car Racer** — feito 100% em HTML5, CSS3, JavaScript puro e Web Audio API, sem nenhuma biblioteca externa.*

</div>

---

## ✨ Principais Funcionalidades

### 🏁 Modos de Jogo
- **🏆 Campeonato:** Disputa por pontos em todas as 6 pistas principais com classificação geral.
- **🏁 Corrida Rápida:** Escolha pista, quantidade de voltas (`1`, `2`, `3`, `5` ou `7`), dificuldade (`Fácil`, `Médio`, `Difícil`) e câmbio (`Automático` ou `Manual`).
- **🔥 Modo Eliminação:** 6 voltas de sobrevivência — o último colocado é eliminado a cada volta!
- **💨 Drift Challenge:** Modo solo com combos (`×1` a `×5`), medalhas (🥉 Bronze, 🥈 Prata, 🥇 Ouro) e pista exclusiva **Touge Drift**.
- **👥 Multiplayer Local (2P Tela Dividida):** Corrida horizontal estilo *Top Gear* (P1 em cima, P2 embaixo) no mesmo teclado ou com 2 controles!
- **🌐 Multiplayer na Rede Local (LAN):** Servidor Node.js com WebSocket nativo para até **4 jogadores na mesma rede Wi-Fi**, salas com código de 4 letras, descoberta automática de salas e nomes flutuantes em 3D.

### ⚙️ Física, Estratégia e IA
- **Câmbio de 6 Marchas & RPM Real:** Modo Automático ou Manual (`Q`/`E`) com curva de torque, *shift-boost* em trocas perfeitas e labaredas (*backfire*) no escapamento.
- **Drift em 3 Níveis:** Sistema suave com controle por contra-esterço e 3 níveis de turbo ao soltar (Azul → Dourado → Ultra Magenta).
- **Vácuo & Estilingue:** Pegue o vácuo atrás dos adversários e saia da faixa para ativar o impulso **`⚡ ESTILINGUE!`** e bônus de **`🔥 PASSAGEM RASA!`**.
- **2 Pit-Stops Completos por Pista:** Pistas de boxes separadas com muro físico, placas `PIT >>`, postos de gasolina 16-bit, parada instantânea na área demarcada, macaco hidráulico e equipe animada para reabastecer combustível, trocar pneus e reparar danos.
- **Eventos Dinâmicos na Pista:** Manchas de óleo iridescentes (escorregão recuperável no contra-esterço + vazamentos após colisões pesadas ou dano alto).
- **IA Competitiva:** 6 adversários com traçado parabólico de curva, ultrapassagem multi-faixa, desvio de óleo, pressão psicológica, gestão de Nitro e Pit-Stops equilibrados.

### 🔧 Garagem Estilo *Pixel Car Racer*
- **6 Carros Jogáveis com Limites Individuais (`247` a `354 km/h`):**
  - `VIPER RS` (`247 km/h`) • `BLAZE GT` (`285 km/h`) • `COBALT TURBO` (`318 km/h`) • `PHANTOM V12` (`354 km/h`)
  - Desbloqueáveis com créditos: `APEX KITSUNE` (`335 km/h`) e `SOLARIS HYPER` (`354 km/h`)
- **4 Abas de Personalização (salvas automaticamente em `localStorage`):**
  - **🚗 Carros** • **⚙️ Peças** (Motor, Turbo, Pneus, Câmbio até Nv. 5) • **🔩 Componentes** • **🎨 Pinturas 16-bit**

### 🗺️ Circuitos & Atmosfera
- **6 Pistas Principais:** *Sunset Coast* (chuva tropical dinâmica), *Red Canyon*, *Neon Metro* (noturna + faróis), *Alpine Peak* (neve e neblina), *Sakura Highway* (pétalas) e *Volcano Ridge* (brasas vulcânicas), com túneis 3D e minimapa em tempo real.
- **1 Pista Exclusiva de Drift:** *Touge Drift* com trilha Eurobeat 16-bit a 174 BPM.
- **Áudio Procedural 16-Bit (Web Audio API):** Sintetizador real de motor ligado ao RPM/marcha com eco em túneis, guincho de pneu, pistola pneumática nos boxes e 7 trilhas chiptune originais.

### 📱 Mobile, Controles & PWA
- **PWA Instalável & Offline:** `manifest.webmanifest`, ícones 192×192 / 512×512 e Service Worker (`sw.js`) para jogar instalado e sem internet.
- **Modo Mobile Otimizado:** Controles arcade **multi-touch** (`◀ ▶`, Acelerar, Freio, Drift, Nitro, Marchas), tela cheia em paisagem, aviso de rotação, *Wake Lock* (tela não apaga) e otimização automática de GPU para 60fps.
- **Suporte Nativo a Controles (Gamepad API):** Plug-and-play para Xbox, PlayStation e controles USB/Bluetooth em 1P e 2P.

---

## 🎮 Controles

| Ação | 1P (Teclado) | 2P Local — P1 | 2P Local — P2 | Controle (Gamepad) |
| :--- | :---: | :---: | :---: | :---: |
| **Acelerar** | `W` ou `↑` | `W` | `↑` | `RT / R2` ou `A / ✕` |
| **Frear** | `S` ou `↓` | `S` | `↓` | `LT / L2` ou `X / □` |
| **Virar** | `A/D` ou `←/→` | `A` / `D` | `←` / `→` | Analógico Esq. / D-Pad |
| **Drift** | `Shift` ou `X` | `Shift Esq.` | `Shift Dir.` ou `Enter` | `B / ○` ou `LB / L1` |
| **Nitro** | `Espaço` ou `Z` | `Espaço` | `Ctrl Dir.` / `0` / `/` | `Y / △` ou `RB / R1` |
| **Marchas (Manual)** | `Q` / `E` | `Q` / `E` | `[` / `]` | D-Pad `↓` / `↑` |
| **Pausar / Som / CRT** | `P` / `M` / `C` | `P` / `Esc` | `P` / `Esc` | `Start / Options` |

---

## 🚀 Como Rodar Localmente (incluindo Multiplayer LAN)

Pré-requisito: **Node.js 18+** (zero `npm install` necessário!).

```bash
git clone https://github.com/Qualityinfo/turbo-apex.git
cd turbo-apex
node server.js
```

- **Local:** `http://localhost:4173`
- **Rede Local (Wi-Fi/LAN):** o terminal exibirá o endereço da sua rede (ex.: `http://192.168.x.x:4173`) para jogar com amigos no mesmo Wi-Fi ou abrir no celular.
- **HTTPS / WSS Local:** se existir `./certs/key.pem` e `./certs/cert.pem`, o servidor sobe automaticamente também com TLS na porta `4443`.

---

## ☁️ Deploy na Vercel (HTTPS + PWA)

O projeto já inclui `vercel.json` com cabeçalhos de segurança (`CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Permissions-Policy`) e configuração de cache para o PWA:

1. Importe este repositório em [vercel.com/new](https://vercel.com/new).
2. Mantenha **Framework Preset: Other** (sem comando de build).
3. Clique em **Deploy** — pronto! Seu jogo estará no ar com HTTPS real e PWA instalável em PC, Android e iOS.

---

## 📁 Estrutura do Projeto

```text
turbo-apex/
├── index.html             # Telas (Menu, Garagem, Pré-corrida, Lobby LAN, Mobile HUD)
├── manifest.webmanifest   # Manifesto PWA
├── sw.js                  # Service Worker (cache offline)
├── vercel.json            # Cabeçalhos de segurança e rotas PWA na Vercel
├── server.js              # Servidor HTTP/HTTPS + WebSocket LAN (zero dependências)
├── css/
│   └── style.css          # Estilo 16-bit retrô, CRT e layout responsivo mobile
├── icons/
│   ├── icon-192.png       # Ícone PWA 192x192
│   └── icon-512.png       # Ícone PWA 512x512
└── js/
    ├── config.js          # Carros, pistas, upgrades, pinturas e dificuldades
    ├── sprites.js         # Gerador procedural de pixel art 16-bit
    ├── audio.js           # Sintetizador Web Audio API e trilhas chiptune
    ├── track.js           # Construtor 2.5D de pistas, túneis, 2 pit-stops e óleo
    ├── engine.js          # Física 60fps, câmbio, drift, IA, 2P Local e sync LAN
    ├── renderer.js        # Renderizador 2.5D otimizado, tela dividida e HUD
    ├── lan.js             # Cliente WebSocket para Multiplayer LAN
    └── main.js            # Loop principal, Gamepad API, Mobile Touch e PWA
```
