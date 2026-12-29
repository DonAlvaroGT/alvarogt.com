import test from 'node:test';
import assert from 'node:assert/strict';
import {buscarRecetas, enlacesDelDia, filtrosRecetas, lineasReceta, mostrarRecetario,
  planificarFecha, resumenPlanificado, textoReceta} from './recetas.mjs?v=20261229b';

const recipes = new Map([['demo',{title:'Sopa lunar'}],['old',{title:'Sopa antigua',archived:true}]]);
const date = '2030-01-02';

test('buscar por título omite recetas archivadas', () => {
  assert.deepEqual(buscarRecetas(recipes,' LUNAR ').map(([id]) => id), ['demo']);
  assert.equal(buscarRecetas(recipes,'antigua').length,0);
});

test('búsqueda sin tildes ni distinción de mayúsculas: título antes que ingredientes', () => {
  const book = new Map([
    ['ingrediente',{title:'Bocadillo',ingredients:'JAMÓN'}],
    ['titulo',{title:'Jamón al horno',ingredients:'Pan'}],
    ['pasos',{title:'Tosta',instructions:'Añadir jamón'}]
  ]);
  assert.deepEqual(buscarRecetas(book,'  Jamon  ').map(([id]) => id), ['titulo','ingrediente']);
  assert.equal(buscarRecetas(book,'añadir').length,0);
});

test('chips combinables con el texto, sin falsos positivos por subcadenas', () => {
  const book = new Map([
    ['a',{title:'Pollo',ingredients:'verduras\nlimón',instructions:'Al horno'}],
    ['b',{title:'Pescado',ingredients:'limón',instructions:'En freidora'}],
    ['c',{title:'Thermomix',ingredients:'repollo',archived:true}],
    ['d',{title:'Repollo',instructions:'Al horno'}]
  ]);
  assert.deepEqual(filtrosRecetas(book),['Freidora','Horno','Pescado','Pollo','Verdura']);
  assert.deepEqual(buscarRecetas(book,'limon',new Set(['Horno','Verdura'])).map(([id]) => id),['a']);
  assert.deepEqual(buscarRecetas(book,'',['Pollo']).map(([id]) => id),['a']);
  assert.deepEqual(buscarRecetas(book,'pescado',['Verdura']),[]);
});

test('texto y listas usan las líneas no vacías, sin incluir campos de planificación', () => {
  assert.deepEqual(lineasReceta(' Agua \r\n\t\r\n Sal\r Limón\n'),['Agua','Sal','Limón']);
  assert.equal(textoReceta({title:'Sopa',ingredients:' Agua\n\nSal ',instructions:'\n Cocer ',id:'demo',hasPhoto:true}),
    'Sopa\n\nIngredientes\nAgua\nSal\n\nPreparación\nCocer');
});

test('resumen: última hasta hoy, próxima más cercana, y recetas sin plan', () => {
  const plans = new Map(Object.entries({
    far:{date:'2030-01-30',id:'demo'}, future:{date:'2030-01-03',id:'demo',slot:'cena'},
    today:{date,id:'demo'}, past:{date:'2030-01-01',id:'demo',slot:'comida'},
    other:{date,id:'old'}, bad:{date:'',id:'demo'}
  }));
  assert.deepEqual(resumenPlanificado(plans,'demo',date),{ultima:date,proxima:'2030-01-03'});
  plans.delete('today');
  assert.deepEqual(resumenPlanificado(plans,'demo',date),{ultima:'2030-01-01',proxima:'2030-01-03'});
  assert.deepEqual(resumenPlanificado(plans,'ausente',date),{ultima:null,proxima:null});
  assert.deepEqual(resumenPlanificado(plans,'demo','2029-12-31'),{ultima:null,proxima:'2030-01-01'});
});

test('quitar comida conserva cena y las referencias antiguas del día', () => {
  const plans = new Map([['anterior',{date,id:'old'}],['otro',{date:'2030-01-03',id:'demo'}]]);
  for (const slot of ['comida','cena']) {
    const {key,plan} = planificarFecha(date,'demo',slot);
    plans.set(key,plan);
  }
  assert.deepEqual(enlacesDelDia(plans,recipes,date).map(x=>x.label),['Sin turno','Comida','Cena']);
  plans.delete(planificarFecha(date,'demo','comida').key);
  assert.deepEqual(enlacesDelDia(plans,recipes,date).map(x=>x.href),['#recetas/old','#recetas/demo']);
  assert.equal(planificarFecha(date,'demo','otro'),null);
  assert.equal(planificarFecha('','demo','cena'),null);
});

test('planificarFecha rechaza fechas imposibles, turnos e identificadores inválidos', () => {
  for (const bad of ['2031-02-29','2030-04-31','2030-13-01','0000-01-01','10000-01-01',null]) {
    assert.equal(planificarFecha(bad,'demo','comida'),null);
  }
  assert.equal(planificarFecha(date,'demo','toString'),null);
  assert.equal(planificarFecha(date,'demo',['cena']),null);
  assert.equal(planificarFecha(date,'demo/no','comida'),null);
  assert.equal(planificarFecha(date,null,'comida'),null);
  assert.deepEqual(planificarFecha('2032-02-29','demo','cena'),{
    key:'2032-02-29~cena~demo',plan:{date:'2032-02-29',id:'demo',slot:'cena'}
  });
});

test('cerrar sesión oculta catálogo y ficha incluso con un enlace directo', () => {
  for (const route of ['recetas','recetas/demo']) {
    assert.equal(mostrarRecetario(true,route),true);
    assert.equal(mostrarRecetario(false,route),false);
  }
  assert.equal(mostrarRecetario(true,'semana'),false);
});
