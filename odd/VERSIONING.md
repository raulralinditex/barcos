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

## Por qué

El header muestra `versión · commit`. El commit solo no alcanza: dos builds con el mismo commit y
distinto árbol se ven iguales, y el número es lo que el jugador puede decir en voz alta cuando algo
anda mal. Una versión que no se puede volver a encontrar es peor que no tener versión.
