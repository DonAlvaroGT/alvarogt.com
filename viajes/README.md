# Viajes · alvarogt.com/viajes

Los JSON reales no van a Git ni a Pages. Las cuentas autorizadas de Viajes leen `casa_json/viajes`; solo Lucita y Álvaro leen también `casa_json/viajes_casa`. `split_viajes.py` separa los viajes con `privado: true` o `visible: "casa"` / `"privado"` y rechaza IDs duplicados antes de escribir. No incorpora una paleta exclusiva de Casa a Familia.

Entrada con Google en la propia página o sesión autorizada de Casa en un iframe del mismo origen. La puerta dice «Casa · Viajes». Esta página no abre el tablón.

Sin movilidad, sin localizadores, sin precios, sin «sin nombre en el PDF». Si falta el hotel, se omite. Horas locales.

Vista de mes (detrás del login, entre Hoy/Mañana y el resumen): este mes y el siguiente en Europe/Madrid, semana de lunes, 6 filas. Se pinta siempre al cargar, también en vista Hoy de Casa (solo se ocultan los relojes). El día se colorea si cae entre `inicio` y `fin` (no usa `dias[]`). Color por `quien`. Si coinciden dos viajes, dos puntos.

Hoy/mañana: OpenStreetMap del sitio del día. Vuelos en tarjeta (código, horas locales con huso, cuenta atrás, hito de aeropuerto si hay `antelacion_min`). Enlaces a Flightradar24 y FlightAware; sin tracking en vivo. `antelacion_min` es valor de casa, no de Aena. Si falta llegada o huso, la tarjeta dice «Confirmar en la app». No inventar horas, puertas ni terminales.

Campos opcionales del vuelo (schema_version 1; `ruta` se conserva): origen, destino, salida, llegada, offset_llegada, tz_origen, tz_destino, aerolinea, terminal_salida, terminal_llegada, puerta, quien, antelacion_min.

Resumen: ciudades cortas (`ciudades`). Disney enlaza a `/disney/` en alvarogt.com; no tocar esa carpeta.

Ir a día debajo del login: mueve Hoy y Mañana. Botón Hoy vuelve al día real. `?fecha=YYYY-MM-DD` también vale. Tocar un día del mes con viaje abre la vista Hoy de esa fecha (como `?fecha=`); un día sin viaje no cambia la fecha.

## Guía genérica (esquema 1)

- **Obligatorios:** documento `{schema_version: 1, viajes: [...]}`; viaje con `id` único entre los dos documentos (1–96 caracteres, segmentos de minúsculas ASCII/dígitos separados por un solo guion), `inicio` y `fin` (fechas de calendario `YYYY-MM-DD`, `inicio <= fin`), `ficha: {activa: true}`. En Casa, marca el viaje como privado según el convenio anterior. Un ID no puede reutilizarse en el otro documento.
- **Apertura:** `Abrir guía →` lleva a `/viajes/ficha/?viaje=<id>`. Solo aparece y abre si `activa` es exactamente `true`, no una cadena o un número. Excepción retrocompatible: Lisboa sin clave `ficha`, con objeto `ficha_lisboa` y sin desactivación explícita. Si hay clave `ficha` (incluso `null`), prevalece sin mezclar ambos bloques. `/viajes/lisboa/?fecha=YYYY-MM-DD` conserva ruta y fecha y solo mira Lisboa en Familia; un selector `viaje` no puede cambiar esa ruta. Sin guía válida se muestra «Guía no disponible».
- **Cabecera opcional** dentro de `ficha`: `titulo`, `destino`, `subtitulo`, `grupo` (100 caracteres cada uno), `personas` (entero de 1 a 100), `chips` (hasta 8 textos de 60). Si no hay título seguro, se usa `viaje.titulo` sanitizado o «Guía de viaje». Fechas y número de personas forman chips de resumen.
- **Zona** `ficha.tz`: nombre IANA, p. ej. `Asia/Kolkata`, `Europe/Lisbon` o `UTC`. Ausente o inválida: `Europe/Madrid`, salvo Lisboa legacy sin `tz` (mantiene `Europe/Lisbon`). Se usa para Hoy y para ordenar horas por instante, sin cambiar el reloj mostrado. `zona` en horarios puede omitirse, ser `viaje` o `madrid` (Lisboa legacy: `lisboa` o `madrid`). En ambas zonas `hora` cae en la fecha civil escrita en el bloque; no se reduce la diferencia módulo 24 h. En un cambio de hora, se ordena primero por la primera ocurrencia de una hora repetida; una hora inexistente va al final. No hagas pasar una hora no confirmada por exacta.
- **Días opcionales** `ficha.dias` (hasta 31; primera fecha válida en duplicados): cada fecha va dentro del viaje. `tipo` admite `llegada`, `vuelta`, `visita`, `estancia`, `traslado` y `libre`; si falta o no se reconoce, «Día». `plan`, `horarios`, `lugar`, `tiempo`, `manana` tienen formas y límites de la tabla de abajo (800 por texto de plan/actividad/lugar, 400 para `tiempo` y `manana`). La selección solo acepta un `fecha` válido y presente; Atrás/Adelante restauran la selección, y «Hoy automático» quita el parámetro. Si Hoy no tiene entrada se muestra el primer día disponible.
- **Relojes de cabecera:** «Aquí» usa el huso del navegador; «Destino» usa `ficha.tz`. Se actualizan al cambiar el minuto sin repintar la ficha. Si los dos husos tienen el mismo desplazamiento en ese instante, se muestra una sola hora.
- **Ciudad por día:** `ficha.dias[].ciudad` admite una etiqueta corta filtrada de hasta 40 caracteres. Si falta o no es válida, el lector prueba `nombre`, `donde` y `label` del día del viaje y luego de la estancia de esa fecha, sin exigir coordenadas. Solo se muestra en la tira compacta cuando hay al menos dos ciudades distintas.
- **Tiempo por día:** `lat`, `lon` (números, en grados) y `nombre` (opcional) se pueden poner en `ficha` o en un objeto de `ficha.dias`. Se usa primero el par completo del día de la ficha; después, el de `viaje.dias` o `viaje.estancias` para esa fecha; por último, el general de la ficha o de `viaje.lugar_principal`. También se admiten `latitud`, `longitud` y `donde` del resumen. Usar solo coordenadas de la localidad, no de domicilios o alojamientos. Open-Meteo recibe coordenadas y huso del viaje, sin credenciales, referencia ni texto de la ficha. Muestra temperatura actual solo en Hoy y estado, máxima, mínima y probabilidad de precipitación del día elegido. Cuando faltan coordenadas o previsión, la fecha queda fuera de ventana o falla la red, muestra `dia.tiempo` o «Previsión no disponible».
- **Vuelos y reservas opcionales:** ver las formas de abajo. Los vuelos fechados salen solo en su día, incluso si no hay plan para ese día; los antiguos sin fecha siguen en el resumen. `comida`, `entrada`, `visita` y `traslado` usan hora del viaje; `hotel` usa hora local del viaje y `parking` su propia hora local. En fichas nuevas usa `reservas[]` para hotel y parking; los bloques antiguos se leen solo al adaptar Lisboa. No se registran fechas ni horas que falten.
- **Extensiones opcionales:** los temas y extras se registran en código; el JSON solo selecciona los ya registrados. `tema: "oceano"` elige el degradado azul, `tema: "india"` el fondo berenjena con arcos y `tema: "lisboa"` el azul con azulejos y tranvía 28. Los SVG son locales y no cargan recursos externos. Sin `tema` conocido se usa la cabecera neutra, salvo que se esté adaptando la antigua `ficha_lisboa`: esta conserva el tema Lisboa por defecto desde cualquiera de las dos rutas, sin cambiar el JSON. `extras: {"utiles": true}` habilita la tarjeta si `util` contiene datos válidos (`diferencia_horaria`, `entradas_app`, `amanecer`, `atardecer`). Lisboa conserva su `util` previo si no trae `extras`. El extra `natas` solo existe para el ID `lisboa` (ver abajo). Se ignoran las claves desconocidas (incluido `contador`), las activaciones que no sean el booleano `true` y los extras sin datos válidos. El JSON no suministra código, HTML, CSS, URLs de recursos ni importaciones.
- **Permisos y colisiones:** se usa un token de Firebase. El navegador no prueba Casa si es Familia: solo se intenta con un claim `casa === true` verificado (no cuenta infantil) o un padre `/casa/` del mismo origen ya autorizado. Las reglas versionadas `viajesReader()` / `casaReader()` son la referencia; las reglas de Firestore del servidor son la autoridad final. La ficha de Casa solo se busca si el ID no está en un documento Familia válido y autorizado; una coincidencia Familia inactiva, malformada o duplicada nunca se sustituye por Casa. Duplicados dentro del ámbito no generan enlace ni guía. Denegación, ausencia y guía desactivada dan la misma salida a Familia. `viaje` y `fecha` nunca se usan para componer rutas de Firestore.
- **Privacidad:** se usa el mismo filtro conservador de Lisboa en toda la guía, incluida la cabecera y las extensiones. Campos desconocidos se descartan; texto por `textContent`. Solo se forma un enlace Maps de Google con una `direccion` saneada; ni mapas embebidos ni geocodificación ni petición a Maps al mostrar la guía. No añadir enlaces, correos, importes, reservas identificables ni información sensible aunque un filtro no los detecte.

### Imagen privada por día (opcional)

- En `ficha.dias[]` (o `ficha_lisboa.dias[]` en Lisboa histórica), añade como máximo un objeto `imagen` al día: `{ "mime": "image/jpeg", "base64": "…", "alt": "Descripción breve de la imagen" }`. `base64` son los bytes codificados en Base64 estándar y canónico, con relleno si procede, sin prefijo `data:`, espacios ni saltos de línea. No se admiten URLs, HTML, SVG u otros formatos. El alt es obligatorio, hasta 140 unidades UTF-16, con el mismo filtro conservador que la ficha. Las demás claves se ignoran.
- Solo JPEG de 8 bits, baseline o progresivo, en gris o RGB, de hasta **96 KiB binarios** (128 KiB en Base64), y de **1 a 1600 píxeles por lado**. Reexporta a un JPEG aplanado en sRGB o escala de grises, con la orientación aplicada, sin metadatos ni miniaturas. La comprobación de cabeceras no anonimiza el archivo: revisa también los píxeles. No incluyas documentos, billetes con datos personales, códigos escaneables ni fotos sensibles.
- Los bytes van en el mismo `body` privado y en el mismo ámbito que la guía: `casa_json/viajes` para Familia (incluida la ruta histórica), `casa_json/viajes_casa` para Casa. Si la imagen es solo para Casa, no la pongas en una guía de Familia. El permiso es por documento, no por día ni por visibilidad de la ficha: cualquiera con acceso al documento puede leer sus bytes aunque un día no se muestre o se desactive la guía. No uses este mecanismo si la audiencia de la imagen es más estrecha.
- No se abre otra petición ni se crea un recurso estático. Tras autorizar la ficha, se muestra la imagen del día activo con su `alt`, desde un `blob:` local temporal que se revoca al cambiar de día, perder la sesión o salir de la página. Sin imagen o con un campo inválido, se ve el plan sin sección adicional. Si el navegador no puede decodificar el JPEG, se ve «Imagen no disponible» y el texto alternativo. Compartir el día no incluye la imagen, su alt ni una URL.
- Presupuesto por ámbito: el `body` completo y exacto que se vaya a guardar debe ocupar **como máximo 900 KiB UTF-8** (mídelo en el borrador privado con `wc -c`); el CLI rechaza un `body` mayor antes de autenticarse. Incluye todos los viajes, Base64 y texto. Queda margen frente al [límite de Firestore](https://firebase.google.com/docs/firestore/quotas#collections_documents_and_fields) de 1 MiB por documento y 1 MiB menos 89 bytes por valor de campo, incluido el crecimiento por la edición normal de viajes. No se ha medido ningún documento real. Ni esta PR ni un borrador autorizan una subida.
- **Si no cabe:** baja resolución o peso, deja el día sin imagen o plantea en otro cambio un documento privado por imagen. Esa alternativa requeriría IDs opacos, lecturas directas con sesión Firebase, sin listado ni URLs públicas, reglas que enlacen cada imagen a su guía y respeten su ámbito Casa/Familia, cuotas y pruebas de denegación. No usar enlaces públicos ni URLs de descarga por token como sustituto. La alternativa no está implementada.

### Contador de natas (solo Lisboa)

- Para mostrarlo, añade `"natas": true` dentro de `extras` en el bloque activo de la ficha con `id: "lisboa"` (`ficha` o `ficha_lisboa` para la histórica). No sustituye a `utiles` si ya está activado. La ausencia de la bandera o cualquier valor distinto del booleano `true` lo oculta. India y las demás fichas no pueden activarlo, aunque usen el tema Lisboa.
- `claves_natas` se obtiene solo del bloque privado activo (`ficha` o `ficha_lisboa`), al mismo nivel que `extras`. Debe asignar `p1`, `p2`, `p3` y `p4` a cuatro campos distintos. El orden de las filas es fijo, no depende del orden de Firestore. No se adivinan las claves ni se derivan de las etiquetas. Sin un mapa válido, la ficha funciona pero el contador no se conecta, no muestra ceros ni permite escribir.
- `etiquetas_natas` sigue siendo opcional en ese mismo bloque privado; se consulta por el campo de almacenamiento configurado. No va en el documento de recuentos, Git ni archivos públicos. Las claves de almacenamiento nunca se muestran como etiquetas ni se añaden al texto para compartir.
- Cada etiqueta debe ser texto de hasta 32 unidades UTF-16 antes y después de normalizar a NFKC y quitar espacios de los extremos. Debe empezar por letra o número y admite letras, marcas de acento, números, espacios, apóstrofos (`'` y `’`) y guion. Se rechazan controles y marcas invisibles de formato; no se interpreta HTML. Si falta o no es válida, solo esa fila muestra «Participante 1», «Participante 2», «Participante 3» o «Participante 4».
- Ejemplo de formato, enteramente ficticio (no subir): `{"claves_natas":{"p1":"campo_1","p2":"campo_2","p3":"campo_3","p4":"campo_4"},"etiquetas_natas":{"campo_1":"Cometa"}}`.
- El documento del contador sigue siendo `viajes_contadores/lisboa_natas`: cuatro enteros de 0 a 500 y `updatedAt` (`serverTimestamp()`, igual a `request.time` en reglas). La suscripción solo habilita las acciones tras confirmar el estado con el servidor. Un documento inexistente confirmado empieza en cero; no se crea hasta el primer incremento. Cada pulsación usa `runTransaction`; «¡Natas para todos!» suma uno a los cuatro o a ninguno.
- En página completa se usa la sesión de Firebase Auth de Viajes. En el iframe autorizado de Casa del mismo origen se usa el SDK ya autenticado del padre; no pide otro Google ni usa el token REST como sesión SDK. Si falta ese SDK, ofrece abrir Lisboa fuera de Casa.

#### Transición: no fusionar ni desplegar sin preparar la configuración privada

Las reglas en Git exigen exactamente los cuatro campos históricos y `updatedAt`. Si las reglas vivas son equivalentes, cambiar los campos ahora denegaría altas y actualizaciones. No se han leído las reglas vivas. Esta transición quita los literales del JS estático, no cambia el esquema: con autorización aparte, preparar `claves_natas` en el documento privado que alimenta la ficha, asignando los mismos campos a las mismas filas. Confirmar en privado permisos, correspondencia y recuentos; probar cliente anterior y nuevo (incluido Casa) antes de publicar. El cliente anterior ignora el mapa. Si no se puede confirmar o preparar, mantener la web actual: no fusionar ni desplegar esta rama. Un mapa privado conserva el acceso autorizado a los campos históricos; no los anonimiza en Firestore.

#### Migración posterior de los campos, solo con autorización aparte

1. Revisar las reglas activas en privado, fijar un mapa uno a uno hacia cuatro campos neutros, y probar con reglas y datos sintéticos en un emulador: acceso autorizado, denegaciones, creación, límites, ronda, concurrencia, caché y vuelta atrás. Preparar respaldo cifrado y privado de reglas, configuración y recuentos por fila (incluida la ausencia del documento); fijar responsables y ventana.
2. En la ventana, bloquear escrituras de clientes desde las reglas, también clientes antiguos y transacciones en vuelo. Capturar el estado definitivo ya congelado. En una operación administrativa atómica, sustituir campos y actualizar mapa y etiquetas privadas, conservando el conteo exacto por fila. Si no existía documento no crearlo. Comparar por fila y total; no usar doble escritura ni reinicializar.
3. Coordinar revisión de la web y de sus versiones `?v=` con las reglas que acepten solo el nuevo esquema y mantengan permisos, límites e incrementos. Con escrituras aún cerradas, comprobar lectura por fila desde ficha, Hoy y Casa y que un cliente antiguo no pueda escribir. Habilitar el nuevo esquema, comprobar incrementos y exactitud, y mantener el respaldo privado hasta cerrar la ventana.
4. Si hay desvío, volver a cerrar escrituras. Si ya hubo operaciones nuevas, invertir el mapa sobre los recuentos más recientes congelados para conservarlas; no restaurar a ciegas el respaldo inicial. Restaurar esquema, configuración y versión web anterior con caché renovada; validar por fila y acceso antes de reabrir las escrituras antiguas. Si no se puede conciliar, mantener el bloqueo y conservar ambos estados en privado.

### Ejemplo ficticio validado por `npm test` (no subir)

<!-- ficha-generica:inicio -->
```json
{
  "schema_version": 1,
  "viajes": [
    {
      "id": "ciudad-de-papel",
      "inicio": "2032-04-04",
      "fin": "2032-04-06",
      "ficha": {
        "activa": true,
        "titulo": "Paseo de papel",
        "destino": "Ciudad de Papel",
        "subtitulo": "Una visita imaginaria",
        "grupo": "Grupo de ejemplo",
        "personas": 3,
        "chips": ["Primavera"],
        "tz": "Asia/Kolkata",
        "tema": "india",
        "extras": { "utiles": true },
        "util": { "diferencia_horaria": true },
        "dias": [
          {
            "fecha": "2032-04-04",
            "tipo": "visita",
            "plan": ["Paseo por la plaza."],
            "horarios": [
              { "actividad": "Llamar a casa", "hora": "08:00", "zona": "madrid" },
              { "actividad": "Encuentro en el museo", "hora": "09:30", "zona": "viaje" }
            ],
            "tiempo": "Cielo cubierto",
            "lugar": { "nombre": "Museo de Papel", "descripcion": "Maquetas en el patio.", "direccion": "Calle de Papel 1" },
            "manana": "Visita al jardín."
          }
        ]
      }
    }
  ]
}
```
<!-- ficha-generica:fin -->

### Compartir el día

El botón usa el menú de compartir del navegador o, si no está disponible, el portapapeles. Si se cancela el menú no se copia nada. El texto usa la proyección filtrada de la ficha: fecha, destino, tiempo si consta, vuelos de ese día, plan, horarios, reservas del día y mañana. No añade enlaces, direcciones ni códigos de reserva de los campos estructurados.

```sh
node scripts/ficha-compartir.mjs --file /ruta/privada/viajes.json --viaje ciudad-de-papel --fecha 2032-04-04
```

Si se omite `--fecha`, la CLI usa el mismo selector automático que el navegador; una fecha explícita sin día disponible da error. Añade `--casa` solo si el fichero local es del ámbito Casa. Por defecto no hay red: comparte el tiempo guardado si existe. `--prevision` es opcional y utiliza el mismo cálculo de Open-Meteo que la web. El resultado sale por stdout: no registrar resúmenes privados en logs ni en Git.

### Procedimiento para una guía nueva

1. Confirma la audiencia fuera de Git. En un borrador privado local, reserva un ID único entre ámbitos y prepara solo campos confirmados. Al desactivar, usa `ficha.activa: false`; no borres la clave si hay datos legacy de Lisboa.
2. Revisa el borrador con el lector `selectTrip` y comprueba el contenido visible, el selector, las horas, los límites y los campos descartados. En pruebas, usa **solo datos ficticios** y un HOME nuevo, sin credenciales ni red a servicios de datos. No ejecutes scripts de lectura, subida ni despliegue. Los tests del ejemplo proyectan cada campo; `npm run test:browser` usa Chrome (`CHROME_BIN`) y mocks exhaustivos, no Google ni Firestore reales. El workflow incluye también las tres suites Python.
3. La actualización real requiere un sí expreso y separado de Álvaro. Revisa la audiencia y los IDs duplicados en privado, mantén separados Familia y Casa y usa el [flujo con precondición](#actualización-con-precondición) en el documento exacto. No uses un ejemplo, una copia desfasada ni una ficha suelta.

### Actualización con precondición

1. Solo tras el sí de Álvaro y con la identidad autorizada, descarga el documento vigente desde la raíz del repo. Usa un directorio privado (`0700`, fuera del repo y sin enlaces simbólicos en la ruta). Ejemplo para Familia; para Casa usa `--name viajes/viajes_casa.json` y otro fichero privado. El fichero de salida queda en `0600`; `VERSION` guarda solo el `updateTime` del mismo documento. Si la lectura falla, para.

   ```sh
   VERSION=$(python3 go/casa_put_json.py --get --name viajes/viajes.json --out /ruta/privada/viajes.json)
   ```

2. Edita solo la ficha acordada en una copia del JSON descargado, conservando el resto del documento. Revisa la diferencia y prueba la ficha en privado. Conserva `VERSION` tal cual, sin redondear ni mezclarla con la del otro documento.
3. Sube el JSON completo con su versión. Se reemplaza `body` entero, no se hace merge ni se crea un documento ausente. No omitas `--expected-update-time` en este flujo.

   ```sh
   python3 go/casa_put_json.py --name viajes/viajes.json --file /ruta/privada/viajes-editado.json --expected-update-time "$VERSION"
   ```

4. Si Firestore rechaza la precondición (`400`, `409` o `412`), para: relee en otro fichero privado con `--get`, compara los cambios y pide el sí de Álvaro antes de subir una propuesta revisada sobre esa base. Ante `404`, para y avisa; no crees el documento. No reintentes a ciegas ni quites la precondición. Si la subida funciona, relee el mismo documento en privado y comprueba que solo cambió la ficha. No guardes cuerpos ni credenciales en Git, CI o logs.

## Lisboa: contrato de Sincro (privado, esquema 1)

### De Otto a la ficha

La fuente de los cambios es la entrada de Otto sobre Lisboa en `sincro/novedades-grokbot.md` del [repo privado gabinete](https://github.com/DonAlvaroGT/gabinete). Lee la entrada correspondiente por fecha y autor. Trabaja sobre el borrador privado existente y aplica solo lo que cambie en esa fuente: no sustituyas reservas, vuelos u otros datos confirmados por deducciones ni por este ejemplo. Si falta un día, un dato o su confirmación, no te lo inventes. El lector común es [`ficha/logic.mjs`](ficha/logic.mjs), función `selectTrip(cuerpo, "lisboa")`.

El cuerpo JSON lleva `schema_version: 1` (número), `viajes` como lista y exactamente un viaje con `id: "lisboa"`. En ese viaje, `inicio` y `fin` son fechas reales `YYYY-MM-DD` (año 1000–9999, con ceros en mes y día e `inicio <= fin`), y `ficha_lisboa` es un objeto. En el documento real modifica solo `ficha_lisboa`; el destino es `casa_json/viajes`, accesible a las cuentas autorizadas de Viajes, no solo las de Casa. No leas ni modifiques `casa_json/viajes_casa` para esta tarea.

En `dias`, pon un objeto por fecha con contenido confirmado. `fecha` debe estar entre `inicio` y `fin`, inclusive, y `tipo` debe ser exactamente `llegada`, `centro`, `belem` o `vuelta`. Si falla uno de los dos, se descarta todo el día. De los duplicados se conserva el primer día válido; los días válidos se ordenan por fecha. Sin `?fecha=` se elige Hoy (`Europe/Lisbon`) si está en la ficha, o el primer día disponible. Una fecha del enlace solo se aplica si el parámetro es único, válido y figura en la ficha.

| Sección de Otto | Campo del día | Forma y límite |
| --- | --- | --- |
| Plan y hotel | `plan` | Texto único o lista de hasta 24 textos, 800 caracteres por elemento. La reserva de hotel estructurada va aparte, no se deduce de la prosa. |
| Horarios | `horarios` | Hasta 24 objetos `{actividad, hora, zona?}`. `actividad`: 800 caracteres. `hora`: `HH:MM`; `zona`: `lisboa` (o se omite) o `madrid`. Otra zona, una hora inválida o una actividad filtrada descartan la fila. Se ordenan por la hora equivalente en Lisboa, sin cambiar la hora local mostrada. |
| Tiempo | `tiempo` | Un texto de hasta 400 caracteres. |
| Imagen opcional | `imagen` | Un JPEG privado, con alt; mismo [contrato que la ficha común](#imagen-privada-por-día-opcional). |
| Qué hay en el lugar | `lugar` | Un texto de hasta 800 caracteres, un objeto `{nombre?, descripcion?, direccion?}` o una lista de hasta 12 objetos de ese tipo. `nombre`: 100; `descripcion`: 800; `direccion`: 160. Se elimina el objeto si no conserva ningún campo válido. Usa un objeto por sitio o tema distinto. |
| Mañana | `manana` | Resumen del día siguiente, en un texto de hasta 400 caracteres. No confundir la sección con una actividad de la mañana del día actual. |

- Usa `horarios` solo para horas exactas confirmadas. Todos los campos de hora usan texto `HH:MM`, de `00:00` a `23:59`, sin prefijos, espacios, intervalos ni segundos. «Mañana: desayuno en el hotel», «Tarde-noche», «Después», «Mediodía» y «Tarde» van en `plan`, con su actividad si consta. No les asignes una hora ni las pongas en `manana`. Lo mismo para una hora orientativa como `~16:30`: si consta, se puede conservar en `plan`, no en `hora`.
- Compatibilidad: un elemento de `plan` también puede ser `{actividad, hora?, zona?}` (800 caracteres en `actividad`). Si `horarios` no es una lista, los objetos con hora y zona válidas pasan a `horarios`; si no, queda solo `actividad` en `plan`. Para nuevas fichas, usa textos en `plan` y objetos en `horarios`.

### Campos comunes, vuelos y reservas

| Campo en `ficha_lisboa` | Forma y límite |
| --- | --- |
| `dias` | Hasta 31 objetos; ver tabla anterior. |
| `grupo` | Texto opcional de hasta 100 caracteres. Usa la etiqueta autorizada, no una lista de personas. |
| `personas` | Número entero de 1 a 100 inclusive; no una cadena ni una lista. |
| `vuelos` | Hasta 12 objetos `{codigo, fecha?, salida: {aeropuerto, hora}, llegada: {aeropuerto, hora}}`. `codigo`: de 3 a 7 caracteres (formato abajo). Cada `aeropuerto`: exactamente 3 letras mayúsculas ASCII (IATA); cada `hora`: `HH:MM` local del aeropuerto. `fecha` es la de salida y debe estar dentro del viaje. Los vuelos antiguos sin fecha solo salen en el resumen si ambos extremos tienen aeropuerto y hora. |
| `reservas` | Hasta 24 objetos en total, contando `comida`, `entrada`, `hotel` y `parking`. |
| `util` | Objeto opcional con `diferencia_horaria` y `entradas_app` (solo el booleano `true` activa el aviso), `amanecer` y `atardecer` (horas exactas de Lisboa). Se omite la tarjeta si no queda nada que mostrar. |

- Código de vuelo: `^(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])\d{1,4}[A-Z]?$`. Son dos caracteres de aerolínea (dos letras, o una letra y un dígito en cualquier orden), de 1 a 4 dígitos y una letra final opcional. Sin espacios, con letras mayúsculas ASCII. Utiliza el código del vuelo, nunca el localizador de la reserva.
- Forma estructurada: `{codigo, fecha?, origen, destino, salida, llegada, tz_origen, tz_destino, antelacion_min?}`. `salida` y `llegada` usan ISO con `Z` o desplazamiento explícito; los husos son IANA. También se lee `viaje.dias[].vuelos` (fecha del bloque) y `viaje.vuelos` (fecha explícita o civil de salida). Se evita duplicar el mismo código en la misma fecha, dando prioridad a la ficha. En la forma simple, `tz_origen` y una fecha permiten calcular la salida; para la llegada hace falta `tz_destino` y `llegada.fecha` o `offset_llegada` explícito (`0` para el mismo día). No se deduce una hora si cae en un salto o pliegue horario. Si faltan llegada o husos verás «Confirmar en la app». `antelacion_min` (entero de 1 a 720) activa el hito de aeropuerto si la salida es calculable. La cuenta atrás es programada, no seguimiento. Flightradar24 y FlightAware solo se abren al pulsar el enlace; la ficha no rellena terminales ni puertas.
- `tipo: "comida"` o `"entrada"`: requiere `nombre` (100 caracteres). Admite `direccion` (160), `fecha`, `hora` y `hasta`. Si se da una `fecha` no nula pero inválida o fuera del viaje, se descarta la reserva; sin fecha se permite. `hora` y `hasta` son horas de Lisboa; `hasta` solo se conserva si `hora` es válida y `hasta` es posterior ese mismo día. Deja sin hora una reserva sin hora exacta confirmada. Con fecha de un día de la ficha, sale en Horarios, tras las horas conocidas si no tiene hora. Sin día asociado, sale en Reservas.
- `tipo: "hotel"`: `nombre` (100), `direccion` (160), `noches` (entero de 1 a 366), `fecha_entrada`, `fecha_salida`, `hora_entrada`, `hora_salida` (Lisboa). `tipo: "parking"`: `ubicacion` (160, etiqueta), `direccion` (160), `fecha_entrega`, `fecha_recogida`, `entrega`, `recogida` (hora local de la T4). En ambos casos los campos son opcionales; se ignoran los inválidos y hace falta al menos un campo válido. Las fechas deben estar dentro del viaje; dos fechas válidas pero invertidas invalidan el bloque. No deduzcas horas de otros hitos ni uses rangos invertidos.
- Se muestran todas las reservas de hotel válidas. Si no hay ninguna, Lisboa legado prueba `ficha_lisboa.hotel`. «Esta noche» aparece en el día seleccionado solo si está entre `fecha_entrada` (incluida) y `fecha_salida` (excluida). Sin salida se usa solo el día de entrada, o el de `fecha` si no hay entrada; no se deduce por `noches`. Para parking se conserva la reserva única válida o el bloque antiguo `ficha_lisboa.parking`.
- En cualquier `direccion`, pon solo la dirección postal confirmada: debe contener al menos una letra y no puede contener `%` ni `?`. No guardes coordenadas, URLs de Maps ni `url`: el lector genera el enlace solo con la dirección validada. No se envía a Maps hasta abrir el enlace.

### Qué se conserva y qué se descarta

El lector cuenta caracteres como `String.length` de JavaScript (unidades UTF-16), antes y después de normalizar a Unicode NFKC y quitar espacios de los extremos. No recorta para ajustar al límite: si falla el tipo, el tamaño, el formato o el filtro, desaparece el valor entero (o el objeto si falla un campo obligatorio), sin aviso en la página. También se ignoran las claves que no reconoce. Las listas se limitan a sus primeros N elementos **antes** de validarlos, sin recuperar elementos posteriores aunque se descarten anteriores. Divide la prosa larga en elementos por tema cuando el esquema lo permita; para `tiempo` y `manana`, usa un solo texto dentro del límite.

- En texto ya normalizado se admiten letras y marcas de acento Unicode, dígitos `0–9`, espacio normal y esta puntuación: `. , ; : · ' ’ ( ) º ª – & / - ~ ° % → « » ¡ ! ¿ ?`. No se admiten comillas dobles rectas ni curvas (`"`, `“”`), raya larga `—`, `+`, `*`, corchetes `[]`, `#`, emojis ni caracteres de control o formato, incluidos saltos de línea, tabuladores y marcas invisibles de dirección. Las comillas del propio JSON son sintaxis; escribir `\"` dentro de una cadena no hace que el lector acepte la comilla. Quita el marcado Markdown; usa `«»`, guion `-` o semirraya `–` cuando corresponda, y separa los párrafos en entradas donde se admitan listas.
- Aunque los caracteres sean válidos, el filtro comprueba el texto entero sin distinguir mayúsculas para la mayoría de los patrones. Rechaza correos, HTML, símbolos de moneda, protocolos (`https:`, `file:`, `mailto:`, etc.), `//`, IP y dominios como `alvarogt.com` aunque no tengan enlace. Rechaza términos como `confirmación` / `confirmacion`, `precio`, `importe`, `coste`, `compra`, `euros`, `USD`, `PNR`, `QR`, `localizador`, `contraseña`, `modelo`, `matrícula` y términos de movilidad (`PMR`, `silla de ruedas`, etc.). No incluyas esa información, aunque esté redactada de otra forma.
- Rechaza números de 6 o más dígitos seguidos, decimales con dos cifras (`12,00` o `12.00`) y cifras con símbolo o palabra de moneda o importe, incluso pegada al número. El separador de miles solo no indica un importe: pasan `Subida de 1.200 m` y `3.500 km`; se descartan `1.200 euros`, `1.200 rupias`, `1.200 INR`, `Pago 1.200`, `Cuesta 1.200` y `Tarifa 1.200`. Un código postal como `28042` puede pasar solo; `reserva 28042`, `referencia 28042` o `código de reserva` no. También se detectan códigos detrás de «Reserva» (5 a 8 mayúsculas o dígitos) y palabras ASCII de 5 o más caracteres que mezclan letras y números (`AbC123`).
- Para vuelos usa `vuelos[].codigo`. En `plan`, `horarios[].actividad` y el texto de `lugar` (incluidos `nombre` y `descripcion`, no `direccion`), escribe `Vuelo AF1001` o `Vuelo: A7123B`: se admite el mismo formato IATA en mayúsculas de la tabla anterior. Pon la etiqueta `Vuelo` delante de cada código, incluso si es corto (`Vuelo AA1`). Sin etiqueta solo se conserva la forma histórica `IB` más 1–4 dígitos. Se descartan códigos ambiguos como `AB1234` y `X12345` si aparecen solos. La excepción solo cubre el tramo exacto del vuelo: `Vuelo AF1001 AB` y `Vuelo AB1234-CD` se descartan por el patrón de matrícula. Las menciones de reserva, referencia, localizador o matrícula prevalecen incluso con etiqueta.
- El detector de matrículas también encuentra formatos separados por guiones o espacios (por ejemplo, `1234 BCD`, `M 1234 AB` y `AB-12-CD`). Por eso **`del 25 al 28 de diciembre` se descarta**: `al 28 de` encaja en el patrón. Comprobado con el lector: `25–28 de diciembre` y `el 25 de diciembre` sí pasan. Las excepciones de fecha solo cubren coincidencias exactas como `el 25 de diciembre`, `el 25 es festivo`, `de 1755` o `en 1834`; una matrícula contigua o solapada sigue descartando el texto. No cambies el filtro para que pase un párrafo y nunca uses reformulaciones para introducir datos que no deban aparecer.

### Ejemplo completo (datos ficticios, no subir)

Este JSON es un cuerpo de prueba, no un sustituto del documento real. Fechas, nombres, direcciones, reservas y horas son inventados.

<!-- sincro-lisboa-json:inicio -->
```json
{
  "schema_version": 1,
  "viajes": [
    {
      "id": "lisboa",
      "inicio": "2032-05-07",
      "fin": "2032-05-10",
      "ficha_lisboa": {
        "grupo": "Grupo de ejemplo",
        "personas": 4,
        "dias": [
          {
            "fecha": "2032-05-07",
            "tipo": "llegada",
            "plan": ["Después: dejar las maletas", "Tarde-noche: paseo por el barrio"],
            "horarios": [{"actividad": "Encuentro en el vestíbulo", "hora": "17:15"}],
            "tiempo": "16 °C · cielo cubierto",
            "lugar": [{"nombre": "Plaza del Papel", "descripcion": "Una plaza imaginaria con soportales.", "direccion": "Praça Inventada 1, 1234-567"}],
            "manana": "Paseo por el centro."
          },
          {
            "fecha": "2032-05-08",
            "tipo": "centro",
            "plan": ["Mañana: desayuno en el hotel", "Mediodía: comer en el centro"],
            "horarios": [{"actividad": "Paseo guiado", "hora": "10:00", "zona": "lisboa"}],
            "tiempo": "18 °C · lluvia 20%",
            "lugar": [{"nombre": "Galería del Papel", "descripcion": "En el patio ficticio hay una exposición de maquetas.", "direccion": "Rua Inventada 2, 1234-568"}],
            "manana": "Visita a Belém."
          },
          {
            "fecha": "2032-05-09",
            "tipo": "belem",
            "plan": ["Tarde: merienda y paseo junto al río"],
            "horarios": [{"actividad": "Encuentro junto a la fuente", "hora": "09:30"}],
            "tiempo": "19 °C · claros",
            "lugar": [{"nombre": "Jardín del Papel", "descripcion": "Un jardín de ejemplo con un mirador al río.", "direccion": "Largo Inventado 3, 1234-569"}],
            "manana": "Recoger las maletas y volver."
          },
          {
            "fecha": "2032-05-10",
            "tipo": "vuelta",
            "plan": ["Desayuno y salida del hotel"],
            "horarios": [{"actividad": "Encuentro en la T4", "hora": "19:15", "zona": "madrid"}],
            "tiempo": "17 °C · viento suave",
            "lugar": [{"nombre": "Paseo del Papel", "descripcion": "Un paseo imaginario para despedir el viaje.", "direccion": "Travessa Inventada 4, 1234-570"}],
            "manana": "Ya no hay plan de viaje."
          }
        ],
        "vuelos": [
          {"codigo": "ZZ701", "salida": {"aeropuerto": "AAA", "hora": "12:15"}, "llegada": {"aeropuerto": "BBB", "hora": "12:45"}},
          {"codigo": "Z9702A", "salida": {"aeropuerto": "BBB", "hora": "16:15"}, "llegada": {"aeropuerto": "AAA", "hora": "18:45"}}
        ],
        "reservas": [
          {"tipo": "comida", "nombre": "Fonda del Papel", "fecha": "2032-05-08", "direccion": "Rua Inventada 5, 1234-571"},
          {"tipo": "entrada", "nombre": "Museo del Papel", "fecha": "2032-05-09", "hora": "10:15", "hasta": "10:45", "direccion": "Praça Inventada 6, 1234-572"},
          {"tipo": "hotel", "nombre": "Hotel del Papel", "direccion": "Rua Inventada 7, 1234-573", "noches": 3, "fecha_entrada": "2032-05-07", "hora_entrada": "15:00", "fecha_salida": "2032-05-10", "hora_salida": "11:00"},
          {"tipo": "parking", "ubicacion": "Zona de ejemplo de la T4", "direccion": "Calle Inventada 8, 28042", "fecha_entrega": "2032-05-07", "entrega": "10:15", "fecha_recogida": "2032-05-10", "recogida": "19:45"}
        ],
        "util": {"diferencia_horaria": true, "amanecer": "06:30", "atardecer": "20:30", "entradas_app": true}
      }
    }
  ]
}
```
<!-- sincro-lisboa-json:fin -->

### Validación y subida segura

1. Prepara la ficha en el borrador privado, fuera del repositorio web (directorio `0700`, archivo `0600`). Sin el sí explícito de Álvaro para la subida no toques Firestore. No guardes datos reales, fuentes, tokens ni credenciales en Git, una PR, CI, archivos estáticos o logs.
2. Prueba en privado con `selectTrip(cuerpo, "lisboa")`: carga el candidato en memoria y compara cada texto, fecha, hora y dirección con lo que se espera ver, no solo el número de elementos. Revisa también que nada privado haya quedado en campos que sí se leen. Corrige el borrador o consulta si falta un dato; no rellenes ni hagas pasar contenido sensible. En el repo, `npm test` comprueba el ejemplo de arriba con el mismo lector.
3. Solo tras el sí, sigue el [flujo con precondición](#actualización-con-precondición) para `casa_json/viajes`. Comprueba el esquema y que el viaje sea único. En una copia privada del JSON canónico sustituye solo `ficha_lisboa`; compara el resto del JSON de forma estructural, incluidos los demás viajes, fechas y metadatos. No uses el ejemplo ni leas o subas `viajes_casa` para esta ficha.
4. Tras releer el documento y comprobar que el nuevo `body` coincide con el candidato, vuelve a pasar el lector y comprueba la ficha con acceso autorizado. Informa solo del resultado. Si la verificación falla, para y avisa; no reintentes ni reviertas a ciegas.
