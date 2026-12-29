"""Pruebas sin credenciales ni red; Telegram, REST y aviso original ficticios."""
import asyncio
import io
import json
from contextlib import redirect_stdout
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace as NS
import unittest
from unittest.mock import AsyncMock, Mock, patch
from urllib.parse import parse_qs, urlsplit

from plantas import riego_telegram as r

SENT = datetime(2026, 1, 2, 12, tzinfo=timezone.utc)
NOW = SENT + timedelta(seconds=5)
KEY = (123, -456, 8)
NAME = r.BASE.split("/v1/")[1] + "/lavanda"
TEXT = '🌿 **Marge**\n\nHoy toca regar el Lavanda & Sol.\n\n[Plantas](https://alvarogt.com/plantas/)\n'


def value(dt):
    return {"timestampValue": dt.isoformat().replace("+00:00", "Z")}


def doc():
    return {"name": NAME, "updateTime": "2026-01-02T09:00:00.123456789Z", "fields": {
        "nombre": {"stringValue": "Lavanda"}, "ultimo_riego": value(SENT - timedelta(days=1)),
        "historial": {"arrayValue": {"values": []}},
    }}


def confirmed(body):
    return {"name": NAME, "updateTime": NOW.isoformat(), **body}


def plants():
    return {"lavanda": {"name": "Lavanda & Sol", "done": False}, "romero": {"name": "Romero", "done": False}}


class Firestore(unittest.TestCase):
    def run_water(self, api):
        return r.water("lavanda", SENT, api=api, token=lambda: "ficticio", clock=lambda: NOW)

    def test_patch_exacto_no_crea_y_conserva_los_20_ultimos(self):
        d = doc()
        past = [value(SENT - timedelta(days=i)) for i in range(1, 26)]
        d["fields"]["historial"]["arrayValue"]["values"] = past
        api = Mock(side_effect=lambda method, url, body=None, headers=None: d if method == "GET" else confirmed(body))
        self.assertTrue(self.run_water(api))
        first, second = api.call_args_list
        self.assertEqual(first.args, ("GET", r.BASE + "/lavanda"))
        self.assertEqual(first.kwargs, {"headers": {"Authorization": "Bearer ficticio"}})
        method, url, data = second.args
        self.assertEqual(method, "PATCH")
        base, _, query = url.partition("?")
        self.assertEqual(base, r.BASE + "/lavanda")
        self.assertEqual(parse_qs(query), {"updateMask.fieldPaths": ["ultimo_riego", "historial"],
                                           "currentDocument.updateTime": [d["updateTime"]]})
        self.assertEqual(set(data["fields"]), {"ultimo_riego", "historial"})
        fields = data["fields"]
        self.assertEqual(fields["historial"]["arrayValue"]["values"], past[:19][::-1] + [fields["ultimo_riego"]])
        self.assertEqual(r.timestamp(fields["ultimo_riego"]["timestampValue"]), NOW)

    def test_no_escribe_archivadas_ausentes_o_regadas(self):
        for fields in ({"archivada": {"booleanValue": True}}, {"archivada": {"booleanValue": 0}},
                       {"ultimo_riego": value(SENT)}, {"ultimo_riego": value(NOW)},
                       {"historial": {"arrayValue": {"values": [value(NOW)]}}}):
            with self.subTest(fields=fields):
                d = doc()
                d["fields"].update(fields)
                api = Mock(return_value=d)
                self.assertFalse(self.run_water(api))
                self.assertEqual(api.call_count, 1)
        api = Mock(side_effect=r.HTTPError(404))
        self.assertFalse(self.run_water(api))
        self.assertEqual(api.call_count, 1)

    def test_conflicto_relee_y_respeta_riego_o_archivo_concurrente(self):
        for fields in ({"ultimo_riego": value(NOW)}, {"archivada": {"booleanValue": True}}):
            with self.subTest(fields=fields):
                after = doc()
                after["fields"].update(fields)
                api = Mock(side_effect=[doc(), r.HTTPError(400, "FAILED_PRECONDITION"), after])
                self.assertFalse(self.run_water(api))
                self.assertEqual([c.args[0] for c in api.call_args_list], ["GET", "PATCH", "GET"])

    def test_conflicto_por_otro_cambio_reintenta_sobre_lectura_fresca(self):
        after = doc()
        after["updateTime"] = "2026-01-02T11:00:00Z"
        after["fields"]["historial"]["arrayValue"]["values"] = [value(SENT - timedelta(hours=2))]
        results = iter([doc(), r.HTTPError(409, "ABORTED"), after])

        def rest(method, url, body=None, **kw):
            result = next(results, None)
            if isinstance(result, Exception):
                raise result
            return result or confirmed(body)

        api = Mock(side_effect=rest)
        self.assertTrue(self.run_water(api))
        retry = api.call_args
        self.assertEqual(parse_qs(urlsplit(retry.args[1]).query)["currentDocument.updateTime"], [after["updateTime"]])
        self.assertEqual(retry.args[2]["fields"]["historial"]["arrayValue"]["values"][0], value(SENT - timedelta(hours=2)))

    def test_conflicto_agotado_y_borrado_entre_get_y_patch(self):
        api = Mock(side_effect=[doc(), r.HTTPError(412)] * 3)
        self.assertFalse(self.run_water(api))
        self.assertEqual(api.call_count, 6)
        api = Mock(side_effect=[doc(), r.HTTPError(404)])
        self.assertFalse(self.run_water(api))
        self.assertEqual(api.call_count, 2)

    def test_malformado_ambiguo_o_no_autorizado_no_confirma(self):
        for reply, error in (({}, ValueError), (TimeoutError(), TimeoutError), (r.HTTPError(403), r.HTTPError)):
            with self.subTest(reply=reply):
                api = Mock(side_effect=[doc(), reply])
                with self.assertRaises(error):
                    self.run_water(api)
                self.assertEqual(api.call_count, 2)
        invalid = doc()
        invalid["updateTime"] = ""
        api = Mock(return_value=invalid)
        with self.assertRaises(ValueError):
            self.run_water(api)
        self.assertEqual(api.call_count, 1)


class Fixtures:
    def setUp(self):
        tmp = TemporaryDirectory()
        getattr(self, "addCleanup")(tmp.cleanup)
        self.root = Path(tmp.name)
        self.cfg = r.Config(KEY[1], frozenset({21}), "123:ficticio", self.root / "state.db", "Riego", "job", True, True)
        self.store = r.Store(self.cfg.state)


class Aviso(Fixtures, unittest.TestCase):
    def setup_cron(self):
        folder = self.root / "riego-telegram"
        folder.mkdir(mode=0o700)
        path = folder / "config.json"
        path.write_text(json.dumps({"enabled": True, "chat_id": KEY[1], "user_ids": [21], "bot_token": "123:ficticio",
                                    "cron_name": "Riego", "cron_id": "job", "wrap_response": True, "notify": True}))
        path.chmod(0o600)
        cron = self.root / "cron"
        cron.mkdir()
        (cron / "jobs.json").write_text(json.dumps({"jobs": [{"id": "job", "name": "Riego", "no_agent": True,
                                "script": "riego_telegram.py", "deliver": f"telegram:{KEY[1]}"}]}))
        return path

    def test_desactivado_conserva_stdout_sin_telegram(self):
        out, api = io.StringIO(), Mock()
        with patch.object(r, "notice", return_value=(TEXT, plants())), patch.object(r.sys, "argv", ["cron"]), redirect_stdout(out):
            r.main(self.root, api)
        self.assertEqual(out.getvalue(), TEXT)
        api.assert_not_called()

    def test_config_privada_y_ruta_exacta_sin_temas(self):
        path = self.setup_cron()
        cfg = r.config(self.root)
        r.check_route(self.root, cfg)
        job = self.root / "cron/jobs.json"
        job.write_text(job.read_text().replace(f"telegram:{KEY[1]}", f"telegram:{KEY[1]}:1"))
        with self.assertRaises(ValueError):
            r.check_route(self.root, cfg)
        path.chmod(0o644)
        with self.assertRaises(ValueError):
            r.config(self.root)

    def test_original_conservado_botones_solo_elegibles_no_archivadas(self):
        script = self.root / "plantas_riego_aviso.py"
        script.write_text('''
import sys
from pathlib import Path
prefix = "''' + NAME.rsplit("/", 1)[0] + '''/"
def load_plantas():
    return [{"name": prefix + p, "fields": f} for p, f in (
        ("lavanda", {}), ("archivada", {"archivada": {"booleanValue": True}}),
        ("lejos", {}), ("ñ", {}), ("a" * 57, {}))]
def frase(left, name):
    return f"Hoy toca regar el {name}."
def main():
    print("🌿 **Marge**\\n")
    for doc in load_plantas():
        name = doc["name"].split("/")[-1]
        if name != "lejos":
            print(frase(0, name))
    print("\\n[Plantas](https://alvarogt.com/plantas/)")
    return 0
if __name__ == "__main__":
    sys.exit(main())
''')
        import subprocess
        expected = subprocess.check_output([r.sys.executable, str(script)], text=True)
        text, entries = r.notice(script)
        self.assertEqual(text, expected)
        self.assertEqual(list(entries), ["lavanda"])
        self.assertEqual(len(r.button_data("a" * 56).encode()), 64)
        for plant in ("a" * 57, "ñ", "../romero", "a\n", ""):
            with self.assertRaises(ValueError):
                r.button_data(plant)

    def test_envio_identidad_confirmada_antes_de_activar_teclado(self):
        def rest(method, url, payload):
            if url.endswith("/editMessageReplyMarkup"):
                self.assertEqual(self.store.get(KEY, NOW.timestamp()), (SENT, plants()))
                return {"ok": True, "result": True}
            return {"ok": True, "result": {"chat": {"id": KEY[1]}, "from": {"id": KEY[0]},
                                            "message_id": KEY[2], "date": int(SENT.timestamp())}}
        api = Mock(side_effect=rest)
        r.send_notice(TEXT, plants(), self.cfg, self.store, api)
        send, edit = [c.args for c in api.call_args_list]
        self.assertEqual(send[2]["chat_id"], KEY[1])
        self.assertFalse(send[2]["disable_notification"])
        self.assertNotIn("reply_markup", send[2])
        self.assertEqual(send[2]["text"], 'Cronjob Response: Riego\n(job_id: job)\n-------------\n\n'
                         '🌿 <b>Marge</b>\n\nHoy toca regar el Lavanda &amp; Sol.\n\n'
                         '<a href="https://alvarogt.com/plantas/">Plantas</a>\n\n'
                         'To stop or manage this job, send me a new message (e.g. "stop reminder Riego").')
        self.assertEqual(edit[2]["reply_markup"], r.keyboard(plants()))
        self.assertEqual(edit[2]["message_id"], KEY[2])

    def test_envio_otro_bot_o_error_no_activa_botones(self):
        for response in ({"ok": False}, {"ok": True, "result": {"chat": {"id": KEY[1]}, "from": {"id": 88}}}):
            api = Mock(return_value=response)
            with self.assertRaises((ValueError, RuntimeError)):
                r.send_notice(TEXT, plants(), self.cfg, self.store, api)
            self.assertEqual(api.call_count, 1)
            self.assertIsNone(self.store.get(KEY, NOW.timestamp()))

    def test_cron_activo_sin_stdout_para_no_duplicar(self):
        self.setup_cron()
        cfg = r.config(self.root)
        r.Store(cfg.state).announce_gateway(cfg)
        with patch.object(r, "notice", return_value=(TEXT, plants())), patch.object(r, "send_notice") as sender, \
             patch.object(r.sys, "argv", ["cron"]), redirect_stdout(io.StringIO()) as out:
            r.main(self.root, Mock())
        sender.assert_called_once()
        self.assertEqual(out.getvalue(), "")

    def test_cron_sin_el_mismo_gateway_conserva_la_entrega_original(self):
        self.setup_cron()
        cfg = r.config(self.root)
        store = r.Store(cfg.state)
        self.assertFalse(store.wired(cfg))
        with patch.object(r.os, "getpid", return_value=12345):
            store.announce_gateway(cfg)
        api = Mock()
        with patch.object(r.os, "kill", side_effect=ProcessLookupError), \
             patch.object(r, "notice", return_value=(TEXT, plants())), \
             patch.object(r.sys, "argv", ["cron"]), redirect_stdout(io.StringIO()) as out:
            r.main(self.root, api)
        self.assertEqual(out.getvalue(), TEXT)
        api.assert_not_called()


class Pulsacion(Fixtures, unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        super().setUp()
        self.store.put(KEY, int(SENT.timestamp()), plants())
        self.write = Mock(return_value=True)
        self.cb = r.make_callback(self.cfg, self.store, lambda k: k, self.write, lambda: NOW)

    def query(self, plant="lavanda", user=21, chat=KEY[1], bot=KEY[0], msg=KEY[2], date=SENT, inline=None):
        return NS(data=r.PREFIX + plant, from_user=NS(id=user), inline_message_id=inline,
                  message=NS(chat=NS(id=chat), from_user=NS(id=bot), message_id=msg, date=date),
                  answer=AsyncMock(), edit_message_reply_markup=AsyncMock())

    async def press(self, query):
        await self.cb(NS(callback_query=query), None)
        query.answer.assert_awaited_once()

    async def test_usuario_chat_bot_mensaje_fecha_y_planta_no_confiables(self):
        for kwargs in ({"user": 22}, {"chat": -2}, {"bot": 7}, {"msg": 9}, {"date": NOW}, {"inline": "x"},
                       {"plant": "falsa"}, {"plant": "a" * 57}, {"plant": "../lavanda"}):
            with self.subTest(kwargs=kwargs):
                query = self.query(**kwargs)
                await self.press(query)
                query.edit_message_reply_markup.assert_not_awaited()
        self.write.assert_not_called()

    async def test_mensaje_ausente_e_inaccesible_se_responde(self):
        for msg in (None, NS(chat=NS(id=KEY[1]))):
            query = self.query()
            query.message = msg
            await self.press(query)
            query.edit_message_reply_markup.assert_not_awaited()
        self.write.assert_not_called()

    async def test_caducado_no_escribe(self):
        self.cb = r.make_callback(self.cfg, self.store, lambda k: k, self.write,
                                  lambda: SENT + timedelta(seconds=r.MAX_AGE + 1))
        query = self.query()
        await self.press(query)
        self.write.assert_not_called()
        query.edit_message_reply_markup.assert_not_awaited()

    async def test_solo_escritura_confirmada_cambia_su_boton(self):
        query = self.query()
        await self.press(query)
        self.write.assert_called_once_with("lavanda", SENT)
        old = r.keyboard(plants())["inline_keyboard"]
        actual = query.edit_message_reply_markup.call_args.kwargs["reply_markup"]["inline_keyboard"]
        self.assertEqual(actual[1], old[1])
        self.assertEqual(actual[0][0]["callback_data"], old[0][0]["callback_data"])
        self.assertTrue(actual[0][0]["text"].startswith("✓"))

    async def test_ya_regada_o_fallo_no_cambia_teclado(self):
        for outcome in (False, TimeoutError()):
            if outcome is False:
                self.write.return_value = False
            else:
                self.write.side_effect = outcome
            query = self.query()
            await self.press(query)
            query.edit_message_reply_markup.assert_not_awaited()
        self.assertEqual(self.store.get(KEY, NOW.timestamp()), (SENT, plants()))

    async def test_doble_pulsacion_y_otro_boton_no_pisan(self):
        a, b, c = self.query(), self.query(), self.query(plant="romero")
        await asyncio.gather(*(self.press(query) for query in (a, b, c)))
        self.assertCountEqual([call.args for call in self.write.call_args_list], [("lavanda", SENT), ("romero", SENT)])
        self.assertTrue(all(entry["done"] for entry in self.store.get(KEY, NOW.timestamp())[1].values()))
        self.assertTrue(all(row[0]["text"].startswith("✓") for row in
                            c.edit_message_reply_markup.call_args.kwargs["reply_markup"]["inline_keyboard"]))

    async def test_reintentar_edicion_no_vuelve_a_regar(self):
        fail = self.query()
        fail.edit_message_reply_markup.side_effect = TimeoutError()
        await self.press(fail)
        retry = self.query()
        await self.press(retry)
        self.write.assert_called_once()
        retry.edit_message_reply_markup.assert_awaited_once()

    async def test_fallo_answer_no_escribe(self):
        query = self.query()
        query.answer.side_effect = TimeoutError()
        await self.press(query)
        self.write.assert_not_called()
        query.edit_message_reply_markup.assert_not_awaited()


    async def test_desactivar_en_local_corta_botones_ya_cargados(self):
        self.cb = r.make_callback(self.cfg, self.store, lambda k: k, self.write, lambda: NOW, enabled=lambda: False)
        query = self.query()
        await self.press(query)
        self.write.assert_not_called()
        query.edit_message_reply_markup.assert_not_awaited()


class Plugin(Fixtures, unittest.TestCase):
    def test_solo_registro_nativo_y_mismo_bot(self):
        ctx = Mock()
        app = Mock()
        telegram = NS(InlineKeyboardMarkup=NS(de_json=Mock()))
        factory = Mock()
        with patch.object(r, "config", return_value=self.cfg), patch.dict(r.sys.modules, {
                "telegram": telegram, "telegram.ext": NS(CallbackQueryHandler=factory)}):
            r.register(ctx)
            ctx.register_platform_handler.assert_called_once()
            platform, wire = ctx.register_platform_handler.call_args.args
            self.assertEqual(platform, "telegram")
            wire(app, NS(config=NS(token="otro")))
            app.add_handler.assert_not_called()
            wire(app, NS(config=NS(token=self.cfg.token)))
            pattern = factory.call_args.kwargs["pattern"]
            self.assertTrue(pattern.search(r.PREFIX + "lavanda"))
            self.assertIsNone(pattern.search("approve:1"))
            app.add_handler.assert_called_once_with(factory.return_value)

    def test_plugin_desactivado_no_registra(self):
        with patch.object(r, "config", return_value=None):
            ctx = Mock()
            r.register(ctx)
            self.assertEqual(ctx.mock_calls, [])


if __name__ == "__main__":
    unittest.main()
