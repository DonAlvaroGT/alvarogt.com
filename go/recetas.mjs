import { addDaysYmd, prettyDate } from './fechas.mjs?v=20261031a';

// Los identificadores son opacos. Los títulos nunca forman parte de la URL.
const validId = id => /^[A-Za-z0-9_-]{1,128}$/.test(id);
const recipeHash = id => '#recetas/' + id;
const el = (tag, text) => Object.assign(document.createElement(tag), {textContent: text});
const field = (doc, key) => doc.fields?.[key]?.stringValue || '';

const slots = {comida:'Comida', cena:'Cena'};

export function mostrarRecetario(active, route) {
  return active && (route === 'recetas' || route.startsWith('recetas/'));
}

const normalizar = text => (text || '').toLocaleLowerCase('es').normalize('NFD')
  .replace(/n\u0303/g, 'ñ').replace(/\p{M}/gu, '');
const filtros = new Map([
  ['Freidora', /\bfreidoras?\b/u], ['Thermomix', /\bthermomix\b/u], ['Horno', /\bhornos?\b/u],
  ['Pescado', /\bpescados?\b/u], ['Pollo', /\bpollos?\b/u], ['Verdura', /\bverduras?\b/u]
]);
const coincide = (recipe, filtro) => filtros.get(filtro)?.test(normalizar(
  [recipe.title, recipe.ingredients, recipe.instructions].join('\n')));

export function buscarRecetas(recipes, query, selected = []) {
  const term = normalizar(query.trim()), chips = [...selected];
  const titles = [], ingredients = [];
  for (const entry of recipes) {
    const [, recipe] = entry;
    if (recipe.archived || !chips.every(filtro => coincide(recipe, filtro))) continue;
    if (normalizar(recipe.title).includes(term)) titles.push(entry);
    else if (normalizar(recipe.ingredients).includes(term)) ingredients.push(entry);
  }
  return titles.concat(ingredients);
}

export function filtrosRecetas(recipes) {
  const available = [...recipes.values()].filter(recipe => !recipe.archived);
  return [...filtros.keys()].filter(filtro => available.some(recipe => coincide(recipe, filtro)));
}

export const lineasReceta = text => text.split(/\r\n?|\n/u).map(line => line.trim()).filter(Boolean);

export function textoReceta({title, ingredients, instructions}) {
  return `${title}\n\nIngredientes\n${lineasReceta(ingredients).join('\n')}\n\nPreparación\n${lineasReceta(instructions).join('\n')}`;
}

export function resumenPlanificado(plans, id, today) {
  let ultima = null, proxima = null;
  for (const plan of plans.values()) {
    if (plan.id !== id || !/^\d{4}-\d{2}-\d{2}$/.test(plan.date)) continue;
    if (plan.date <= today && (!ultima || plan.date > ultima)) ultima = plan.date;
    if (plan.date > today && (!proxima || plan.date < proxima)) proxima = plan.date;
  }
  return {ultima, proxima};
}

export function planificarFecha(date, id, slot) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000') ||
      typeof id !== 'string' || !validId(id) || typeof slot !== 'string' || !Object.hasOwn(slots,slot)) return null;
  const day = new Date(date + 'T00:00:00Z');
  if (Number.isNaN(day.getTime()) || !day.toISOString().startsWith(date + 'T')) return null;
  return {key:date + '~' + slot + '~' + id, plan:{date,id,slot}};
}

const planFields = ({date,id,slot}) => ({date:{stringValue:date},recipeId:{stringValue:id},slot:{stringValue:slot}});

export function enlacesDelDia(plans, recipes, date) {
  const links = [];
  for (const [key, plan] of plans) {
    if (plan.date === date && recipes.has(plan.id)) {
      links.push({key,id:plan.id,href:recipeHash(plan.id),label:slots[plan.slot] || 'Sin turno'});
    }
  }
  return links;
}

function pantallaEncendida(action, vigente) {
  const status = el('p', '');
  status.setAttribute('role','status');
  let desired = false, revision = 0, pending = false, lock = null;
  const supported = typeof navigator.wakeLock?.request === 'function';
  const button = action('Mantener pantalla encendida', () => {
    if (!supported) { status.textContent = 'Este navegador no permite mantener la pantalla encendida.'; return; }
    desired = !desired;
    sync();
  });
  button.setAttribute('aria-pressed','false');
  function sync() {
    button.setAttribute('aria-pressed',String(desired));
    const eligible = () => desired && vigente() && document.visibilityState === 'visible';
    if (!eligible()) {
      revision++;
      status.textContent = desired ? 'En pausa hasta volver a la ficha.' : '';
      if (lock) {
        const previous = lock;
        lock = null;
        void previous.release().catch(() => {});
      }
      return;
    }
    // El sistema puede haber liberado el bloqueo sin haber despachado aún su evento.
    if (lock?.released) lock = null;
    if (pending || lock) return;
    pending = true;
    const attempt = revision;
    status.textContent = 'Activando…';
    void (async () => {
      try {
        const next = await navigator.wakeLock.request('screen');
        if (attempt !== revision || !eligible()) { await next.release(); return; }
        if (next.released) throw Error('bloqueo liberado');
        lock = next;
        status.textContent = 'Pantalla encendida mientras estés en esta ficha.';
        next.addEventListener('release', () => {
          if (lock !== next) return;
          lock = null;
          if (!eligible()) sync();
          else status.textContent = 'Bloqueo en pausa. Vuelve a la ficha o desactívalo y actívalo de nuevo.';
        }, {once:true});
      } catch {
        if (attempt === revision && eligible()) {
          desired = false;
          button.setAttribute('aria-pressed','false');
          status.textContent = 'No se pudo mantener la pantalla encendida.';
        }
      } finally {
        pending = false;
        if (attempt !== revision && eligible()) sync();
      }
    })();
  }
  function reset() { desired = false; sync(); }
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('pagehide',reset);
  return {button, status, reset, dispose() {
    reset();
    document.removeEventListener('visibilitychange',sync);
    window.removeEventListener('pagehide',reset);
  }};
}

function copiarReceta(recipe, action, vigente) {
  const box = el('div','');
  const status = el('p','');
  status.setAttribute('role','status');
  const selection = el('textarea','');
  selection.setAttribute('aria-label','Texto de la receta');
  selection.readOnly = true;
  selection.hidden = true;
  let timer;
  const button = action('Copiar receta', async () => {
    const text = textoReceta(recipe);
    button.disabled = true;
    clearTimeout(timer);
    status.textContent = '';
    selection.hidden = true;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch { /* Algunos navegadores requieren selección manual. */ }
    if (!vigente()) return;
    button.disabled = false;
    if (!copied) {
      selection.value = text;
      selection.hidden = false;
      selection.focus();
      selection.select();
      try { copied = document.execCommand('copy'); } catch { /* La selección sigue disponible. */ }
      if (!copied) { status.textContent = 'Copia el texto seleccionado.'; return; }
      selection.hidden = true;
      button.focus();
    }
    status.textContent = 'Copiada';
    timer = setTimeout(() => { status.textContent = ''; },2000);
  });
  box.append(button, status, selection);
  return {box, dispose:() => clearTimeout(timer)};
}

export function recetario({token, project, bucket, today}) {
  const panel = document.querySelector('#recetario');
  const button = document.querySelector('#go-recetas');
  const days = document.querySelector('#days');
  let generation = 0, active = false, recipes = new Map(), plans = new Map();
  let loaded = false, failed = false, planState = 'loading';
  const action = (text, click) => Object.assign(el('button', text), {type:'button', onclick:click});
  let recipeView = null, moveEditor = null, checkedRoute, checked = new Set();
  const removing = new Set();
  function group(className, ...children) {
    const box = el('div','');
    box.className = className;
    box.append(...children);
    return box;
  }

  const documentsPath = () => 'projects/' + encodeURIComponent(project()) + '/databases/(default)/documents';
  async function request(path, options = {}) {
    const epoch = generation;
    const credential = await token();
    if (!active || generation !== epoch || !credential) throw Error('sesión');
    const root = 'https://firestore.googleapis.com/v1/' + documentsPath();
    const response = await fetch(root + (path.startsWith(':') ? path : '/' + path), {...options, cache:'no-store',
      headers:{Authorization:'Bearer ' + credential, 'Content-Type':'application/json'}});
    if (!response.ok) throw Error('acceso',{cause:response});
    return response.json();
  }

  async function list(collection, epoch) {
    const docs = [];
    let cursor = '';
    do {
      if (epoch !== generation) throw Error('sesión');
      const page = await request(collection + '?pageSize=100&pageToken=' + encodeURIComponent(cursor));
      docs.push(...(page.documents || []));
      cursor = page.nextPageToken;
    } while (cursor);
    return docs;
  }

  function link(id, href = recipeHash(id)) {
    const a = el('a', recipes.get(id).title);
    a.href = href;
    return a;
  }

  function planControls(initialDate, initialSlot) {
    const label = el('label','Fecha');
    const date = el('input','');
    date.type = 'date';
    date.value = initialDate;
    label.append(date);
    const shortcuts = group('receta-acciones', ...['Hoy','Mañana','Pasado'].map((name, offset) =>
      action(name, () => { date.value = addDaysYmd(today(),offset) || ''; })));
    shortcuts.setAttribute('role','group');
    shortcuts.setAttribute('aria-label','Fechas rápidas');
    const slotLabel = el('label','Turno');
    const slot = el('select','');
    for (const [value,name] of Object.entries(slots)) slot.append(new Option(name,value));
    if (Object.hasOwn(slots,initialSlot)) slot.value = initialSlot;
    slotLabel.append(slot);
    return {date, slot, shortcuts, fields:group('receta-campos',label,slotLabel)};
  }

  function beginMove(key, id, label) {
    if (moveEditor?.saving || removing.has(key)) return;
    const source = plans.get(key);
    if (!source) return;
    const epoch = generation;
    const {date,slot,shortcuts,fields} = planControls(source.date,source.slot);
    const needsSlot = !Object.hasOwn(slots,source.slot);
    if (needsSlot) {
      slot.prepend(new Option('Elige turno',''));
      slot.value = '';
    }
    const form = el('form','');
    form.className = 'mover-plan';
    form.setAttribute('aria-label','Mover ' + recipes.get(id).title + ' · ' + label);
    const editor = {key, form, saving:false};
    const status = el('p','');
    status.setAttribute('role','status');
    const save = el('button','Guardar');
    const cancel = action('Cancelar', () => {
      if (moveEditor !== editor || editor.saving) return;
      moveEditor = null;
      renderDays(key);
    });
    form.append(fields, shortcuts, group('receta-acciones',save,cancel), status);
    form.onsubmit = async event => {
      event.preventDefault();
      if (epoch !== generation || moveEditor !== editor || editor.saving) return;
      if (needsSlot && !Object.hasOwn(slots,slot.value)) {
        status.textContent = 'Elige un turno.';
        slot.focus();
        return;
      }
      const target = planificarFecha(date.value,id,slot.value);
      if (!target) { status.textContent = 'Elige una fecha y un turno válidos.'; return; }
      if (target.key === key || (target.plan.date === source.date && target.plan.slot === source.slot)) {
        status.textContent = 'El plato ya está en esa fecha y turno.';
        return;
      }
      const occupied = 'Ese destino ya tiene el mismo plato.';
      if (plans.has(target.key)) { status.textContent = occupied; return; }
      const controls = form.querySelectorAll('button,input,select');
      editor.saving = true;
      controls.forEach(control => { control.disabled = true; });
      renderDays();
      status.textContent = 'Moviendo…';
      try {
        const path = documentsPath() + '/go_recipe_plans/';
        await request(':commit', {method:'POST', body:JSON.stringify({writes:[
          {update:{name:path + target.key, fields:planFields(target.plan)}, currentDocument:{exists:false}},
          {delete:path + key, currentDocument:{exists:true}}
        ]})});
        if (epoch !== generation) return;
        plans.delete(key);
        plans.set(target.key,target.plan);
        moveEditor = null;
        refreshPlans();
      } catch (error) {
        if (epoch !== generation) return;
        const body = await error?.cause?.json().catch(() => null);
        if (epoch !== generation) return;
        let collision = body?.error?.status === 'ALREADY_EXISTS';
        if (!collision && body?.error?.status === 'FAILED_PRECONDITION') {
          // La precondición también puede fallar si otro cliente quitó el origen.
          collision = await request('go_recipe_plans/' + encodeURIComponent(target.key)).then(() => true, () => false);
        }
        if (epoch !== generation) return;
        editor.saving = false;
        controls.forEach(control => { control.disabled = false; });
        renderDays();
        status.textContent = collision ? occupied : 'No se pudo mover el plato. Vuelve a intentarlo.';
        if (save.isConnected && !days.hidden) save.focus();
      }
    };
    moveEditor = editor;
    renderDays();
    date.focus();
  }

  function renderDays(focusMoveKey) {
    days.querySelectorAll('.recetas-dia').forEach(node => node.remove());
    if (!active) return;
    let focusMove;
    for (const card of days.querySelectorAll('article[data-date]')) {
      const links = el('div', '');
      links.className = 'recetas-dia';
      if (planState === 'error') links.append(planWarning());
      for (const {key,id,href,label} of enlacesDelDia(plans,recipes,card.dataset.date)) {
        const remove = action('Quitar', async () => {
          if (removing.has(key) || moveEditor?.key === key) return;
          const epoch = generation;
          removing.add(key);
          remove.disabled = true;
          move.disabled = true;
          try {
            await request('go_recipe_plans/' + encodeURIComponent(key), {method:'DELETE'});
            if (epoch !== generation) return;
            removing.delete(key);
            plans.delete(key);
            refreshPlans();
          } catch {
            if (epoch !== generation) return;
            removing.delete(key);
            if (!remove.isConnected) renderDays();
            remove.disabled = false;
            move.disabled = !!moveEditor?.saving;
            remove.textContent = 'Reintentar quitar';
          }
        });
        const move = action('Mover', () => beginMove(key,id,label));
        const description = recipes.get(id).title + ' · ' + label;
        remove.setAttribute('aria-label','Quitar ' + description);
        move.setAttribute('aria-label','Mover ' + description);
        const editing = moveEditor?.key === key;
        move.setAttribute('aria-expanded',String(editing));
        remove.disabled = removing.has(key) || editing;
        move.disabled = removing.has(key) || editing || !!moveEditor?.saving;
        links.append(group('receta-dia-fila',el('strong',label),link(id,href),remove,move));
        if (editing) links.append(moveEditor.form);
        if (focusMoveKey === key) focusMove = move;
      }
      if (links.childElementCount) card.append(links);
    }
    focusMove?.focus();
  }

  function planWarning() {
    const notice = el('div','No se pudo cargar la planificación. ');
    notice.append(action('Reintentar planificación', () => loadPlans(generation)));
    return notice;
  }

  function refreshPlans() {
    renderDays();
    const notice = panel.querySelector('.estado-planes');
    if (notice) notice.replaceChildren(...(planState === 'error' ? [planWarning()] : []));
    recipeView?.refresh();
  }

  async function loadPlans(epoch) {
    planState = 'loading';
    refreshPlans();
    try {
      const docs = await list('go_recipe_plans', epoch);
      if (epoch !== generation) return;
      plans = new Map(docs.map(doc => [doc.name.split('/').pop(), {
        date:field(doc,'date'), id:field(doc,'recipeId'), slot:field(doc,'slot')
      }]));
      planState = 'ready';
    } catch {
      if (epoch !== generation) return;
      planState = 'error';
    }
    refreshPlans();
  }

  function readRecipe(doc) {
    return {title:field(doc,'title'), ingredients:field(doc,'ingredients'),
      instructions:field(doc,'instructions'), archived:doc.fields?.archived?.booleanValue === true,
      hasPhoto:Number(doc.fields?.photoCount?.integerValue)>0, version:doc.updateTime};
  }

  async function saveRecipe(id, fields, previous) {
    const epoch = generation;
    const query = new URLSearchParams();
    if (previous) {
      for (const key of Object.keys(fields)) query.append('updateMask.fieldPaths',key);
      if (previous.version) query.set('currentDocument.updateTime', previous.version);
      else query.set('currentDocument.exists','true');
    } else query.set('currentDocument.exists','false');
    const doc = await request('go_recipes/' + id + '?' + query, {
      method:'PATCH', body:JSON.stringify({fields})
    });
    if (epoch !== generation) return false;
    recipes.set(id, readRecipe(doc));
    renderDays();
    return true;
  }

  function editor(id, recipe) {
    const form = el('form','');
    const fields = {};
    for (const [key, caption] of [['title','Nombre'],['ingredients','Ingredientes'],['instructions','Preparación']]) {
      const label = el('label',caption);
      const input = el(key === 'title' ? 'input' : 'textarea','');
      input.required = true;
      input.value = recipe?.[key] || '';
      label.append(input);
      form.append(label);
      fields[key] = input;
    }
    const submit = el('button','Guardar receta');
    const status = el('p','');
    status.setAttribute('role','status');
    form.append(submit, status);
    form.onsubmit = async event => {
      event.preventDefault();
      const values = {};
      for (const [key, input] of Object.entries(fields)) {
        const value = input.value.trim();
        if (!value) { input.focus(); return; }
        values[key] = {stringValue:value};
      }
      if (!recipe) values.photoCount = {integerValue:'0'};
      const route = location.hash;
      submit.disabled = true;
      try {
        if (await saveRecipe(id, values, recipe) && form.isConnected && location.hash === route) {
          location.hash = recipeHash(id);
        }
      } catch { status.textContent = 'No se pudo guardar. Comprueba los permisos o vuelve a abrir la ficha.'; }
      finally { submit.disabled = false; }
    };
    panel.append(form);
  }

  let photoUrl, photoRequest;
  async function showPhoto(id, image) {
    if (!bucket()) return;
    const controller = new AbortController();
    photoRequest = controller;
    try {
      const credential = await token();
      if (!credential || controller.signal.aborted) return;
      const path = encodeURIComponent('go_recipe_photos/' + id + '/0');
      const res = await fetch('https://firebasestorage.googleapis.com/v0/b/' + encodeURIComponent(bucket()) + '/o/' + path + '?alt=media',
        {headers:{Authorization:'Firebase ' + credential}, cache:'no-store', signal:controller.signal});
      if (!res.ok) return;
      const blob = await res.blob();
      if (controller.signal.aborted || !['image/jpeg','image/png'].includes(blob.type)) return;
      photoUrl = URL.createObjectURL(blob);
      image.src = photoUrl;
      image.hidden = false;
    } catch { /* La receta se puede cocinar sin foto. */ }
  }

  function checkList(title, key, text, checks) {
    const section = el('section','');
    section.className = 'receta-bloque';
    const heading = el('h3',title);
    heading.id = 'receta-' + key;
    section.setAttribute('aria-labelledby',heading.id);
    section.append(heading);
    for (const [index,line] of lineasReceta(text).entries()) {
      const id = key + '-' + index;
      const label = el('label','');
      label.className = 'receta-check';
      const input = el('input','');
      input.type = 'checkbox';
      input.checked = checks.has(id);
      input.onchange = () => input.checked ? checks.add(id) : checks.delete(id);
      label.append(input, el('span',line));
      section.append(label);
    }
    return section;
  }

  function render() {
    recipeView?.dispose();
    recipeView = null;
    photoRequest?.abort();
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = null;
    const route = location.hash.slice(1);
    if (!active || checkedRoute !== route) checked = new Set();
    checkedRoute = route;
    panel.replaceChildren();
    panel.hidden = !mostrarRecetario(active,route);
    days.hidden = !panel.hidden;
    if (panel.hidden) return;
    const notice = el('div','');
    notice.className = 'estado-planes';
    if (planState === 'error') notice.append(planWarning());
    panel.append(notice);
    if (!loaded) {
      panel.append(el('p', failed ? 'Recetario no disponible para esta sesión.' : 'Cargando recetas…'));
    } else if (route === 'recetas') {
      const create = action('Nueva receta', () => { location.hash = 'recetas/!nueva'; });
      const input = el('input','');
      input.type = 'search';
      input.placeholder = 'Buscar receta';
      input.setAttribute('aria-label','Buscar receta');
      const results = group('receta-resultados');
      const selected = new Set();
      const search = () => {
        results.replaceChildren();
        for (const [id] of buscarRecetas(recipes,input.value,selected)) results.append(link(id));
        if (!results.childElementCount) results.append(el('p','Sin resultados'));
      };
      const chips = group('receta-acciones');
      chips.setAttribute('role','group');
      chips.setAttribute('aria-label','Filtros de recetas');
      for (const name of filtrosRecetas(recipes)) {
        const chip = action(name, () => {
          if (!selected.delete(name)) selected.add(name);
          chip.setAttribute('aria-pressed',String(selected.has(name)));
          search();
        });
        chip.setAttribute('aria-pressed','false');
        chips.append(chip);
      }
      input.oninput = search;
      panel.append(el('h2','Recetas'), create, input);
      if (chips.childElementCount) panel.append(chips);
      panel.append(results);
      search();
    } else {
      const [id, mode] = route.slice(8).split('/');
      const recipe = recipes.get(id);
      const back = el('a','Volver a recetas');
      back.href = '#recetas';
      panel.append(back);
      if (id === '!nueva') {
        panel.append(el('h2','Nueva receta'));
        editor(crypto.randomUUID());
      } else if (recipe && mode === 'editar') {
        panel.append(el('h2','Editar receta'));
        editor(id, recipe);
      } else if (recipe) {
        const detail = group('receta-ficha');
        panel.append(detail);
        const epoch = generation;
        const vigente = () => active && epoch === generation && route === location.hash.slice(1) && detail.isConnected;
        // Casa conserva el iframe al cambiar de pestaña; eso no dispara visibilitychange.
        const frame = window.frameElement;
        const casaFrame = frame?.matches('iframe[data-casa-view="go"]');
        const fueraDeVista = () => casaFrame && (frame.hasAttribute('inert') || frame.closest('[hidden]'));
        if (recipe.hasPhoto) {
          const image = document.createElement('img');
          image.className = 'receta-foto';
          image.hidden = true;
          image.alt = '';
          image.decoding = 'async';
          detail.append(image);
          void showPhoto(id,image);
        }
        const screen = pantallaEncendida(action,() => vigente() && !fueraDeVista());
        const copy = copiarReceta(recipe,action,vigente);
        const summary = el('p','');
        summary.className = 'receta-resumen';
        summary.setAttribute('role','status');
        const checks = checked;
        const uncheck = () => {
          checks.clear();
          detail.querySelectorAll('.receta-check input').forEach(input => { input.checked = false; });
        };
        const observer = casaFrame ? new MutationObserver(() => {
          if (fueraDeVista()) { screen.reset(); uncheck(); }
        }) : null;
        if (observer) {
          observer.observe(frame,{attributes:true,attributeFilter:['inert','hidden']});
          for (let node = frame.parentElement; node; node = node.parentElement) {
            observer.observe(node,{attributes:true,attributeFilter:['hidden']});
          }
        }
        let add, saving = false;
        recipeView = {
          dispose() { observer?.disconnect(); screen.dispose(); copy.dispose(); },
          refresh() {
            if (add) add.disabled = saving || planState !== 'ready';
            if (planState !== 'ready') {
              summary.textContent = planState === 'loading' ? 'Cargando planificación…' : '';
              return;
            }
            const now = today();
            const {ultima,proxima} = resumenPlanificado(plans,id,now);
            const show = date => prettyDate(date,false) + ' de ' + date.slice(0,4);
            const text = [];
            if (ultima) text.push('Última vez planificada: ' + (ultima === now ? 'Hoy' : show(ultima)));
            if (proxima) text.push('Próxima: ' + show(proxima));
            summary.textContent = text.join('\n') || 'No se ha planificado todavía.';
          }
        };
        detail.append(el('h2',recipe.title), summary,
          group('receta-acciones', group('',screen.button, screen.status), copy.box),
          checkList('Ingredientes','ingredientes',recipe.ingredients,checks),
          checkList('Preparación','preparacion',recipe.instructions,checks),
          action('Desmarcar todo',uncheck));
        if (recipe.archived) {
          detail.append(el('p','Receta archivada'));
          recipeView.refresh();
          return;
        }
        const edit = action('Editar receta', () => { location.hash = recipeHash(id) + '/editar'; });
        const archive = action('Archivar receta', async () => {
          if (!window.confirm('¿Archivar esta receta? Seguirá disponible en las fechas ya planificadas.')) return;
          archive.disabled = true;
          try {
            if (await saveRecipe(id, {archived:{booleanValue:true}}, recipe) && vigente()) render();
          } catch { archive.textContent = 'Reintentar archivar'; archive.disabled = false; }
        });
        const planBox = el('section','');
        planBox.className = 'receta-bloque';
        const {date,slot,shortcuts,fields} = planControls(today());
        const status = el('p','');
        status.setAttribute('role','status');
        add = action('Añadir a una fecha', async () => {
          const selected = date.value;
          const assignment = planificarFecha(selected,id,slot.value);
          if (!assignment) { status.textContent = 'Elige una fecha.'; return; }
          add.disabled = saving = true;
          try {
            const {key,plan} = assignment;
            await request('go_recipe_plans/' + key, {method:'PATCH',
              body:JSON.stringify({fields:planFields(plan)})});
            if (epoch !== generation) return;
            plans.set(key,plan);
            status.textContent = 'Añadida al ' + selected + '.';
          } catch { status.textContent = 'No se pudo guardar la receta.'; }
          finally {
            saving = false;
            if (epoch === generation) refreshPlans();
          }
        });
        planBox.append(el('h3','Planificar'), shortcuts, fields, add, status);
        detail.append(planBox,group('receta-acciones',edit,archive));
        recipeView.refresh();
      } else panel.append(el('p','Receta no disponible.'));
    }
  }

  button.onclick = () => {location.hash = 'recetas';};
  window.addEventListener('hashchange', render);
  return {
    renderDays,
    async start() {
      active = true;
      button.hidden = false;
      const epoch = ++generation;
      render();
      try {
        void loadPlans(epoch);
        const docs = await list('go_recipes',epoch);
        if (epoch !== generation) return;
        for (const doc of docs) {
          const id = doc.name.split('/').pop();
          if (validId(id)) recipes.set(id,readRecipe(doc));
        }
        loaded = true;
      } catch { if (epoch !== generation) return; failed = true; }
      renderDays();
      render();
    },
    stop() {
      generation++;
      active = loaded = failed = false;
      planState = 'loading';
      recipes.clear();
      plans.clear();
      moveEditor = null;
      removing.clear();
      button.hidden = true;
      renderDays();
      render();
    }
  };
}
