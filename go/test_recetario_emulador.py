"""Ejecutar exclusivamente bajo emulators:exec con el proyecto demo-recetario."""
import base64
import json
import time
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from importar_mela import save_demo

project = "demo-recetario"
store = f"http://127.0.0.1:8080/v1/projects/{project}/databases/(default)/documents/"
bucket = f"http://127.0.0.1:9199/v0/b/{project}.appspot.com/o/"


class TemplateTest(unittest.TestCase):
    def test_emulators_use_reviewed_fragments(self):
        root = Path(__file__).parent
        for service in ("firestore", "storage"):
            with self.subTest(service=service):
                fragment = (root / "plantillas-recetario" / (service + ".fragment")).read_text()
                demo = (root / "demo-recetario" / (service + ".rules")).read_text()
                if service == "storage":
                    self.assertIn("[null, null]", fragment)
                    fragment = fragment.replace("[null, null]", "['demo-a@example.com', 'demo-b@example.com']")
                rules = [line.strip() for line in fragment.splitlines() if not line.startswith("//")]
                body = [line.strip() for line in demo.splitlines()]
                start = body.index(rules[0])
                self.assertEqual(body[start:], rules + ["}", "}"])


def token(uid):
    now = int(time.time())
    def encode(obj):
        return base64.urlsafe_b64encode(json.dumps(obj).encode()).decode().rstrip("=")
    return encode({"alg":"none","typ":"JWT"}) + "." + encode({
        "email": uid + "@example.com", "sub":uid, "user_id":uid, "aud":project, "iss":"https://securetoken.google.com/" + project,
        "iat":now, "exp":now + 3600, "auth_time":now, "firebase":{"sign_in_provider":"google.com"}
    }) + "."


def status(url, uid=None, body=None, method=None):
    headers = {"Content-Type":"application/json"}
    if uid:
        headers["Authorization"] = ("Firebase " if url.startswith(bucket) else "Bearer ") + token(uid)
    if isinstance(body, bytes):
        headers["Content-Type"] = "image/png"
        payload = body
    else:
        payload = None if body is None else json.dumps(body).encode()
    req = Request(url, headers=headers, method=method or ("GET" if body is None else "PATCH"),
                  data=payload)
    try:
        with urlopen(req,timeout=10) as response:
            return response.status
    except HTTPError as exc:
        return exc.code


if __name__ == "__main__":
    png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB+8AAAAASUVORK5CYII="
    rid = "demo-ficha"
    save_demo(rid, dict(title="Sopa lunar",ingredients="Agua",instructions="Remover"),
              [(base64.b64decode(png), "image/png")])
    recipe = store + "go_recipes/" + rid
    photo = bucket + "go_recipe_photos%2F" + rid + "%2F0?alt=media"
    date = "2030-01-02"
    plan = store + "go_recipe_plans/" + date + "_" + rid
    fields = {"fields":{"date":{"stringValue":date},"recipeId":{"stringValue":rid}}}
    # Simula un documento preexistente únicamente en el emulador de loopback.
    seed = Request(plan, method="PATCH", data=json.dumps(fields).encode(),
                   headers={"Authorization":"Bearer owner", "Content-Type":"application/json"})
    with urlopen(seed, timeout=10) as response:
        assert response.status == 200
    for uid in (None, "demo-otra"):
        for url in (recipe,store + "go_recipes",photo,store + "go_recipe_plans"):
            assert status(url,uid) in (401,403), url
        assert status(plan,uid,fields) in (401,403)
    for uid in ("demo-a", "demo-b"):
        for url in (recipe, store + "go_recipes", photo, store + "go_recipe_plans"):
            assert status(url, uid) == 200, url
        assert status(plan, uid, fields) == 403
        assert status(plan, uid) == 200
        assert status(recipe, uid, fields) == 403
        assert status(store + "go_recipes/new", uid, fields) == 403
        assert status(bucket + "?prefix=go_recipe_photos%2F", uid) == 403
        assert status(photo, uid, method="DELETE") == 403
        upload = bucket.rstrip("/") + "?name=go_recipe_photos%2F" + rid + "%2F1"
        assert status(upload, uid, base64.b64decode(png), method="POST") == 403
        for invalid in ({}, {**fields["fields"], "extra":{"stringValue":"demo"}},
                        {**fields["fields"], "date":{"integerValue":"1"}},
                        {**fields["fields"], "date":{"stringValue":"2030/01/02"}},
                        {**fields["fields"], "recipeId":{"stringValue":"bad!"}}):
            assert status(plan, uid, {"fields":invalid}) == 403
        assert status(plan + "_otro", uid, fields) == 403
        missing = {"fields":{**fields["fields"], "recipeId":{"stringValue":"missing"}}}
        assert status(store + "go_recipe_plans/" + date + "_missing", uid, missing) == 403
    text_fields = {k: {"stringValue": k} for k in ("title", "ingredients", "instructions")}
    text_fields["photoCount"] = {"integerValue":"0"}
    new_recipe = store + "go_recipes/demo-ui"
    for denied in (None, "demo-otra"):
        assert status(new_recipe, denied, {"fields":text_fields}) in (401,403)
    assert status(new_recipe, uid, {"fields":text_fields}) == 200
    for denied in (None, "demo-otra"):
        assert status(new_recipe, denied, {"fields":text_fields}) in (401,403)
        assert status(new_recipe, denied, {"fields":{**text_fields, "archived":{"booleanValue":True}}}) in (401,403)
    text_fields["title"] = {"stringValue":"Receta demo editada"}
    assert status(new_recipe, uid, {"fields":text_fields}) == 200
    for meal in ("comida", "cena"):
        meal_fields = {"fields":{**fields["fields"], "slot":{"stringValue":meal}}}
        meal_plan = store + "go_recipe_plans/" + date + "~" + meal + "~" + rid
        for denied in (None, "demo-otra"):
            assert status(meal_plan, denied, meal_fields) in (401,403)
        assert status(meal_plan, uid, meal_fields) == 200  # create
        assert status(meal_plan, uid, meal_fields) == 200  # update
        for bad in ({"slot":{"stringValue":"otro"}}, {"slot":{"integerValue":"1"}},
                    {"extra":{"booleanValue":True}}, {"date":{"stringValue":"2030/01/02"}}):
            assert status(meal_plan, uid, {"fields":{**meal_fields["fields"], **bad}}) == 403
        assert status(meal_plan + "x", uid, meal_fields) == 403
        for denied in (None, "demo-otra"):
            assert status(meal_plan, denied, method="DELETE") in (401,403)
        assert status(meal_plan, uid, method="DELETE") == 200
        assert status(plan, uid, meal_fields) == 403
    assert status(new_recipe, uid, {"fields":{**text_fields, "photoCount":{"integerValue":"1"}}}) == 403
    assert status(new_recipe, uid, {"fields":{**text_fields, "archived":{"booleanValue":True}}}) == 200
    assert status(new_recipe, uid, method="DELETE") == 403
    assert status(plan, uid, method="DELETE") == 200
    print("Permisos de ambas cuentas demo, validación de planes y fotos privadas verificados.")
