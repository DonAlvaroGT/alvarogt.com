"""Pruebas del CLI con credenciales, HTTP y datos ficticios; no requieren google-auth."""
from __future__ import annotations

import io
import json
import os
import stat
import sys
import tempfile
import unittest
import urllib.error
import urllib.parse
from contextlib import redirect_stderr, redirect_stdout
from http.client import HTTPMessage
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import casa_put_json as cli

FAMILIA = "viajes/viajes.json"
CASA = "viajes/viajes_casa.json"
VERSION = "2032-04-04T20:01:02.123456000+05:30"
BODY = '{\r\n  "viajes": [], "nota": "ámbito de prueba"\r\n}\r\n'
PRIVATE_MARKER = "SIMULADO_NO_MOSTRAR"


class FakeAuthError(Exception):
    pass


class FakeResponse(io.BytesIO):
    def __init__(self, status, data):
        super().__init__(b"" if data is None else json.dumps(data).encode("utf-8"))
        self.status = status


class CasaPutJsonTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.source = self.root / "entrada.json"
        self.out = self.root / "salida.json"
        self.source.write_text(BODY, encoding="utf-8")
        sa = self.root / "cuenta-ficticia.json"
        sa.touch()
        self.sa = sa
        self.creds = Mock(token="token-ficticio")
        self.load_creds = Mock(return_value=self.creds)
        self.auth_request = Mock()
        fake_google = {
            "google.auth.exceptions": SimpleNamespace(GoogleAuthError=FakeAuthError),
            "google.auth.transport.requests": SimpleNamespace(Request=self.auth_request),
            "google.oauth2": SimpleNamespace(service_account=SimpleNamespace(
                Credentials=SimpleNamespace(from_service_account_file=self.load_creds),
            )),
        }
        for p in (patch.dict(sys.modules, fake_google), patch.object(cli, "SA", sa)):
            p.start()
            self.addCleanup(p.stop)
        network = patch.object(cli.urllib.request, "urlopen", side_effect=AssertionError("HTTP no previsto"))
        self.urlopen = network.start()
        self.addCleanup(network.stop)

    def run_cli(self, *args, error=None):
        stdout, stderr = io.StringIO(), io.StringIO()
        with patch.object(sys, "argv", ["casa_put_json.py", *map(str, args)]), redirect_stdout(stdout), redirect_stderr(stderr):
            if error is None:
                cli.main()
                self.assertEqual(stderr.getvalue(), "")
            else:
                with self.assertRaises(SystemExit) as exc:
                    cli.main()
                diagnostic = stderr.getvalue() if exc.exception.code == 2 else str(exc.exception)
                self.assertRegex(diagnostic, error)
                self.assertNotIn(PRIVATE_MARKER, diagnostic)
                self.assertNotIn(self.creds.token, diagnostic)
                self.assertEqual(stdout.getvalue(), "")
        return stdout.getvalue()

    def response(self, status=200, data=None):
        return FakeResponse(status, data)

    def get_response(self, body=BODY, version=VERSION):
        return self.response(data={"updateTime": version, "fields": {"body": {"stringValue": body}}})

    def http_error(self, status):
        return urllib.error.HTTPError("https://example.invalid/", status, PRIVATE_MARKER, HTTPMessage(),
                                      io.BytesIO(PRIVATE_MARKER.encode("utf-8")))

    def request(self, method, doc, index=0):
        request, = self.urlopen.call_args_list[index].args
        self.assertEqual(self.urlopen.call_args_list[index].kwargs, {"timeout": 30})
        url = urllib.parse.urlsplit(request.full_url)
        self.assertEqual((url.scheme, url.netloc), ("https", "firestore.googleapis.com"))
        self.assertEqual(url.path, "/v1/projects/tablongo/databases/(default)/documents/casa_json" + doc)
        self.assertEqual(request.get_method(), method)
        self.assertEqual(request.get_header("Authorization"), "Bearer token-ficticio")
        return request, url.query

    def test_patch_codifica_version_sin_normalizar_y_conserva_update_mask(self):
        for version in (VERSION, "2032-04-04T20:01:02Z", "2032-04-04T20:01:02.123Z", "2032-04-04T20:01:02.123456Z"):
            with self.subTest(version=version):
                self.urlopen.reset_mock(side_effect=True)
                self.urlopen.return_value = self.response()
                self.run_cli("--name", FAMILIA, "--file", self.source, "--expected-update-time", version)
                self.assertEqual(self.urlopen.call_count, 1)
                req, query = self.request("PATCH", "/viajes")
                self.assertEqual(urllib.parse.parse_qs(query), {
                    "updateMask.fieldPaths": ["body"],
                    "currentDocument.updateTime": [version],
                })
                self.assertIn("currentDocument.updateTime=" + urllib.parse.quote(version, safe=""), query)
                self.assertEqual(json.loads(req.data), {"fields": {"body": {"stringValue": BODY.replace("\r\n", "\n")}}})
        self.load_creds.assert_called_with(str(self.sa), scopes=cli.SCOPES)
        self.creds.refresh.assert_called_with(self.auth_request.return_value)

    def test_limite_utf8_de_body_para_ambos_ambitos_antes_de_autenticar(self):
        overhead = len('{"nota":""}')
        for name in (FAMILIA, CASA):
            with self.subTest(name=name):
                chars, remainder = divmod(900 * 1024 - overhead, 2)
                body = '{"nota":"' + 'é' * chars + 'x' * remainder + '"}'
                self.assertEqual(len(body.encode("utf-8")), 900 * 1024)
                self.source.write_text(body.replace('"}', 'x"}'), encoding="utf-8")
                self.run_cli("--name", name, "--file", self.source, error="supera 900 KiB")
                self.load_creds.assert_not_called()
                self.urlopen.assert_not_called()
                self.source.write_text(body, encoding="utf-8")
                self.urlopen.side_effect = [self.response()]
                self.run_cli("--name", name, "--file", self.source)
                self.assertEqual(self.urlopen.call_count, 1)
                self.load_creds.reset_mock()
                self.urlopen.reset_mock()

    def test_precondicion_rechazada_no_crea_ni_reintenta(self):
        for status in (400, 409, 412, 404, 403, 500):
            with self.subTest(status=status):
                self.urlopen.reset_mock()
                self.urlopen.side_effect = self.http_error(status)
                detail = {400: ".*conflicto.*--get", 409: ".*conflicto.*--get",
                          412: ".*conflicto.*--get", 404: ".*no existe.*no se ha creado"}.get(status, "")
                self.run_cli("--name", FAMILIA, "--file", self.source, "--expected-update-time", VERSION,
                             error=f"HTTP {status}{detail}")
                self.assertEqual(self.urlopen.call_count, 1)
                self.request("PATCH", "/viajes")

    def test_get_familia_body_exacto_y_stdout_solo_version(self):
        self.urlopen.side_effect = [self.get_response()]
        self.assertEqual(self.run_cli("--get", "--name", FAMILIA, "--out", self.out), VERSION + "\n")
        self.assertEqual(self.urlopen.call_count, 1)
        req, query = self.request("GET", "/viajes")
        self.assertIsNone(req.data)
        self.assertEqual(query, "")
        self.assertEqual(self.out.read_bytes(), BODY.encode("utf-8"))
        self.assertEqual(stat.S_IMODE(self.out.stat().st_mode), 0o600)

    def test_get_casa_reemplaza_archivo_existente_sin_truncar_su_inodo(self):
        body = '{"viajes":[{"id":"ficticio","privado":true}]}'
        alias = self.root / "anterior.json"
        self.out.write_bytes(b"anterior")
        self.out.chmod(0o644)
        os.link(self.out, alias)
        self.urlopen.side_effect = [self.get_response(body=body)]
        old_umask = os.umask(0o777)
        try:
            version = self.run_cli("--get", "--name", CASA, "--out", self.out)
        finally:
            os.umask(old_umask)
        self.assertEqual(version, VERSION + "\n")
        self.request("GET", "/viajes_casa")
        self.assertEqual(self.out.read_bytes(), body.encode("utf-8"))
        self.assertEqual(stat.S_IMODE(self.out.stat().st_mode), 0o600)
        self.assertEqual(alias.read_bytes(), b"anterior")
        self.assertEqual(stat.S_IMODE(alias.stat().st_mode), 0o644)

    def test_get_no_escribe_en_el_destino_de_un_enlace(self):
        target = self.root / "intacto.json"
        target.write_text("intacto", encoding="utf-8")
        self.out.symlink_to(target)
        self.urlopen.side_effect = [self.get_response()]
        self.run_cli("--get", "--name", FAMILIA, "--out", self.out)
        self.assertFalse(self.out.is_symlink())
        self.assertEqual(self.out.read_bytes(), BODY.encode("utf-8"))
        self.assertEqual(stat.S_IMODE(self.out.stat().st_mode), 0o600)
        self.assertEqual(target.read_text(encoding="utf-8"), "intacto")

    def test_get_no_atraviesa_un_directorio_enlazado(self):
        target = self.root / "real"
        (target / "sub").mkdir(parents=True)
        link = self.root / "link"
        link.symlink_to(target, target_is_directory=True)
        self.urlopen.side_effect = [self.get_response()]
        self.run_cli("--get", "--name", FAMILIA, "--out", link / "sub" / self.out.name,
                     error="no se pudo guardar")
        self.assertEqual(list((target / "sub").iterdir()), [])

    def test_temporal_privado_y_limpio_si_falla_replace(self):
        self.out.write_bytes(b"original")
        directory = set(self.root.iterdir())
        self.urlopen.side_effect = [self.get_response()]

        def fail_replace(src, dst, *, src_dir_fd, dst_dir_fd):
            self.assertEqual(src_dir_fd, dst_dir_fd)
            self.assertEqual(dst, self.out.name)
            self.assertEqual(stat.S_IMODE(os.stat(src, dir_fd=src_dir_fd).st_mode), 0o600)
            self.assertEqual(self.out.read_bytes(), b"original")
            raise PermissionError(PRIVATE_MARKER)

        with patch.object(cli.os, "replace", side_effect=fail_replace) as replace:
            self.run_cli("--get", "--name", FAMILIA, "--out", self.out, error="no se pudo guardar")
        replace.assert_called_once()
        self.assertEqual(set(self.root.iterdir()), directory)
        self.assertEqual(self.out.read_bytes(), b"original")

    def test_get_respuesta_invalida_no_reemplaza_el_archivo(self):
        self.out.write_bytes(b"original")
        for res in (self.get_response(version=PRIVATE_MARKER), self.get_response(body={}),
                    self.response(data={"updateTime": VERSION}), self.get_response(body="\ud800")):
            with self.subTest(res=res):
                self.urlopen.side_effect = [res]
                self.run_cli("--get", "--name", FAMILIA, "--out", self.out, error="respuesta de Firestore")
                self.assertEqual(self.out.read_bytes(), b"original")

    def test_get_http_404_no_crea_archivo(self):
        self.urlopen.side_effect = self.http_error(404)
        self.run_cli("--get", "--name", CASA, "--out", self.out, error="HTTP 404.*no existe")
        self.assertEqual(self.urlopen.call_count, 1)
        self.request("GET", "/viajes_casa")
        self.assertFalse(self.out.exists())

    def test_error_de_autenticacion_no_muestra_credenciales(self):
        self.creds.refresh.side_effect = FakeAuthError(PRIVATE_MARKER)
        self.run_cli("--get", "--name", FAMILIA, "--out", self.out, error="no se pudo autenticar")
        self.urlopen.assert_not_called()
        self.assertFalse(self.out.exists())

    def test_version_invalida_se_rechaza_antes_de_leer_o_autenticar(self):
        for version in ("", "2032-02-30T12:00:00Z", "2032-04-04T24:00:00Z", "2032-04-04T12:00:00",
                        "2032-04-04T12:00:00+0530", "2032-04-04T12:00:00+24:00", "2032-04-04T12:00:00Z\n",
                        "2032-04-04T12:00:00.1234567890Z", VERSION + "&x=" + PRIVATE_MARKER):
            with self.subTest(version=version):
                self.run_cli("--file", self.root / "no-existe", "--name", FAMILIA,
                             "--expected-update-time", version, error="requiere RFC3339")
        self.load_creds.assert_not_called()
        self.urlopen.assert_not_called()

    def test_opciones_incompatibles_y_allowlist_en_los_dos_modos(self):
        cases = (
            (["--get", "--name", FAMILIA], "requiere --out"),
            (["--get", "--name", FAMILIA, "--out", self.out, "--file", self.source], "combinación de opciones inválida"),
            (["--get", "--name", FAMILIA, "--out", self.out, "--expected-update-time", VERSION], "no admite"),
            (["--file", self.source, "--out", self.out, "--name", FAMILIA], "solo se admite con --get"),
            (["--name", FAMILIA], "indica --file o --get"),
            (["--get", "--out", self.out], "falta --name"),
            (["--get", "--out", self.out, "--name", PRIVATE_MARKER], "no es un documento permitido"),
            (["--file", self.source, "--name", PRIVATE_MARKER], "no es un documento permitido"),
            (["--get=" + PRIVATE_MARKER, "--name", CASA, "--out", self.out], "combinación de opciones inválida"),
        )
        for args, error in cases:
            with self.subTest(args=args):
                self.run_cli(*args, error=error)
        self.load_creds.assert_not_called()
        self.urlopen.assert_not_called()
        self.assertFalse(self.out.exists())

    def test_no_cruza_documentos_al_subir(self):
        for name, trips, error in (
            (FAMILIA, [{"privado": True}], "viajes.json tiene privado"),
            (FAMILIA, [{"visible": "casa"}], "viajes.json tiene privado"),
            (FAMILIA, [{"visible": "privado"}], "viajes.json tiene privado"),
            (CASA, [], "viajes_casa.json vacío"),
            (CASA, [{"privado": True}, {"privado": False}], "cada viaje lleva privado true"),
        ):
            with self.subTest(name=name, trips=trips):
                self.source.write_text(json.dumps({"viajes": trips}), encoding="utf-8")
                self.run_cli("--name", name, "--file", self.source, error=error)
                self.run_cli("--name", name, "--file", self.source, "--expected-update-time", VERSION, error=error)
        self.load_creds.assert_not_called()
        self.urlopen.assert_not_called()

    def test_subida_casa_con_precondicion_solo_va_a_casa(self):
        body = '{"viajes":[{"privado":true},{"visible":"casa"},{"visible":"privado"}]}'
        self.source.write_text(body, encoding="utf-8")
        self.urlopen.side_effect = [self.response()]
        self.run_cli("--name", CASA, "--file", self.source, "--expected-update-time", VERSION)
        req, query = self.request("PATCH", "/viajes_casa")
        self.assertEqual(json.loads(req.data)["fields"]["body"]["stringValue"], body)
        self.assertEqual(urllib.parse.parse_qs(query)["currentDocument.updateTime"], [VERSION])

    def test_subida_anterior_solo_patch_si_existe(self):
        self.urlopen.side_effect = [self.response()]
        stdout = self.run_cli("--name", "go/data.json", "--file", self.source)
        self.assertEqual(stdout, "ok go/data.json -> casa_json/go_data\n")
        self.assertEqual(self.urlopen.call_count, 1)
        self.assertEqual(self.request("PATCH", "/go_data")[1], "updateMask.fieldPaths=body")

    def test_subida_anterior_crea_si_el_patch_devuelve_404(self):
        self.urlopen.side_effect = [self.http_error(404), self.response(status=201)]
        stdout = self.run_cli("--name", FAMILIA, "--file", self.source)
        self.assertEqual(stdout, "ok viajes/viajes.json -> casa_json/viajes\n")
        self.assertEqual(self.urlopen.call_count, 2)
        req, query = self.request("PATCH", "/viajes")
        self.assertEqual(query, "updateMask.fieldPaths=body")
        post, query = self.request("POST", "", index=1)
        self.assertEqual(query, "documentId=viajes")
        self.assertEqual(post.data, req.data)


if __name__ == "__main__":
    unittest.main()
