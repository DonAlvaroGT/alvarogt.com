# Botones del aviso de riego (solo local)

Desactivados de serie. Fusionar esta PR no instala ni activa nada. No publicar estos ficheros ni usar credenciales de pruebas contra producción.

## Comprobación del gateway

En el gateway existente (Hermes `e84079c3952`), `hermes_cli/plugins_context.py` expone `register_platform_handler("telegram", factory)`. En `plugins/platforms/telegram/adapter.py`, el adaptador conecta la factoría a su `Application` antes del capturador genérico de callbacks; el polling existente ya consume `callback_query`. Es la API nativa documentada en [Register native platform handlers](https://hermes-agent.nousresearch.com/docs/developer-guide/plugins#register-native-platform-handlers-any-platform). Se usa esta API por ser la disponible en esa instalación (API heredada en la documentación actual). No hay turno de IA, segundo receptor, webhook, parche al gateway ni nuevo cron.

## Recorrido del aviso, revisado en solo lectura

`plantas_riego_aviso.py` toma la fecha de Madrid y consulta la máxima prevista. Usa el intervalo de verano si se alcanza el umbral de calor o la fecha cae en la temporada de verano; si no, usa el de invierno. `load_plantas` devuelve la lista de documentos REST (`name` con la ruta del documento y `fields` con tipos Firestore). El bucle lee nombre, último riego e intervalo. Omite las fechas no calculables, suma el intervalo a la fecha local del último riego y, en la ventana de dos días antes a uno después, añade una frase al aviso. Respeta el orden recibido, título, enlace y salto de línea final. Sin frases no escribe nada, salvo en `--prueba`. El aviso original no filtra archivadas ni pagina la lista; esta PR no cambia ese recorrido.

La variante preparada en `riego_telegram.py` usa las funciones originales de lectura, fecha y frase sin editar el script. Al formar cada frase conserva expresamente su par ID/nombre. No intercepta cargas, no usa el último documento leído y no busca por nombre. Antes de enviar exige correspondencia de todas las frases, ruta e ID válidos y ningún ID repetido. Nombres iguales con IDs distintos se distinguen por el número de la frase; las archivadas conservan el texto pero no llevan botón. Si falla la correspondencia, no cabe el teclado con sus resultados, no hay botones válidos o falta el cableado local, emite el aviso sin botones por stdout. La prueba de paridad compara los bytes, también con documentos cargados por completo y reordenados.

El emisor envía el texto con el mismo bot y chat sin tema, guarda la identidad devuelta por `sendMessage` y solo entonces añade el teclado. En esa rama no escribe el aviso en stdout. Si Telegram devuelve un error ambiguo de envío, comprueba el chat antes de repetir: no se reenvía automáticamente.

## Qué ocurre al pulsar

- Antes de Firestore se valida el usuario permitido, chat, bot, ID y fecha del mensaje, planta del aviso y caducidad de siete días en SQLite. Un aviso inválido o desactivado no se modifica.
- `water` distingue riego confirmado, planta ya regada después del aviso, inexistente/archivada y fallo. Solo cambia `ultimo_riego` e `historial` con un PATCH condicionado a `updateTime`; relee tras conflicto (hasta tres intentos). Si encuentra un riego desde el aviso, no escribe. Si un PATCH se aplicó pero se perdió la respuesta, el GET del reintento lo detecta sin volver a regar.
- Cada pulsación intenta una sola `answerCallbackQuery`: con el resultado real si llega en 1,5 s; si se acaba el plazo tras validar el aviso, con una respuesta provisional. En este último caso el resultado se añade al propio mensaje, sin enviar otro. El gateway relee el estado y serializa las ediciones para conservar los otros botones y sus resultados. Se marca tanto «confirmada» como «ya regada»; en fallo el botón se conserva y se pide volver a pulsar. Si Telegram falla al editar, otra pulsación puede recuperar la marca guardada sin repetir el riego.

## Activación (solo tras fusión y con permiso de Álvaro)

El emisor solo toma la ruta con botones si el plugin ha registrado ese bot/chat en el estado local y el PID registrado sigue vivo. Sin ese registro, conserva la entrega original por stdout. Es una comprobación local de cableado, no una prueba de conectividad con Telegram.

1. En el host del gateway de Marge, usa el mismo `HERMES_HOME` y el comando `hermes` de su servicio. Anota el job existente, su nombre/ID, `deliver` (chat sin tema), horario, `no_agent`, intérprete y el aspecto del aviso previo. Confirma la API anterior y que el intérprete del gateway puede importar `google.auth` y `requests`. Usa el mismo fichero privado de la cuenta del seed. No lances el cron manualmente.
2. Desde el checkout fusionado, copia `plantas/riego_telegram.py` a `$HERMES_HOME/scripts/riego_telegram.py` (modo 700); no reemplaces `plantas_riego_aviso.py`. Crea `$HERMES_HOME/plugins/riego-telegram/`, copia el mismo módulo como `__init__.py` y `plantas/riego_telegram_plugin/plugin.yaml` como `plugin.yaml`. Copia, no enlaces simbólicos al script del cron: Hermes exige que se resuelva bajo `scripts/`.
3. Crea `$HERMES_HOME/riego-telegram/` (700), con `config.json` (600). Ejemplo ficticio; reemplaza valores solo en local, sin escribir el token en el terminal, Git ni Telegram. `bot_token` debe ser el del adaptador de Marge: la factoría no se registra si no coincide. `wrap_response` debe reflejar el ajuste vigente del job o `cron.wrap_response` (por defecto `true`); `notify` debe reflejar `cron.delivery.notify` (por defecto `true`). No cambies ajustes de otros jobs.

```json
{
  "enabled": false,
  "bot_token": "123456:ficticio",
  "chat_id": -123456,
  "user_ids": [12345],
  "cron_name": "nombre del job existente",
  "cron_id": "id-local-del-job",
  "wrap_response": true,
  "notify": true
}
```

4. Valida la instalación local del plugin; activa `enabled` y `hermes plugins enable riego-telegram` en ese perfil. Reinicia el gateway supervisado fuera de la franja del aviso y comprueba que conecta Telegram sin errores y que el log indica `Wired native handlers from plugin 'riego-telegram'`. Solo después cambia la entrada del mismo job con `hermes cron edit "$JOB_ID" --script riego_telegram.py`. Comprueba en `hermes cron list` que siguen el horario y destino originales y `no_agent`. No instales otro job. El almacén nuevo no reutiliza avisos de versiones experimentales; deben responder como caducados/desconocidos. La primera verificación real, si se autoriza, es observar el siguiente aviso ordinario, no un envío de prueba ni un riego ficticio en producción.

## Vuelta atrás

1. Restaura únicamente la entrada del job: `hermes cron edit "$JOB_ID" --script plantas_riego_aviso.py`. Comprueba horario y destino en `hermes cron list`.
2. Pon `enabled: false` (los botones antiguos dejan de escribir sin esperar al reinicio), ejecuta `hermes plugins disable riego-telegram` y reinicia el gateway para retirar el manejador ya cargado. No borres ni reviertas riegos confirmados. Puedes archivar la base SQLite local; no se necesita para volver al aviso original. No hay que tocar la web ni Firestore para revertir.

## Pruebas

`python3 -m unittest -v plantas/test_riego_telegram.py` usa el recorrido de referencia en `testdata/riego_telegram_fixture.py` y avisos, usuarios, respuestas REST y pulsaciones ficticios. El mismo contraste se puede hacer con el original local en solo lectura usando `RIEGO_PARITY_SCRIPT` dentro del entorno sin red; nunca usa sus credenciales. El workflow ejecuta esa suite junto a las originales con HOME limpio y namespace sin red. `_config.yml` excluye el módulo, pruebas, manifiesto y esta guía de Pages.
