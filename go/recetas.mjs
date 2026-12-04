// Los identificadores son opacos. Los títulos nunca forman parte de la URL.
const validId = id => /^[A-Za-z0-9_-]{1,128}$/.test(id);
const recipeHash = id => '#recetas/' + id;
const el = (tag, text) => Object.assign(document.createElement(tag), {textContent: text});
const field = (doc, key) => doc.fields?.[key]?.stringValue || '';

export function recetario({token, project, bucket, today, resize}) {
  const panel = document.querySelector('#recetario');
  const button = document.querySelector('#go-recetas');
  const days = document.querySelector('#days');
  let generation = 0, active = false, recipes = new Map(), plans = new Map();
  let loaded = false, failed = false;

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

  function link(id) {
    const a = el('a', recipes.get(id).title);
    a.href = recipeHash(id);
    return a;
  }

  function renderDays() {
    days.querySelectorAll('.recetas-dia').forEach(node => node.remove());
    if (!active) return;
    for (const card of days.querySelectorAll('article[data-date]')) {
      const links = el('div', '');
      links.className = 'recetas-dia';
      for (const id of plans.get(card.dataset.date) || []) {
        if (recipes.has(id)) links.append(link(id));
      }
      if (links.childElementCount) card.append(links);
    }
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
    panel.hidden = !active || !(route === 'recetas' || route.startsWith('recetas/'));
    days.hidden = !panel.hidden;
    if (panel.hidden) return;
    if (!loaded) {
      panel.append(el('p', failed ? 'Recetario no disponible para esta sesión.' : 'Cargando recetas…'));
    } else if (route === 'recetas') {
      const input = el('input','');
      input.type = 'search';
      input.placeholder = 'Buscar receta';
      input.setAttribute('aria-label','Buscar receta');
      const results = el('div','');
      const search = () => {
        results.replaceChildren();
        for (const [id, recipe] of recipes) {
          if (recipe.title.toLocaleLowerCase('es').includes(input.value.trim().toLocaleLowerCase('es'))) results.append(link(id));
        }
        if (!results.childElementCount) results.append(el('p','Sin resultados'));
        resize();
      };
      input.oninput = search;
      panel.append(el('h2','Recetas'), input, results);
      search();
    } else {
      const id = route.slice(8);
      const recipe = recipes.get(id);
      const back = el('a','Volver a recetas');
      back.href = '#recetas';
      panel.append(back);
      if (recipe) {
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
        const label = el('label','Fecha ');
        const date = el('input','');
        date.type = 'date';
        date.value = today();
        label.append(date);
        const add = el('button','Añadir a una fecha');
        const status = el('p','');
        status.setAttribute('role','status');
        add.onclick = async () => {
          const selected = date.value, epoch = generation;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(selected)) { status.textContent = 'Elige una fecha.'; return; }
          add.disabled = true;
          try {
            await request('go_recipe_plans/' + selected + '_' + id, {method:'PATCH',
              body:JSON.stringify({fields:{date:{stringValue:selected},recipeId:{stringValue:id}}})});
            if (epoch !== generation) return;
            if (!plans.has(selected)) plans.set(selected,new Set());
            plans.get(selected).add(id);
            renderDays();
            status.textContent = 'Añadida al ' + selected + '.';
          } catch { status.textContent = 'No se pudo guardar la receta.'; }
          finally { add.disabled = false; resize(); }
        };
        panel.append(label, add, status);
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
        const [docs, assignments] = await Promise.all([list('go_recipes',epoch),list('go_recipe_plans',epoch)]);
        if (epoch !== generation) return;
        for (const doc of docs) {
          const id = doc.name.split('/').pop();
          if (validId(id)) recipes.set(id,{hasPhoto:Number(doc.fields?.photoCount?.integerValue)>0,title:field(doc,'title'), ingredients:field(doc,'ingredients'), instructions:field(doc,'instructions')});
        }
        for (const doc of assignments) {
          const date = field(doc,'date');
          if (!plans.has(date)) plans.set(date,new Set());
          plans.get(date).add(field(doc,'recipeId'));
        }
        loaded = true;
      } catch { if (epoch !== generation) return; failed = true; }
      renderDays();
      render();
    },
    stop() {
      generation++;
      active = loaded = failed = false;
      recipes.clear();
      plans.clear();
      button.hidden = true;
      renderDays();
      render();
    }
  };
}
