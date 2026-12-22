import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { chromium, devices } from 'playwright-core';

const origin = 'http://127.0.0.1:48239';
const root = new URL('../../', import.meta.url);
const sdk = 'https://www.gstatic.com/firebasejs/12.1.0/';
const rest = 'https://firestore.googleapis.com/v1/projects/demo-go/databases/(default)/documents/';
const storage = 'https://firebasestorage.googleapis.com/v0/b/demo-go.appspot.com/o/go_recipe_photos%2Fmain%2F0?alt=media';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB+8AAAAASUVORK5CYII=', 'base64');
const today = '2030-12-31', tomorrow = '2031-01-01', afterTomorrow = '2031-01-02';
const title = 'Pollo al limón';
const printed = `${title}\n\nIngredientes\nPollo\nVerduras\n\nPreparación\nCalentar el horno\nRemover`;
const headers = {'access-control-allow-origin':origin, 'access-control-allow-headers':'authorization,content-type',
  'access-control-allow-methods':'GET,PATCH,DELETE,OPTIONS'};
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
    export const signInWithPopup=async()=>callback(service.currentUser={uid:'demo',displayName:'Demo',getIdToken:async()=>'mock-token'});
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
      ['legacy',plan('legacy',today,'main')], ['past',plan('past','2030-12-30','main','comida')],
      ['future',plan('future',afterTomorrow,'main','cena')]
    ])
  };
  const reads = [], writes = [], errors = [], versions = [], unexpected = [];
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
  return {page,view,login,reads,writes,panel:view.locator('#recetario')};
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
  await panel.getByRole('combobox',{name:'Turno'}).selectOption('cena');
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
