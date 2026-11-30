# Sistema visual existente — Barcos

Sincronización de lectura desde `src/ui/styles.css`; refleja lo implementado, no la dirección artística propuesta para el rediseño.

## Colores

| Token | Valor | Uso actual | Fuente |
|---|---|---|---|
| `--ink` | `#10161f` | texto principal | `src/ui/styles.css:2` |
| `--ink-soft` | `#33404f` | texto secundario | `src/ui/styles.css:3` |
| `--paper` | `#f4efe4` | fondo principal | `src/ui/styles.css:4` |
| `--paper-2` | `#e9e1d1` | superficie secundaria | `src/ui/styles.css:5` |
| `--line` | `#c9bda4` | bordes | `src/ui/styles.css:6` |
| `--navy` | `#17365d` | énfasis y navegación | `src/ui/styles.css:7` |
| `--navy-2` | `#22497c` | variante de azul | `src/ui/styles.css:8` |
| `--gold` | `#b8860b` | economía y acento | `src/ui/styles.css:9` |
| `--gold-bright` | `#e0a815` | acento de alta atención | `src/ui/styles.css:10` |
| `--red` | `#a13c2c` | peligro y daño | `src/ui/styles.css:11` |
| `--green` | `#2f6b47` | éxito y estado positivo | `src/ui/styles.css:12` |
| `--amber` | `#a97a12` | advertencia | `src/ui/styles.css:13` |

## Tipografía

| Token/estilo | Valor | Fuente |
|---|---|---|
| Texto del cuerpo | `14px/1.5 "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif` | `src/ui/styles.css:37` |
| Títulos `h1`–`h3` | peso `600`, tracking `0.01em`; heredan la familia del cuerpo | `src/ui/styles.css:31-35` |

No se declara una fuente de red ni una fuente de iconos en este baseline.

## Espaciado, radio y elevación

| Token | Valor | Uso | Fuente |
|---|---|---|---|
| `--radius` | `10px` | radios comunes | `src/ui/styles.css:15` |
| `--shadow` | `0 1px 2px rgba(16, 22, 31, 0.08), 0 8px 24px rgba(16, 22, 31, 0.06)` | elevación suave de superficies | `src/ui/styles.css:14` |

No existen tokens nombrados de espaciado. La cabecera usa `12px 20px` de padding (`src/ui/styles.css:55`) y el tablero de salas usa `14px` de gap (`src/ui/styles.css:898`); son medidas locales, no escala global.

## Componentes observados

- Cuerpo tipo papel marfil, tinta azul-negra, texto serif.
- Navegación superior horizontal con línea inferior y subrayado de pestaña activa.
- Paneles claros con borde cálido, radio de `10px` y sombra discreta.
- Barra fija de acciones al pie de las salas de astillero.
- Mar: lienzo Canvas a pantalla completa con HUD de paneles oscuros azul marino; el océano de base es un azul plano.
- Estados del juego conservan rojo, verde, ámbar y oro y tienen que seguir distinguiéndose además del color.

Este documento no propone cambios de mecánica ni sustituye los estilos del juego; sirve como registro fiel del punto de partida.