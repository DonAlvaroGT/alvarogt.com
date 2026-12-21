import json
import unittest
from pathlib import Path

HTML = (Path(__file__).resolve().parent / "index.html").read_text(encoding="utf-8")
LOGIC = (Path(__file__).resolve().parent / "logic.mjs").read_text(encoding="utf-8")
GOOGLE = (Path(__file__).resolve().parent / "google-access.mjs").read_text(encoding="utf-8")
ACCESS = (Path(__file__).resolve().parent / "access.mjs").read_text(encoding="utf-8")
SRC = HTML + "\n" + LOGIC


class ViajesEmbeddedTests(unittest.TestCase):
    def test_embedded_hides_salir_and_inherits_casa(self):
        self.assertIn("html.embedded", HTML)
        self.assertIn("parentOk", HTML)
        self.assertIn("parentCasa(window, location)", HTML)
        self.assertIn("enterFromParent", HTML)
        self.assertIn("parentIdToken", HTML)
        self.assertIn('id="google-sign-out"', HTML)
        self.assertIn(">Salir</button>", HTML)
        self.assertIn("html.embedded .access-row", HTML)
        self.assertIn("Continuar con Google", HTML)
        self.assertNotIn("@gmail.com", HTML)
        self.assertIn("viajes-build:", HTML)
        self.assertIn('html[data-viajes-vista="hoy"]', HTML)
        self.assertIn("#clocks", HTML)
        self.assertIn("#month-view", HTML)
        self.assertIn("#days", HTML)
        self.assertNotIn("Notification", HTML)
        self.assertNotIn("setAppBadge", HTML)

    def test_standalone_google_still_there(self):
        self.assertIn("createViajesGoogle", HTML)
        self.assertIn("signInWithPopup", GOOGLE)
        self.assertIn('id="gate"', HTML)
        self.assertIn('id="google-sign-in"', HTML)
        self.assertNotIn("run.app", HTML)

    def test_hoy_hides_clocks_not_month(self):
        self.assertIn('html[data-viajes-vista="hoy"] #clocks { display: none; }', HTML)
        self.assertNotIn('html[data-viajes-vista="hoy"] #month-view', HTML)
        self.assertNotRegex(
            HTML,
            r'html\[data-viajes-vista="hoy"\][^{}]*#month-view[^{]*\{\s*display:\s*none',
        )

    def test_hoy_manana_cajas_letra_panel(self):
        self.assertIn("grid-template-columns: 1.65fr .9fr", HTML)
        self.assertIn("article.day.hoy", HTML)
        self.assertIn("article.day.manana", HTML)
        self.assertIn("function tripHitHtml", HTML)
        self.assertIn('class="trip-hit-title"', HTML)
        self.assertIn('class="trip-hit-who"', HTML)
        self.assertIn("Sin viaje este día", HTML)
        self.assertIn("function tripsCovering", HTML)
        self.assertIn("dayCard('Hoy'", HTML)
        self.assertIn("dayCard('Mañana'", HTML)
        self.assertIn("attributeFilter: ['data-viajes-vista']", HTML)
        self.assertIn('html[data-viajes-vista="hoy"] article.day.hoy', HTML)
        self.assertIn('html[data-viajes-vista="hoy"] article.day.manana', HTML)
        self.assertNotIn("function compactDayCard", HTML)
        self.assertNotIn("run.app", HTML)

    def test_paleta_sale_del_json(self):
        self.assertIn("function quienPalette", HTML)
        self.assertIn("data.quien", HTML)
        self.assertNotIn("const QUIEN_ORDER", HTML)
        self.assertNotIn("const QUIEN_COLOR", HTML)
        self.assertNotIn("const QUIEN_DOT", HTML)

    def test_render_months_after_load(self):
        start = HTML.index("async function startApp()")
        end = HTML.index("}", start)
        body = HTML[start:end]
        self.assertIn("const casaData = await loadViajesCasa()", body)
        self.assertIn("data = mergeViajes(payload, casaData)", body)
        self.assertIn("renderMonths();", body)
        self.assertLess(body.index("data = mergeViajes"), body.index("renderMonths();"))

    def test_month_calendar_keeps_grid_legend_nav(self):
        self.assertIn("while (cells.length < 42)", HTML)
        self.assertIn("covers(v.inicio, v.fin, key)", SRC)
        self.assertNotIn("dias[]", HTML)
        self.assertIn('class="cal-dots"', HTML)
        self.assertIn("Hasta tres puntos. Si hay 2 o 3 viajes, el número.", HTML)
        self.assertIn('class="month-legend"', HTML)
        self.assertIn('id="month-prev"', HTML)
        self.assertIn('id="month-next"', HTML)
        self.assertIn("›", HTML)
        self.assertIn("‹", HTML)
        self.assertIn("Este mes y el siguiente", HTML)
        self.assertIn('id="month-view"', HTML)

    def test_month_dots_cap_count_and_list(self):
        self.assertIn("hits.slice(0, 3)", HTML)
        self.assertIn("hits.length === 2 || hits.length === 3", HTML)
        self.assertIn('class="cal-n"', HTML)
        self.assertIn("flex-direction: row", HTML)
        self.assertIn('id="month-day-list"', HTML)
        self.assertIn("function showDayHits", HTML)
        self.assertIn("function hideDayHits", HTML)
        self.assertIn("${esc(h.quien)} · ${esc(h.titulo)}", HTML)
        self.assertIn("showDayHits(key, hits)", HTML)
        self.assertLess(HTML.index("showDayHits(key, hits)"), HTML.index("goToDay(key)"))
        self.assertIn("tripsCovering(viajesVisibles(), key)", HTML)
        self.assertIn("pubTrips.filter((v) => !esPrivado(v))", SRC)
        self.assertNotIn("@gmail.com", HTML)

    def test_tap_trip_day_opens_hoy_of_that_date(self):
        self.assertIn("closest('.cal-day')", HTML)
        self.assertIn("getAttribute('data-day')", HTML)
        self.assertIn("if (!hits.length) return;", HTML)
        self.assertIn("setAttribute('data-viajes-vista', 'hoy')", HTML)
        self.assertIn("goToDay(key)", HTML)
        self.assertIn("cls.push('trip')", HTML)
        self.assertIn(".cal-day.trip { cursor: pointer; }", HTML)
        self.assertIn("scrollIntoView", HTML)
        self.assertLess(HTML.index("if (btn)"), HTML.index("closest('.cal-day')"))
        self.assertLess(HTML.index("showDayHits(key, hits)"), HTML.index("goToDay(key)"))

    def test_casa_merge_not_public_filter(self):
        self.assertIn("function mergeViajes", HTML)
        self.assertIn("function mergeQuien", HTML)
        self.assertIn("function loadViajesCasa", HTML)
        self.assertIn("function esPrivado", HTML)
        self.assertIn("const token = await viajeCasaToken(window, location, authService);", HTML)
        self.assertIn("if (!token || generation !== accessGeneration) return null;", HTML)
        self.assertIn("doc: CASA_TRAVEL_DOC", HTML)
        self.assertIn("casaDoc('viajes')", HTML)
        self.assertIn("pubTrips.filter((v) => !esPrivado(v))", SRC)
        self.assertNotIn("Tia Norte", HTML)
        self.assertNotIn("tia-norte", HTML)
        self.assertNotIn("@gmail.com", HTML)
        start = HTML.index("async function startApp()")
        end = HTML.index("}", start)
        body = HTML[start:end]
        self.assertIn("await casaDoc('viajes')", body)
        self.assertIn("mergeViajes(payload, casaData)", body)
        self.assertLess(body.index("if (generation !== accessGeneration) return;"), body.index("guides = guideLinks(payload, casaData)"))

    def test_guides_are_on_authenticated_cards_not_in_the_gate(self):
        gate = HTML[HTML.index('<p id="gate-status" role="status">'):HTML.index('<div id="app" hidden>')]
        self.assertNotIn("Abrir guía", gate)
        self.assertIn("const guideHref = guides.get(v);", HTML)
        self.assertIn("Abrir guía →", HTML)
        self.assertIn("guides.clear();", HTML)

    def test_resumen_cronologico_y_marca_casa(self):
        self.assertIn("function tripChrono", HTML)
        self.assertIn("a.inicio", SRC)
        self.assertIn("a.fin", SRC)
        self.assertIn(".slice().sort(tripChrono)", HTML)
        self.assertGreaterEqual(HTML.count(".slice().sort(tripChrono)"), 2)
        self.assertIn('class="solo-casa"', HTML)
        self.assertIn("solo casa", HTML)
        start = HTML.index("async function renderTrips()")
        end = HTML.index("function quienPalette()", start)
        body = HTML[start:end]
        self.assertIn("esPrivado(v)", body)
        self.assertIn("casaMark", body)
        self.assertIn("tripChrono", body)
        self.assertLess(HTML.index("function tripChrono"), HTML.index("async function renderTrips()"))

    def test_pie_intacto(self):
        self.assertIn(
            "Fuente de datos: viajes.json · Tiempo: Open-Meteo · Mapa: OpenStreetMap · Vuelos: Flightradar24 y FlightAware (enlaces, sin seguimiento en vivo).",
            HTML,
        )
        self.assertIn("Creado por Álvaro GT y sus minions", HTML)
        self.assertRegex(HTML, r"<!-- viajes-build: \d{8}[a-z] -->")
        self.assertIn("function calQuienColor", HTML)
        self.assertIn("quien === 'Gugus'", HTML)
        cal = HTML[HTML.index("function calQuienColor") : HTML.index("function monthPairTitle")]
        self.assertIn("#b4bab6", cal)
        self.assertIn("#e6e8e6", cal)
        days = HTML[HTML.index("async function renderDays()") : HTML.index("function tripChrono")]
        trips = HTML[HTML.index("async function renderTrips()") : HTML.index("function quienPalette")]
        self.assertNotIn("calQuienColor", days)
        self.assertNotIn("calQuienColor", trips)

    def test_filtro_quien_resumen_y_mes(self):
        self.assertIn("viajes.quien", HTML)
        self.assertIn("function viajesVisibles", HTML)
        self.assertIn("function toggleQuien", HTML)
        self.assertIn("function quienChipsHtml", HTML)
        self.assertIn('id="trip-quien"', HTML)
        self.assertIn('class="quien-chip"', HTML)
        self.assertIn('data-quien="todos"', HTML)
        self.assertIn(">Todos</button>", HTML)
        self.assertNotIn("Tia Norte", HTML)
        self.assertNotIn("#9a3d5c", HTML)
        months = HTML[HTML.index("function renderMonths()") : HTML.index("let fsApi")]
        self.assertIn("viajesVisibles()", months)
        self.assertIn("quienChipsHtml(true)", months)
        trips = HTML[HTML.index("async function renderTrips()") : HTML.index("function quienPalette")]
        self.assertIn("viajesVisibles()", trips)
        self.assertNotIn("calQuienColor", trips)
        chips = HTML[HTML.index("function quienChipsHtml") : HTML.index("function renderTripQuien")]
        self.assertIn("calQuienColor", chips)
        self.assertIn("quienColor(n, pal.dot)", chips)
        start = HTML.index("async function startApp()")
        end = HTML.index("}", start)
        body = HTML[start:end]
        self.assertIn("quienFiltro = readQuienFiltro();", body)
        self.assertIn("renderTripQuien();", body)
        self.assertLess(body.index("data = mergeViajes"), body.index("quienFiltro = readQuienFiltro();"))
        self.assertLess(HTML.index("closest('[data-quien]')"), HTML.index("closest('.cal-day')"))
        trips = HTML[HTML.index("async function renderTrips()") : HTML.index("function quienPalette")]
        self.assertIn("viajesVisibles().filter(v => today > v.fin)", trips)
        self.assertNotIn("data.viajes.filter(v => today > v.fin)", trips)

    def test_terminados_colapsados(self):
        self.assertIn('id="past-toggle"', HTML)
        self.assertIn("Terminados", HTML)
        self.assertIn("viajes.terminados", HTML)
        self.assertIn("function togglePast", HTML)
        self.assertIn("function readPastAbierto", HTML)
        self.assertIn("applyPastAbierto(readPastAbierto())", HTML)
        self.assertIn("aria-expanded=\"false\"", HTML)
        self.assertIn('id="past-list" hidden', HTML)
        self.assertNotIn("Viajes terminados", HTML)
        self.assertIn("document.querySelector('#past-toggle').addEventListener('click', togglePast)", HTML)
        months = HTML[HTML.index("function renderMonths()") : HTML.index("let fsApi")]
        self.assertNotIn("togglePast", months)
        self.assertNotIn("past-toggle", months)

    def test_mapa_cajon_bajo_meses_top(self):
        header = HTML[HTML.index("<header>") : HTML.index("</header>")]
        self.assertNotIn("/mapa/", header)
        self.assertNotIn("to-mapa", header)
        self.assertNotIn("__casaShowView", HTML)
        months = HTML[HTML.index("function renderMonths()") : HTML.index("let fsApi")]
        self.assertIn('class="mapa-cajon"', months)
        self.assertIn('href="/mapa/"', months)
        self.assertIn('target="_top"', months)
        self.assertIn('id="to-mapa"', months)
        self.assertLess(months.index("month-grids"), months.index("mapa-cajon"))
        self.assertIn("Este mes y el siguiente", HTML)

    def test_admin_solo_casa_sin_setdoc(self):
        self.assertIn('id="viajes-admin"', HTML)
        self.assertIn("hidden>Admin</button>", HTML)
        self.assertIn("let casaAdmin = false;", HTML)
        self.assertIn("btn.hidden = !casaAdmin", HTML)
        self.assertIn("claimedCasaToken(user)", HTML)
        self.assertIn("claims.casa === true", ACCESS)
        self.assertIn("manageViajesCasa", HTML)
        self.assertIn("VIAJES_CASA_FN", HTML)
        self.assertIn("Authorization: 'Bearer '", HTML)
        self.assertIn("openDrawer", HTML)
        self.assertIn("¿Borrar", HTML)
        self.assertIn("target: 'viajes_casa'", HTML)
        self.assertNotIn("setDoc", HTML)
        self.assertNotIn("updateDoc", HTML)
        self.assertNotIn("@gmail.com", HTML)
        self.assertNotIn("Tia Norte", HTML)
        self.assertIn("viajesVisibles", HTML)
        self.assertIn("togglePast", HTML)
        self.assertIn("function syncAdminButton", HTML)
        start = HTML.index("async function startApp()")
        end = HTML.index("}", start)
        body = HTML[start:end]
        self.assertIn("syncAdminButton()", body)


class ViajesPrivadosTests(unittest.TestCase):
    root = Path(__file__).resolve().parent
    repo = root.parent

    def test_rules_viajes_casa_solo_casa(self):
        rules = (self.repo / "tablon" / "firestore.rules").read_text(encoding="utf-8")
        self.assertIn("function casaReader()", rules)
        self.assertIn("id == 'viajes_casa' && casaReader()", rules)
        self.assertIn("id == 'viajes' && viajesReader()", rules)
        self.assertIn("id != 'viajes' && id != 'viajes_casa' && id != 'deporte' && casaReader()", rules)
        self.assertIn("allow write: if false;", rules)
        casa_block = rules[rules.index("function casaReader()") : rules.index("function viajesReader()")]
        self.assertIn("adult-1@example.com", casa_block)
        self.assertIn("adult-2@example.com", casa_block)
        self.assertNotIn("'adult-3@example.com'", casa_block)
        self.assertNotIn("'adult-4@example.com'", casa_block)
        self.assertNotIn("'adult-5@example.com'", casa_block)
        self.assertNotIn("'adult-6@example.com'", casa_block)

    def test_casa_put_both_docs(self):
        put = (self.repo / "go" / "casa_put_json.py").read_text(encoding="utf-8")
        self.assertIn('"viajes/viajes.json": "viajes"', put)
        self.assertIn('"viajes/viajes_casa.json": "viajes_casa"', put)
        self.assertIn("viajes.json tiene privado", put)
        self.assertIn("cada viaje lleva privado true", put)

    def test_json_publico_sin_mari_luz(self):
        path = self.root / "viajes.json"
        if not path.is_file():
            self.skipTest("viajes/viajes.json no está en disco")
        pub = path.read_text(encoding="utf-8")
        self.assertNotIn("Tia Norte", pub)
        self.assertNotIn("tia-norte", pub)
        self.assertNotIn("La Rioja", pub)
        payload = json.loads(pub)
        self.assertEqual(payload["schema_version"], 1)
        ids = [v["id"] for v in payload["viajes"]]
        self.assertNotIn("tia-norte-malaga", ids)
        self.assertNotIn("tia-norte-larioja", ids)
        self.assertNotIn("Tia Norte", payload["quien"]["order"])
        self.assertNotIn("Tia Norte", payload["quien"]["color"])
        self.assertNotIn("Tia Norte", payload["quien"]["dot"])
        self.assertEqual(payload["quien"]["color"]["Gugus"], "#cde8d8")
        self.assertEqual(payload["quien"]["dot"]["Gugus"], "#2f7d5a")
        inicios = {v.get("inicio") for v in payload["viajes"]}
        self.assertNotIn("2026-09-30", inicios)
        self.assertNotIn("2026-11-07", inicios)
        self.assertFalse(any(v.get("privado") is True for v in payload["viajes"]))
        self.assertFalse(any(v.get("visible") in ("casa", "privado") for v in payload["viajes"]))

    def test_json_casa_flag_no_ids_hardcode(self):
        path = self.root / "viajes_casa.json"
        if not path.is_file():
            self.skipTest("viajes/viajes_casa.json no está en disco")
        casa = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(casa["schema_version"], 1)
        self.assertTrue(casa["viajes"])
        for v in casa["viajes"]:
            self.assertTrue(v.get("privado") is True or v.get("visible") in ("casa", "privado"))
            self.assertNotEqual(v.get("quien"), "Tia Norte")

    def test_split_por_flag_sin_ids(self):
        from split_viajes import es_privado, split_doc

        src = (self.root / "split_viajes.py").read_text(encoding="utf-8")
        self.assertNotIn("tia-norte", src)
        self.assertNotIn("Tia Norte", src)
        self.assertNotIn("larioja", src)
        self.assertNotIn("malaga", src)
        self.assertTrue(es_privado({"privado": True}))
        self.assertTrue(es_privado({"visible": "casa"}))
        self.assertFalse(es_privado({"id": "lisboa"}))
        doc = {
            "schema_version": 1,
            "actualizado": "2026-09-29",
            "fuente": "test",
            "zona_casa": "Europe/Madrid",
            "quien": {
                "order": ["Lucita y Álvaro", "SoloCasa"],
                "color": {"Lucita y Álvaro": "#f7d3b0", "SoloCasa": "#b7ddd8"},
                "dot": {"Lucita y Álvaro": "#c45c26", "SoloCasa": "#1f6f68"},
            },
            "viajes": [
                {"id": "publico-x", "quien": "Lucita y Álvaro", "titulo": "Lisboa"},
                {"id": "futuro-privado", "privado": True, "quien": "SoloCasa", "titulo": "X"},
                {"id": "futuro-visible", "visible": "casa", "quien": "SoloCasa", "titulo": "Y"},
            ],
        }
        pub, casa = split_doc(doc)
        self.assertEqual([v["id"] for v in pub["viajes"]], ["publico-x"])
        self.assertEqual({v["id"] for v in casa["viajes"]}, {"futuro-privado", "futuro-visible"})
        self.assertNotIn("SoloCasa", pub["quien"]["order"])
        self.assertNotIn("SoloCasa", pub["quien"]["color"])
        self.assertEqual(casa["quien"]["order"], ["SoloCasa"])
        self.assertIn("Lucita y Álvaro", pub["quien"]["order"])
        self.assertNotIn("Lucita y Álvaro", casa["quien"]["order"])

    def test_split_rechaza_colisiones_sin_sobrescribir(self):
        from split_viajes import combine_docs, split_doc

        a = {"id": "ejemplo"}
        b = {"id": "ejemplo", "privado": True}
        with self.assertRaises(ValueError):
            combine_docs({"viajes": [a]}, {"viajes": [b]})
        with self.assertRaises(ValueError):
            split_doc({"viajes": [a, b]})
        with self.assertRaises(ValueError):
            split_doc({"viajes": [a, a]})

    def test_function_casa_no_publico(self):
        fn = (self.repo / "tablon" / "functions" / "src" / "viajes-casa.mjs").read_text(encoding="utf-8")
        idx = (self.repo / "tablon" / "functions" / "src" / "index.mjs").read_text(encoding="utf-8")
        self.assertIn("token.casa !== true", fn)
        self.assertIn("VIAJES_PUBLIC_DOC", fn)
        self.assertIn("No se toca el tablón público de viajes.", fn)
        self.assertIn("privado = true", fn)
        self.assertNotIn("@gmail.com", fn)
        self.assertIn("manageViajesCasa", idx)
        self.assertIn("casa_json/${VIAJES_CASA_DOC}", idx)
        self.assertIn("tx.set(casaRef", idx)
        self.assertNotIn("tx.set(publicRef", idx)
        self.assertNotIn("@gmail.com", idx.split("manageViajesCasa")[-1][:2000])


if __name__ == "__main__":
    unittest.main()
