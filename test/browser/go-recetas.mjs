import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { chromium, devices } from 'playwright-core';

const origin = 'http://127.0.0.1:48239';
const root = new URL('../../', import.meta.url);
const sdk = 'https://www.gstatic.com/firebasejs/12.1.0/';
const documents = 'projects/demo-go/databases/(default)/documents';
const rest = `https://firestore.googleapis.com/v1/${documents}/`;
const commitUrl = rest.slice(0,-1) + ':commit';
const storage = 'https://firebasestorage.googleapis.com/v0/b/demo-go.appspot.com/o/go_recipe_photos%2Fmain%2F0?alt=media';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB+8AAAAASUVORK5CYII=', 'base64');
const today = '2030-12-31', tomorrow = '2031-01-01', afterTomorrow = '2031-01-02';
const legacyKey = `${today}_main`;
const mealKey = (date,slot,id = 'main') => `${date}~${slot}~${id}`;
const title = 'Pollo al limón';
const printed = `${title}\n\nIngredientes\nPollo\nVerduras\n\nPreparación\nCalentar el horno\nRemover`;
const headers = {'access-control-allow-origin':origin, 'access-control-allow-headers':'authorization,content-type',
  'access-control-allow-methods':'GET,PATCH,POST,DELETE,OPTIONS'};
const assets = new Map([
  ['/go/', 'go/index.html'], ['/pie.js','pie.js'], ['/favicon.ico','favicon.ico'],
  ...['recetas','trip_line','comedor','stamp','ropa','tiempo','reglas','fechas','vista','compartir']
    .map(name => [`/go/${name}.mjs`,`go/${name}.mjs`])
]);
const types = {html:'text/html',mjs:'text/javascript',js:'text/javascript',ico:'image/x-icon'};
const fields = obj => Object.fromEntries(Object.entries(obj).map(([k,v]) => [k,{stringValue:v}]));
const recipe = (id, name, ingredients, instructions, extra) => ({name:`go_recipes/${id}`,
  updateTime:'2030-01-01T00:00:00Z', fields:{...fields({title:name,ingredients,instructions}),...extra}});
const plan = (key, date, recipeId, slot) => ({name:`go_recipe_plans/${key}`,
  fields:fields({date,recipeId,...(slot ? {slot} : {})})});
const sdkModules = {
  'firebase-app.js': 'export const initializeApp = () => ({});',
  'firebase-auth.js': `const service = {currentUser:null}; let callback;
    export const getAuth=()=>service, setPersistence=async()=>{}, browserLocalPersistence={};
    export class GoogleAuthProvider {setCustomParameters(){}}
    export const onAuthStateChanged=(s,f)=>{callback=f; f(null)};
    export const signInWithPopup=async()=>callback(service.currentUser={uid:'demo',displayName:'Demo',getIdToken:async()=>window.mockIdToken?.() ?? 'mock-token'});
    export const signOut=async()=>callback(service.currentUser=null);`,
  'firebase-firestore.js': `export const getFirestore=()=>({}), doc=(...args)=>args;
    export const getDoc=async path=>({exists:()=>true,data:()=>({body:JSON.stringify(
      path.at(-1)==='go_data' ? {schema_version:1,days:[{date:'${today}',events:[{title:'Actividad de prueba',time:'12:00'}]}]} : {})})});`
};
let browser;
before(async () => {
  browser = await chromium.launch({executablePath:process.env.CHROME_BIN || '/usr/bin/google-chrome',
    args:['--disable-background-networking','--disable-quic','--proxy-server=http://127.0.0.1:9',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
});
after(async () => { await browser?.close(); });

async function open(t, {route = 'recetas/main', wake = 'ok', embedded = false, plansError = false, denied = false} = {}) {
  const context = await browser.newContext({...devices['Pixel 7'], serviceWorkers:'block', timezoneId:'America/Los_Angeles'});
  t.after(() => context.close());
  const docs = {
    go_recipes:new Map([
      ['side',recipe('side','Pescado de prueba','Limón','Usar freidora')],
      ['main',recipe('main',title,' Pollo \r\n\nVerduras ',' Calentar el horno\n\nRemover ',{photoCount:{integerValue:'1'}})],
      ['old',recipe('old','Thermomix antigua','Agua','Mezclar',{archived:{booleanValue:true}})]
    ]),
    go_recipe_plans:new Map([
      [legacyKey,plan(legacyKey,today,'main')],
      [mealKey('2030-12-30','comida'),plan(mealKey('2030-12-30','comida'),'2030-12-30','main','comida')],
      [mealKey(afterTomorrow,'cena'),plan(mealKey(afterTomorrow,'cena'),afterTomorrow,'main','cena')]
    ])
  };
  const reads = [], writes = [], errors = [], versions = [], unexpected = [];
  const commit = {collision:'ALREADY_EXISTS'};
  const fail = async (request, info) => {
    unexpected.push(`${request.method()} ${request.url()} (${info})`);
  };
  await context.route('**/*', async r => {
    const req = r.request(), url = new URL(req.url()), method = req.method();
    const json = (value,status = 200) => r.fulfill({json:value, status, headers});
    if (url.origin === origin) {
      if (embedded && url.pathname === '/casa-mock/') return r.fulfill({contentType:'text/html',body:
        `<script>window.__casaAuth={ok:()=>true,email:()=>"Demo",idToken:async()=>"mock-token"}</script>
        <main id="scroller"><iframe data-casa-view="go" src="/go/#${route}" style="width:100%;height:90vh"></iframe></main>`});
      const file = assets.get(url.pathname);
      if (file) {
        if (file === 'go/recetas.mjs') versions.push(url.searchParams.get('v'));
        return r.fulfill({body:await readFile(new URL(file,root)), contentType:types[file.split('.').at(-1)]});
      }
      if (url.pathname === '/go/firebase.public.json') {
        return json({apiKey:'AIza-demo',projectId:'demo-go',storageBucket:'demo-go.appspot.com'});
      }
      if (url.pathname === '/go/festivos.json') return json({schema_version:1,festivos:[]});
    }
    if (req.url().startsWith(sdk) && sdkModules[url.pathname.split('/').at(-1)]) {
      return r.fulfill({body:sdkModules[url.pathname.split('/').at(-1)],contentType:'text/javascript',headers});
    }
    // Weather is optional and intentionally unavailable; no external request is continued.
    if (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') return json({},503);
    if (req.url() === storage && req.headers().authorization === 'Firebase mock-token') {
      reads.push('photo');
      return r.fulfill({body:png, contentType:'image/png', headers});
    }
    if (req.url() === commitUrl && method === 'POST' && req.headers().authorization === 'Bearer mock-token') {
      const payload = req.postDataJSON();
      writes.push({method,url:req.url(),payload});
      const [create,remove] = payload.writes || [];
      const prefix = `${documents}/go_recipe_plans/`;
      const key = name => name?.startsWith(prefix) ? name.slice(prefix.length) : null;
      const destination = key(create?.update?.name), source = key(remove?.delete);
      if (payload.writes?.length !== 2 || !destination || !source || destination === source ||
          create.currentDocument?.exists !== false || remove.currentDocument?.exists !== true) {
        await fail(req,'commit sin las dos precondiciones');
        return json({},400);
      }
      if (commit.error) return json({error:{status:commit.error}},503);
      const table = docs.go_recipe_plans;
      if (table.has(destination)) return json({error:{status:commit.collision}},commit.collision === 'ALREADY_EXISTS' ? 409 : 400);
      if (!table.has(source)) return json({error:{status:'FAILED_PRECONDITION'}},400);
      table.set(destination,{...create.update,name:`go_recipe_plans/${destination}`});
      table.delete(source);
      await commit.beforeReply?.();
      return json({writeResults:[{},{}],commitTime:'2031-01-01T00:00:00Z'});
    }
    if (req.url().startsWith(rest) && req.headers().authorization === 'Bearer mock-token') {
      const [collection,key] = req.url().slice(rest.length).split('?')[0].split('/').map(decodeURIComponent);
      if (Object.hasOwn(docs,collection)) {
        const table = docs[collection];
        if (method === 'GET' && !key) {
          reads.push(collection);
          if (denied) return json({},403);
          if (plansError && collection === 'go_recipe_plans' && reads.filter(x=>x===collection).length === 1) return json({},503);
          return json({documents:[...table.values()]});
        }
        if (method === 'GET' && key) {
          reads.push(`${collection}/${key}`);
          return table.has(key) ? json(table.get(key)) : json({},404);
        }
        if (method === 'DELETE' && key) {
          writes.push({method,collection,key});
          table.delete(key);
          return json({});
        }
        if (method === 'PATCH' && key) {
          const payload = req.postDataJSON().fields;
          writes.push({method,collection,key,payload,query:Object.fromEntries(url.searchParams)});
          const doc = {name:`${collection}/${key}`,updateTime:'2030-01-01T00:00:01Z',fields:{...table.get(key)?.fields,...payload}};
          table.set(key,doc);
          return json(doc);
        }
      }
    }
    await fail(req,'sin mock');
    return r.abort();
  });
  await context.addInitScript(({wake}) => {
    let visibility = 'visible';
    Object.defineProperty(document,'visibilityState',{get:()=>visibility});
    window.mockVisibility = state => { visibility = state; document.dispatchEvent(new Event('visibilitychange')); };
    window.w = {requests:0, releases:0, mode:wake, pending:[], locks:[]};
    Object.defineProperty(navigator,'wakeLock',{value:wake === 'unsupported' ? undefined : {
      request(type) {
        if (type !== 'screen') throw Error('tipo');
        w.requests++;
        function create() {
          const lock = new EventTarget();
          lock.released = false;
          lock.release = async () => {
            if (lock.released) return;
            lock.released = true;
            w.releases++;
            lock.dispatchEvent(new Event('release'));
          };
          w.locks.push(lock);
          return lock;
        }
        if (w.mode === 'deny') return Promise.reject(Error('denegado'));
        if (w.mode === 'pending') return new Promise(resolve => w.pending.push(() => resolve(create())));
        return Promise.resolve(create());
      }
    }});
    window.clip = {mode:'ok', texts:[], fallback:[]};
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text => {
      if (clip.mode !== 'ok') throw Error('denegado');
      clip.texts.push(text);
    }}});
    document.execCommand = cmd => {
      if (cmd !== 'copy' || clip.mode !== 'fallback') return false;
      const input = document.activeElement;
      clip.fallback.push(input.value.slice(input.selectionStart,input.selectionEnd));
      return true;
    };
    Object.defineProperty(navigator,'share',{value:async data => { window.shared = data.text; }});
  }, {wake});
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setFixedTime(new Date('2030-12-30T23:30:00Z'));
  await page.goto(embedded ? `${origin}/casa-mock/` : `${origin}/go/#${route}`);
  const view = embedded ? page.frameLocator('iframe') : page;
  async function login() {
    await page.waitForFunction(() => document.querySelector('#google-status')?.textContent === 'Sin sesión');
    await page.locator('#gate-sign-in').click();
    await page.locator('#app').waitFor({state:'visible'});
  }
  t.after(() => {
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
    assert.ok(versions.length && versions.every(v => /^\d{8}[a-z]$/u.test(v) && v !== '20261215'));
  });
  return {page,view,login,reads,writes,commit,plans:docs.go_recipe_plans,panel:view.locator('#recetario')};
}

const button = (view, name) => view.getByRole('button',{name,exact:true});
const visible = locator => locator.waitFor({state:'visible'});
const hidden = locator => locator.waitFor({state:'hidden'});
const wakeButton = panel => button(panel,'Mantener pantalla encendida');
const wakeOn = text => text.getByText('Pantalla encendida mientras estés en esta ficha.',{exact:true});

async function fit(page, selectors) {
  for (const width of [320,393]) {
    await page.setViewportSize({width,height:900});
    assert.deepEqual(await page.evaluate(selectors => ({
      overflow:document.documentElement.scrollWidth > innerWidth,
      short:[...document.querySelectorAll(selectors)].filter(el => el.getClientRects().length)
        .filter(el => {const r = el.getBoundingClientRect(); return r.height < 44 || r.left < 0 || r.right > innerWidth;})
        .map(el => el.textContent)
    }),selectors), {overflow:false,short:[]}, `${width} px: dianas y contenido dentro de la pantalla`);
  }
}

test('Go privado: búsqueda por ingrediente y título, prioridad, chips y catálogo móvil', async t => {
  const {page,panel,login,reads} = await open(t,{route:'recetas'});
  await visible(page.locator('#gate'));
  assert.deepEqual(reads,[]);
  assert.equal((await page.content()).includes(title),false);
  await login();
  const search = panel.getByRole('searchbox');
  await search.fill(' LIMON ');
  assert.deepEqual(await panel.getByRole('link').allTextContents(),[title,'Pescado de prueba']);
  const chips = panel.getByRole('group',{name:'Filtros de recetas'});
  assert.deepEqual(await chips.getByRole('button').allTextContents(),['Freidora','Horno','Pescado','Pollo','Verdura']);
  const horno = button(chips,'Horno'), pollo = button(chips,'Pollo');
  await horno.click();
  await pollo.click();
  assert.equal(await horno.getAttribute('aria-pressed'),'true');
  assert.equal(await pollo.getAttribute('aria-pressed'),'true');
  assert.deepEqual(await panel.getByRole('link').allTextContents(),[title]);
  await search.fill('agua');
  await visible(panel.getByText('Sin resultados'));
  await search.fill(' limon ');
  await fit(page,'#recetario :is(button,input,a)');
  await horno.click();
  await pollo.click();
  assert.equal(await horno.getAttribute('aria-pressed'),'false');
  assert.equal(await panel.getByRole('link').count(),2);
});

test('ficha móvil: foto, checklist táctil efímera y copia confirmada o selección manual', async t => {
  const {page,panel,login,writes,reads} = await open(t);
  await login();
  const image = panel.locator('.receta-foto');
  await visible(image);
  await page.waitForFunction(() => document.querySelector('.receta-foto')?.naturalWidth > 0);
  assert.equal(reads.filter(x=>x==='photo').length,1);
  assert.equal(await image.evaluate(node => node === node.parentElement.firstElementChild &&
    getComputedStyle(node).objectFit === 'cover' && parseFloat(getComputedStyle(node).borderRadius) > 0),true);
  assert.deepEqual(await panel.locator('.receta-check span').allTextContents(),['Pollo','Verduras','Calentar el horno','Remover']);
  await fit(page,'#recetario :is(button,input:not([type=checkbox]),select,a,.receta-check)');
  await panel.locator('.receta-check').filter({hasText:'Verduras'}).locator('span').tap();
  const item = panel.getByRole('checkbox',{name:'Verduras'});
  assert.equal(await item.isChecked(),true);
  assert.equal(await item.locator('+ span').evaluate(node => getComputedStyle(node).textDecorationLine),'line-through');
  await button(panel,'Desmarcar todo').click();
  assert.equal(await item.isChecked(),false);
  await item.check();
  const copy = button(panel,'Copiar receta');
  const copied = panel.getByRole('status').filter({hasText:/^Copiada$/u});
  await copy.click();
  await visible(copied);
  assert.deepEqual(await page.evaluate(() => clip.texts),[printed]);
  await hidden(copied);
  await page.evaluate(() => { clip.mode = 'fallback'; });
  await copy.click();
  await visible(copied);
  assert.deepEqual(await page.evaluate(() => clip.fallback),[printed]);
  await page.evaluate(() => { clip.mode = 'manual'; });
  await copy.click();
  await visible(panel.getByText('Copia el texto seleccionado.'));
  const manual = panel.getByRole('textbox',{name:'Texto de la receta'});
  assert.equal(await manual.evaluate(node => document.activeElement === node &&
    node.selectionStart === 0 && node.selectionEnd === node.value.length && node.readOnly),true);
  assert.equal(await manual.inputValue(),printed);
  assert.equal(await copied.count(),0);
  assert.equal(await item.isChecked(),true);
  await panel.getByRole('link',{name:'Volver a recetas'}).click();
  await panel.getByRole('link',{name:title}).click();
  assert.equal(await item.isChecked(),false);
  assert.deepEqual(writes,[]);
});

test('plan: salto de año en Madrid, historial local, retry, turnos, planes legados e impresión/Compartir', async t => {
  const {page,panel,login,writes,reads} = await open(t,{plansError:true});
  await login();
  await button(panel,'Reintentar planificación').click();
  const summary = panel.locator('.receta-resumen');
  await visible(summary.filter({hasText:'Última vez planificada: Hoy'}));
  assert.match(await summary.textContent(),/Próxima: 2 de enero de 2031/u);
  const date = panel.getByLabel('Fecha',{exact:true});
  const shortcuts = panel.getByRole('group',{name:'Fechas rápidas'});
  for (const [label, expected] of [['Pasado',afterTomorrow],['Mañana',tomorrow],['Hoy',today],['Mañana',tomorrow]]) {
    await button(shortcuts,label).click();
    assert.equal(await date.inputValue(),expected);
  }
  const slot = panel.getByRole('combobox',{name:'Turno'});
  assert.deepEqual(await slot.locator('option').allTextContents(),['Comida','Cena']);
  assert.equal(await slot.inputValue(),'comida');
  await slot.selectOption('cena');
  await button(panel,'Añadir a una fecha').click();
  await visible(summary.filter({hasText:'Próxima: 1 de enero de 2031'}));
  assert.deepEqual(writes.map(x=>[x.key,x.payload.slot]),[[`${tomorrow}~cena~main`,{stringValue:'cena'}]]);
  assert.equal(reads.filter(x=>x==='go_recipe_plans').length,2);
  await button(page,'Compartir').click();
  await page.waitForFunction(() => typeof window.shared === 'string');
  assert.match(await page.evaluate(() => window.shared),/Actividad de prueba/u);
  assert.doesNotMatch(await page.evaluate(() => window.shared),/Pollo|Ingredientes|recetas/u);
  await page.emulateMedia({media:'print'});
  await hidden(panel);
  const day = page.locator(`article[data-date="${today}"]`);
  await visible(day);
  await hidden(day.getByRole('link',{name:title}));
  await page.emulateMedia({media:'screen'});
  await page.locator('#vista-hoy').click();
  await visible(day.getByText('Sin turno',{exact:true}));
  await day.getByRole('button',{name:`Quitar ${title} · Sin turno`}).click();
  await hidden(day.getByRole('link',{name:title}));
  await page.locator('#go-recetas').click();
  await panel.getByRole('link',{name:title}).click();
  await visible(summary.filter({hasText:'Última vez planificada: 30 de diciembre de 2030'}));
  await panel.getByRole('link',{name:'Volver a recetas'}).click();
  await panel.getByRole('link',{name:'Pescado de prueba'}).click();
  await visible(summary.filter({hasText:'No se ha planificado todavía.'}));
});

const dayCard = (view, date) => view.locator(`article[data-date="${date}"]`);
const moveButton = (card, slot) => button(card,`Mover ${title} · ${slot}`);
const moveDate = form => form.getByLabel('Fecha',{exact:true});
const moveSlot = form => form.getByRole('combobox',{name:'Turno'});
async function openMove(card, slot = 'Sin turno') {
  await moveButton(card,slot).click();
  return card.getByRole('form',{name:`Mover ${title} · ${slot}`});
}
const occupied = 'Ese destino ya tiene el mismo plato.';
const notMoved = 'No se pudo mover el plato. Vuelve a intentarlo.';
const setPlan = (table, date, slot, id = 'main') => {
  const key = mealKey(date,slot,id);
  table.set(key,plan(key,date,id,slot));
  return key;
};

test('Mover exige elegir turno antes de escribir si el plan no tiene un turno válido', async t => {
  for (const [sourceSlot,targetSlot,targetLabel] of [[undefined,'cena','Cena'],['merienda','comida','Comida']]) {
    const {page,login,writes,plans} = await open(t,{route:''});
    const original = plan(legacyKey,today,'main',sourceSlot);
    plans.set(legacyKey,original);
    await login();
    const from = dayCard(page,today), to = dayCard(page,tomorrow);
    const form = await openMove(from), slot = moveSlot(form), save = button(form,'Guardar');
    assert.deepEqual(await slot.locator('option').allTextContents(),['Elige turno','Comida','Cena']);
    assert.equal(await slot.inputValue(),'');
    await button(form,'Mañana').click();
    await save.click();
    await visible(form.getByRole('status').filter({hasText:/^Elige un turno\.$/u}));
    assert.equal(await slot.inputValue(),'');
    assert.deepEqual(writes,[]);
    assert.strictEqual(plans.get(legacyKey),original);
    assert.equal(plans.has(mealKey(tomorrow,targetSlot)),false);
    await slot.selectOption(targetSlot);
    await save.click();
    await visible(moveButton(to,targetLabel));
    await hidden(moveButton(from,'Sin turno'));
    assert.deepEqual(writes.map(({method,url}) => [method,url]),[['POST',commitUrl]]);
    assert.equal(plans.has(legacyKey),false);
    assert.deepEqual(plans.get(mealKey(tomorrow,targetSlot))?.fields,fields({date:tomorrow,recipeId:'main',slot:targetSlot}));
  }
});

test('Mover en móvil: traslada un plan legado y permite cambiar solo el turno; no pasa a Compartir ni Copiar', async t => {
  const {page,panel,login,writes,reads,plans} = await open(t,{route:''});
  const unrelated = setPlan(plans,tomorrow,'cena','side');
  await login();
  const from = dayCard(page,today), to = dayCard(page,tomorrow);
  const form = await openMove(from);
  assert.equal(await moveButton(from,'Sin turno').getAttribute('aria-expanded'),'true');
  assert.equal(await moveButton(from,'Sin turno').locator('xpath=preceding-sibling::*[1]').textContent(),'Quitar');
  const date = moveDate(form), slot = moveSlot(form);
  assert.equal(await date.inputValue(),today);
  for (const [label, expected] of [['Pasado',afterTomorrow],['Hoy',today],['Mañana',tomorrow]]) {
    await button(form,label).click();
    assert.equal(await date.inputValue(),expected);
  }
  await slot.selectOption('cena');
  await fit(page,'.recetas-dia :is(button,input,select,a)');
  await button(page,'Compartir').click();
  await page.waitForFunction(() => typeof window.shared === 'string');
  assert.match(await page.evaluate(() => window.shared),/Actividad de prueba/u);
  assert.doesNotMatch(await page.evaluate(() => window.shared),/Mover|Guardar|Pollo|Ingredientes/u);
  assert.deepEqual(writes,[]);
  await button(form,'Guardar').click();
  await visible(moveButton(to,'Cena'));
  await hidden(moveButton(from,'Sin turno'));
  const firstDestination = mealKey(tomorrow,'cena');
  const path = `${documents}/go_recipe_plans/`;
  assert.deepEqual(writes,[{method:'POST',url:commitUrl,payload:{writes:[
    {update:{name:path + firstDestination,fields:fields({date:tomorrow,recipeId:'main',slot:'cena'})},currentDocument:{exists:false}},
    {delete:path + legacyKey,currentDocument:{exists:true}}
  ]}}]);
  assert.equal(plans.has(legacyKey),false);
  assert.equal(plans.has(unrelated),true);
  const second = await openMove(to,'Cena');
  assert.equal(await moveDate(second).inputValue(),tomorrow);
  assert.deepEqual(await moveSlot(second).locator('option').allTextContents(),['Comida','Cena']);
  assert.equal(await moveSlot(second).inputValue(),'cena');
  await moveSlot(second).selectOption('comida');
  await button(second,'Guardar').click();
  await visible(moveButton(to,'Comida'));
  await hidden(moveButton(to,'Cena'));
  assert.deepEqual(writes[1].payload.writes.map(write => write.update?.name || write.delete),[
    path + mealKey(tomorrow,'comida'), path + firstDestination
  ]);
  assert.equal(reads.filter(read => read === 'go_recipe_plans').length,1);
  await to.getByRole('link',{name:title,exact:true}).click();
  await visible(panel.locator('.receta-resumen').filter({hasText:'Próxima: 1 de enero de 2031'}));
  await button(panel,'Copiar receta').click();
  await visible(panel.getByText('Copiada',{exact:true}));
  assert.deepEqual(await page.evaluate(() => clip.texts),[printed]);
  assert.equal(await panel.locator('.mover-plan').count(),0);
});

test('Mover no escribe al cancelar, con fecha o turno inválidos, al mismo sitio o a un duplicado cargado', async t => {
  const {page,login,writes,plans} = await open(t,{route:''});
  setPlan(plans,today,'comida');
  setPlan(plans,tomorrow,'cena');
  await visible(page.locator('#gate'));
  assert.equal(await page.getByRole('button',{name:/^Mover /u}).count(),0);
  await login();
  const card = dayCard(page,today);
  const form = await openMove(card,'Comida');
  const save = button(form,'Guardar'), status = form.getByRole('status');
  const date = moveDate(form), slot = moveSlot(form);
  await save.click();
  await visible(status.filter({hasText:'El plato ya está en esa fecha y turno.'}));
  await date.fill('');
  await save.click();
  await visible(status.filter({hasText:'Elige una fecha y un turno válidos.'}));
  await date.fill(tomorrow);
  await slot.evaluate(select => { select.selectedIndex = -1; });
  await save.click();
  await visible(status.filter({hasText:'Elige una fecha y un turno válidos.'}));
  await slot.selectOption('cena');
  await save.click();
  await visible(status.filter({hasText:occupied}));
  await button(form,'Cancelar').click();
  await hidden(form);
  assert.equal(await moveButton(card,'Comida').evaluate(button => document.activeElement === button),true);
  assert.equal(await moveButton(card,'Comida').getAttribute('aria-expanded'),'false');
  assert.deepEqual(writes,[]);
  assert.equal(plans.has(mealKey(today,'comida')),true);
  assert.equal(plans.has(mealKey(tomorrow,'cena')),true);
});

test('Mover avisa de un destino ocupado en otro cliente y no borra el origen ni sobrescribe', async t => {
  for (const collision of ['ALREADY_EXISTS','FAILED_PRECONDITION']) {
    const {page,login,reads,writes,plans,commit} = await open(t,{route:''});
    commit.collision = collision;
    await login();
    const card = dayCard(page,today);
    const form = await openMove(card);
    const key = mealKey(tomorrow,'cena');
    const concurrent = {...plan(key,tomorrow,'main','cena'),updateTime:'2031-01-01T12:00:00Z'};
    plans.set(key,concurrent);
    await button(form,'Mañana').click();
    await moveSlot(form).selectOption('cena');
    await button(form,'Guardar').click();
    await visible(form.getByRole('status').filter({hasText:occupied}));
    await visible(card.getByRole('link',{name:title,exact:true}));
    assert.deepEqual(writes.map(write => write.method),['POST']);
    assert.equal(plans.has(legacyKey),true);
    assert.strictEqual(plans.get(key),concurrent);
    assert.equal(reads.includes(`go_recipe_plans/${key}`),collision === 'FAILED_PRECONDITION');
  }
});

test('Mover conserva el plato y el formulario ante un fallo; si falta el origen no crea destino', async t => {
  const {page,login,writes,plans,commit} = await open(t,{route:''});
  await login();
  const card = dayCard(page,today), to = dayCard(page,tomorrow);
  const form = await openMove(card);
  const key = mealKey(tomorrow,'comida');
  const original = plans.get(legacyKey);
  commit.error = 'UNAVAILABLE';
  await moveDate(form).fill(tomorrow);
  await moveSlot(form).selectOption('comida');
  const save = button(form,'Guardar');
  await save.click();
  await visible(form.getByRole('status').filter({hasText:notMoved}));
  await visible(card.getByRole('link',{name:title,exact:true}));
  assert.strictEqual(plans.get(legacyKey),original);
  assert.equal(plans.has(key),false);
  assert.equal(await moveDate(form).inputValue(),tomorrow);
  delete commit.error;
  plans.delete(legacyKey);
  await save.click();
  await visible(form.getByRole('status').filter({hasText:notMoved}));
  assert.equal(plans.has(key),false);
  plans.set(legacyKey,original);
  await save.click();
  await visible(moveButton(to,'Comida'));
  assert.deepEqual(writes.map(write => write.method),['POST','POST','POST']);
});

test('Mover no envía el commit tras cambiar de sesión mientras espera el ID token', async t => {
  const {page,login,writes,plans} = await open(t,{route:''});
  await login();
  const form = await openMove(dayCard(page,today));
  await button(form,'Mañana').click();
  await moveSlot(form).selectOption('comida');
  await page.evaluate(endpoint => {
    window.mockIdToken = () => new Promise(resolve => {
      delete window.mockIdToken;
      window.releaseIdToken = resolve;
    });
    const originalFetch = window.fetch;
    window.commitAttempts = 0;
    window.fetch = (...args) => {
      if (args[0] === endpoint) window.commitAttempts++;
      return originalFetch(...args);
    };
  },commitUrl);
  await button(form,'Guardar').click();
  await page.waitForFunction(() => typeof window.releaseIdToken === 'function');
  await page.locator('#google-sign-out').click();
  await visible(page.locator('#gate'));
  await login();
  await visible(moveButton(dayCard(page,today),'Sin turno'));
  assert.equal(await page.evaluate(async () => {
    window.releaseIdToken('mock-token');
    await new Promise(resolve => setTimeout(resolve,0));
    return window.commitAttempts;
  }),0);
  assert.deepEqual(writes,[]);
  assert.equal(plans.has(legacyKey),true);
  assert.equal(await form.count(),0);
});

test('Mover ignora una respuesta tardía de commit en la nueva sesión', {timeout:15000}, async t => {
  const {page,login,writes,plans,commit} = await open(t,{route:''});
  await login();
  const card = dayCard(page,today), to = dayCard(page,tomorrow);
  const form = await openMove(card), original = plans.get(legacyKey);
  let markReceived, releaseReply;
  const received = new Promise(resolve => { markReceived = resolve; });
  const heldReply = new Promise(resolve => { releaseReply = resolve; });
  t.after(() => releaseReply());
  commit.beforeReply = () => { markReceived(); return heldReply; };
  await page.evaluate(endpoint => {
    const originalFetch = window.fetch;
    window.fetch = async (...args) => {
      const response = await originalFetch(...args);
      if (response.url === endpoint) {
        const parse = response.json.bind(response);
        response.json = async () => {
          const value = await parse();
          setTimeout(() => { window.commitDelivered = true; },0);
          return value;
        };
      }
      return response;
    };
  },commitUrl);
  await button(form,'Mañana').click();
  await moveSlot(form).selectOption('comida');
  await button(form,'Guardar').click();
  await received;
  assert.equal(await button(form,'Guardar').isDisabled(),true);
  await visible(card.getByRole('link',{name:title,exact:true}));
  await page.locator('#google-sign-out').click();
  await visible(page.locator('#gate'));
  // El nuevo listado ve una edición ficticia posterior al commit, antes de entregar su respuesta.
  plans.set(legacyKey,original);
  plans.delete(mealKey(tomorrow,'comida'));
  await login();
  await visible(moveButton(card,'Sin turno'));
  releaseReply();
  await page.waitForFunction(() => window.commitDelivered === true);
  await visible(moveButton(card,'Sin turno'));
  assert.equal(await moveButton(to,'Comida').count(),0);
  assert.equal(await form.count(),0);
  assert.deepEqual(writes.map(write => write.method),['POST']);
});

test('Wake Lock: visibilitychange, salida de ficha, cambiar vista y logout', async t => {
  const {page,panel,login} = await open(t);
  await login();
  const wake = wakeButton(panel);
  await wake.click();
  await visible(wakeOn(panel));
  assert.equal(await wake.getAttribute('aria-pressed'),'true');
  await page.evaluate(() => mockVisibility('hidden'));
  assert.equal(await page.evaluate(() => w.releases),1);
  assert.equal(await wake.getAttribute('aria-pressed'),'true');
  await page.evaluate(() => mockVisibility('visible'));
  await visible(wakeOn(panel));
  assert.equal(await page.evaluate(() => w.requests),2);
  await panel.getByRole('link',{name:'Volver a recetas'}).click();
  await hidden(wake);
  assert.equal(await page.evaluate(() => w.releases),2);
  await panel.getByRole('link',{name:title}).click();
  assert.equal(await wake.getAttribute('aria-pressed'),'false');
  await wake.click();
  await visible(wakeOn(panel));
  await page.locator('#vista-semana').click();
  await hidden(panel);
  assert.equal(await page.evaluate(() => w.releases),3);
  await page.locator('#go-recetas').click();
  await panel.getByRole('link',{name:title}).click();
  await wake.click();
  await visible(wakeOn(panel));
  await page.locator('#google-sign-out').click();
  await visible(page.locator('#gate'));
  assert.equal(await page.evaluate(() => w.releases),4);
  assert.equal((await page.content()).includes(title),false);
});

test('Wake Lock: petición obsoleta al apagar/encender y al salir con promesa pendiente', async t => {
  const {page,panel,login} = await open(t,{wake:'pending'});
  await login();
  const wake = wakeButton(panel);
  await wake.click();
  await wake.click();
  await wake.click();
  assert.equal(await page.evaluate(() => w.requests),1);
  await page.evaluate(() => w.pending.shift()());
  await page.waitForFunction(() => w.releases === 1 && w.requests === 2);
  await button(panel,'Editar receta').click();
  await hidden(wake);
  await page.evaluate(() => w.pending.shift()());
  await page.waitForFunction(() => w.releases === 2);
  await page.evaluate(() => { mockVisibility('hidden'); mockVisibility('visible'); });
  assert.equal(await page.evaluate(() => w.requests),2);
});

test('Wake Lock: no compatible y fallo recuperable sin éxito falso', async t => {
  for (const [wake, message] of [['unsupported','Este navegador no permite mantener la pantalla encendida.'],
    ['deny','No se pudo mantener la pantalla encendida.']]) {
    const {page,panel,login} = await open(t,{wake});
    await login();
    const btn = wakeButton(panel);
    await btn.click();
    await visible(panel.getByRole('status').filter({hasText:message}));
    assert.equal(await btn.getAttribute('aria-pressed'),'false');
    assert.equal(await wakeOn(panel).count(),0);
    if (wake === 'deny') {
      await page.evaluate(() => { w.mode = 'ok'; });
      await btn.click();
      await visible(wakeOn(panel));
    }
  }
});

test('Casa: ocultar la vista conserva el iframe pero no el Wake Lock ni las marcas', async t => {
  const {page,view,panel} = await open(t,{embedded:true});
  const wake = wakeButton(panel);
  const box = panel.getByRole('checkbox',{name:'Pollo',exact:true});
  await wake.click();
  await visible(wakeOn(panel));
  await box.check();
  await page.locator('#scroller').evaluate(node => { node.hidden = true; });
  const frame = page.frames().find(frame => frame.parentFrame());
  await frame.waitForFunction(() => w.releases === 1);
  await page.locator('#scroller').evaluate(node => { node.hidden = false; });
  assert.equal(await wake.getAttribute('aria-pressed'),'false');
  assert.equal(await box.isChecked(),false);
  await wake.click();
  await visible(wakeOn(view));
  await page.locator('iframe').evaluate(node => { node.inert = true; });
  await frame.waitForFunction(() => w.releases === 2);
});

test('permiso de datos denegado: el enlace directo no revela contenido ni pide foto', async t => {
  const {page,panel,login,reads} = await open(t,{denied:true});
  await login();
  await visible(panel.getByText('Recetario no disponible para esta sesión.'));
  assert.equal((await page.content()).includes(title),false);
  assert.equal(reads.includes('photo'),false);
});

test('crear, editar y archivar conserva el esquema y el acceso por un plan anterior', async t => {
  const {page,panel,login,writes} = await open(t,{route:'recetas'});
  await login();
  await button(panel,'Nueva receta').click();
  await panel.getByLabel('Nombre').fill('Guiso de prueba');
  await panel.getByLabel('Ingredientes').fill('Agua');
  await panel.getByLabel('Preparación').fill('Remover');
  await button(panel,'Guardar receta').click();
  await visible(panel.getByRole('heading',{name:'Guiso de prueba'}));
  assert.deepEqual(writes[0].payload,{...fields({title:'Guiso de prueba',ingredients:'Agua',instructions:'Remover'}),photoCount:{integerValue:'0'}});
  assert.equal(writes[0].query['currentDocument.exists'],'false');
  await button(panel,'Editar receta').click();
  await panel.getByLabel('Nombre').fill('Guiso editado');
  await button(panel,'Guardar receta').click();
  await visible(panel.getByRole('heading',{name:'Guiso editado'}));
  assert.equal(writes[1].query['currentDocument.updateTime'],'2030-01-01T00:00:01Z');
  const day = page.locator(`article[data-date="${today}"]`);
  await page.locator('#vista-hoy').click();
  await day.getByRole('link',{name:title}).click();
  page.once('dialog', dialog => dialog.accept());
  await button(panel,'Archivar receta').click();
  await visible(panel.getByText('Receta archivada'));
  assert.deepEqual(writes[2].payload,{archived:{booleanValue:true}});
  await panel.getByRole('link',{name:'Volver a recetas'}).click();
  assert.equal(await panel.getByRole('link',{name:title}).count(),0);
  await page.locator('#vista-hoy').click();
  await day.getByRole('link',{name:title}).click();
  await visible(panel.getByText('Receta archivada'));
});
