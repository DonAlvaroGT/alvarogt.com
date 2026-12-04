# Recetario de GO

Dentro de GO, abre Recetas, busca un título, abre su ficha y elige una fecha. Hoy y Semana muestran los enlaces en la tarjeta del día. La planificación queda fuera del modelo de eventos que usa Compartir. La hoja de impresión oculta fichas y enlaces. La ficha muestra la primera foto compatible.

## Hermes e importación privada

Mantén los archivos de entrada fuera de cualquier checkout. Desde la raíz, ejecuta la validación local de solo lectura con Python 3.

    python go/importar_mela.py --validar /ruta/privada/export.zip

El proceso recorre el ZIP sin extraerlo, comprueba identificadores únicos, campos de texto y base64 con cabecera JPEG o PNG. Solo informa del total o de un error genérico. Valida el archivo completo antes de iniciar escrituras. No verifica la decodificación completa de las imágenes. El importador conserva los saltos de línea y usa SHA-256 del ID original para obtener claves estables. Repetir la carga reemplaza documentos y objetos en las mismas rutas. Una interrupción requiere repetir la carga. No borra fotos antiguas si se reduce el número de fotos.

Para pruebas usa exclusivamente un ZIP sintético. Arranca los emuladores locales con la CLI de Firebase y una versión de Java compatible, y en otra terminal ejecuta la carga de demostración.

    firebase emulators:start --config go/demo-recetario/firebase.json --project demo-recetario --only firestore,storage
    python go/importar_mela.py --escribir-demo /ruta/temporal/ficticio.zip

La CLI del importador solo escribe en loopback con la identidad administrativa de emulación. Hermes puede reutilizar import_archive(ruta, save) en su entorno privado: el callback recibe ID opaco, campos de texto y una lista de pares (bytes, MIME). Para producción hace falta un escritor privado autorizado que suba los objetos antes del documento. Nunca guardes datos, tokens, URLs de descarga ni fotos en Git.

## Contrato y verificación pendiente

Firestore guarda title, ingredients, instructions y photoCount en go_recipes/{id}. Las fechas locales se guardan como AAAA-MM-DD en go_recipe_plans/{fecha}_{id}, con date y recipeId. Storage guarda cada objeto en go_recipe_photos/{id}/{índice}. El navegador solicita la primera foto con el token de sesión y revoca su URL temporal al salir de la ficha.

GO autónomo usa Google y comprueba la lectura de casa_json/go_data. Dentro de Casa también admite el token del marco padre del mismo origen. El recetario solicita sus propios permisos en cada petición. Antes de activar en producción, verificar con el responsable de Firebase que ambos flujos usan el mismo conjunto autorizado de cuentas y que las reglas efectivas (incluidos permisos generales superpuestos) deniegan a visitantes y otras cuentas. Comprobar lectura/listado de ambas colecciones, creación/actualización válida de planes, denegación de escrituras de recetas y fotos a clientes, lectura autenticada de fotos, CORS y ausencia de URLs o tokens públicos para los objetos. La lectura de go_data por sí sola no demuestra ningún permiso de escritura. Las reglas del directorio demo-recetario son solo de emulador y usan dos identidades ficticias.

## Pruebas locales

    python go/test_importar_mela.py
    python go/test_recetario.py
    node --test go/test_*.mjs
    firebase emulators:exec --config go/demo-recetario/firebase.json --project demo-recetario --only firestore,storage "python go/test_recetario_emulador.py"

La prueba de interfaz requiere Playwright para Python y Chromium instalado con `python -m playwright install chromium`. Abre /go/ en Chromium móvil e intercepta todo el tráfico con datos sintéticos, incluidas las respuestas de identidad y Firestore. No requiere credenciales. Las pruebas de navegador y las del emulador cubren capas distintas.

## Integración privada de reglas

Los fragmentos de go/plantillas-recetario están excluidos de Pages. Integra el de Firestore dentro de match /databases/{database}/documents y conserva la función casaReader() vigente. Integra el de Storage dentro de match /b/{bucket}/o. En la copia privada sustituye los dos null por las dos direcciones autorizadas. Ambos marcadores deniegan el acceso por defecto.

Conserva las reglas existentes al integrar cada fragmento. Revisa también las coincidencias generales y recursivas: los permisos allow se acumulan. Antes de activar los cambios, verifica el conjunto completo de reglas y las dos cuentas en un entorno privado. El patrón de fecha comprueba el formato AAAA-MM-DD.

La suite base comprueba los fragmentos sin dependencias adicionales. El recorrido móvil y las pruebas de permisos se ejecutan por separado con los comandos de Pruebas locales. La suite de emuladores comprueba los permisos de dos cuentas ficticias, un visitante y una cuenta ajena. Comprueba los documentos de planes, las referencias a recetas existentes y los permisos de fotos individuales.
