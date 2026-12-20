# alvarogt.com

Web de casa (familia). La sirve **GitHub Pages**: [https://alvarogt.com](https://alvarogt.com).

Pie: «Creado por Álvaro GT y sus minions». En la portada, `nav.home-links` tiene Casa y el perfil de GitHub (`rel="me noopener"`).

## Rutas

| Ruta | Qué es |
| --- | --- |
| `/casa/` | App de casa (barra: Go, Tablón, Viajes, Plantas) |
| `/go/` | Agenda y [Recetario](go/RECETARIO.md) con búsqueda y planificación por fecha y turno |
| `/tablon/` | Tablón de tareas (tras login) |
| `/viajes/` | Viajes |
| `/plantas/` | Riego de las plantas |
| `/mapa/` | Mapa de viajes |

Los datos vivos (menú, reglas, viajes, plantas, festivos) están en **Firestore**, no en este repo. El HTML/JS sí.

## Cómo se usa Casa

- **Un solo Hoy a la vista.** El panel Hoy de Casa muestra la fecha, el estado del cielo (Open-Meteo) y cuatro tarjetas: Día, Tablón, Viaje y Riego. Día abre la agenda de Go en lugar del panel; al tocar Go otra vez desde la agenda se vuelve a Hoy. Tablón lleva a la cola si hay algo por validar; Viaje y Riego abren sus pestañas. Riego no registra un riego.
- **Casa y Tablón.** El Tablón incrustado puede abrirse con una sesión autorizada de Casa, sin otro inicio de sesión para ver el tablero. Validar o pedir un canje sigue requiriendo que el propio Tablón tenga una sesión de Firebase Auth; poder ver el tablero no garantiza poder hacer esas acciones. El Tablón abierto por separado conserva su pantalla de acceso.
- **«Regada · nombre».** El acceso rápido de la barra aparece cuando hay una alerta de riego, salvo en la pestaña Viajes, donde se oculta. Registra el riego de la planta prioritaria sin cambiar de pestaña si Plantas ya está listo. Si aún está cargando, el toque no queda en cola: hay que volver a pulsar.

## Qué no va aquí

Nada de claves, tokens, correos reales ni reglas de Firebase desplegadas. `tablon/firestore.rules` es **plantilla**.

## Local

Abrir los HTML de cada carpeta; el login y los JSON necesitan el proyecto Firebase de casa.

## Tests y rendimiento

CI (GitHub Actions, `.github/workflows/test.yml`) corre Node y Python:

```sh
npm test
python3 -m unittest -v test_pie.py casa/test_casa.py mapa/test_mapa.py plantas/test_plantas.py
python3 -m unittest discover -v -s go -p 'test_*.py'
python3 -m unittest discover -v -s viajes -p 'test_*.py'
```

En Casa, cambia de Go a Tablón tras dejar un momento para la precarga. Entra en Viajes y Plantas y vuelve a las pestañas ya abiertas para comprobar que conservan el estado y la posición. Con «Reducir movimiento» activado en el dispositivo, el cambio debe ser inmediato y sin animación.

Casa precarga Go y Tablón en reposo después de cargar la pestaña visible. Al volver a una pestaña abierta, Casa reutiliza el iframe y aplica una entrada de 180 ms si el dispositivo permite animaciones. Los indicadores agrupan actualizaciones por fotograma y Go usa el espacio que le asigna Casa. Las listas de Viajes y Plantas aplazan el pintado de tarjetas fuera de pantalla. Las fotos de Plantas conservan las dimensiones, la carga diferida y la descodificación asíncrona.

Tablón agrupa los repintados de Firestore en uno por fotograma.

Guardias de Pages (Node, `test/pages-guards.test.mjs`, sin red ni secretos):

- **Exclude:** `git ls-files` no puede dejar un `.py`, `test_`, `.test.mjs`, `README.md` (fuera del raíz) o `seed_` publicable si no está en `exclude` de `_config.yml`. Lista blanca explícita en `scripts/pages-guards.mjs` (`PUBLISH_ALLOWLIST`).
- **Privacidad:** en lo publicado, nada de correos (salvo `@example.com` / `.org` / `.net`) ni, en `viajes/` y `mapa/`, importes en euros ni localizadores de reserva.
- **Fotos:** en `plantas/fotos/`, nada de EXIF (GPS incluido) ni archivos de más de 300 KB. La rejilla usa `*.card.jpg` (~400 px); la ficha, la foto entera. `width`/`height` salen de `plantas/fotos/sizes.json` (script `scripts/plantas_foto_sizes.py`).
- **Enlaces:** cada `href`/`src` interno de un HTML publicado debe existir en el repo. Los enlaces externos no se comprueban.
- **`?v=`:** la fecha `YYYYMMDD` de un cache-bust no puede ser anterior al último commit del archivo (hace falta historial git completo en CI).
- **Import ESM:** `from` / `import()` internos (relativos o `/ruta`) deben existir en el repo.
- **Favicon:** `/favicon.ico` en la raíz; cada `index.html` publicado lleva `<link rel="icon">`.

- **Go:** botón Compartir (`navigator.share` o imprimir) con el texto de hoy. CSS `@media print`. Lógica en `go/compartir.mjs`.
- **Viajes:** lógica pura en `viajes/logic.mjs` (tests Node `viajes/test_viajes.mjs`, excluidos de Pages).

Cada guardia tiene un caso que falla a propósito bajo `testdata/pages-guards/` (excluido de Pages).

El verde de CI no cubre los JSON vivos ni Firestore. Esos tests se saltan si falta el archivo o la cuenta de servicio (`OK (skipped=N)`). Con `-v` se ve el motivo.

La prueba del recetario con emuladores se ejecuta a mano siguiendo la [guía de pruebas](go/RECETARIO.md).

Solo en local (no van a git; en Actions no hay secretos):

- `go/reglas.json` y `go/comedor.json` — schema contra el JSON de disco
- Firestore `go_reglas` y `go_comedor` — hace falta `~/.hermes/gabinete/secrets/tablongo-firebase-adminsdk.json`
- `viajes/viajes.json` y `viajes/viajes_casa.json` — contenido de los JSON de disco
