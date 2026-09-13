# Game Design — mi ciudad 2D en vivo

## Pitch en una línea
Es **mi ciudad**: yo estoy adentro caminando, y el que comenta en el live aparece al lado mío,
me habla, me sigue, hace la fila para que le conteste. Después, si quiere, se queda a vivir.

## Principios de diseño (todo se decide contra esto)

1. **0 fricción de entrada.** Comentar ya te mete en el mundo. El login web es opcional y llega
   mucho después (ADR-013).
2. **El host es el centro.** La cámara me sigue. Lo escaso y valioso es **estar cerca mío**, no
   la plata virtual (ADR-014).
3. **Legible a 3 metros.** Se ve en un celular ajeno, dentro de un stream comprimido. Sprites
   grandes, colores saturados, nombres siempre visibles.
4. **Todo evento del live tiene consecuencia visible.** Like, follow, gift: si no se ve en
   pantalla, no existe.
5. **Sesiones de 2 minutos.** La gente entra y sale del live. Ninguna mecánica puede exigir
   30 minutos seguidos.
6. **El progreso persiste.** Volver mañana y encontrar tu casa es lo que trae a la gente de vuelta.

## Los dos loops

**Loop del live (el principal, Fases 3–4):**
```
comentás → aparecés cerca mío → usás un comando (!seguirme, !bailar, !fila)
   → te contesto al aire / te pasa algo en pantalla → querés que te vuelva a ver
                        ▲                                          │
                        └──────────────────────────────────────────┘
```

**Loop de vida (el de retención, Fase 7):**
```
laburo (20–40 s) → plata → comida / ropa / casa / auto → respeto → desbloqueás cosas
```

El primero es el que hace el show. El segundo es el que hace que vuelvan entre lives.
Construir el segundo antes que el primero sería el error más caro del proyecto.

---

## La capa de interacción con el host (el corazón del proyecto)

Todo esto funciona **sin login**, solo con el chat de TikTok.

### Comandos
| Comando | Qué hace |
|---|---|
| `!ir <lugar>` | camina hasta un punto nombrado (plaza, fuente, escenario, banco) |
| `!seguirme` / `!parar` | te sigue a mí, con separación para que no se amontonen |
| `!bailar` `!saltar` `!saludar` | emotes |
| `!color <n>` / `!ropa <n>` | cambio rápido de skin, para distinguirse entre ellos |
| `!fila` | se pone en la fila para hablar |

El parser tiene que ser **tolerante**: acentos, mayúsculas, `/` además de `!`, y los errores de
tipeo más comunes. Si alguien escribe `/Bailar` y no pasa nada, lo perdiste.

### Burbujas por proximidad
El comentario sale como burbuja sobre el avatar, y **cuanto más cerca de mí, más grande y más
dura**. Los que están lejos salen chiquitos. Con una sola regla convertís "acercarse a vos" en
el objetivo natural de todo el mundo, sin explicar nada.

### La fila para hablar
Marcas en el piso formando una fila real hacia donde estoy parado. El primero tiene su comentario
**en grande y fijo en pantalla**, con su @ y su foto, y yo le contesto en voz alta. `!siguiente`
(solo host) avanza la fila.

Esto resuelve el problema número uno de todo live: el chat que pasa volando y nadie siente que
lo leíste.

### Votación caminando
`!votar SI=plaza NO=parque` pinta dos zonas del mapa; la gente camina a la que elige y el contador
sube en vivo. A los 30 s se cierra y se muestra el resultado en grande.

Es visual, se resuelve en segundos, y no le pide absolutamente nada al espectador.

## Stats

| Stat | Rango | Qué hace |
|---|---|---|
| `dinero` | 0..∞ | compra todo |
| `energia` | 0..100 | baja al trabajar; en 0 caminás lento y no podés laburar. Se repone durmiendo en tu casa |
| `hambre` | 0..100 | baja con el tiempo; en 0 drena energía. Se repone comiendo |
| `respeto` | 0..∞ | sube con laburos, gifts y sobrevivir a la policía. Desbloquea zonas y autos |
| `wanted` | 0..5 | sube robando; atrae policías |

## Trabajos (MVP: 3)

| Trabajo | Mecánica | Duración | Pago | Energía |
|---|---|---|---|---|
| Repartidor | llegar al punto marcado antes que el timer | 30 s | $150–300 | −10 |
| Obra | barra de timing, 5 aciertos | 25 s | $200 | −15 |
| Taxista | levantar NPC y llevarlo (requiere auto) | 45 s | $400 | −12 |

Cooldown de 60 s por trabajo. Tope de ganancia por hora para que no se rompa la economía.

## Economía (valores iniciales, a balancear)

```
comida          $50      +30 hambre
remera          $300     cosmético
pelo/gorra      $500     cosmético
pieza alquilada $2.000   spawn propio + dormir
auto usado      $8.000
casa            $25.000  spawn + guardar auto + descanso completo
```

Meta: **casa en 30–40 min de juego real.** Suficiente para que se sienta ganable en una sesión
larga, suficientemente lejos para que valga volver.

## Integración con el live

Principio: **los gifts compran acceso a mí, no plata** (ADR-014). En un live centrado en el host,
lo escaso es mi atención. Además la economía llega recién en la Fase 7: al principio la plata no
compraría nada.

| Evento TikTok | Efecto en el juego |
|---|---|
| Comentario | spawnea/despierta tu avatar + burbuja (más grande si estás cerca mío) |
| Comando (`!bailar`, `!fila`, …) | acción del avatar |
| Like | +1 al contador comunitario; cada 10.000 → evento global (fuegos artificiales) |
| Follow | desbloquea un color/skin exclusiva + confeti |
| Share | efecto visual, una vez por live |
| Gift barato (rosa) | corazones y tu nombre en pantalla |
| Gift medio | **teletransporte al lado mío** por 60 s |
| Gift caro | **guardaespaldas**: tu avatar me sigue con un aura, 5 minutos |
| Gift top | tu nombre en el cartel grande de la plaza, hasta que alguien lo supere |

Todo esto vive en `config/gifts.json` para poder rebalancear **sin redeploy**, incluso en vivo.

## Zonas del mapa

**MVP (Fases 2–4): solo la plaza, 40×40 tiles.** Como la cámara me sigue, el mundo únicamente
tiene que estar bueno donde yo estoy parado. Hacer la ciudad entera antes de salir en vivo es
trabajo tirado.

```
        ┌──────── PLAZA (40×40) ────────┐
        │  fuente    escenario          │
        │  banco(s)  zona A   zona B    │  ← zona A/B = votación caminando
        │  fila para hablar ──> [HOST]  │
        └───────────────────────────────┘
```

**Fase 6, la ciudad:** se expande a ~100×100 tiles con kiosco, banco, obra, gimnasio, comisaría,
barrio de casas y concesionaria, más **3 lugares reconocibles de mi ciudad real** (ADR-012).
Interiores como mapas chicos aparte: casa · kiosco · banco · gimnasio · comisaría.

**Lugares con nombre:** desde la Fase 3 el mapa necesita puntos nombrados, porque `!ir <lugar>`
depende de ellos. Se definen como objetos de la capa `triggers` con `kind = "place"`.

## Estética

Pixel art top-down, tiles de 16 px renderizados a ×3 (48 px en pantalla), paleta saturada,
sin filtro de suavizado (`pixelArt: true` en Phaser). Referencia: Kenney Tiny Town.

Personaje: 4 direcciones, 4 frames de caminata. Capas: cuerpo + ropa + pelo, para que la
personalización sea combinatoria y no requiera dibujar cada combinación.

## Moderación (no es opcional)

Todo lo que se muestra en pantalla lo escribió un tercero, y vos sos el responsable de lo que
sale en tu live.

- Filtro de palabras en las burbujas y en los nombres mostrados.
- Lista de baneados por `userId`, no por @handle (el handle se cambia).
- Comentarios truncados a ~60 caracteres.
- **Panel de host** (página aparte, en el celular o segundo monitor), porque con las manos en el
  teclado del juego y hablando al aire no podés hacer nada más: mutear a alguien, banear, limpiar
  burbujas, avanzar la fila, teletransportar, disparar eventos, y **apagar todo el chat en pantalla
  de un solo toque**.
