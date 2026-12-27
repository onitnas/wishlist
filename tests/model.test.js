import test from 'node:test';
import assert from 'node:assert/strict';
import {parseWishlist, serialize, normalizeItem, safeUrl, inferConfig, filterItems, validateConfig, configKey} from '../src/model.js';
test('validazione e roundtrip del JSON', ()=>{
  const i=normalizeItem({name:'Caffè',price:'12.50',notes:'☕'});
  assert.equal(i.price,12.5);
  assert.deepEqual(parseWishlist(serialize([i])),[i]);
});
test('URL pericolosi e dati malformati rifiutati', ()=>{
  assert.equal(safeUrl('javascript:alert(1)'),'');
  assert.equal(safeUrl('https://example.com'),'https://example.com/');
  assert.throws(()=>parseWishlist({items:[{name:'a',price:-1}]}));
  assert.throws(()=>parseWishlist({items:[{name:'a',id:'1'},{name:'b',id:'1'}]}));
});
test('configurazione GitHub Pages',()=>{
  assert.equal(inferConfig('onitnas.github.io','/wishlist/').repo,'wishlist');
  assert.equal(inferConfig('onitnas.github.io','/').repo,'onitnas.github.io');
  assert.equal(configKey(validateConfig({owner:'onitnas',repo:'wishlist',branch:'main',path:'public/wishlist.json'})),'onitnas/wishlist/main/public/wishlist.json');
  assert.throws(()=>validateConfig({owner:'onitnas',repo:'a',branch:'main',path:'../private.json'}));
});
test('ricerca e ordinamento',()=>{
  const items=[normalizeItem({name:'Zaino',price:40,category:'Viaggi'}),normalizeItem({name:'Orologio',price:150,category:'Orologi',status:'purchased'}),normalizeItem({name:'Cuffie',price:20})];
  assert.deepEqual(filterItems(items,{status:'wanted',sort:'priceAsc'}).map(x=>x.name),['Cuffie','Zaino']);
  assert.equal(filterItems(items,{query:'orologio'})[0].name,'Orologio');
});
