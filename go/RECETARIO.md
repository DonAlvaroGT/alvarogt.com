# Recetario de GO

Dentro de GO, abre Recetas, busca un título, abre su ficha y elige una fecha. Hoy y Semana muestran los enlaces en la tarjeta del día. La planificación queda fuera del modelo de eventos que usa Compartir. La hoja de impresión oculta fichas y enlaces. La ficha muestra la primera foto compatible. Con **Nueva receta** puedes crear una ficha de texto. **Editar receta** conserva el ID y las fotos. **Archivar receta** la retira del buscador y deja accesibles las fichas desde las fechas ya planificadas.

En la ficha elige fecha y turno (comida o cena). Puedes repetir el plato en ambos turnos. En Hoy o Semana, **Quitar** elimina solo la asignación junto a ese botón. Las fechas antiguas aparecen como **Sin turno**. Si falla la carga de planes, el buscador y las fichas siguen disponibles. Usa **Reintentar planificación** para recuperar los turnos.

## Hermes e importación privada

Mantén los archivos de entrada fuera de cualquier checkout. Desde la raíz, ejecuta la validación local de solo lectura con Python 3.

    python go/importar_mela.py --validar /ruta/privada/export.zip

El proceso recorre el ZIP sin extraerlo, comprueba identificadores únicos, campos de texto y base64 con cabecera JPEG o PNG. Solo informa del total o de un error genérico. Valida el archivo completo antes de iniciar escrituras. No verifica la decodificación completa de las imágenes. El importador conserva los saltos de línea y usa SHA-256 del ID original para obtener claves estables. Repetir la carga reemplaza documentos y objetos en las mismas rutas. Una interrupción requiere repetir la carga. No borra fotos antiguas si se reduce el número de fotos.

Para pruebas usa exclusivamente un ZIP sintético. Arranca los emuladores locales con la CLI de Firebase y una versión de Java compatible, y en otra terminal ejecuta la carga de demostración.

    firebase emulators:start --config go/demo-recetario/firebase.json --project demo-recetario --only firestore,storage
    python go/importar_mela.py --escribir-demo /ruta/temporal/ficticio.zip

La CLI del importador solo escribe en loopback con la identidad administrativa de emulación. Hermes puede reutilizar import_archive(ruta, save) en su entorno privado: el callback recibe ID opaco, campos de texto y una lista de pares (bytes, MIME). Para producción hace falta un escritor privado autorizado que suba los objetos antes del documento. Nunca guardes datos, tokens, URLs de descarga ni fotos en Git.

## Contrato y verificación pendiente

Firestore guarda title, ingredients, instructions y photoCount en go_recipes/{id}. Las recetas creadas desde GO usan `photoCount: 0` y funcionan íntegramente sin Storage. El archivo lógico añade `archived: true`. La edición envía solo los campos modificables con una precondición de versión. Un escritor externo que reemplace el documento completo puede sobrescribir cambios locales posteriores a su copia.

Las fechas locales usan AAAA-MM-DD. GO sigue leyendo los planes de dos campos (`date`, `recipeId`) en `go_recipe_plans/{fecha}_{id}`. Su lectura se conserva. Los clientes crean o actualizan planes con turno. Las nuevas asignaciones llevan también `slot` (comida o cena) y la clave `{fecha}~{slot}~{id}`. El separador queda fuera del alfabeto de los ID anteriores. Quitar una asignación usa la clave del documento leído. Los eventos del calendario se mantienen en su colección y flujo existentes. Storage guarda cada objeto en go_recipe_photos/{id}/{índice}. El navegador solicita la primera foto con el token de sesión y revoca su URL temporal al salir de la ficha.

GO autónomo usa Google y comprueba la lectura de casa_json/go_data. Dentro de Casa también admite el token del marco padre del mismo origen. El recetario solicita sus propios permisos en cada petición. Antes de activar en producción, verificar con el responsable de Firebase que ambos flujos usan el mismo conjunto autorizado de cuentas y que las reglas efectivas (incluidos permisos generales superpuestos) deniegan a visitantes y otras cuentas. Comprobar lectura/listado de ambas colecciones, creación/actualización válida de planes, alta, edición y archivo de fichas por cuentas GO, retirada de un plan, denegación de borrado de fichas y de escrituras de fotos a clientes, lectura autenticada de fotos, CORS y ausencia de URLs o tokens públicos para los objetos. La lectura de go_data por sí sola no demuestra ningún permiso de escritura. Las reglas del directorio demo-recetario son solo de emulador y usan dos identidades ficticias.

## Pruebas locales

    python go/test_importar_mela.py
    python go/test_recetario.py
    node --test go/test_*.mjs
    firebase emulators:exec --config go/demo-recetario/firebase.json --project demo-recetario --only firestore,storage "python go/test_recetario_emulador.py"

La prueba de interfaz requiere Playwright para Python y Chromium instalado con `python -m playwright install chromium`. Abre /go/ en Chromium móvil e intercepta todo el tráfico con datos sintéticos, incluidas las respuestas de identidad y Firestore. No requiere credenciales. Las pruebas de navegador y las del emulador cubren capas distintas.

## Integración privada de reglas

Los fragmentos de go/plantillas-recetario están excluidos de Pages. Integra el de Firestore dentro de match /databases/{database}/documents y conserva la función casaReader() vigente. Integra el de Storage dentro de match /b/{bucket}/o. En la copia privada sustituye los dos null por las dos direcciones autorizadas. Ambos marcadores deniegan el acceso por defecto.

Conserva las reglas existentes al integrar cada fragmento. Revisa también las coincidencias generales y recursivas: los permisos allow se acumulan. Antes de activar los cambios, verifica el conjunto completo de reglas y las dos cuentas en un entorno privado. El patrón de fecha comprueba el formato AAAA-MM-DD.

La suite base comprueba los fragmentos sin dependencias adicionales. El recorrido móvil y las pruebas de permisos se ejecutan por separado con los comandos de Pruebas locales. La suite de emuladores comprueba los permisos de dos cuentas ficticias, un visitante y una cuenta ajena. Chromium comprueba ambos turnos para un plato, retirada individual desde la agenda, apertura del plan antiguo, conservación de un evento independiente, creación, edición, archivo y recuperación tras un error temporal de planes. Los emuladores comprueban lectura, creación de fichas sin foto, edición de texto, archivo, escritura y retirada de planes por turno, lectura de planes antiguos y denegaciones de acceso y de escritura de fotos. Estas pruebas usan datos sintéticos y no ejercitan el calendario Mela ni el escritor de Hermes.

La suite Node prueba búsqueda, turnos, enlaces y visibilidad por sesión sin red. El recorrido Playwright es manual: ejecútalo con `python go/test_recetario.py` tras instalar Chromium.

## Orden de despliegue

1. Integra los fragmentos en la copia privada de las reglas vigentes, conserva las reglas de otras rutas y revisa los permisos acumulados. Ejecuta la prueba de emuladores.
2. Publica primero las reglas privadas de Firestore y Storage por el procedimiento autorizado. Verifica los permisos efectivos para las cuentas de GO y para visitantes.
3. Publica después el front que utiliza las nuevas escrituras.
