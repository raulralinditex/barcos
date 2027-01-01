# Versiones

Cada cambio lleva su propia versión. Es la regla del jugador (verbatim): "cambia la version cada vez
que hagamos un cambio".

## Cómo se sube

| cambio | parte | ejemplo |
|---|---|---|
| un arreglo que no cambia comportamiento ni formato de save | patch | 0.11.1 → 0.11.2 |
| comportamiento nuevo, sin romper saves | minor | 0.11.1 → 0.12.0 |
| un save viejo deja de abrir, o cambia un contrato que otros consumen | major | 0.12.0 → 1.0.0 |

Los tres pasos, siempre en este orden y en el MISMO commit que el cambio:

1. `package.json` → `version`.
2. `node scripts/stamp-version.mjs` (genera `src/build-info.js`; nunca se edita a mano).
3. El commit del cambio incluye los dos archivos.

### El commit que se nombra

El estampado escribe el commit que **está en `HEAD` cuando corre**, y ese es el commit padre: el
cambio todavía no existe. No es un defecto, es lo correcto: lo que el header tiene que decir es
**qué código está corriendo**, y el código del árbol es el del commit padre más los cambios de este
commit. Nombrar al padre dice exactamente eso.

`scripts/stamp-version.mjs` excluye `src/build-info.js` al decidir si el árbol está sucio, porque
el archivo que él mismo acaba de escribir no es un cambio sin commitear. Sin esa exclusión, cada
build leía `local` y el flag dejaba de significar nada.

Lo que `dirty` sí marca: cualquier **otro** archivo sin commitear. Un build con `local` en el
header es un árbol con trabajo suelto, y eso es información que el jugador necesita.

## Por qué

El header muestra `versión · commit`. El commit solo no alcanza: dos builds con el mismo commit y
distinto árbol se ven iguales, y el número es lo que el jugador puede decir en voz alta cuando algo
anda mal. Una versión que no se puede volver a encontrar es peor que no tener versión.
