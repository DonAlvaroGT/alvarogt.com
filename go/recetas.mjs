// Los identificadores son opacos. Los títulos nunca forman parte de la URL.
const validId = id => /^[A-Za-z0-9_-]{1,128}$/.test(id);
const recipeHash = id => '#recetas/' + id;
const el = (tag, text) => Object.assign(document.createElement(tag), {textContent: text});
const field = (doc, key) => doc.fields?.[key]?.stringValue || '';

const slots = {comida:'Comida', cena:'Cena'};

export function mostrarRecetario(active, route) {
  return active && (route === 'recetas' || route.startsWith('recetas/'));
}

export function buscarRecetas(recipes, query) {
  const term = query.trim().toLocaleLowerCase('es');
  return [...recipes].filter(([, recipe]) =>
    !recipe.archived && recipe.title.toLocaleLowerCase('es').includes(term));
}

export function planificarFecha(date, id, slot) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !validId(id) || !Object.hasOwn(slots,slot)) return null;
  return {key:date + '~' + slot + '~' + id, plan:{date,id,slot}};
}

export function enlacesDelDia(plans, recipes, date) {
  const links = [];
  for (const [key, plan] of plans) {
    if (plan.date === date && recipes.has(plan.id)) {
      links.push({key,id:plan.id,href:recipeHash(plan.id),label:slots[plan.slot] || 'Sin turno'});
    }
  }
  return links;
}

export function recetario({token, project, bucket, today, resize}) {
  const panel = document.querySelector('#recetario');
  const button = document.querySelector('#go-recetas');
  const days = document.querySelector('#days');
  let generation = 0, active = false, recipes = new Map(), plans = new Map();
  let loaded = false, failed = false, planState = 'loading';
  const action = (text, click) => Object.assign(el('button', text), {type:'button', onclick:click});

  async function request(path, options = {}) {
    const epoch = generation;
    const credential = await token();
    if (!active || generation !== epoch || !credential) throw Error('sesión');
    const root = 'https://firestore.googleapis.com/v1/projects/' +
      encodeURIComponent(project()) + '/databases/(default)/documents/';
    const response = await fetch(root + path, {...options, cache:'no-store',
      headers:{Authorization:'Bearer ' + credential, 'Content-Type':'application/json'}});
    if (!response.ok) throw Error('acceso');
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

  function renderDays() {
    days.querySelectorAll('.recetas-dia').forEach(node => node.remove());
    if (!active) return;
    for (const card of days.querySelectorAll('article[data-date]')) {
      const links = el('div', '');
      links.className = 'recetas-dia';
      if (planState === 'error') links.append(planWarning());
      for (const {key,id,href,label} of enlacesDelDia(plans,recipes,card.dataset.date)) {
        const row = el('div','');
        row.append(el('strong',label));
        const remove = action('Quitar', async () => {
          const epoch = generation;
          remove.disabled = true;
          try {
            await request('go_recipe_plans/' + encodeURIComponent(key), {method:'DELETE'});
            if (epoch !== generation) return;
            plans.delete(key);
            renderDays();
            resize();
          } catch {
            remove.disabled = false;
            remove.textContent = 'Reintentar quitar';
          }
        });
        remove.setAttribute('aria-label', 'Quitar ' + recipes.get(id).title + ' · ' + label);
        row.append(link(id,href), remove);
        links.append(row);
      }
      if (links.childElementCount) card.append(links);
    }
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
    const add = panel.querySelector('[data-add-plan]');
    if (add) add.disabled = planState !== 'ready';
    resize();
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
      submit.disabled = true;
      try {
        if (await saveRecipe(id, values, recipe)) location.hash = recipeHash(id);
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
      image.onload = resize;
    } catch { /* La receta se puede cocinar sin foto. */ }
  }

  function render() {
    photoRequest?.abort();
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = null;
    const route = location.hash.slice(1);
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
      panel.append(action('Nueva receta', () => { location.hash = 'recetas/!nueva'; }));
      const input = el('input','');
      input.type = 'search';
      input.placeholder = 'Buscar receta';
      input.setAttribute('aria-label','Buscar receta');
      const results = el('div','');
      const search = () => {
        results.replaceChildren();
        for (const [id] of buscarRecetas(recipes,input.value)) results.append(link(id));
        if (!results.childElementCount) results.append(el('p','Sin resultados'));
        resize();
      };
      input.oninput = search;
      panel.append(el('h2','Recetas'), input, results);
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
        panel.append(el('h2',recipe.title), el('h3','Ingredientes'), el('p',recipe.ingredients),
          el('h3','Preparación'), el('p',recipe.instructions));
        if (recipe.hasPhoto) {
          const image = document.createElement('img');
          image.hidden = true;
          image.alt = '';
          image.style.maxWidth = '100%';
          panel.querySelector('h2').after(image);
          void showPhoto(id,image);
        }
        if (recipe.archived) { panel.append(el('p','Receta archivada')); resize(); return; }
        panel.append(action('Editar receta', () => { location.hash = recipeHash(id) + '/editar'; }));
        const archive = action('Archivar receta', async () => {
          if (!window.confirm('¿Archivar esta receta? Seguirá disponible en las fechas ya planificadas.')) return;
          archive.disabled = true;
          try {
            if (await saveRecipe(id, {archived:{booleanValue:true}}, recipe)) render();
          } catch { archive.textContent = 'Reintentar archivar'; archive.disabled = false; }
        });
        panel.append(archive);
        const label = el('label','Fecha ');
        const date = el('input','');
        date.type = 'date';
        date.value = today();
        label.append(date);
        const slotLabel = el('label','Turno ');
        const slot = el('select','');
        for (const [value, name] of Object.entries(slots)) slot.append(new Option(name, value));
        slotLabel.append(slot);
        const add = el('button','Añadir a una fecha');
        add.dataset.addPlan = '';
        add.disabled = planState !== 'ready';
        const status = el('p','');
        status.setAttribute('role','status');
        add.onclick = async () => {
          const selected = date.value, epoch = generation;
          const assignment = planificarFecha(selected,id,slot.value);
          if (!assignment) { status.textContent = 'Elige una fecha.'; return; }
          add.disabled = true;
          try {
            const {key,plan} = assignment;
            await request('go_recipe_plans/' + key, {method:'PATCH',
              body:JSON.stringify({fields:{date:{stringValue:selected},recipeId:{stringValue:id},slot:{stringValue:plan.slot}}})});
            if (epoch !== generation) return;
            plans.set(key,plan);
            renderDays();
            status.textContent = 'Añadida al ' + selected + '.';
          } catch { status.textContent = 'No se pudo guardar la receta.'; }
          finally { add.disabled = false; resize(); }
        };
        panel.append(label, slotLabel, add, status);
      } else panel.append(el('p','Receta no disponible.'));
    }
    resize();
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
      button.hidden = true;
      renderDays();
      render();
    }
  };
}
