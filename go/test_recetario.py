"""Ejecutar con pytest y Playwright Chromium. Todas las peticiones se interceptan."""
import json
import os
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo



def test_recetario():
    from playwright.sync_api import sync_playwright, expect

    root = Path(__file__).resolve().parent
    today = datetime.now(ZoneInfo("Europe/Madrid")).date().isoformat()
    title = "Sopa del planeta violeta"
    docs = {"go_recipes": [{"name": "go_recipes/demo1", "fields": {
        k: {"stringValue": v} for k, v in dict(title=title, ingredients="Agua", instructions="Remover").items()
    }}], "go_recipe_plans": []}
    calls = []
    modules = {
        "firebase-app.js": "export const initializeApp=()=>({});",
        "firebase-auth.js": """
            const s={currentUser:null}; let cb;
            export const getAuth=()=>s,setPersistence=async()=>{},browserLocalPersistence={};
            export class GoogleAuthProvider {setCustomParameters(){}}
            export const onAuthStateChanged=(s,f)=>{cb=f; f(null)};
            export const signInWithPopup=async()=>cb(s.currentUser={uid:'demo',displayName:'Demo',getIdToken:async()=>'simulado'});
            export const signOut=async()=>cb(s.currentUser=null);
        """,
        "firebase-firestore.js": """
            export const getFirestore=()=>({}),doc=(...args)=>args,
            getDoc=async()=>({exists:()=>true,data:()=>({body:'{}'})});
        """,
    }

    def intercept(route):
        req = route.request
        url = urlparse(req.url)
        name = url.path.split("/")[-1]
        if url.hostname == "localhost" and url.path == "/go/firebase.public.json":
            route.fulfill(json={"projectId": "demo-recetario", "apiKey": "AIza-SIMULADO"})
        elif url.hostname == "localhost" and url.path == "/go/":
            route.fulfill(path=root / "index.html", content_type="text/html")
        elif url.hostname == "localhost" and url.path.startswith("/go/") and name.endswith(".mjs"):
            route.fulfill(path=root / name, content_type="application/javascript")
        elif url.hostname == "www.gstatic.com" and name in modules:
            route.fulfill(body=modules[name], content_type="application/javascript")
        elif url.hostname == "firestore.googleapis.com":
            assert "/projects/demo-recetario/" in url.path
            assert req.headers["authorization"] == "Bearer simulado"
            calls.append(req.method)
            if req.method == "PATCH":
                docs["go_recipe_plans"].append(req.post_data_json)
                route.fulfill(json={})
            else:
                route.fulfill(json={"documents": docs[name]})
        else:
            route.abort()

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get("GO_TEST_CHROMIUM"), args=["--no-sandbox"])
        page = browser.new_page(viewport={"width":390,"height":844}, service_workers="block")
        page.route("**/*", intercept)
        page.add_init_script("Object.defineProperty(navigator,'share',{value:async x=>window.shared=x.text});window.print=()=>window.printed=true;")
        page.goto("http://localhost/go/#recetas/demo1")
        expect(page.locator("#gate")).to_be_visible()
        assert title not in page.content() and not calls
        page.locator("#gate-sign-in").click()
        expect(page.locator("#recetario h2")).to_have_text(title)
        page.locator("#go-recetas").click()
        page.get_by_role("searchbox").fill("inexistente")
        expect(page.get_by_text("Sin resultados")).to_be_visible()
        page.get_by_role("searchbox").fill("violeta")
        page.get_by_role("link",name=title).click()
        other = (date.fromisoformat(today) + timedelta(days=1)).isoformat()
        page.get_by_label("Fecha").fill(other)
        page.get_by_role("button",name="Añadir a una fecha").click()
        expect(page.get_by_role("status")).to_contain_text(other)
        page.get_by_label("Fecha").fill(today)
        page.get_by_role("button",name="Añadir a una fecha").click()
        expect(page.get_by_role("status")).to_contain_text(today)
        assert [doc["fields"]["date"]["stringValue"] for doc in docs["go_recipe_plans"]] == [other, today]
        for view in ("hoy","semana"):
            page.locator("#vista-" + view).click()
            link = page.locator(f'article[data-date="{today}"]').get_by_role("link",name=title)
            expect(link).to_be_visible()
            page.locator("#go-share").click()
            shared = page.evaluate("window.shared")
            assert shared and title not in shared and "demo1" not in shared
            page.emulate_media(media="print")
            expect(link).to_be_hidden()
            page.emulate_media(media="screen")
            link.click()
            expect(page.locator("#recetario h2")).to_have_text(title)
        page.emulate_media(media="print")
        expect(page.locator("#recetario")).to_be_hidden()
        page.emulate_media(media="screen")
        page.locator("#google-sign-out").click()
        expect(page.locator("#gate")).to_be_visible()
        assert title not in page.content()
        browser.close()


if __name__ == "__main__":
    test_recetario()
