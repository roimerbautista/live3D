# live3D — mi ciudad 2D en vivo para TikTok LIVE

Una ciudad 2D top-down donde **yo soy un personaje adentro** y la cámara me sigue. El que comenta
en el live aparece al lado mío al instante, me habla, me sigue y hace la fila para que le conteste
al aire — todo por comandos del chat, **sin instalar ni loguear nada**. Después, si se queda,
puede armarse una vida estilo GTA básico: laburo, plata, ropa, casa, auto.

> Estado: **Fases 0, 1 y 2 cerradas.** El mundo ya existe, se conecta a un live real y la gente
> que comenta aparece caminando con su foto de perfil. Próxima: la
> [Fase 3](docs/plan/fase-3.md), que es donde empiezan a responderte.

## Cómo funciona

```
TikTok LIVE ──> ingest ──> servidor autoritativo ──┬──> VISTA DEL HOST  (OBS: la cámara me sigue)
 (chat/gifts)                (Colyseus + SQLite)   ├──> PANEL DE HOST   (moderar, eventos, fila)
                                                   └──> CLIENTE         (celu, joystick, opcional)
```

La interacción principal son los **comandos del chat** (`!ir plaza`, `!seguirme`, `!bailar`,
`!fila`): fricción cero y toleran los 2–5 s de atraso del video. El cliente web con joystick es
una mejora posterior, no la puerta de entrada. Ver
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) y [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Documentación

| Archivo | Qué hay adentro |
|---|---|
| [`CLAUDE.md`](CLAUDE.md) | reglas del proyecto, comandos y trampas conocidas |
| [`docs/PLAN.md`](docs/PLAN.md) | plan por fases, de cero a live, con criterios de aceptación |
| [`docs/plan/`](docs/plan/) | plan detallado de cada fase, escrito justo antes de empezarla |
| [`docs/OBS.md`](docs/OBS.md) | cómo transmitirlo: configuración de OBS y checklist pre-live |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | diagrama, state schema, bucle del servidor, seguridad |
| [`docs/TIKTOK.md`](docs/TIKTOK.md) | API de `tiktok-live-connector`, gifts, sign server, login |
| [`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md) | loop, stats, trabajos, economía, gifts, moderación |
| [`docs/ASSETS.md`](docs/ASSETS.md) | de dónde sacar el arte 2D y qué licencias sirven |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | por qué cada pieza es la que es (ADRs) |

## Stack

Node 24 · TypeScript · Colyseus 0.18 · Phaser 4 · Vite · SQLite · `tiktok-live-connector` 2.4 · Tiled

## Arranque rápido (cuando exista la Fase 0)

```bash
cp .env.example .env     # poné tu usuario de TikTok
npm install
npm run dev              # server :2567 + client :5173
```

Con `TIKTOK_SOURCE=fake` en el `.env` se puede desarrollar sin estar en vivo.
