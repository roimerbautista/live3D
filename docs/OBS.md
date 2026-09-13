# Transmitir el mundo en OBS

## La decisión: Window Capture, no Browser Source

La vista del host **es la escena principal del juego**, no un overlay transparente. Por eso se
captura la ventana del navegador directamente (ADR-005 / ADR-011).

Ventajas frente al Browser Source:
- El navegador usa aceleración por GPU real; el Browser Source de OBS es un Chromium aparte,
  más lento y con más consumo.
- Se ve exactamente lo mismo que vos estás viendo, sin sorpresas al aire.
- Si el juego se traba, lo ves en tu pantalla, no te enterás por los comentarios.

---

## Configuración paso a paso

### 1. Abrir la vista del host
```
http://localhost:5173/?host=TU_HOST_TOKEN
```
El token sale de `HOST_TOKEN` en el `.env`. Sin él entrás como espectador y la cámara no te sigue.

**Ponelo en pantalla completa (F11).** Así no se ve la barra de direcciones ni las pestañas —
y sobre todo, **tu token no queda expuesto en cámara**.

### 2. Fuente en OBS
`Fuentes` → `+` → **Captura de ventana** (Window Capture)

| Opción | Valor |
|---|---|
| Ventana | tu navegador (la del juego) |
| Método de captura | **Windows 10 (1903 y posterior)** — es el que anda con aceleración por GPU |
| Capturar cursor | **desactivado** (se ve el mouse quieto en el medio, queda feo) |
| Modo de ventana coincidente | **Coincidir con el título, de lo contrario encontrar ventana del mismo tipo** |

### 3. Recortar los bordes
Si igual quedan bordes del navegador: `Alt + arrastrar` los bordes de la fuente en la
previsualización de OBS los recorta.

### 4. Resolución
TikTok LIVE es **vertical: 1080×1920**.

`Configuración` → `Vídeo`:
- Resolución base: `1080x1920`
- Resolución de salida: `1080x1920`
- FPS: `30` alcanza y sobra para un juego 2D

> **Importante:** el juego ajusta el zoom para llenar la ventana, así que en formato vertical
> vas a ver menos ancho de la plaza pero más alto. Probalo antes de salir en vivo: acomodá la
> ventana del navegador a una forma parecida a la vertical para ver cómo queda encuadrado.

### 5. Audio
No hace falta capturar el audio del navegador: el juego no tiene sonido todavía. Solo tu
micrófono.

---

## Distribución recomendada de pantallas

Si tenés un solo monitor, el problema es que necesitás ver el juego **y** los comentarios.

| Pantalla | Qué va |
|---|---|
| Monitor principal, pantalla completa | La vista del host (lo que se transmite) |
| Celular al lado | El chat de TikTok en vivo, para leer los comentarios |
| Segundo monitor (si tenés) | OBS + el panel de host (Fase 4) |

Con un solo monitor, el celular al costado para leer el chat es lo que mejor funciona.

---

## Antes de cada live: checklist

- [ ] `npm run dev` corriendo, sin errores en la terminal
- [ ] `.env` con `TIKTOK_SOURCE=live` y tu `TIKTOK_USERNAME`
- [ ] El log dice `[tiktok:live] ✅ conectado — room …`
- [ ] Navegador en pantalla completa con `?host=…`, token **fuera de cámara**
- [ ] OBS con la ventana correcta seleccionada
- [ ] Comentá vos mismo desde otro celular para confirmar que aparece tu avatar

---

## Problemas comunes

**La ventana se ve negra en OBS**
El método de captura está mal. Probá `Windows 10 (1903 y posterior)`. Si sigue negro, es el
navegador usando un backend de GPU que OBS no puede leer: probá otro navegador, o desactivá la
aceleración por hardware del navegador.

**No aparece nadie en la plaza**
Mirá el log del servidor. Si dice `[tiktok:fake]`, el `.env` está en modo simulador.
Si dice `🔁 reintento`, no se pudo conectar (¿está el live activo?).

**Todo va a los saltos**
El navegador en segundo plano baja los FPS. Mantené la ventana del juego al frente:
si necesitás mirar otra cosa, usá el celular.

**Se me ve el token en pantalla**
Pasa si no estás en pantalla completa. F11 y listo. Si ya salió al aire, cambiá el `HOST_TOKEN`
del `.env` y reiniciá.
