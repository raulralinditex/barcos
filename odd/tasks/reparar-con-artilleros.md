Feature: al reparar un barco, completar los artilleros que sus cañones necesitan y cobrarlos.
Decisions (user, 3 answers): mínimo = ceil(gunnersRequired de sus baterías); faltantes pagados al precio de contratación (artillero 45); aplica a todas las reparaciones (muelle, lista de puerto, tecla R en el mar).

## Specs
S1. Al reparar un barco dañado, si tiene menos artilleros que los que requieren sus cañones (0,5 por cañón), se contratan los que faltan.
S2. Los artilleros que faltan se cobran al precio de contratación, además del coste de reparación.
S3. El presupuesto muestra el mismo importe que se cobra.
S4. Un barco sano no contrata a nadie.
S5. Si el oro no alcanza para contratar, la reparación parcial no contrata a nadie.

## Tasks
- T1 | S1-S5 | RED tests in test/repair-gunners.test.js | done | 5 tests, RED observed before the change
- T2 | S1-S5 | repair.js: gunnerShortfall, cost in repairCost, hire in full repair | done | npm test 1351/1351 | commit: pending

## Log
L1 (verbatim): "vamos a hacer que cuando reparas un barco chequees si tiene suficientes artilleros, si no tiene, se los pones cubriéndoselos"
L2 (decisions): Por cañones; precio de contratación; todas las reparaciones.
L3 (evidence): los smokes de reparación se ejecutan con Chrome (scripts/.run-smoke.mjs); la comparación con el base está en /tmp/base-results.txt.
