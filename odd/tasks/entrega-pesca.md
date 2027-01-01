# Entrega de la rama pesca: cadena de PRs

Decisión del usuario: cadena de PRs por lotes ("vamos con la 1"). Nada publicado: las ramas `entrega/NN` son locales; no se ha empujado ni abierto ningún PR.

**Estado 2027-01-01**: la cadena está al día con `pesca` (`entrega/08` = `06eb366`, los cuatro commits de S30 incluidos). Cada corte se verificó en un worktree aislado y **los ocho pasan la suite con cero fallos**: 1884, 1977, 2070, 2079, 2089, 2135, 2437 y 2459. Falta sólo publicar.

**Cadena reapuntada 2027-01-01**: `entrega/08` estaba en `4d371e1` y `pesca` ya iba por `06eb366`; se movió el corte 08 para que lleve los cuatro commits de S30. Cada rama se midió en su propio worktree y las ocho pasan la suite con cero fallos.

## La base correcta es `develop`, no `main`

Medido con `git rev-list --count origin/<rama>..pesca`: contra `origin/main` salen 593 commits, pero `main` solo tiene un commit inicial (un README) y `pesca` se une a él con una fusión de importación del 2026-11-30 ("import barcos project history into develop"): los PRs contra `main` no tendrían historia común con la mayoría de los cortes. El proyecto real se integra en `develop`: `pesca` está **150 commits** por delante de `origin/develop` y **0 por detrás** (fast-forward), sin fusiones intermedias. El plan anterior (14 cortes sobre `main`) quedó descartado.

## Cortes (PRs apilados, base = el corte anterior; el 01 contra `develop`)

| # | Rama | Base | Commits | Cambio | Fechas | Último commit |
|---|------|------|---------|--------|--------|---------------|
| 01 | `entrega/01` | `develop` | 14 | 32f, 3411+, 57- | 2026-12-24..2026-12-25 | 9337310 docs(odd): close S405, the trade order that sailed to open water |
| 02 | `entrega/02` | `entrega/01` | 25 | 73f, 6161+, 337- | 2026-12-26..2026-12-29 | bbff6eb docs(odd): 41 smokes were red before this branch, and eleven are me |
| 03 | `entrega/03` | `entrega/02` | 23 | 44f, 5520+, 163- | 2026-12-29..2026-12-29 | f4dbcbb chore(release): 0.27.0 |
| 04 | `entrega/04` | `entrega/03` | 23 | 19f, 469+, 26- | 2026-12-29..2026-12-30 | 87af8f9 chore(release): 0.27.6 |
| 05 | `entrega/05` | `entrega/04` | 13 | 13f, 711+, 10- | 2026-12-30..2026-12-30 | 54b493d chore(release): 0.29.1 |
| 06 | `entrega/06` | `entrega/05` | 23 | 71f, 1755+, 986- | 2026-12-30..2026-12-31 | 650a2f2 docs(odd): mark T1, T2, T4 and T5 closed and name the specs still p |
| 07 | `entrega/07` | `entrega/06` | 25 | 70f, 3835+, 1703- | 2026-12-31..2026-12-31 | 84e1c63 refactor(settings): remove the two inert despawn radii |
| 08 | `entrega/08` | `entrega/07` | 4 | 16f, 135+, 24- | 2026-12-31..2027-01-01 | 76ec545 docs(odd): plan the delivery of the pesca branch as a chain of 14 s |

Cada corte cierra en un `docs(odd)`, un sello de release o el fin de una tarea, y cada commit lleva su prueba: la revisión es commit a commit. Ningún corte pasa de ~6.200 líneas (la mayoría va en tests y en `sea.js`/`app.js`); la guía de 400 líneas no se puede cumplir sin reescribir historia, y aquí no se reescribe.

## PUBLICADO 2027-01-01: ocho PRs abiertos

Las ocho ramas están empujadas y los ocho PRs abiertos en https://github.com/raulralinditex/barcos/pulls

| # | Rama | Base | PR |
|---|------|------|----|
| 01 | `entrega/01` | `develop` | #1 |
| 02 | `entrega/02` | `entrega/01` | #2 |
| 03 | `entrega/03` | `entrega/02` | #3 |
| 04 | `entrega/04` | `entrega/03` | #4 |
| 05 | `entrega/05` | `entrega/04` | #5 |
| 06 | `entrega/06` | `entrega/05` | #6 |
| 07 | `entrega/07` | `entrega/06` | #7 |
| 08 | `entrega/08` | `entrega/07` | #8 |

Medido antes de empujar: 160 commits en `pesca` = la suma exacta de los ocho cortes (14+25+23+23+13+23+25+14). Cada corte pasa la suite en su propio worktree. Nada se fusionó: los PRs esperan revisión.

## Cómo se sigue publicando

1. Empujar `entrega/01` y abrir el PR contra `develop`; después cada `entrega/NN` contra `entrega/(NN-1)`.
2. Al fusionar el NN, el NN+1 se re-basa sobre `develop` sin cambiar commits (es un fast-forward del rango).
3. Los sellos `chore(release)` (40 commits) viajan con la historia: decidir antes de publicar si se conservan.

## Pendientes conocidos al entregar

- `scripts/smoke-levels.mjs` falla igual antes y después de S30 (asume el modo "batalla por nivel"; el modo por defecto es conquista).
- Límites del registro `combat.player` con guardados editados a mano o duplicados: ver L6 en `revision-general-pendientes.md`.
