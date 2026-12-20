# Viajes · alvarogt.com/viajes

Frink actualiza `viajes.json` (lo leen las cuentas de Viajes) y `viajes_casa.json` (solo Lucita y Álvaro). Un viaje con `"privado": true` o `"visible": "casa"` va a `viajes_casa`; el resto al público. Al añadir, ese flag basta (`python3 viajes/split_viajes.py`); no hardcodear ids. Sube con `go/casa_put_json.py --name viajes/viajes.json` y `--name viajes/viajes_casa.json`. El HTML de casa fusiona los dos; el de parientes solo el público. Paleta de un quien solo privado: no va al JSON público. El JSON no va a git: vive en Firestore `casa_json/viajes` y `casa_json/viajes_casa`.

Login en la propia página (mismas dos cuentas que GO). La puerta dice «Casa · Viajes». Esta página no abre el tablón.

Sin movilidad, sin localizadores, sin precios, sin «sin nombre en el PDF». Si falta el hotel, se omite. Horas locales.

Vista de mes (detrás del login, entre Hoy/Mañana y el resumen): este mes y el siguiente en Europe/Madrid, semana de lunes, 6 filas. Se pinta siempre al cargar, también en vista Hoy de Casa (solo se ocultan los relojes). El día se colorea si cae entre `inicio` y `fin` (no usa `dias[]`). Color por `quien`. Si coinciden dos viajes, dos puntos.

Hoy/mañana: OpenStreetMap del sitio del día. Vuelos en tarjeta (código, horas locales con huso, cuenta atrás, hito de aeropuerto si hay `antelacion_min`). Enlaces a Flightradar24 y FlightAware; sin tracking en vivo. `antelacion_min` es valor de casa, no de Aena. Si falta llegada o huso, la tarjeta dice «Confirmar en la app». No inventar horas, puertas ni terminales.

Campos opcionales del vuelo (schema_version 1; `ruta` se conserva): origen, destino, salida, llegada, offset_llegada, tz_origen, tz_destino, aerolinea, terminal_salida, terminal_llegada, puerta, quien, antelacion_min.

Resumen: ciudades cortas (`ciudades`). Disney enlaza a `/disney/` en alvarogt.com; no tocar esa carpeta.

Ir a día debajo del login: mueve Hoy y Mañana. Botón Hoy vuelve al día real. `?fecha=YYYY-MM-DD` también vale. Tocar un día del mes con viaje abre la vista Hoy de esa fecha (como `?fecha=`); un día sin viaje no cambia la fecha.

## Lisboa: contrato de Sincro (privado, esquema 1)

Editar solo `ficha_lisboa` del único viaje con `id: "lisboa"` en el cuerpo de `casa_json/viajes`. La ficha es para las cuentas autorizadas de Viajes, no solo Casa. No copiar datos de `viajes_casa` ni tocar ese documento. La ficha y sus fuentes privadas nunca se sirven como archivos ni van a Git.

- `dias`: hasta 31 objetos con una `fecha` `YYYY-MM-DD` por día, dentro de `inicio`–`fin`; `tipo`: `llegada`, `centro`, `belem` o `vuelta`. El selector sale de esos objetos. Sin `?fecha=` selecciona Hoy (huso `Europe/Lisbon`) si hay datos; si no, el primer día publicado. Un enlace solo selecciona una fecha si figura en la ficha.
- Cada día se muestra en este orden: `plan`, `horarios`, `tiempo`, `lugar`, `manana`. `plan` admite texto o hasta 24 elementos, con un máximo de 800 caracteres por elemento. `horarios` admite hasta 24 objetos `{actividad, hora, zona?}`, con hasta 800 caracteres por `actividad`; `zona`: `lisboa` por defecto o `madrid`. El límite de 800 también se aplica a `actividad` en objetos del formato anterior de `plan`.
- `lugar` admite texto plano de hasta 800 caracteres, un objeto `{nombre?, descripcion?, direccion?}` o una lista de hasta 12 de esos objetos (`nombre` hasta 100, `descripcion` hasta 800, `direccion` hasta 160). `tiempo` y `manana` mantienen el límite de 400 caracteres cada uno. Si un texto excede su límite, se descarta ese valor entero, sin recortarlo; sigue pasando por el mismo filtro de privacidad.
- `reservas`: hasta 24 objetos. `tipo: "comida"` o `"entrada"` requiere `nombre` (hasta 100) y admite `fecha`, `hora`, `hasta` y `direccion`. Se muestra en Horarios de su fecha (sin hora, después de las horas conocidas); si no está asociada a un día publicado, aparece en Reservas. Horas locales de Lisboa, `HH:MM` de 00:00 a 23:59; `hasta` solo si es posterior a `hora` ese mismo día. Omitir horas y fechas sin confirmar: una franja orientativa no es una hora de reserva.
- Un `tipo: "hotel"` admite `nombre`, `direccion`, `noches`, `fecha_entrada`, `hora_entrada`, `fecha_salida`, `hora_salida` (hora de Lisboa). Un `tipo: "parking"` admite `ubicacion`, `direccion`, `fecha_entrega`, `entrega`, `fecha_recogida`, `recogida` (hora local de la T4). El lector admite los bloques `hotel` y `parking` anteriores como alternativa. Fechas opcionales, canónicas y dentro del viaje; no escribir ventanas invertidas ni deducir horas de otros hitos. `ubicacion` es una etiqueta, no una dirección.
- Poner la dirección postal confirmada en `direccion`, no en `url`, ni como notas. No persistir ninguna URL de Maps. Solo la dirección validada se usa para componer el enlace. Los datos no se envían a Google hasta abrir el enlace. No incluir HTML, URLs, correos, importes, localizadores, referencias, QR, matrículas, modelos de coche ni datos de movilidad. Revisar la ficha antes de subir: el filtro del lector no sustituye esa revisión.

Para cambios diarios, editar el `viajes.json` canónico, fuera de Git. Solo con el sí de Álvaro: cotejarlo con `casa_json/viajes` vigente, preservar los demás viajes y metadatos, y ejecutar `python3 go/casa_put_json.py --name viajes/viajes.json --file viajes/viajes.json` con la identidad autorizada. El script reemplaza `body` entero, no hace merge ni comprueba concurrencia: coordinar la edición y abortar si hay discrepancias. Releer en privado después y comprobar que solo cambió la ficha. No guardar ni mostrar el cuerpo real en CI, logs o la PR.
