import test from 'node:test';
import assert from 'node:assert/strict';
import {buscarRecetas, enlacesDelDia, mostrarRecetario, planificarFecha} from './recetas.mjs';

const recipes = new Map([['demo',{title:'Sopa lunar'}],['old',{title:'Sopa antigua',archived:true}]]);
const date = '2030-01-02';

test('buscar por título omite recetas archivadas', () => {
  assert.deepEqual(buscarRecetas(recipes,' LUNAR ').map(([id]) => id), ['demo']);
  assert.equal(buscarRecetas(recipes,'antigua').length,0);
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

test('cerrar sesión oculta catálogo y ficha incluso con un enlace directo', () => {
  for (const route of ['recetas','recetas/demo']) {
    assert.equal(mostrarRecetario(true,route),true);
    assert.equal(mostrarRecetario(false,route),false);
  }
  assert.equal(mostrarRecetario(true,'semana'),false);
});
