# Assets — arte 2D, licencias y pipeline

## Respuesta corta a "¿tengo que hacer los modelos 2D?"

**No al principio.** Dibujar sprites a mano te frena semanas y no es donde está el riesgo del
proyecto. Arrancá con packs gratis ya hechos, validá que la idea funciona en vivo, y recién
después (Fase 5+) reemplazá el arte por algo propio si querés identidad visual.

## Fuente recomendada: Kenney (CC0)

https://kenney.nl/assets — **CC0**: uso comercial, sin atribución obligatoria, sin condiciones.
Es la licencia más limpia que existe; por eso es la opción por defecto acá.

Packs concretos que sirven para este juego:
- **Tiny Town** (16 px) — casas, calles, veredas, árboles. Es la base de la ciudad.
- **Tiny Dungeon / Tiny Farm** — interiores y variedad.
- **Roguelike / RPG Pack** — cientos de personajes chiquitos en un solo spritesheet.
- **Input Prompts** — iconos de botones para el HUD mobile.
- **UI Pack** — botones, paneles, barras de stats.

## Alternativa: Universal LPC Spritesheet Generator

https://liberatedpixelcup.github.io/Universal-LPC-Spritesheet-Character-Generator/

Genera personajes por capas (cuerpo, pelo, ropa, accesorios) con animaciones de caminar en
4 direcciones. Ideal para la personalización de la Fase 4.

**Cuidado con la licencia:** el material LPC es mayormente **CC-BY-SA 3.0** (y partes GPL).
Share-alike significa obligaciones sobre las obras derivadas, y cada pieza puede tener su
propio autor a acreditar. Si lo usás:
- exportá el detalle de créditos que da el generador y guardalo en `assets/CREDITS.md`,
- mostrá los créditos en la web,
- no lo mezcles con arte propio que quieras mantener cerrado.

**Recomendación:** empezá 100 % Kenney (CC0). Meté LPC solo si necesitás la capa de
personalización y estás dispuesto a cumplir el share-alike.

## Otras fuentes

- **OpenGameArt.org** — enorme, pero la licencia varía **por archivo**. Verificar siempre.
- **itch.io** (Cainos, Pixel Frog, etc.) — muy buena calidad; leer los términos de cada pack.
- **Piskel** (piskelapp.com) / **Aseprite** (pago) — para retocar o dibujar lo propio.

## Regla de oro

Ningún asset entra al repo sin una línea en `assets/CREDITS.md` con:
`nombre del pack · autor · licencia · URL de origen`.
Un asset sin licencia comprobable **no se usa**, por más que se vea bien.

## Mapas: Tiled

https://www.mapeditor.org — gratis, exporta `.tmj` (JSON) que Phaser 4 carga nativamente.

Convención de capas, respetar exactamente estos nombres (el loader depende de ellos):

| Capa | Tipo | Para qué |
|---|---|---|
| `ground` | tile | piso, calles |
| `decor` | tile | árboles, carteles, detalles |
| `overhead` | tile | copas de árboles y techos que se dibujan **encima** del jugador |
| `collision` | objetos | rectángulos sólidos; los lee el **servidor** |
| `triggers` | objetos | puertas y zonas; propiedad `kind` = `door\|job\|shop\|spawn` |

Los objetos de `triggers` llevan propiedades custom: `kind`, `target` (zona destino o id de
trabajo/tienda). El servidor parsea el `.tmj` al arrancar: el mapa es **dato**, no código.

## Pipeline

```
Tiled (.tmj) ──┐
               ├──> assets/  ──> el cliente carga los PNG
Kenney (.png) ─┘                 el servidor parsea el .tmj (colisión + triggers)
```

Sin build step de assets al inicio. Si más adelante hace falta, TexturePacker o el atlas
empaquetador de Vite.

## Estructura de carpetas

```
assets/
  tilesets/     kenney-tiny-town.png, ...
  characters/   body/, outfit/, hair/   (cada uno spritesheet 4 dir × 4 frames)
  ui/           botones, barras, iconos
  maps/         city.tmj, house.tmj, shop.tmj
  CREDITS.md    ← obligatorio, se actualiza con cada asset que entra
```
