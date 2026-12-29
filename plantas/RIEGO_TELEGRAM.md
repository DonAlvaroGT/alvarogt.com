# Botones del aviso de riego (solo local)

Desactivados de serie. Fusionar esta PR no instala ni activa nada. No publicar estos ficheros ni usar credenciales de pruebas contra producción.

## Comprobación del gateway

En el gateway existente (Hermes `e84079c3952`), `hermes_cli/plugins_context.py` expone `register_platform_handler("telegram", factory)`. En `plugins/platforms/telegram/adapter.py`, el adaptador conecta la factoría a su `Application` antes del capturador genérico de callbacks; el polling existente ya consume `callback_query`. Es la API nativa documentada en [Register native platform handlers](https://hermes-agent.nousresearch.com/docs/developer-guide/plugins#register-native-platform-handlers-any-platform). Se usa esta API por ser la disponible en esa instalación (API heredada en la documentación actual). No hay turno de IA, segundo receptor, webhook, parche al gateway ni nuevo cron.

El cron existente ejecuta el aviso original en el mismo Python, sin cambiar el fichero ni sus frases, y observa qué documentos generan frase. Pasa por el mismo bot y chat sin tema. Si hay botones, el script nuevo envía el texto mediante `sendMessage`, guarda la identidad devuelta y adjunta el teclado con `editMessageReplyMarkup`. Así nunca se publica un botón antes de conservar el aviso al que pertenece. El cron no reenvía el texto porque el script no lo escribe en stdout en esta rama. Si está desactivado o no hay botones válidos, el texto sigue saliendo por stdout y Hermes lo entrega como siempre. El texto y el envoltorio configurado se mantienen; las archivadas no tienen botón aunque el aviso original las mencione.

El gateway responde a la pulsación antes de acceder a Firestore. Valida usuario, chat, bot, mensaje, fecha devuelta al enviar, planta incluida en ese aviso y caducidad de siete días en SQLite local. Usa solo `plantas_casa/{id}` y la misma cuenta autorizada que `seed_planta.py`. Solo cambia `ultimo_riego` e `historial` en un PATCH condicionado a `updateTime`. Si hubo riego a partir del segundo del aviso, si la planta está archivada, si falta el documento o si el PATCH no está confirmado, no cambia el botón. Tras un conflicto relee (máximo tres intentos). Si Telegram no confirma la edición tras un PATCH confirmado, otra pulsación puede reintentar la edición sin volver a regar. Si Firestore no confirma el PATCH, no se presume éxito: el GET de la siguiente pulsación protege frente a duplicados, aunque el botón no llegue a mostrar la marca. Si el envío del aviso falla de forma ambigua, no repetirlo sin comprobar primero el chat.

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

4. Valida la instalación local del plugin; activa `enabled` y `hermes plugins enable riego-telegram` en ese perfil. Reinicia el gateway supervisado fuera de la franja del aviso y comprueba que conecta Telegram sin errores y que el log indica `Wired native handlers from plugin 'riego-telegram'`. Solo después cambia la entrada del mismo job con `hermes cron edit "$JOB_ID" --script riego_telegram.py`. Comprueba en `hermes cron list` que siguen el horario y destino originales y `no_agent`. No instales otro job. La primera verificación real, si se autoriza, es observar el siguiente aviso ordinario, no un envío de prueba ni un riego ficticio en producción.

## Vuelta atrás

1. Restaura únicamente la entrada del job: `hermes cron edit "$JOB_ID" --script plantas_riego_aviso.py`. Comprueba horario y destino en `hermes cron list`.
2. Pon `enabled: false` (los botones antiguos dejan de escribir sin esperar al reinicio), ejecuta `hermes plugins disable riego-telegram` y reinicia el gateway para retirar el manejador ya cargado. No borres ni reviertas riegos confirmados. Puedes archivar la base SQLite local; no se necesita para volver al aviso original. No hay que tocar la web ni Firestore para revertir.

## Pruebas

`python3 -m unittest -v plantas/test_riego_telegram.py` usa avisos, usuarios, respuestas REST y pulsaciones ficticios. El workflow ejecuta esa suite junto a las originales con HOME limpio y namespace sin red. `_config.yml` excluye el módulo, pruebas, manifiesto y esta guía de Pages.
