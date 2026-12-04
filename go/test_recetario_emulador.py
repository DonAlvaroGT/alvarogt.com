"""Ejecutar exclusivamente bajo emulators:exec con el proyecto demo-recetario."""
import base64
import json
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from importar_mela import import_archive, save_demo
from test_importar_mela import archive

project = "demo-recetario"
store = f"http://127.0.0.1:8080/v1/projects/{project}/databases/(default)/documents/"
bucket = f"http://127.0.0.1:9199/v0/b/{project}.appspot.com/o/"


def token(uid):
    now = int(time.time())
    def encode(obj):
        return base64.urlsafe_b64encode(json.dumps(obj).encode()).decode().rstrip("=")
    return encode({"alg":"none","typ":"JWT"}) + "." + encode({
        "sub":uid, "user_id":uid, "aud":project, "iss":"https://securetoken.google.com/" + project,
        "iat":now, "exp":now + 3600, "auth_time":now, "firebase":{"sign_in_provider":"google.com"}
    }) + "."


def status(url, uid=None, body=None):
    headers = {"Content-Type":"application/json"}
    if uid:
        headers["Authorization"] = ("Firebase " if url.startswith(bucket) else "Bearer ") + token(uid)
    req = Request(url, headers=headers, method="GET" if body is None else "PATCH",
                  data=None if body is None else json.dumps(body).encode())
    try:
        with urlopen(req,timeout=10) as response:
            return response.status
    except HTTPError as exc:
        return exc.code


if __name__ == "__main__":
    ids = []
    def save(rid, fields, photos):
        save_demo(rid, fields, photos)
        ids.append(rid)
    png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB+8AAAAASUVORK5CYII="
    data = archive(dict(id="demo-1",title="Sopa lunar",ingredients="Agua",instructions="Remover",images=[png]))
    assert import_archive(data,save) == 1
    rid = ids[0]
    recipe = store + "go_recipes/" + rid
    photo = bucket + "go_recipe_photos%2F" + rid + "%2F0?alt=media"
    date = "2030-01-02"
    plan = store + "go_recipe_plans/" + date + "_" + rid
    fields = {"fields":{"date":{"stringValue":date},"recipeId":{"stringValue":rid}}}
    for uid in (None, "demo-otra"):
        for url in (recipe,store + "go_recipes",photo,store + "go_recipe_plans"):
            assert status(url,uid) in (401,403), url
        assert status(plan,uid,fields) in (401,403)
    uid = "demo-cocinero"
    for url in (recipe,store + "go_recipes",photo,store + "go_recipe_plans"):
        assert status(url,uid) == 200, url
    assert status(plan,uid,fields) == 200
    assert status(recipe,uid,fields) == 403
    assert status(plan,uid,{"fields":{}}) == 403
    print("Importación ficticia, foto privada y permisos de recetas y planificación verificados.")
