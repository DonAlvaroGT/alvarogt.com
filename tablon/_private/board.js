/* tablon-build: 20261214c-priv */
const BOARD_CSS = "\n:root{color-scheme:light;--ink:#17324d;--muted:#64748b;--card:#fff;--line:#e5dfd1;--nacho:#f47b20;--nacho-dark:#c6530b;--luz:#d85c9b;--luz-dark:#a63170;--ok:#16834b;--ok-bg:#e9f8ef;--no:#c62828;--no-bg:#fff0f0;--shadow:0 12px 30px #17324d14}*{box-sizing:border-box}body{margin:0;background:linear-gradient(145deg,#f7efe1,#e9f3f4);color:var(--ink);font-family:ui-sans-serif,system-ui,-apple-system,\"Segoe UI\",sans-serif}.shell{width:min(1160px,calc(100% - 28px));margin:auto}.top{padding:28px 0 24px;display:flex;justify-content:space-between;gap:18px;align-items:end}.eyebrow{font-size:.72rem;letter-spacing:.13em;text-transform:uppercase;color:#e76f51;font-weight:800}.top h1{font:400 clamp(2.7rem,8vw,5.8rem)/.9 Georgia,serif;letter-spacing:-.065em;margin:12px 0 0}.demo{background:#fff4ce;border:1px solid #f0d685;color:#745b16;border-radius:999px;padding:9px 13px;font-size:.76rem;white-space:nowrap}.access-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.access-status{color:var(--muted);font-size:.76rem}.child-login{display:flex;gap:8px;align-items:end;flex-wrap:wrap;padding:10px 12px;background:#fff;border:1px solid var(--line);border-radius:14px}.child-login[hidden]{display:none}.child-login label{display:grid;gap:4px;font-size:.72rem;color:var(--muted)}.child-login input{width:180px;padding:8px;border:1px solid var(--line);border-radius:8px}.demo-control,.demo-date{display:none}.task-controls{display:grid;gap:10px;margin-bottom:14px}.task-filters-top{display:grid;gap:10px;margin:0 0 14px}.task-filters-top .filters{padding:10px;background:#fffdf9;border:1px solid var(--line);border-radius:12px}.task-controls>label{font-weight:800}.task-controls input[type=search]{width:100%;padding:11px;border:1px solid var(--line);border-radius:10px;font:inherit}.filters{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.filter-label{font-weight:800;font-size:.8rem;color:var(--muted)}.filter[aria-pressed=true]{background:var(--ink);color:#fff}.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:12px 0 24px} @media(max-width:700px){.summary{grid-template-columns:repeat(2,1fr)}}.stat,.panel,.task,.reward,.child-card{background:var(--card);border:1px solid var(--line);border-radius:18px;box-shadow:var(--shadow)}.stat{padding:17px;border-top:4px solid var(--line)}.stat.nacho{border-top-color:var(--nacho);background:#fff3e8}.stat.luz{border-top-color:var(--luz);background:#fff0f7}.stat b{display:block;font-size:1.75rem}.stat span{font-size:.78rem;color:var(--muted)}.child-score b{font-size:2.45rem}.tabs{display:flex;gap:8px;margin-bottom:14px}.tab,.filter,.actions button,.queue button,.reward button{border:1px solid var(--line);background:#fff;color:var(--ink);border-radius:999px;padding:10px 14px;cursor:pointer;font:inherit;font-weight:800}.tab[aria-selected=true]{background:var(--ink);color:#fff}.layout{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:14px}.panel{padding:20px}.panel h2{margin:0 0 14px}.filters{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:14px}.filter{font-size:.8rem;padding:8px 12px}.task-list,.reward-list,.child-grid,.queue-list{display:grid;gap:14px}.task-list{grid-template-columns:repeat(2,minmax(0,1fr))}.task,.reward{padding:18px;display:grid;grid-template-columns:auto 1fr auto;gap:12px 15px;align-items:center}.task h3,.reward h3{margin:0;font-size:1.08rem}.icon,.reward-icon{font-size:2.7rem;line-height:1;grid-row:span 2}.task.shared{border:2px solid #8b79bf;background:linear-gradient(135deg,#fff9ef,#fff4fb)}.shared-icons{display:flex;gap:2px;font-size:2.35rem;line-height:1;grid-row:span 2}.meta,.small{font-size:.8rem;color:var(--muted);line-height:1.6}.actions{grid-column:2/4}.tag{display:inline-block;background:#f1f5f9;border-radius:999px;padding:2px 8px;margin-right:4px}.child-nacho,.nacho .reward-owner{color:var(--nacho-dark)}.child-luz,.luz .reward-owner{color:var(--luz-dark)}.task.nacho{border-left:6px solid var(--nacho)}.task.luz{border-left:6px solid var(--luz)}.mark-button{background:#fff7e7!important;border-color:#efcf91!important}.validate-button,.approve{background:var(--ok-bg)!important;border-color:#8bd2a8!important;color:var(--ok)!important}.reject-button,.reject{background:var(--no-bg)!important;border-color:#ef9a9a!important;color:var(--no)!important}.actions{display:flex;gap:8px;flex-wrap:wrap}.status{font-weight:800}.status.done{color:var(--ok)}.status.waiting{color:#9a6a00}.queue-item{display:flex;justify-content:space-between;gap:10px;align-items:center;border-bottom:1px solid var(--line);padding:12px 0}.queue-item:last-child{border-bottom:0}.queue-item strong,.queue-item small{display:block}.queue-actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}.queue-head{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin:0 0 10px}.queue-head h2{margin:0}.queue button{padding:8px 10px;font-size:.76rem}.reward{grid-template-columns:auto 1fr auto}.reward button:disabled{opacity:.45;cursor:not-allowed}.reward.pending{background:#fffaf0;border-color:#edce77}.reward.spent{opacity:.6}.redeem-error{color:var(--no);font-size:.8rem;margin:8px 0 0}.redeem-error:not([hidden]){display:block}.child-grid{grid-template-columns:repeat(2,1fr);margin-bottom:20px}.child-card{padding:18px}.child-card h3{margin:0;font-size:1.15rem}.points{font-size:2.2rem;font-weight:800;margin-top:6px}.notice,.empty{color:var(--muted);font-size:.86rem;line-height:1.5}.how{padding:22px 0 40px}.how h2{margin-bottom:4px}.history-link{display:flex;justify-content:space-between;margin-top:18px;padding:15px;background:#fff7e7;border:1px solid #efcf91;border-radius:16px;color:var(--ink);font-weight:800;text-decoration:none}.history-link span{font-size:.8rem;color:var(--muted)}.toast{position:fixed;bottom:20px;left:50%;transform:translate(-50%,20px);opacity:0;background:var(--ink);color:#fff;padding:12px 16px;border-radius:999px;transition:transform 180ms ease-out,opacity 180ms ease-out}.toast.show{opacity:1;transform:translate(-50%,0)}@media(max-width:800px){.summary{grid-template-columns:repeat(2,1fr)}.layout{grid-template-columns:1fr}.task-list{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:560px){.top{display:block}.demo{display:inline-block;margin-top:18px}.access-row .demo{margin-top:0}.task,.reward{grid-template-columns:auto 1fr}.task .actions,.reward button{grid-column:2}.child-grid,.task-list{grid-template-columns:1fr}}\n.board-day-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 10px}.board-day-banner{margin:0 0 12px}.task.pending-validate{grid-column:1/-1;padding:clamp(28px,5vw,52px) clamp(22px,4vw,42px);background:#6c4dff;color:#fff;border:0;border-left:0!important;box-shadow:0 22px 50px #6c4dff55}.task.pending-validate.shared{background:#6c4dff;border:0}.task.pending-validate h3{font-size:clamp(1.9rem,5vw,3.1rem);color:#fff}.task.pending-validate .meta{font-size:1.1rem;color:#efe9ff}.task.pending-validate .icon,.task.pending-validate .shared-icons{font-size:5rem}.task.pending-validate .actions button{font-size:1.05rem;padding:14px 18px}.task.pending-validate .child-nacho{color:var(--nacho)}.task.pending-validate .child-luz{color:var(--luz)}.task.pending-validate .child-shared{color:#fff}html.embedded #google-sign-out,html.embedded #google-sign-in,html.embedded #child-sign-in,html.embedded #child-login{display:none!important}#gate[hidden],#shell[hidden]{display:none!important}#prize-history-wrap{margin-top:18px}#prize-history-wrap h2{margin:18px 0 10px}\n.task,.reward,.queue-item,.child-card{content-visibility:auto}\n.task,.reward{contain-intrinsic-size:none auto 75px}\n.queue-item{contain-intrinsic-size:none auto 60px}\n.child-card{contain-intrinsic-size:none auto 85px}\n.shell:has(.tab[data-view='tasks'][aria-selected=\"true\"]) #rewards-view,\n.shell:has(.tab[data-view='rewards'][aria-selected=\"true\"]) #tasks-view{\n  content-visibility:auto;\n  contain-intrinsic-block-size:auto 540px;\n}\n@media(prefers-reduced-motion:reduce){.toast{transition:none}}\n";
const BOARD_HTML = "<div id=\"shell\" hidden><main class=\"shell\"><section class=\"summary\" aria-label=\"Puntos y resumen\"><div class=\"stat child-score nacho\"><b id=\"nacho-points\">0</b><span>\u26bd puntos de Nacho</span></div><div class=\"stat child-score luz\"><b id=\"luz-points\">0</b><span>\ud83c\udf38 puntos de Luz</span></div></section>\n<nav class=\"tabs\" aria-label=\"Ir a una secci\u00f3n\"><button type=\"button\" class=\"tab\" data-view=\"tasks\" aria-selected=\"true\">\ud83e\udde9 Tareas</button><button type=\"button\" class=\"tab\" data-view=\"rewards\" aria-selected=\"false\">\ud83c\udf81 Premios y canjes</button></nav>\n<section id=\"tasks-view\" class=\"layout\"><div class=\"panel\"><h2>\ud83e\udde9 Tareas</h2><div class=\"board-day-row filters\" data-adult-only aria-label=\"Ver hoy o ayer\"><span class=\"filter-label\">D\u00eda</span><button class=\"filter\" data-board-day=\"today\" aria-pressed=\"true\" type=\"button\">Hoy</button><button class=\"filter\" data-board-day=\"yesterday\" aria-pressed=\"false\" type=\"button\">Ayer</button><button class=\"approve\" id=\"mark-all-board\" data-adult-only data-action=\"mark-all-board\" hidden type=\"button\">Marcar todas</button></div><p id=\"board-day-banner\" class=\"notice board-day-banner\" data-adult-only hidden>Est\u00e1s viendo las tareas de ayer. Marcar y validar suma a ayer, no a hoy.</p><div class=\"task-filters-top\" aria-label=\"Filtros principales de tareas\"><div class=\"filters\" aria-label=\"Filtrar por responsable\"><span class=\"filter-label\">Responsable</span><button class=\"filter\" data-filter=\"all\" aria-pressed=\"true\">Todas</button><button class=\"filter\" data-filter=\"Nacho\" aria-pressed=\"false\">\u26bd Nacho</button><button class=\"filter\" data-filter=\"Luz\" aria-pressed=\"false\">\ud83c\udf38 Luz</button><button class=\"filter\" data-filter=\"compartida\" aria-pressed=\"false\">\u26bd\ud83c\udf38 Compartidas</button></div><div class=\"filters\" aria-label=\"Filtrar por estado\"><span class=\"filter-label\">Estado</span><button class=\"filter\" data-status-filter=\"all\" aria-pressed=\"true\">Todas</button><button class=\"filter\" data-status-filter=\"open\" aria-pressed=\"false\">Disponibles</button><button class=\"filter\" data-status-filter=\"waiting\" aria-pressed=\"false\">Pendientes</button><button class=\"filter\" data-status-filter=\"done\" aria-pressed=\"false\">Validadas</button></div></div><div id=\"task-list\" class=\"task-list\"></div></div><aside class=\"panel\"><div class=\"queue-head\"><h2>\ud83d\udce5 Cola por validar</h2><button class=\"approve\" id=\"validate-all-queue\" data-adult-only data-action=\"validate-all-queue\" hidden type=\"button\">\u2705 Validar todo</button></div><div id=\"queue-list\" class=\"queue-list\"></div><p class=\"notice\">\u00c1lvaro y Lucita validan o rechazan tareas y canjes. Hasta validar, no se gastan puntos.</p></aside></section>\n<section id=\"rewards-view\"><div class=\"panel\"><h2>\ud83e\uddee Puntos por ni\u00f1o</h2><div id=\"child-grid\" class=\"child-grid\"></div><h2>\ud83c\udf81 Premios disponibles</h2><div id=\"reward-list\" class=\"reward-list\"></div><div id=\"prize-history-wrap\" data-adult-only><h2>\ud83d\udcda Premios ganados</h2><div class=\"filters\" aria-label=\"Historial de premios\"><button class=\"filter\" data-history-filter=\"all\" aria-pressed=\"true\">Todos</button><button class=\"filter\" data-history-filter=\"Nacho\" aria-pressed=\"false\">\u26bd Nacho</button><button class=\"filter\" data-history-filter=\"Luz\" aria-pressed=\"false\">\ud83c\udf38 Luz</button></div><div id=\"prize-history\" class=\"queue-list\"></div></div></div></section><section id=\"management-view\" aria-label=\"Gesti\u00f3n del tabl\u00f3n\"><div class=\"panel\"><h2>\u2699\ufe0f Gesti\u00f3n</h2><form id=\"task-form\" class=\"panel\" hidden style=\"margin:0 0 14px;background:#fff9ed\"><h3 id=\"task-form-title\">Nueva tarea</h3><input type=\"hidden\" name=\"editId\"><label id=\"edit-task-picker\" hidden>Qu\u00e9 tarea editar <select name=\"editPicker\"></select></label><div style=\"display:grid;gap:8px\"><label>T\u00edtulo <input name=\"title\" required maxlength=\"80\"></label><label>Icono <input name=\"icon\" value=\"\u2705\" maxlength=\"4\"></label><label>Para <select name=\"child\"><option>Nacho</option><option>Luz</option><option value=\"Compartida\">Ambos \u00b7 \u26bd Nacho + \ud83c\udf38 Luz</option></select></label><label>Frecuencia <select name=\"cadence\"><option>Diaria</option><option>Semanal</option></select></label><label>D\u00eda semanal <select name=\"weeklyDay\"><option value=\"1\">Lunes</option><option value=\"2\">Martes</option><option value=\"3\">Mi\u00e9rcoles</option><option value=\"4\">Jueves</option><option value=\"5\">Viernes</option><option value=\"6\">S\u00e1bado</option><option value=\"0\">Domingo</option></select></label><label>Puntos <input name=\"points\" type=\"number\" min=\"0\" max=\"1000\" value=\"10\" required></label><div><button class=\"approve\" type=\"submit\">Guardar tarea</button> <button class=\"filter\" type=\"button\" data-action=\"hide-task-form\">Cancelar</button></div></div></form><form id=\"delete-task-form\" class=\"panel\" hidden style=\"margin:0 0 14px;background:#fff0f0\"><h3>Eliminar tarea</h3><label>Selecciona una tarea <select name=\"taskId\" id=\"delete-task-select\"></select></label><div><button class=\"reject-button\" type=\"submit\">\ud83d\uddd1\ufe0f Eliminar tarea</button> <button class=\"filter\" type=\"button\" data-action=\"hide-delete-task-form\">Cancelar</button></div></form><div class=\"adult-tools\" data-adult-only style=\"display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:18px\"><button class=\"filter\" type=\"button\" data-action=\"show-task-form\">\u2795 A\u00f1adir tarea</button><button class=\"filter\" type=\"button\" data-action=\"show-edit-task-form\">\u270f\ufe0f Editar</button><button class=\"filter\" type=\"button\" data-action=\"show-delete-task-form\">\ud83d\uddd1\ufe0f Eliminar</button></div><form id=\"reward-form\" class=\"panel\" hidden style=\"margin:14px 0;background:#fff9ed\"><h3 id=\"reward-form-title\">Nuevo premio</h3><input type=\"hidden\" name=\"editId\"><label id=\"edit-reward-picker\" hidden>Qu\u00e9 premio editar <select name=\"editPicker\"></select></label><div style=\"display:grid;gap:8px\"><label>Nombre <input name=\"title\" required maxlength=\"80\"></label><label>Icono <input name=\"icon\" value=\"\ud83c\udf81\" maxlength=\"4\"></label><label>Para <select name=\"child\"><option>Nacho</option><option>Luz</option></select></label><label>Coste en puntos <input name=\"cost\" type=\"number\" min=\"1\" max=\"10000\" value=\"50\" required></label><label><input name=\"repeatable\" type=\"checkbox\" checked> Se puede volver a canjear</label><div><button class=\"approve\" type=\"submit\">Guardar premio</button> <button class=\"filter\" type=\"button\" data-action=\"hide-reward-form\">Cancelar</button></div></div></form><form id=\"delete-reward-form\" class=\"panel\" hidden style=\"margin:14px 0;background:#fff0f0\"><h3>Eliminar premio</h3><label>Selecciona un premio <select name=\"rewardId\" id=\"delete-reward-select\"></select></label><div><button class=\"reject-button\" type=\"submit\">\ud83d\uddd1\ufe0f Eliminar premio</button> <button class=\"filter\" type=\"button\" data-action=\"hide-delete-reward-form\">Cancelar</button></div></form><div class=\"adult-tools\" data-adult-only style=\"display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:18px\"><button class=\"filter\" type=\"button\" data-action=\"show-reward-form\">\u2795 A\u00f1adir premio</button><button class=\"filter\" type=\"button\" data-action=\"show-edit-reward-form\">\u270f\ufe0f Editar</button><button class=\"filter\" type=\"button\" data-action=\"show-delete-reward-form\">\ud83d\uddd1\ufe0f Eliminar</button></div></div></section><div class=\"task-controls\" role=\"search\"><label for=\"task-search\">Buscar tareas</label><input id=\"task-search\" type=\"search\" placeholder=\"T\u00edtulo de tarea\" autocomplete=\"off\"><div class=\"filters\" aria-label=\"Filtrar por frecuencia\"><span class=\"filter-label\">Frecuencia</span><button class=\"filter\" data-frequency-filter=\"all\" aria-pressed=\"true\">Todas</button><button class=\"filter\" data-frequency-filter=\"daily\" aria-pressed=\"false\">Diarias</button><button class=\"filter\" data-frequency-filter=\"weekly\" aria-pressed=\"false\">Semanales</button></div></div></main>\n<section class=\"how shell\"><h2>\ud83d\udca1 C\u00f3mo funciona</h2><p>El ni\u00f1o marca una tarea o pide un premio. Queda pendiente hasta que \u00c1lvaro o Lucita lo valide o rechace. Solo al validar una tarea suma puntos; solo al validar un canje se gastan.</p></section></div>";

let boardLogicReady = false;
let unsubscribe = [];
let listenersUser = null;
let lastInstanceSnap = null;
let snapshotRenderFrame = null;
let snapshotRenderTimer = null;

function snapshotRenderThrottled() {
  try {
    if (typeof document !== 'undefined' && (document.hidden || document.visibilityState === 'hidden')) return true;
  } catch {}
  try {
    const frame = window.frameElement;
    if (!frame) return false;
    if (frame.classList && !frame.classList.contains('is-active')) return true;
    const st = window.getComputedStyle?.(frame);
    if (st && (st.visibility === 'hidden' || st.contentVisibility === 'hidden')) return true;
  } catch {}
  return false;
}

function cancelSnapshotRender() {
  if (snapshotRenderFrame !== null) {
    cancelAnimationFrame(snapshotRenderFrame);
    snapshotRenderFrame = null;
  }
  if (snapshotRenderTimer != null) {
    clearTimeout(snapshotRenderTimer);
    snapshotRenderTimer = null;
  }
}

function scheduleSnapshotRender() {
  if (snapshotRenderFrame !== null || snapshotRenderTimer != null) return;
  const go = () => {
    snapshotRenderFrame = null;
    snapshotRenderTimer = null;
    window.tablonRender?.();
  };
  if (snapshotRenderThrottled() || typeof requestAnimationFrame !== 'function') {
    snapshotRenderTimer = setTimeout(go, 0);
    return;
  }
  snapshotRenderFrame = requestAnimationFrame(go);
}

function injectBoard() {
  if (!document.getElementById('tablon-board-css')) {
    const s = document.createElement('style');
    s.id = 'tablon-board-css';
    s.textContent = BOARD_CSS;
    document.head.appendChild(s);
  }
  const root = document.getElementById('board-root');
  if (!root) throw new Error('falta el tablón');
  if (!root.dataset.ready) {
    root.innerHTML = BOARD_HTML;
    root.dataset.ready = '1';
  }
  root.hidden = false;
  const sh = root.querySelector('#shell');
  if (sh) sh.hidden = false;
  if (!boardLogicReady) {
    initBoardLogic();
    boardLogicReady = true;
  }
}


function flashValidateEgg() {
  if (!window.tablonAdult) return;
  let el = document.getElementById('validate-egg');
  if (!el) {
    el = document.createElement('div');
    el.id = 'validate-egg';
    el.setAttribute('aria-hidden', 'true');
    el.textContent = '🙊';
    el.style.cssText = 'position:fixed;left:50%;top:42%;transform:translate(-50%,-50%);font-size:2.6rem;z-index:80;pointer-events:none;line-height:1';
    document.body.appendChild(el);
  }
  el.hidden = false;
  if (el._hide) clearTimeout(el._hide);
  el._hide = setTimeout(function () { el.hidden = true; }, 1000);
}
window.tablonFlashValidateEgg = flashValidateEgg;

function initBoardLogic() {
const childIcon={Nacho:'⚽',Luz:'🌸'},sharedLabel='⚽ Nacho · 🌸 Luz',key='tablon-demo-v3',oldKey='tablon-demo-v2',targetDemoDate='2026-09-07',isProductionOrigin=['alvarogt.com','www.alvarogt.com'].includes(location.hostname);window.tablonAdult=false;
const localAllowed=()=>!isProductionOrigin;
const productionGuard=()=>{if(isProductionOrigin){toast('Inicia sesión para usar el tablón.');return false}return true};

const nowMadrid=()=>new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
const todayMadrid=()=>new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date());
const madridDateParts=(date=new Date())=>Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
const WEEKDAY_NAMES={domingo:0,lunes:1,martes:2,miércoles:3,miercoles:3,jueves:4,viernes:5,sábado:6,sabado:6,sunday:0,monday:1,tuesday:2,wednesday:3,thursday:4,friday:5,saturday:6};
const normalizeWeeklyDays=value=>{let values=value;if(typeof values==='string'){const text=values.trim();if(!text)return[];try{values=JSON.parse(text)}catch{values=text.split(',')}}if(!Array.isArray(values))values=[values];return[...new Set(values.flatMap(item=>{if(typeof item==='number'&&Number.isInteger(item))return[item];const text=String(item).trim().toLowerCase();if(/^[0-6]$/.test(text))return[Number(text)];return Object.hasOwn(WEEKDAY_NAMES,text)?[WEEKDAY_NAMES[text]]:[]}).filter(day=>day>=0&&day<=6))]};
const weekdayFormatter = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Madrid', weekday: 'short' });
const madridWeekday=(date=new Date())=>({Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6})[weekdayFormatter.format(date)];
const weeklyDueToday=(task,date=new Date())=>task.frequency!=='weekly'||normalizeWeeklyDays(task.days).includes(madridWeekday(date));
const weeklyStatus=(task,date=new Date())=>task.frequency==='weekly'&&task.status==='open'&&!weeklyDueToday(task,date)?'<span class="status">📅 La tarea semanal no corresponde a hoy.</span>':null;
const initial={children:{Nacho:{points:95},Luz:{points:120}},tasks:[{id:'desayuno',title:'Preparar el desayuno',icon:'🥣',child:'Luz',cadence:'Diaria',scope:'individual',points:10,status:'open'},{id:'mochila',title:'Preparar la mochila',icon:'🎒',child:'Nacho',cadence:'Diaria',scope:'individual',points:10,status:'waiting',markedAt:nowMadrid()},{id:'mesa',title:'Poner la mesa',icon:'🍴',child:'Compartida',cadence:'Diaria',scope:'shared',points:15,status:'open'},{id:'lectura',title:'Un rato de lectura',icon:'📖',child:'Luz',cadence:'Semanal',scope:'individual',points:20,status:'done'},{id:'orden',title:'Ordenar la habitación',icon:'🧸',child:'Nacho',cadence:'Semanal',scope:'individual',points:20,status:'open'}],rewards:[{id:'nacho-parque',title:'Elegir parque',icon:'🌳',child:'Nacho',cost:80,repeatable:true,status:'available'},{id:'luz-peli',title:'Elegir película',icon:'🎬',child:'Luz',cost:60,repeatable:true,status:'available'},{id:'nacho-plan',title:'Plan especial',icon:'🎉',child:'Nacho',cost:150,repeatable:false,status:'available'},{id:'luz-cocinar',title:'Cocinar juntos',icon:'🍳',child:'Luz',cost:100,repeatable:false,status:'available'}],history:[{id:'h1',child:'Luz',title:'Entrada al cine',cost:60,date:'24/08/2026'},{id:'h2',child:'Nacho',title:'Elegir postre',cost:40,date:'21/08/2026'}]};
const stored=JSON.parse(localStorage.getItem(key)||localStorage.getItem(oldKey)||'null');
const state=localAllowed()?(stored||structuredClone(initial)): {children:{Nacho:{points:0},Luz:{points:0}},tasks:[],rewards:[],history:[]};
const needsRollover=localAllowed()&&(!stored||!stored.demoDate||stored.demoDate<targetDemoDate);state.demoDate=stored?.demoDate||'2026-09-06';
const save=()=>{if(localAllowed())localStorage.setItem(key,JSON.stringify(state))},childClass=n=>n==='Nacho'?'nacho':n==='Luz'?'luz':'shared',label=n=>n==='Compartida'||n==='shared'?sharedLabel:(childIcon[n]||'')+' '+n;
const tableTask=state.tasks.find(t=>t.id==='mesa');if(tableTask)tableTask.icon='🍴';
state.rewards.forEach(r=>{if(!r.status)r.status='available'});state.tasks.forEach(t=>{if(t.status==='waiting'&&!t.markedAt)t.markedAt=nowMadrid()});
function rollover(date){state.tasks.forEach(t=>{if(t.cadence==='Diaria'&&t.status==='done')t.status='open'});state.demoDate=date;save();}
if(needsRollover)rollover(targetDemoDate);
let filter='all',frequencyFilter='all',statusFilter='all',historyFilter='all',searchTerm='',boardDay='today';
const parseMadridDate=value=>{if(!value)return null;const date=value?.toDate?.()||new Date(value);return Number.isNaN(date.getTime())?null:date};
const isTodayMadrid=value=>{const date=parseMadridDate(value);return date&&new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid'}).format(date)===new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid'}).format(new Date())};
const taskIsAvailableToday=(task,date=new Date())=>task.frequency!=='weekly'||weeklyDueToday(task,date);
// El estado del catálogo (active) no es el estado de la instancia de hoy.
// Sin instancia actual no se inventa ninguna: la tarea se muestra disponible.
const taskUiStatus=task=>task.instanceStatus||(task.catalogStatus?'open':task.status);
const madridKeyFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });
const madridDateKey=(date=new Date())=>madridKeyFormatter.format(date);const shiftMadridDate=(ymd,days)=>{const d=new Date(String(ymd).slice(0,10)+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)};const yesterdayMadridKey=(date=new Date())=>shiftMadridDate(madridDateKey(date),-1);const boardDate=()=>boardDay==='yesterday'?new Date(yesterdayMadridKey()+'T12:00:00Z'):new Date();
const instanceIsForToday=(task,instanceId,date=new Date())=>instanceId===`${task.id}:${madridDateKey(date)}`&&taskIsAvailableToday(task,date);
const instancePeriod=(id,d)=>d.period||String(id).split(':').pop();const instanceUiStatus=status=>status==='pending'||status==='open'?'open':(status==='child_done'||status==='adult_done'||status==='waiting')?'waiting':status==='validated'||status==='done'?'done':null;const applyInstanceSnapshot=(tasks,docs,viewDate=new Date(),nowDate=new Date())=>{const viewKey=madridDateKey(viewDate),todayKey=madridDateKey(nowDate);for(const t of tasks){t.instanceId=null;t.instanceStatus=null;t.queuePending=false}for(const doc of docs){const d=typeof doc.data==='function'?doc.data():doc,id=doc.id,t=tasks.find(x=>x.id===d.taskId);if(!t)continue;const period=instancePeriod(id,d),ui=instanceUiStatus(d.status);if(instanceIsForToday(t,id,viewDate)||(period===viewKey&&taskIsAvailableToday(t,viewDate))){t.instanceId=id;t.instanceStatus=ui;t.markedAt=d.updatedAt?.toDate?.()?.toLocaleString('es-ES',{timeZone:'Europe/Madrid',hourCycle:'h23'})||t.markedAt}if(ui==='waiting'&&(period===todayKey||period===viewKey))t.queuePending=true}return tasks;};const validationQueue=(tasks,rewards)=>[...tasks.filter(t=>t.queuePending||['waiting','child_done','adult_done'].includes(taskUiStatus(t))).map(t=>({kind:'task',id:t.id,title:t.title,icon:t.icon,who:label(t.child),date:t.markedAt,points:'+'+t.points+' puntos'})),...rewards.filter(r=>r.status==='pending').map(r=>({kind:'reward',id:r.id,title:r.title,icon:r.icon,who:label(r.child),date:r.requestedAt,points:r.cost+' puntos'}))];const toast=text=>{let e=document.querySelector('#toast');e.textContent=text;e.classList.add('show');setTimeout(()=>e.classList.remove('show'),2300);};window.tablonBoardDay='today';window.tablonSetBoardDay=day=>{boardDay=day==='yesterday'?'yesterday':'today';window.tablonBoardDay=boardDay;};window.tablonBoardDate=boardDate;window.tablonApplyInstanceSnapshot=applyInstanceSnapshot;window.tablonValidationQueue=validationQueue;window.tablonVisibleQueue=validationQueue;
const redeemError=(id,text)=>{const e=document.querySelector(`[data-redeem-error="${CSS.escape(id)}"]`);if(e){e.textContent=text;e.hidden=false;}};
const redeemBusy=(button,busy)=>{if(!button)return;button.disabled=busy;button.dataset.redeemBusy=busy?'true':'false';button.textContent=busy?'⏳ Enviando…':'🎟️ Pedir canje';};
function actionButtons(type,id){return `<button class="approve" data-adult-only data-action="validate-${type}" data-id="${id}">✅ Validar</button><button class="reject-button" data-adult-only data-action="reject-${type}" data-id="${id}">⛔ Rechazar</button>`}
const lastHtml = new WeakMap();
function updateHtml(element, html) {
  if (lastHtml.get(element) === html) return;
  element.innerHTML = html;
  lastHtml.set(element, html);
}

function render(){
 cancelSnapshotRender();
 const date = boardDate();
 const normalizedSearch=searchTerm.trim().toLocaleLowerCase('es-ES');
 const visible=state.tasks.filter(t=>{const status=taskUiStatus(t);return (filter==='all'||t.child===filter||(filter==='compartida'&&(t.scope==='shared'||t.child==='shared'||t.child==='Compartida')))&&(frequencyFilter==='all'||(t.frequency||((t.cadence||'Diaria')==='Semanal'?'weekly':'daily'))===frequencyFilter)&&(statusFilter==='all'||(statusFilter==='open'?status==='open':statusFilter==='waiting'?['waiting','child_done','adult_done'].includes(status):status==='done'))&&(!normalizedSearch||String(t.title||'').toLocaleLowerCase('es-ES').includes(normalizedSearch))});
  updateHtml(document.querySelector('#task-list'), visible.map(t=>{const status=taskUiStatus(t),outOfDay=weeklyStatus(t,date);let body=status==='open'?(outOfDay||'<button class="mark-button" data-action="mark" data-id="'+t.id+'">✅ Marcar hecha</button>'):status==='waiting'?actionButtons('task',t.id):'<span class="status done">✅ Validada</span>';const people=t.child==='Compartida'||t.child==='shared'?`<span class="child-shared">${sharedLabel}</span>`:`<span class="child-${childClass(t.child)}">${label(t.child)}</span>`;return `<article class="task ${childClass(t.child)}${status==='waiting'?' pending-validate':''}" data-pending-validate="${status==='waiting'?'1':'0'}"><div class="icon">${t.icon}</div><h3>${t.title}</h3><div class="meta">${people} · ${t.cadence}${boardDay==='yesterday'?' · 📅 Ayer':''}<br>⭐ ${t.points} puntos</div><div class="actions">${body}</div></article>`}).join('')||'<p class="notice">No hay tareas en este filtro.</p>');
 const demoDate=document.querySelector('.demo-date');if(demoDate)demoDate.textContent='Día demo: '+new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(state.demoDate+'T12:00:00Z'));
 updateHtml(document.querySelector('#reward-list'), state.rewards.map(r=>{const pending=r.status==='pending',spent=r.status==='spent';const button=pending?'<span class="status waiting">🕒 Pendiente de validar</span>':spent?'<span class="status">🚫 Ya gastado</span>':`<button data-action="redeem" data-id="${r.id}" ${state.children[r.child]?.points<r.cost?'disabled':''}>🎟️ Pedir canje</button>`;return `<article class="reward ${childClass(r.child)} ${r.status}"><div class="reward-icon">${r.icon}</div><div><div class="meta">${label(r.child)}</div><h3>${r.title}</h3><div class="meta">⭐ ${r.cost} puntos · ${r.repeatable?'🔁 repetible':'1️⃣ una sola vez'}</div><p class="redeem-error" data-redeem-error="${r.id}" role="alert" hidden></p></div><div>${button}</div></article>`}).join(''));
 updateHtml(document.querySelector('#delete-task-select'), state.tasks.map(t=>`<option value="${t.id}">${label(t.child)} · ${t.icon} ${t.title}</option>`).join('')||'<option value="">No hay tareas</option>');
 updateHtml(document.querySelector('#delete-reward-select'), state.rewards.map(r=>`<option value="${r.id}">${label(r.child)} · ${r.icon} ${r.title}</option>`).join('')||'<option value="">No hay premios</option>');
 updateHtml(document.querySelector('#task-form [name="editPicker"]'), state.tasks.map(t=>`<option value="${t.id}">${label(t.child)} · ${t.title}</option>`).join(''));
 updateHtml(document.querySelector('#reward-form [name="editPicker"]'), state.rewards.map(r=>`<option value="${r.id}">${label(r.child)} · ${r.title}</option>`).join(''));
 document.querySelectorAll('[data-adult-only]').forEach(el=>{el.hidden=!window.tablonAdult});const yesterdayView=window.tablonAdult&&boardDay==='yesterday';const boardBanner=document.querySelector('#board-day-banner');if(boardBanner)boardBanner.hidden=!yesterdayView;const markAllBoard=document.querySelector('#mark-all-board');if(markAllBoard)markAllBoard.hidden=!yesterdayView;document.querySelectorAll('[data-board-day]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.boardDay===boardDay));
 const queues=validationQueue(state.tasks,state.rewards);
 updateHtml(document.querySelector('#queue-list'), queues.map(q=>`<div class="queue-item"><div><strong>${q.icon} ${q.title}</strong><small>${q.who} · ⭐ ${q.points}</small><small>🕒 ${q.date}</small></div><div class="queue-actions">${actionButtons(q.kind,q.id)}</div></div>`).join('')||'<p class="empty">✅ Nada pendiente. ¡Todo al día!</p>');const validateAllQueue=document.querySelector('#validate-all-queue');if(validateAllQueue)validateAllQueue.hidden=!window.tablonAdult||!queues.length;
 document.querySelector('#nacho-points').textContent=state.children.Nacho.points;document.querySelector('#luz-points').textContent=state.children.Luz.points; const histEl=document.querySelector('#prize-history'); if(histEl){const items=(state.history||[]).filter(h=>historyFilter==='all'||h.child===historyFilter||h.childId===historyFilter); updateHtml(histEl, items.map(h=>`<article class="queue-item"><div><strong>🎁 ${h.title||h.rewardTitle||'Premio'}</strong><small>${label(h.childId||h.child||'')} · −${h.cost||h.points||0} ⭐</small><small>📅 ${h.createdAt?.toDate?.()?.toLocaleString('es-ES',{timeZone:'Europe/Madrid',hourCycle:'h23'})||h.date||'—'}</small></div></article>`).join('')||'<p class="empty">📭 Aún no hay canjes validados.</p>');}
 updateHtml(document.querySelector('#child-grid'), Object.entries(state.children).map(([n,c])=>`<article class="child-card ${childClass(n)}"><h3>${label(n)}</h3><div class="points">${c.points}</div><div class="meta">puntos disponibles</div></article>`).join(''));
}
window.tablonState=state;window.tablonRender=render;
function applyLocalValidateAll(queues){for(const q of queues){const item=find(q.kind,q.id);if(!item)continue;if(q.kind==='task'){item.status='done';const owners=item.child==='Compartida'?Object.keys(state.children):[item.child];owners.forEach(n=>state.children[n].points+=item.points)}else{state.children[item.child].points-=item.cost;state.history.unshift({id:'h'+Date.now(),child:item.child,title:item.title,cost:item.cost,date:todayMadrid()});item.status=item.repeatable?'available':'spent';delete item.requestedAt}}}
function find(kind,id){return kind==='task'?state.tasks.find(x=>x.id===id):state.rewards.find(x=>x.id===id)}
function selectBoardTab(tab) {
  document.querySelectorAll('.tab').forEach(button => button.setAttribute('aria-selected', button === tab));
}
window.addEventListener('message', event => {
  if (event.origin !== location.origin || window.parent === window || event.source !== window.parent) return;
  if (event.data?.casa !== 'open-queue' || !window.tablonAdult) return;
  const tab = document.querySelector(".tab[data-view='tasks']");
  const queue = document.getElementById('queue-list');
  if (!tab || !queue) return;
  selectBoardTab(tab);
  queue.scrollIntoView();
});
document.addEventListener('input',e=>{if(e.target.id==='task-search'){searchTerm=e.target.value;render()}});
document.addEventListener('click',e=>{const tab=e.target.closest('.tab');if(tab){selectBoardTab(tab);document.getElementById(tab.dataset.view+'-view').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});return}const bd=e.target.closest('[data-board-day]');if(bd){if(!window.tablonAdult){toast('Solo Álvaro o Lucita pueden ver ayer.');return}boardDay=bd.dataset.boardDay==='yesterday'?'yesterday':'today';window.tablonBoardDay=boardDay;if(typeof window.tablonApplyInstances==='function')window.tablonApplyInstances();else render();return}const f=e.target.closest('[data-filter]');if(f){filter=f.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.setAttribute('aria-pressed',x===f));render();return}const hf=e.target.closest('[data-history-filter]');if(hf){historyFilter=hf.dataset.historyFilter;document.querySelectorAll('[data-history-filter]').forEach(x=>x.setAttribute('aria-pressed',x===hf));render();return}const ff=e.target.closest('[data-frequency-filter]');if(ff){frequencyFilter=ff.dataset.frequencyFilter;document.querySelectorAll('[data-frequency-filter]').forEach(x=>x.setAttribute('aria-pressed',x===ff));render();return}const sf=e.target.closest('[data-status-filter]');if(sf){statusFilter=sf.dataset.statusFilter;document.querySelectorAll('[data-status-filter]').forEach(x=>x.setAttribute('aria-pressed',x===sf));render();return}const b=e.target.closest('[data-action]');if(!b)return;if(b.dataset.action==='next-day'){const next=new Date(state.demoDate+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+1);rollover(next.toISOString().slice(0,10));toast('Día simulado: tareas diarias reactivadas.');render();return}if(b.dataset.action==='mark-all-board'){if(!window.tablonAdult){toast('Solo Álvaro o Lucita pueden marcar ayer.');return}const due=state.tasks.filter(t=>taskUiStatus(t)==='open'&&taskIsAvailableToday(t,boardDate()));if(!due.length){toast('No hay tareas de ayer por marcar.');return}if(window.tablonRemoteMode()){Promise.all(due.map(item=>window.tablonRemoteCall('adultDone',item))).then(()=>toast('Tareas de ayer marcadas. Falta validar.')).catch(error=>toast(error.message));return}if(!productionGuard())return;due.forEach(t=>{t.status='waiting';t.markedAt=nowMadrid()});toast('Tareas de ayer marcadas. Falta validar.');save();render();return}if(b.dataset.action==='validate-all-queue'){if(!window.tablonAdult){toast('Solo Álvaro o Lucita pueden validar.');return}window.tablonFlashValidateEgg();const queues=validationQueue(state.tasks,state.rewards);if(!queues.length){toast('Nada pendiente de validar.');return}if(window.tablonRemoteMode()){Promise.all(queues.map(q=>{const item=find(q.kind,q.id);if(!item)return Promise.reject(new Error('Falta una ficha de la cola.'));return window.tablonRemoteCall(q.kind==='task'?'validateTask':'validateRedemption',item)})).then(()=>toast('Cola validada.')).catch(error=>toast(error.message));return}if(!productionGuard())return;applyLocalValidateAll(queues);toast('Cola validada.');save();render();return}const [action,explicitKind]=b.dataset.action.split('-'),kind=explicitKind||(action==='mark'?'task':action==='redeem'?'reward':undefined),item=find(kind,b.dataset.id);if(['validate','reject'].includes(action)&&!window.tablonAdult){toast('Solo Álvaro o Lucita pueden validar.');return}
 if(action==='mark'&&item&&item.status==='open'){const doneFunction=window.tablonAdult?'adultDone':'childDone';if(window.tablonRemoteMode()){window.tablonRemoteCall(doneFunction,item).then(()=>toast('Tarea pendiente de validación.')).catch(error=>toast(error.message));return}if(!productionGuard())return;item.status='waiting';item.markedAt=nowMadrid();toast('Tarea pendiente de validación.')}
 if(action==='redeem'){const errorTarget=b.dataset.id;if(!item){redeemError(errorTarget,'No se ha encontrado el premio.');return}if(!item.id){redeemError(errorTarget,'Este premio no tiene identificador.');return}if(item.status!=='available'){redeemError(errorTarget,'Este premio ya no está disponible.');return}if(!state.children[item.child]||state.children[item.child].points<item.cost){redeemError(errorTarget,'No hay puntos suficientes.');return}redeemError(errorTarget,'');const finish=()=>redeemBusy(b,false);redeemBusy(b,true);if(window.tablonRemoteMode()){window.tablonRemoteCall('requestRedemption',item).then(()=>{toast('Canje pendiente de validación.');finish()}).catch(error=>{redeemError(errorTarget,error?.message||'No se pudo pedir el canje.');finish()});return}if(!productionGuard()){finish();return}item.status='pending';item.requestedAt=nowMadrid();toast('Canje pendiente de validación.');finish()}
 if(action==='validate'&&item){window.tablonFlashValidateEgg();if(kind==='task'&&window.tablonRemoteMode()){window.tablonRemoteCall('validateTask',item).then(()=>toast('Tarea validada: puntos sumados.')).catch(error=>toast(error.message));return}if(kind==='reward'&&window.tablonRemoteMode()){window.tablonRemoteCall('validateRedemption',item).then(()=>toast('Canje validado: puntos gastados.')).catch(error=>toast(error.message));return}if(kind==='task'){item.status='done';const owners=item.child==='Compartida'?Object.keys(state.children):[item.child];owners.forEach(n=>state.children[n].points+=item.points);toast('Tarea validada: puntos sumados.')}else{state.children[item.child].points-=item.cost;state.history.unshift({id:'h'+Date.now(),child:item.child,title:item.title,cost:item.cost,date:todayMadrid()});item.status=item.repeatable?'available':'spent';delete item.requestedAt;toast('Canje validado: puntos gastados.')}}
 if(action==='reject'&&item){if(kind==='reward'&&window.tablonRemoteMode()){window.tablonRemoteCall('rejectRedemption',item).then(()=>toast('Canje rechazado: no se gastan puntos.')).catch(error=>toast(error.message));return}if(kind==='task'&&window.tablonRemoteMode()){window.tablonRemoteCall('rejectTask',item).then(()=>toast('Tarea rechazada: vuelve a pendiente de hacer.')).catch(error=>toast(error.message));return}if(kind==='task'){item.status='open';delete item.markedAt;toast('Tarea rechazada: vuelve a pendiente de hacer.')}else{item.status='available';delete item.requestedAt;toast('Canje rechazado: no se gastan puntos.')}}save();render()});
const catalogCall=async(collection,operation,id,payload)=>window.tablonCatalogCall(collection,operation,id,payload);
const localCatalog=(collection,operation,id,payload)=>{const list=state[collection];if(operation==='archive'){const item=list.find(x=>x.id===id);if(item)item.catalogStatus='archived';}else if(operation==='update'){Object.assign(list.find(x=>x.id===id)||{},payload)}else list.push({id:collection.slice(0,-1)+'-'+Date.now(),...payload,...(collection==='tasks'?{catalogStatus:'active',instanceStatus:null}:{status:'available'})});save();render()};
function catalogSubmit(collection,form){const f=new FormData(form),editId=String(f.get('editId')||''),payload=collection==='tasks'?{title:String(f.get('title')).trim(),icon:String(f.get('icon')||'✅'),assignee:String(f.get('child')),cadence:String(f.get('cadence')),frequency:f.get('cadence')==='Semanal'?'weekly':'daily',days:f.get('cadence')==='Semanal'?[Number(f.get('weeklyDay'))]:[],points:Number(f.get('points'))}:{title:String(f.get('title')).trim(),icon:String(f.get('icon')||'🎁'),assignee:String(f.get('child')),cost:Number(f.get('cost')),repeatable:f.get('repeatable')==='on'};const op=editId?'update':'create';if(window.tablonRemoteMode()){catalogCall(collection,op,editId,payload).then(()=>toast(op==='update'?'Actualizado.':'Añadido.')).catch(e=>toast(e.message));}else{localCatalog(collection,op,editId,collection==='tasks'?{...payload,child:payload.assignee,scope:payload.assignee==='Compartida'?'shared':'individual'}:{...payload,child:payload.assignee});toast(op==='update'?'Actualizado.':'Añadido.')}}
save();render();
const formTask=document.querySelector('#task-form'),formReward=document.querySelector('#reward-form'),deleteTaskForm=document.querySelector('#delete-task-form'),deleteRewardForm=document.querySelector('#delete-reward-form');
document.addEventListener('change',e=>{if(e.target.name==='editPicker'){const id=e.target.value;if(e.target.closest('#task-form')){const t=state.tasks.find(x=>x.id===id);if(t){formTask.elements.editId.value=t.id;formTask.elements.title.value=t.title;formTask.elements.icon.value=t.icon;formTask.elements.child.value=t.child;formTask.elements.cadence.value=t.cadence;formTask.elements.weeklyDay.value=Array.isArray(t.days)?String(t.days[0]??1):'1';formTask.elements.points.value=t.points}}else{const r=state.rewards.find(x=>x.id===id);if(r){formReward.elements.editId.value=r.id;formReward.elements.title.value=r.title;formReward.elements.icon.value=r.icon;formReward.elements.child.value=r.child;formReward.elements.cost.value=r.cost;formReward.elements.repeatable.checked=!!r.repeatable}}}});
document.addEventListener('click',e=>{const a=e.target.closest('[data-action]');if(!a)return;if(a.dataset.action==='show-task-form'){formTask.reset();formTask.elements.editId.value='';document.querySelector('#edit-task-picker').hidden=true;document.querySelector('#task-form-title').textContent='Nueva tarea';formTask.hidden=false}if(a.dataset.action==='show-edit-task-form'){document.querySelector('#edit-task-picker').hidden=false;document.querySelector('#task-form-title').textContent='Editar tarea';formTask.hidden=false;formTask.elements.editPicker.dispatchEvent(new Event('change'))}if(a.dataset.action==='hide-task-form')formTask.hidden=true;if(a.dataset.action==='show-reward-form'){formReward.reset();formReward.elements.editId.value='';document.querySelector('#edit-reward-picker').hidden=true;document.querySelector('#reward-form-title').textContent='Nuevo premio';formReward.hidden=false}if(a.dataset.action==='show-edit-reward-form'){document.querySelector('#edit-reward-picker').hidden=false;document.querySelector('#reward-form-title').textContent='Editar premio';formReward.hidden=false;formReward.elements.editPicker.dispatchEvent(new Event('change'))}if(a.dataset.action==='hide-reward-form')formReward.hidden=true;if(a.dataset.action==='show-delete-task-form')deleteTaskForm.hidden=false;if(a.dataset.action==='hide-delete-task-form')deleteTaskForm.hidden=true;if(a.dataset.action==='show-delete-reward-form')deleteRewardForm.hidden=false;if(a.dataset.action==='hide-delete-reward-form')deleteRewardForm.hidden=true;if(a.dataset.action==='edit-task'&&window.tablonAdult){const t=state.tasks.find(x=>x.id===a.dataset.id);if(t){formTask.elements.editId.value=t.id;formTask.elements.title.value=t.title;formTask.elements.icon.value=t.icon;formTask.elements.child.value=t.child;formTask.elements.cadence.value=t.cadence;formTask.elements.weeklyDay.value=Array.isArray(t.days)?String(t.days[0]??1):'1';formTask.elements.points.value=t.points;document.querySelector('#task-form-title').textContent='Editar tarea';formTask.hidden=false}}if(a.dataset.action==='edit-reward'&&window.tablonAdult){const r=state.rewards.find(x=>x.id===a.dataset.id);if(r){formReward.elements.editId.value=r.id;formReward.elements.title.value=r.title;formReward.elements.icon.value=r.icon;formReward.elements.child.value=r.child;formReward.elements.cost.value=r.cost;formReward.elements.repeatable.checked=!!r.repeatable;document.querySelector('#reward-form-title').textContent='Editar premio';formReward.hidden=false}}});
formTask.addEventListener('submit',e=>{e.preventDefault();if(!window.tablonAdult){toast('Solo Álvaro o Lucita pueden añadir tareas.');return}catalogSubmit('tasks',formTask);formTask.reset();formTask.hidden=true});
formReward.addEventListener('submit',e=>{e.preventDefault();if(!window.tablonAdult){toast('Solo Álvaro o Lucita pueden añadir premios.');return}catalogSubmit('rewards',formReward);formReward.reset();formReward.hidden=true});
deleteTaskForm.addEventListener('submit',e=>{e.preventDefault();if(!window.tablonAdult){toast('Solo Álvaro o Lucita pueden eliminar tareas.');return}const id=new FormData(deleteTaskForm).get('taskId'),item=state.tasks.find(x=>x.id===id);if(!item||item.status==='waiting'){toast('No se puede eliminar una tarea pendiente de validar.');return}if(!confirm('¿Eliminar esta tarea?'))return;if(window.tablonRemoteMode()){catalogCall('tasks','archive',id,{}).then(()=>toast('Tarea archivada.')).catch(x=>toast(x.message));}else{localCatalog('tasks','archive',id,{});toast('Tarea eliminada.')}deleteTaskForm.hidden=true});
deleteRewardForm.addEventListener('submit',e=>{e.preventDefault();if(!window.tablonAdult){toast('Solo Álvaro o Lucita pueden eliminar premios.');return}const id=new FormData(deleteRewardForm).get('rewardId'),item=state.rewards.find(x=>x.id===id);if(!item||item.status==='pending'){toast('No se puede eliminar un premio pendiente de validar.');return}if(!confirm('¿Eliminar este premio?'))return;if(window.tablonRemoteMode()){catalogCall('rewards','archive',id,{}).then(()=>toast('Premio archivado.')).catch(x=>toast(x.message));}else{localCatalog('rewards','archive',id,{});toast('Premio eliminado.')}deleteRewardForm.hidden=true});
}

function startDataListeners(user, setStatus) {
  const firestore = window.tablonFirebase.api;
  const firestoreDb = window.tablonFirebase.firestore;
  const state = window.tablonState;
  const render = () => window.tablonRender?.();
  if (listenersUser === user.uid) return;
  unsubscribe.forEach(fn => fn());
  unsubscribe = [];
  listenersUser = user.uid;
  const listen = (name, ref, apply) => unsubscribe.push(firestore.onSnapshot(ref, snap => { apply(snap); scheduleSnapshotRender(); }, error => { console.error(`[tablon:${name}]`, error); setStatus('Acceso · no se pueden leer ' + name); }));
  const childScope = firestore.query(firestore.collection(firestoreDb, 'tasks'), firestore.where('assignee', 'in', ['Nacho', 'Luz', 'shared']));
  listen('balances', firestore.query(firestore.collection(firestoreDb, 'balances'), firestore.where(firestore.documentId(), 'in', ['Nacho', 'Luz'])), snap => { for (const doc of snap.docs) if (state.children[doc.id]) state.children[doc.id].points = Number(doc.data().points || 0); });
  listen('tasks', childScope, snap => {
    state.tasks = snap.docs.map(doc => {
      const d = doc.data();
      return { id: doc.id, ...d, title: d.title || d.name, icon: d.icon || '✅', child: d.child || d.assignee, scope: d.scope || (d.assignee === 'shared' ? 'shared' : 'individual'), frequency: d.frequency || ((d.cadence || 'Diaria') === 'Semanal' ? 'weekly' : 'daily'), days: d.days, cadence: d.cadence || ({ daily: 'Diaria', weekly: 'Semanal' }[d.frequency] || 'Diaria'), points: Number(d.points || 0), catalogStatus: d.status === 'archived' ? 'archived' : 'active', instanceStatus: null, status: d.status === 'archived' ? 'archived' : 'open' };
    }).filter(t => t.catalogStatus !== 'archived');
    const ids = state.tasks.map(t => t.id);
    if (ids.length) {
      const instanceQuery = firestore.query(firestore.collection(firestoreDb, 'taskInstances'), firestore.where('taskId', 'in', ids.slice(0, 30)));
      const applyTaskInstances = snap => {
        if (!snap) return;
        lastInstanceSnap = snap;
        const viewDate = window.tablonAdult && typeof window.tablonBoardDate === 'function' ? window.tablonBoardDate() : new Date();
        (window.tablonApplyInstanceSnapshot)(state.tasks, snap.docs, viewDate);
      };
      window.tablonApplyInstances = () => {
        applyTaskInstances(lastInstanceSnap);
        render();
      };
      listen('taskInstances', instanceQuery, applyTaskInstances);
    }
  });
  listen('rewards', firestore.collection(firestoreDb, 'rewards'), snap => {
    state.rewards = snap.docs.map(doc => {
      const d = doc.data();
      return { id: doc.id, ...d, status: d.status === 'active' ? 'available' : (d.status || 'available'), title: d.title || d.name, icon: d.icon || '🎁', child: d.child || d.assignee, cost: Number(d.cost ?? d.points ?? 0), repeatable: Boolean(d.repeatable) };
    }).filter(r => r.status !== 'archived');
  });
  listen('redemptions', firestore.query(firestore.collection(firestoreDb, 'redemptions'), firestore.where('childId', 'in', ['Nacho', 'Luz'])), snap => {
    for (const doc of snap.docs) {
      const d = doc.data(), r = state.rewards.find(x => x.id === d.rewardId);
      if (r) {
        r.status = d.status === 'validated' ? (r.repeatable ? 'available' : 'spent') : d.status;
        r.redemptionId = doc.id;
        r.requestedAt = d.createdAt?.toDate?.()?.toLocaleString('es-ES', { timeZone: 'Europe/Madrid', hourCycle: 'h23' }) || r.requestedAt;
      }
    }
  });
  if (window.tablonAdult) listen('history', firestore.collection(firestoreDb, 'history'), snap => {
    state.history = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  });
}

function stopDataListeners() {
  unsubscribe.forEach(fn => fn());
  unsubscribe = [];
  listenersUser = null;
  lastInstanceSnap = null;
  if (window.tablonState) {
    window.tablonState.tasks = [];
    window.tablonState.rewards = [];
    window.tablonState.history = [];
    window.tablonState.children.Nacho.points = 0;
    window.tablonState.children.Luz.points = 0;
    window.tablonRender?.();
  }
}

const houseName = () => ['Garc', 'ía ', 'Oliv', 'as'].join('');

export async function mount({ user, claims, setStatus }) {
  const firebase = window.tablonFirebase;
  const firestoreApi = firebase.api;
  const firestoreDb = firebase.firestore;
  const isChild = claims.childRole === 'supervised';
  if (!isChild) {
    await firestoreApi.getDoc(firestoreApi.doc(firestoreDb, 'balances', 'Nacho'));
  }
  injectBoard();
  window.tablonAdult = !isChild;
  window.tablonChild = isChild;
  if (isChild && typeof window.tablonSetBoardDay === 'function') window.tablonSetBoardDay('today');
  const n = 'Tablón Familiar ' + houseName();
  document.title = n;
  const h = document.querySelector('.top h1');
  if (h) h.textContent = n;
  startDataListeners(user, setStatus);
  window.tablonRender?.();
}

export function unmount() {
  cancelSnapshotRender();
  stopDataListeners();
  window.tablonAdult = false;
  window.tablonChild = false;
  if (typeof window.tablonSetBoardDay === 'function') window.tablonSetBoardDay('today');
  const root = document.getElementById('board-root');
  if (root) {
    const sh = root.querySelector('#shell');
    if (sh) sh.hidden = true;
    root.hidden = true;
  }
  document.title = 'Tablón';
  const h = document.querySelector('.top h1');
  if (h) h.textContent = 'Tablón';
}
