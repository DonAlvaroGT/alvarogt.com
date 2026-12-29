"""Pruebas sin credenciales ni red; Telegram, REST y aviso original ficticios."""
import asyncio
import io
import json
import os
import threading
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
FIXTURE = Path(__file__).resolve().parents[1] / "testdata/riego_telegram_fixture.py"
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
        self.assertIs(self.run_water(api), r.Outcome.CONFIRMED)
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
                self.assertIs(self.run_water(api), r.Outcome.MISSING if "archivada" in fields else r.Outcome.ALREADY)
                self.assertEqual(api.call_count, 1)
        api = Mock(side_effect=r.HTTPError(404))
        self.assertIs(self.run_water(api), r.Outcome.MISSING)
        self.assertEqual(api.call_count, 1)

    def test_conflicto_relee_y_respeta_riego_o_archivo_concurrente(self):
        for fields in ({"ultimo_riego": value(NOW)}, {"archivada": {"booleanValue": True}}):
            with self.subTest(fields=fields):
                after = doc()
                after["fields"].update(fields)
                api = Mock(side_effect=[doc(), r.HTTPError(400, "FAILED_PRECONDITION"), after])
                self.assertIs(self.run_water(api), r.Outcome.MISSING if "archivada" in fields else r.Outcome.ALREADY)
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
        self.assertIs(self.run_water(api), r.Outcome.CONFIRMED)
        retry = api.call_args
        self.assertEqual(parse_qs(urlsplit(retry.args[1]).query)["currentDocument.updateTime"], [after["updateTime"]])
        self.assertEqual(retry.args[2]["fields"]["historial"]["arrayValue"]["values"][0], value(SENT - timedelta(hours=2)))

    def test_patch_aplicado_con_timeout_se_reintenta_sin_segundo_riego(self):
        d = doc()
        def rest(method, url, body=None, **kw):
            if method == "GET":
                return d
            d["fields"].update(body["fields"])
            raise TimeoutError("Se perdió la respuesta después del PATCH")
        api = Mock(side_effect=rest)
        self.assertIs(self.run_water(api), r.Outcome.FAILURE)
        self.assertIs(self.run_water(api), r.Outcome.ALREADY)
        self.assertEqual([call.args[0] for call in api.call_args_list], ["GET", "PATCH", "GET"])
        self.assertEqual(len(d["fields"]["historial"]["arrayValue"]["values"]), 1)

    def test_conflicto_agotado_y_borrado_entre_get_y_patch(self):
        api = Mock(side_effect=[doc(), r.HTTPError(412)] * 3)
        self.assertIs(self.run_water(api), r.Outcome.FAILURE)
        self.assertEqual(api.call_count, 6)
        api = Mock(side_effect=[doc(), r.HTTPError(404)])
        self.assertIs(self.run_water(api), r.Outcome.MISSING)
        self.assertEqual(api.call_count, 2)

    def test_malformado_ambiguo_o_no_autorizado_no_confirma(self):
        for reply in ({}, TimeoutError(), r.HTTPError(403)):
            with self.subTest(reply=reply):
                api = Mock(side_effect=[doc(), reply])
                self.assertIs(self.run_water(api), r.Outcome.FAILURE)
                self.assertEqual(api.call_count, 2)
        invalid = doc()
        invalid["updateTime"] = ""
        api = Mock(return_value=invalid)
        self.assertIs(self.run_water(api), r.Outcome.FAILURE)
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

    def notice_fixture(self, docs, *, heat=None, prueba=False, today=SENT.date()):
        path = Path(os.environ.get("RIEGO_PARITY_SCRIPT", FIXTURE))
        original = r.read_original(path)

        class Frozen(datetime):
            @classmethod
            def now(cls, tz=None):
                return cls(today.year, today.month, today.day, 12, tzinfo=tz)

        # Las dos rutas reciben los mismos REST docs, ya cargados por completo.
        original.datetime = Frozen
        original.max_madrid_hoy = Mock(return_value=heat)
        original.load_plantas = Mock(return_value=list(docs))
        with patch.object(r.sys, "argv", ["aviso"] + (["--prueba"] if prueba else [])), redirect_stdout(io.StringIO()) as out:
            self.assertEqual(original.main(), 0)
        prepared = r.prepared_notice(original, today, prueba=prueba)
        self.assertEqual(prepared[0].encode("utf-8"), out.getvalue().encode("utf-8"))
        self.assertEqual(original.load_plantas.call_count, 2)
        return prepared

    @staticmethod
    def plant(id, name, interval=1, **fields):
        d = doc()
        d["name"] = NAME.rsplit("/", 1)[0] + "/" + id
        d["fields"].update(nombre={"stringValue": name}, riego_invierno_dias={"integerValue": str(interval)},
                           riego_verano_dias={"integerValue": "4"}, **fields)
        return d

    def test_carga_completa_orden_y_nombres_duplicados_con_ids_distintos(self):
        outside = self.plant("lejos", "Fuera", 8)
        first = self.plant("fic_a", "  Menta & Té  ")
        second = self.plant("fic_b", "Menta & Té", 2)
        archived = self.plant("fic_c", "Archivada ficticia", 3, archivada={"booleanValue": True})
        for order, expected in (([outside, first, archived, second], ["fic_a", "fic_b"]),
                                ([second, outside, first, archived], ["fic_b", "fic_a"])):
            text, pairs = self.notice_fixture(order)
            self.assertIn("Archivada ficticia", text)
            selected = r.identify(text, pairs)
            self.assertEqual(list(selected), expected)
            self.assertEqual([entry["name"] for entry in selected.values()], ["Menta & Té"] * 2)
            for id, entry in selected.items():
                pos = entry["position"]
                self.assertEqual(pairs[pos - 1].plant, id)
                self.assertTrue(r.plant_label(entry).startswith(f"{pos}. "))

    def test_validacion_completa_o_stdout_sin_botones(self):
        good = self.plant("fic_a", "Menta")
        for invalid in [self.plant("fic_a", "Romero"), self.plant("../otra", "Pino"),
                        self.plant("a" * 57, "Pino"), self.plant("fic_b", "Dos\nlíneas"),
                        self.plant("ñ", "Ortiga")]:
            text, pairs = self.notice_fixture([good, invalid])
            self.assertEqual(r.identify(text, pairs), {})
            if not (self.root / "cron").exists():
                self.setup_cron()
            api = Mock()
            with patch.object(r, "notice", return_value=(text, {})), patch.object(r.sys, "argv", ["cron"]),                     redirect_stdout(io.StringIO()) as out:
                r.main(self.root, api)
            self.assertEqual(out.getvalue(), text)
            api.assert_not_called()
        text, pairs = self.notice_fixture([good])
        self.assertEqual(r.identify(text.replace("Menta", "Otra"), pairs), {})
        self.assertEqual(len(r.button_data("a" * 56).encode()), 64)

    def test_calor_ventana_y_modo_prueba_sin_avisos(self):
        plants = [self.plant("fic_a", "Menta", 1), self.plant("fic_b", "Pino", 0),
                  self.plant("fic_c", "Romero", 1), self.plant("fic_d", "Té", 3)]
        del plants[2]["fields"]["ultimo_riego"]
        self.assertIn("En 2 días toca", self.notice_fixture(plants)[0])
        self.assertEqual(self.notice_fixture(plants, heat=30), ("", []))
        diagnostic, pairs = self.notice_fixture(plants, heat=30, prueba=True)
        self.assertIn("Romero: sin fecha de riego", diagnostic)
        self.assertEqual(pairs, [])

    def test_envio_identidad_confirmada_antes_de_activar_teclado(self):
        def rest(method, url, payload):
            if url.endswith("/editMessageReplyMarkup"):
                self.assertEqual(self.store.get(KEY, NOW.timestamp())[:2], (SENT, plants()))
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
        self.store.put(KEY, int(SENT.timestamp()), plants(), r.render_html(TEXT, self.cfg))
        self.write = Mock(return_value=r.Outcome.CONFIRMED)
        self.cb = r.make_callback(self.cfg, self.store, lambda k: k, self.write, lambda: NOW)

    def query(self, plant="lavanda", user=21, chat=KEY[1], bot=KEY[0], msg=KEY[2], date=SENT, inline=None):
        return NS(data=r.PREFIX + plant, from_user=NS(id=user), inline_message_id=inline,
                  message=NS(chat=NS(id=chat), from_user=NS(id=bot), message_id=msg, date=date),
                  answer=AsyncMock(), edit_message_reply_markup=AsyncMock(), edit_message_text=AsyncMock())

    async def press(self, query):
        await self.cb(NS(callback_query=query), None)
        query.answer.assert_awaited_once()
        return query.answer.call_args.kwargs["text"]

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
        self.assertEqual(await self.press(query), r.Outcome.UNKNOWN.value)
        self.write.assert_not_called()
        query.edit_message_reply_markup.assert_not_awaited()

    async def test_caduca_entre_validacion_y_escritura(self):
        expired = SENT + timedelta(seconds=r.MAX_AGE + 1)
        clock = Mock(side_effect=[NOW, NOW, expired])
        self.cb = r.make_callback(self.cfg, self.store, lambda k: k, self.write, clock)
        self.assertEqual(await self.press(self.query()), r.Outcome.UNKNOWN.value)
        self.write.assert_not_called()

    async def test_solo_escritura_confirmada_cambia_su_boton(self):
        query = self.query()
        self.assertEqual(await self.press(query), r.Outcome.CONFIRMED.value)
        self.write.assert_called_once_with("lavanda", SENT)
        old = r.keyboard(plants())["inline_keyboard"]
        actual = query.edit_message_reply_markup.call_args.kwargs["reply_markup"]["inline_keyboard"]
        self.assertEqual(actual[1], old[1])
        self.assertEqual(actual[0][0]["callback_data"], old[0][0]["callback_data"])
        self.assertTrue(actual[0][0]["text"].startswith("✓"))

    async def test_ya_regada_marca_sin_otro_riego(self):
        self.write.return_value = r.Outcome.ALREADY
        query = self.query()
        self.assertEqual(await self.press(query), r.Outcome.ALREADY.value)
        self.assertTrue(self.store.get(KEY, NOW.timestamp())[1]["lavanda"]["done"])
        query.edit_message_reply_markup.assert_awaited_once()
        self.assertEqual(await self.press(self.query()), r.Outcome.ALREADY.value)
        self.write.assert_called_once()

    async def test_fallo_o_inexistente_conserva_boton_y_permite_reintentar(self):
        for outcome in (r.Outcome.FAILURE, r.Outcome.MISSING):
            self.write.return_value = outcome
            query = self.query()
            self.assertEqual(await self.press(query), outcome.value)
            query.edit_message_reply_markup.assert_not_awaited()
            query.edit_message_text.assert_not_awaited()
        self.assertEqual(self.store.get(KEY, NOW.timestamp())[:2], (SENT, plants()))
        self.write.return_value = r.Outcome.CONFIRMED
        self.assertEqual(await self.press(self.query()), r.Outcome.CONFIRMED.value)

    async def test_timeout_publica_resultados_y_no_pisa_boton_concurrente(self):
        release = threading.Event()
        calls = []
        entered = threading.Event()
        def write(plant, sent):
            calls.append(plant)
            entered.set()
            if not release.wait(3):
                raise AssertionError("No se liberó la escritura ficticia")
            return r.Outcome.ALREADY if plant == "lavanda" else r.Outcome.FAILURE

        self.cb = r.make_callback(self.cfg, self.store, lambda k: k, write, lambda: NOW, deadline=.2)
        a, b = self.query(), self.query(plant="romero")
        acknowledged = [asyncio.Event(), asyncio.Event()]
        a.answer.side_effect = lambda **kw: acknowledged[0].set()
        b.answer.side_effect = lambda **kw: acknowledged[1].set()
        tasks = [asyncio.create_task(self.press(a))]
        try:
            self.assertTrue(await asyncio.to_thread(entered.wait, 2))
            tasks.append(asyncio.create_task(self.press(b)))
            await asyncio.wait_for(asyncio.gather(*(ev.wait() for ev in acknowledged)), 2)
            for query in (a, b):
                query.edit_message_text.assert_not_awaited()
                self.assertIn("El resultado saldrá", query.answer.call_args.kwargs["text"])
        finally:
            release.set()
            await asyncio.wait_for(asyncio.gather(*tasks), 3)
        a.edit_message_text.assert_awaited_once()
        b.edit_message_text.assert_awaited_once()
        self.assertEqual(calls, ["lavanda", "romero"])
        edit = b.edit_message_text.call_args.kwargs
        self.assertIn(r.Outcome.ALREADY.value, edit["text"])
        self.assertIn(r.Outcome.FAILURE.value, edit["text"])
        self.assertEqual([row[0]["text"][0] for row in edit["reply_markup"]["inline_keyboard"]], ["✓", "💧"])
        self.assertEqual(await self.press(self.query()), r.Outcome.ALREADY.value)
        self.assertEqual(calls, ["lavanda", "romero"])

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

    async def test_fallo_answer_no_duplicado_y_edita_resultado(self):
        query = self.query()
        query.answer.side_effect = TimeoutError()
        await self.press(query)
        self.write.assert_called_once()
        query.edit_message_text.assert_awaited_once()
        self.assertIn(r.Outcome.CONFIRMED.value, query.edit_message_text.call_args.kwargs["text"])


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
            self.assertIs(factory.call_args.kwargs["block"], False)
            app.add_handler.assert_called_once_with(factory.return_value)

    def test_plugin_desactivado_no_registra(self):
        with patch.object(r, "config", return_value=None):
            ctx = Mock()
            r.register(ctx)
            self.assertEqual(ctx.mock_calls, [])


if __name__ == "__main__":
    unittest.main()