import test from 'node:test';
import assert from 'node:assert/strict';
import {readRemote,publishRemote} from '../src/github.js';
import {normalizeItem,serialize} from '../src/model.js';
const config={owner:'onitnas',repo:'wishlist',branch:'main',path:'public/wishlist.json'};
test('lettura e pubblicazione GitHub, encoding UTF-8 e SHA',async(t)=>{
  const items=[normalizeItem({name:'Caffè ☕',price:12.50})];
  const mocked=t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.match(url,/^https:\/\/api\.github\.com\/repos\/onitnas\/wishlist\/contents\/public\/wishlist\.json/);
    assert.equal(options.headers.Authorization,'Bearer test-token');
    if(options.method==='PUT'){
      const payload=JSON.parse(options.body);
      assert.equal(payload.branch,'main');
      assert.equal(payload.sha,'old-sha');
      assert.equal(Buffer.from(payload.content,'base64').toString('utf8'),serialize(items));
      return new Response(JSON.stringify({content:{sha:'new-sha'},commit:{html_url:'https://github.com/onitnas/wishlist/commit/abc'}}),{status:200});
    }
    return new Response(JSON.stringify({type:'file',sha:'old-sha',encoding:'base64',content:Buffer.from(serialize(items)).toString('base64')}),{status:200});
  });
  const result=await readRemote(config,'test-token');
  assert.deepEqual(result,{sha:'old-sha',items});
  assert.equal((await publishRemote(config,'test-token',items,result.sha)).sha,'new-sha');
  assert.equal(mocked.mock.callCount(),2);
});
test('pubblicazione senza SHA o token non possibile, conflitti segnalati',async(t)=>{
  const mocked=t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({message:'Conflict'}),{status:409}));
  await assert.rejects(publishRemote(config,'token',[],''),/Leggi prima/);
  await assert.rejects(publishRemote(config,'',[],'old'),/token GitHub/);
  await assert.rejects(publishRemote(config,'token',[],'old'),/Conflitto/);
  assert.equal(mocked.mock.callCount(),1);
});
