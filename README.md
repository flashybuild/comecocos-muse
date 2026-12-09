# Comecocos Muse

Juego comecocos (Pac-Man) hecho con **Angular 22**, creado por Muse para Jorge.

Laberinto de 19 × 22 casillas, los cuatro fantasmas con su IA clásica del arcade
(Blinky persigue, Pinky embosca, Inky flanquea y Clyde se retira de cerca),
modos de dispersión/persecución con el horario original, modo asustado con racha
200/400/800/1600, fruta bonus, vida extra a los 10.000 puntos y niveles que
aceleran el juego.

## Capturas

![Pantalla inicial del juego](docs/screenshots/inicio.png)

![Partida en curso](docs/screenshots/partida.png)

![Fantasmas asustados tras comer un punto de energía](docs/screenshots/asustados.png)

![Vista móvil con controles táctiles](docs/screenshots/movil.png)

## Arrancar

```bash
pnpm install
pnpm start        # http://localhost:4200
```

## Controles

| Acción | Teclado | Móvil |
| --- | --- | --- |
| Moverse | Flechas o WASD | Deslizar sobre el tablero o botones |
| Empezar / reanudar | Enter o Espacio | Toque en el tablero o botón Jugar |
| Pausa | P o Esc | Botón Pausa |
| Sonido | M | Botón Sonido |

## Scripts

| Script | Qué hace |
| --- | --- |
| `pnpm start` | Servidor de desarrollo |
| `pnpm build` | Build de producción en `dist/` |
| `pnpm test` | Tests unitarios (Vitest, modo watch) |
| `pnpm test:ci` | Tests una sola vez |
| `pnpm lint` | ESLint con las reglas de angular-eslint |
| `pnpm format` | Prettier sobre `src/` |

## Arquitectura

La idea central: **el motor del juego es TypeScript puro, sin Angular**, y la
interfaz solo lo presenta. Así la lógica se prueba con tests rápidos y
deterministas, sin montar componentes.

```
src/app/
├── app.ts                     Raíz: solo monta la página del juego
└── game/
    ├── models/game.models.ts  Tipos del dominio (direcciones, fantasmas, estado)
    ├── engine/
    │   ├── maze.ts            Laberinto como texto, casillas, salidas y objetivos
    │   ├── engine.ts          Motor: movimiento, IA, puntuación, niveles
    │   └── engine.spec.ts     21 tests del motor (Vitest)
    ├── services/
    │   ├── game-store.ts      Puente motor ↔ signals (HUD y récord)
    │   └── sound.ts           Efectos con WebAudio, sin ficheros de audio
    ├── rendering/renderer.ts  Dibujo del tablero en canvas 2D
    ├── components/
    │   ├── game-canvas.ts     Canvas, bucle rAF, teclado y gestos
    │   ├── hud.ts             Marcador (inputs con signals)
    │   └── touch-controls.ts  Cruceta táctil (outputs con signals)
    └── game-page.ts           Página: compone todo y muestra los overlays
```

### Decisiones y buenas prácticas aplicadas

- **Angular 22 idiomático**: componentes standalone (sin `standalone: true`,
  que ya es el defecto), detección de cambios zoneless con OnPush por defecto,
  `inject()` en vez de inyección por constructor y servicios con `@Service()`.
- **Signals con criterio**: el estado de alta frecuencia (posiciones a 60 fps)
  vive fuera del grafo reactivo; solo se publica un resumen `hud` cuando cambia
  algún valor. La interfaz no se repinta en cada fotograma.
- **Motor puro y testeable**: `step(state, dt, rng)` no toca el DOM ni Angular;
  el generador aleatorio se inyecta para que los tests sean deterministas.
  Hay un test que recorre el laberinto y verifica que los 179 puntos son
  alcanzables.
- **IA fiel al arcade**: objetivos por personalidad (incluido el clásico
  desbordamiento de Pinky/Inky al mirar hacia arriba), desempate de direcciones
  arriba-izquierda-abajo-derecha, inversión al cambiar de modo, ojos que vuelven
  a casa y velocidad reducida en el túnel.
- **Movimiento por centros de casilla**: las entidades giran solo en centros de
  casilla, como en el original; la inversión de dirección del comecocos es
  inmediata.
- **Canvas eficiente**: `requestAnimationFrame` con `dt` acotado, escalado por
  `devicePixelRatio` (máximo 2) y `ResizeObserver`; limpieza con `DestroyRef`.
- **Accesibilidad**: botones con etiquetas, foco visible, `aria-live` con el
  estado de la partida, canvas con descripción y controles táctiles con
  `touch-action: none`.
- **Sin dependencias de juego**: solo Angular. El sonido se sintetiza con
  WebAudio y el récord se guarda en `localStorage`.
- **Calidad**: TypeScript estricto, ESLint (angular-eslint), Prettier, budgets
  de bundle del CLI y tests con Vitest.

## Ideas para seguir

- Segundo laberinto y selector de nivel inicial.
- Tabla de récords con nombre (guardada en `localStorage`).
- Modo «sin fantasmas» para practicar rutas, o fantasmas con la velocidad del
  nivel 256 (el famoso nivel imposible).
- Publicar el build en GitHub Pages desde el repo.
