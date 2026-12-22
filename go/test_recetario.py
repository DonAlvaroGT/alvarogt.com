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
    legacy = {"name":"go_recipe_plans/" + today + "_demo1", "fields":{
        "date":{"stringValue":today}, "recipeId":{"stringValue":"demo1"}}}
    docs["go_recipe_plans"].append(legacy)
    calls = []
    plan_reads = 0
    storage_calls = []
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
            getDoc=async(path)=>({exists:()=>true,data:()=>({body:JSON.stringify(
              path.at(-1)==='go_data' ? {schema_version:1,days:[{date:'TODAY',events:[{title:'Actividad de prueba',time:'12:00'}]}]} : {})})});
        """,
    }

    modules["firebase-firestore.js"] = modules["firebase-firestore.js"].replace("TODAY", today)

    def intercept(route):
        nonlocal plan_reads
        req = route.request
        url = urlparse(req.url)
        name = url.path.split("/")[-1]
        if url.hostname == "localhost" and url.path == "/go/firebase.public.json":
            route.fulfill(json={"projectId": "demo-recetario", "apiKey": "AIza-SIMULADO", "storageBucket":"demo-recetario.appspot.com"})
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
            collection = url.path.split("/")[-2]
            if req.method == "PATCH":
                path = collection + "/" + name
                entry = next((d for d in docs[collection] if d["name"] == path), None)
                if entry is None:
                    entry = {"name":path, "fields":{}}
                    docs[collection].append(entry)
                entry["fields"].update(req.post_data_json["fields"])
                route.fulfill(json=entry)
            elif req.method == "DELETE":
                docs[collection] = [d for d in docs[collection] if d["name"] != collection + "/" + name]
                route.fulfill(json={})
            else:
                if name == "go_recipe_plans":
                    plan_reads += 1
                    if plan_reads == 1:
                        route.fulfill(status=503,json={})
                        return
                route.fulfill(json={"documents": docs[name]})
        elif url.hostname == "firebasestorage.googleapis.com":
            storage_calls.append(req.method)
            route.abort()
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
        retry = page.get_by_role("button",name="Reintentar planificación")
        expect(retry).to_be_visible()
        retry.click()
        expect(retry).to_have_count(0)
        tomorrow = (date.fromisoformat(today) + timedelta(days=1)).isoformat()
        plan_status = page.get_by_text("Añadida al", exact=False)
        page.get_by_label("Fecha", exact=True).fill(tomorrow)
        page.get_by_role("button",name="Añadir a una fecha").click()
        expect(plan_status).to_contain_text(tomorrow)
        for meal in ("comida","cena"):
            page.get_by_label("Fecha", exact=True).fill(today)
            page.get_by_role("combobox", name="Turno").select_option(meal)
            page.get_by_role("button",name="Añadir a una fecha").click()
            expect(plan_status).to_contain_text(today)
            expect(page.get_by_role("button",name="Añadir a una fecha")).to_be_enabled()
        card = page.locator(f'article[data-date="{today}"]')
        for view in ("hoy","semana"):
            page.locator("#vista-" + view).click()
            expect(card.get_by_role("link",name=title)).to_have_count(3)
            for label in ("Comida","Cena","Sin turno"):
                expect(card.get_by_text(label,exact=True)).to_be_visible()
            expect(card.get_by_text("Actividad de prueba",exact=False)).to_be_visible()
        card.get_by_role("button",name="Quitar " + title + " · Comida",exact=True).click()
        for view in ("hoy","semana"):
            page.locator("#vista-" + view).click()
            expect(card.get_by_role("link",name=title)).to_have_count(2)
            expect(card.get_by_text("Comida",exact=True)).to_have_count(0)
            expect(card.get_by_text("Cena",exact=True)).to_be_visible()
            expect(card.get_by_text("Sin turno",exact=True)).to_be_visible()
            expect(card.get_by_text("Actividad de prueba",exact=False)).to_be_visible()
            page.locator("#go-share").click()
            assert title not in page.evaluate("window.shared")
            page.emulate_media(media="print")
            expect(card.get_by_role("link",name=title).first).to_be_hidden()
            page.emulate_media(media="screen")
        page.locator("#go-recetas").click()
        page.get_by_role("button",name="Nueva receta").click()
        page.get_by_label("Nombre").fill("Guiso de prueba")
        page.get_by_label("Ingredientes").fill("Agua")
        page.get_by_label("Preparación").fill("Remover")
        page.get_by_role("button",name="Guardar receta").click()
        expect(page.locator("#recetario h2")).to_have_text("Guiso de prueba")
        page.get_by_role("button",name="Editar receta").click()
        page.get_by_label("Nombre").fill("Guiso editado")
        page.get_by_role("button",name="Guardar receta").click()
        expect(page.locator("#recetario h2")).to_have_text("Guiso editado")
        page.locator("#vista-hoy").click()
        card.get_by_role("link",name=title).first.click()
        page.once("dialog",lambda dialog:dialog.accept())
        page.get_by_role("button",name="Archivar receta").click()
        expect(page.get_by_text("Receta archivada")).to_be_visible()
        page.locator("#go-recetas").click()
        expect(page.get_by_role("link",name=title)).to_have_count(0)
        expect(page.get_by_role("link",name="Guiso editado")).to_be_visible()
        page.locator("#vista-hoy").click()
        card.get_by_role("link",name=title).first.click()
        expect(page.get_by_text("Receta archivada")).to_be_visible()
        assert not storage_calls
        page.emulate_media(media="print")
        expect(page.locator("#recetario")).to_be_hidden()
        page.emulate_media(media="screen")
        page.locator("#google-sign-out").click()
        expect(page.locator("#gate")).to_be_visible()
        assert title not in page.content()
        browser.close()


if __name__ == "__main__":
    test_recetario()
