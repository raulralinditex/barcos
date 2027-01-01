# Entrega de la rama pesca: cadena de PRs

Decisión del usuario: cadena de PRs por lotes ("vamos con la 1"). Nada publicado: las ramas `entrega/NN` son locales y no se ha empujado ni abierto ningún PR.

## Límite honesto

La guía de 400 líneas por PR no se puede cumplir sin reescribir la historia: son 592 commits y 132 mil líneas (la mayoría en `sea.js` y `app.js`, que casi todo commit toca). Los cortes son por rangos de commits, en límites naturales (un `docs(odd)` que cierra una tarea), de 28 a 50 commits cada uno. Cada PR se revisa commit a commit: cada commit ya es una unidad con su prueba. Los PRs son apilados: el PR NN tiene como base `entrega/(NN-1)`.

## Cortes

| # | Rama | Base | Commits | Total | Código (src, test, scripts, index) | Fechas | Último commit |
|---|------|------|---------|-------|------|--------|---------------|
| 01 | `entrega/01` | `origin/main` | 33 | 49f, 11005 insertions(+), 1 deletion(-) | 38f, 10596 insertions(+) | 2026-11-11..2026-11-11 | `1e1b871` docs(odd): record the bars and repair evidence, and the flaky wind sm |
| 02 | `entrega/02` | `entrega/01` | 49 | 161f, 21180 insertions(+), 675 deletions(-) | 121f, 19640 insertions(+), 651 deletions(-) | 2026-11-11..2026-11-15 | `c28003e` docs(odd): pin S105 commits on the feature sheet |
| 03 | `entrega/03` | `entrega/02` | 50 | 108f, 12895 insertions(+), 362 deletions(-) | 104f, 12542 insertions(+), 353 deletions(-) | 2026-11-15..2026-11-18 | `314a092` docs(odd): close S144 with the measured climb |
| 04 | `entrega/04` | `entrega/03` | 49 | 72f, 8071 insertions(+), 303 deletions(-) | 55f, 7390 insertions(+), 261 deletions(-) | 2026-11-18..2026-11-20 | `dfc4e1d` docs(odd): record the S163/S164 review, the target divergence and a f |
| 05 | `entrega/05` | `entrega/04` | 50 | 160f, 13635 insertions(+), 2382 deletions(-) | 136f, 12438 insertions(+), 2379 deletions(-) | 2026-11-20..2026-11-28 | `917ef4e` feat(fleet,sea): the level survives a lost voyage, captains can be de |
| 06 | `entrega/06` | `entrega/05` | 49 | 78f, 5342 insertions(+), 400 deletions(-) | 53f, 4455 insertions(+), 400 deletions(-) | 2026-11-11..2026-11-30 | `f90baa8` docs(odd): approve the reference sheet and split SVG asset families |
| 07 | `entrega/07` | `entrega/06` | 50 | 117f, 11172 insertions(+), 563 deletions(-) | 79f, 7592 insertions(+), 525 deletions(-) | 2026-11-30..2026-12-07 | `ef1afe2` test(wreck): prove the capture position by behaviour, not by source t |
| 08 | `entrega/08` | `entrega/07` | 34 | 70f, 4645 insertions(+), 218 deletions(-) | 60f, 4018 insertions(+), 215 deletions(-) | 2026-12-07..2026-12-14 | `634fcc4` docs(odd): the solo mode runs the core locally and the server owns th |
| 09 | `entrega/09` | `entrega/08` | 38 | 59f, 21506 insertions(+), 702 deletions(-) | 48f, 6128 insertions(+), 690 deletions(-) | 2026-12-14..2026-12-16 | `fe86a1a` docs(odd): the shoal and its refuge are done; the fishing waits |
| 10 | `entrega/10` | `entrega/09` | 49 | 99f, 11564 insertions(+), 458 deletions(-) | 79f, 6167 insertions(+), 430 deletions(-) | 2026-12-17..2026-12-24 | `affd293` docs(odd): close S387-S396 and record the trade mission |
| 11 | `entrega/11` | `entrega/10` | 32 | 84f, 8013 insertions(+), 391 deletions(-) | 68f, 7183 insertions(+), 389 deletions(-) | 2026-12-25..2026-12-29 | `bbff6eb` docs(odd): 41 smokes were red before this branch, and eleven are meas |
| 12 | `entrega/12` | `entrega/11` | 35 | 49f, 5803 insertions(+), 173 deletions(-) | 42f, 5390 insertions(+), 172 deletions(-) | 2026-12-29..2026-12-30 | `d63450a` chore(release): stamp 0.27.2 clean |
| 13 | `entrega/13` | `entrega/12` | 47 | 85f, 2631 insertions(+), 991 deletions(-) | 80f, 2456 insertions(+), 989 deletions(-) | 2026-12-30..2026-12-31 | `650a2f2` docs(odd): mark T1, T2, T4 and T5 closed and name the specs still par |
| 14 | `entrega/14` | `entrega/13` | 28 | 81f, 3930 insertions(+), 1724 deletions(-) | 78f, 3881 insertions(+), 1723 deletions(-) | 2026-12-31..2026-12-31 | `05e65bb` refactor(modes): hand the level seeder to the mode so no mode imports |

## Cómo publicarlo (lo haces tú, o me lo pides por paso)

1. Empujar la rama del corte y abrir el PR con base en la del corte anterior (el 01 contra `main`).
2. Tras fusionar el NN, re-basar el NN+1 sobre `main` (los commits no cambian: es un fast-forward del rango).
3. Los sellos `chore(release)` (0.24.0 a 0.27.6, cortes 11 a 13) viajan con la historia: decidir antes de publicar si se conservan o se descartan.

## Pendientes conocidos al entregar

- `scripts/smoke-levels.mjs` falla igual antes y después de S30 (asume el modo "batalla por nivel"; el modo por defecto es conquista).
- Límites del registro `combat.player` con guardados editados a mano o duplicados: ver L6 en `revision-general-pendientes.md`.
