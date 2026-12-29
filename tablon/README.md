# Tablón familiar

Producción: <https://alvarogt.com/tablon/> y la pestaña Tablón de `/casa/`.
El cliente de producción está conectado a `tablongo`: no es la demo local.
La revisión del 29 de diciembre de 2026 fue de solo lectura. Confirma la
configuración y el código instalado, no un recorrido real con cuentas de casa.

## Qué se comprobó en producción

| Pieza | Evidencia y alcance |
| --- | --- |
| Página pública | GitHub Pages publica `main`. El HTML de `/tablon/`, el de `/casa/` y `/tablon/firebase.public.json` coinciden byte a byte con `ae49066`. El HTML arranca Firebase Auth, Firestore y Functions (`europe-west1`) y pide el módulo del tablero a `board` con un token Firebase. `/tablon/_private/board.js` devuelve 404. |
| Módulo protegido | `board` respondió 401 sin sesión y 204 a la preconsulta CORS del origen canónico. Cloud Run enviaba el 100 % del tráfico a `board-00005-puc`. El `src/board.js` del ZIP de origen de esa revisión coincide byte a byte con `tablon/_private/board.js`. No se hizo un GET autenticado del módulo desde una cuenta familiar. |
| Functions | Metadatos de `tablongo`: Functions v2 activas en `europe-west1` (`nodejs22`). Los ZIP de origen por generación de `board`, `childDone`, `adultDone`, `validateTask`, `rejectTask`, `undoDone`, `requestRedemption`, `validateRedemption`, `rejectRedemption`, `manageCatalog` y `createDailyInstances` son idénticos entre sí (SHA-256 `39c55c8e5cb06bb6557a24316f7febfcebc5a2822b80bc1194aae9de97b5b6f8`). Esto identifica el paquete de origen, no demuestra que sus operaciones funcionen de extremo a extremo. `manageViajesCasa` también figura activa, fuera del flujo de Tablón. |
| Auth | Google y correo/contraseña habilitados. `alvarogt.com` figura como dominio autorizado; `www.alvarogt.com` no, aunque aparezca en el cliente. El acceso infantil independiente usa correo/contraseña. Firebase Auth registra una cuenta habilitada con proveedor de contraseña y el claim `childRole: supervised`; no se inició sesión ni se comprobó el claim en un token del navegador. |
| Firestore | Base `(default)` nativa en `europe-west1`. La revisión de reglas publicada el 21 de diciembre de 2026 exige el claim infantil para su acceso y no permite al navegador escribir instancias, premios de puntos ni saldos. Se revisaron las reglas publicadas, no se leyeron documentos ni se probaron permisos con sesiones familiares. `firebase.rules.example` es una plantilla, no la prueba de lo publicado. |

## Fuente, paquete y autorización

- `index.html` pide `board` tras establecer la sesión e importa el JS de la
  respuesta en memoria. `frontend-alternative/app.js` no está en ese recorrido.
  El estado de demo en `localStorage` del módulo se reserva a orígenes no
  productivos; en producción no sustituye a Firestore.
- `firebase.json` copia `_private/board.js` a `functions/src/board.js` al preparar
  Functions. El `main` efectivo del paquete es `functions/src/index.mjs`: usa
  Admin SDK directamente. `functions/src/firebase-admin.adapter.mjs` está
  versionado e incluido sin cambios en el ZIP, pero no se importa en la ruta
  activa. Ni su presencia ni el repo por sí solos prueban qué está desplegado.
- Los ZIP no son una copia exacta del repo: `src/index.mjs`, `src/board-gate.mjs`
  y `src/backend.contract.mjs` difieren en sus listas de autorización adulta.
  Las listas del paquete son más amplias que sus equivalentes en Git; las
  reglas activas de Firestore son otra barrera y no se debe inferir el mismo
  permiso en las tres capas. No se listan identidades ni se cambia ningún permiso.
- El servidor autoriza el GET de `board` y las callables; la UI no concede el
  rol infantil. Dentro de Casa, la vista puede usar el token y Firestore de la
  sesión adulta del padre si el iframe aún no tiene usuario propio. Las
  callables, incluida la gestión, sí requieren un usuario Firebase Auth en
  el iframe. Poder ver el tablero no demuestra que se pueda validar o canjear.

## Cómo se sincroniza

El módulo empaquetado lee `tasks`, `taskInstances`, `balances`, `rewards` y
`redemptions` con `onSnapshot`, y `history` solo en la vista adulta. Al salir
retira las suscripciones. Las acciones de tareas, canjes y catálogo van por
callables; no se sincronizan subiendo `localStorage`. El paquete usa
transacciones de Firestore para tareas y canjes. Marcar una tarea deja la
validación pendiente, incluso al marcar como adulto; la validación adulta
concede puntos. Pedir un canje no descuenta saldo hasta validarlo. Las lecturas
se actualizan mediante los listeners, no por una segunda escritura del cliente.

Queda por comprobar con una sesión autorizada de cada rol que carga el módulo,
que Firestore entrega los snapshots previstos y que se mantiene la distinción
entre ver y actuar desde Casa. No se invocaron callables, no se ejecutó el job
periódico y no se verificaron efectos, reintentos ni propagación entre clientes
en vivo. Las pruebas que escriben quedan fuera de esta revisión.

## Pruebas locales

Desde la raíz, sin credenciales de producción:

```sh
node --test tablon/*.test.mjs tablon/test/*.test.mjs tablon/functions/test/*.test.mjs
npm run check --prefix tablon/functions
git diff --check
```
