import './style.css';
import {CATEGORIES, PRIORITY_LABELS, DEFAULT_CONFIG, normalizeItem, parseWishlist, serialize, safeUrl, money, inferConfig, validateConfig, configKey, sameItems, filterItems, uid} from './model.js';
import {readRemote, publishRemote} from './github.js';
import {icon, categoryIcon} from './icons.js';

const STORE='wishlist-v1:'+location.pathname.replace(/index\.html$/,'');
const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=s=>document.querySelector(s);
let snapshot=null;
try {snapshot=JSON.parse(localStorage.getItem(STORE)||'null');} catch{}
let items=[];
try {items=parseWishlist(snapshot?.items||[]);}catch{snapshot=null;}
let config={...inferConfig(location.hostname,location.pathname),...snapshot?.config};
let dirty=Boolean(snapshot?.dirty), baseSha=snapshot?.baseSha||'', remoteKey=snapshot?.remoteKey||'';
let token='', busy=false, storageError=false;
let filter={status:'all', category:'all',query:'',sort:'newest'};
let view=snapshot?.view==='list'?'list':'grid';
let toastTimer;
const displayCategory=c=>esc(c);
function persist() {
  try {
    localStorage.setItem(STORE,JSON.stringify({items,dirty,baseSha,remoteKey,config,view}));
    storageError=false;
  }catch{storageError=true;}
}
function toast(message,error=false){
  const el=$('#toast'); el.textContent=message; el.classList.toggle('error',error); el.classList.add('visible');
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('visible'),5000);
}
function mutate(next,message){
  items=next; dirty=true; persist(); render(); toast(storageError?'Modifica in memoria: impossibile salvare nel browser. Esporta il JSON.':message,storageError);
}
function categories(){return [...new Set([...CATEGORIES,...items.map(i=>i.category)])];}
function connected(){return Boolean(token&&remoteKey===configKey(config)&&baseSha);}
function syncLabel(){
  if(busy)return 'In corso…';
  if(storageError)return 'Memoria non disponibile';
  if(dirty)return 'Modifiche da pubblicare';
  if(baseSha)return 'Sincronizzata';
  return 'Salvataggio locale';
}
const app=$('#app');
app.innerHTML=`
  <header class="topbar">
    <a class="brand" href="./" aria-label="Wishlist, home"><span class="brand-mark">${icon('bookmark')}</span><span>wishlist<span class="brand-dot">.</span></span></a>
    <div class="topbar-actions">
      <span class="sync-state" id="sync-state" role="status"><span class="status-dot"></span><span id="sync-label"></span></span>
      <button class="btn subtle desktop-label" id="backup-button" title="Importa o esporta JSON">${icon('download')}<span>JSON</span></button>
      <button class="btn subtle mobile-publish" id="publish-top" title="Pubblica modifiche" aria-label="Pubblica modifiche">${icon('upload')}</button>
      <button class="btn subtle" id="github-button" title="Impostazioni GitHub">${icon('github')}<span class="desktop-label">GitHub</span></button>
      <button class="btn primary" id="add-top">${icon('plus')}<span>Nuovo articolo</span></button>
    </div>
  </header>
  <div class="layout">
    <aside class="sidebar" aria-label="Navigazione della wishlist">
      <div class="profile"><div class="avatar">S</div><div><strong>Santino</strong><small>La mia raccolta</small></div></div>
      <div class="nav-group">
        <p class="nav-title">Raccolta</p>
        <div id="status-nav"></div>
      </div>
      <div class="nav-group categories">
        <p class="nav-title">Categorie</p>
        <div id="category-nav"></div>
      </div>
      <div class="sidebar-footer">
        <div class="side-sync"><span class="small-icon">${icon('github')}</span><div><strong>GitHub Pages</strong><small id="repo-caption">Non collegato</small></div></div>
        <button id="publish-side" class="btn outlined block">${icon('upload')} Pubblica modifiche</button>
        <button id="backup-side" class="text-btn">${icon('download')} Importa / esporta JSON</button>
      </div>
    </aside>
    <main>
      <section class="hero">
        <div class="hero-content">
          <div class="hero-kicker"><span class="hero-dot"></span> La tua raccolta personale</div>
          <h1>La mia<br/>wishlist<span>.</span></h1>
          <div class="hero-actions"><button class="btn hero-btn" id="add-hero">${icon('plus')} Aggiungi un articolo</button><button class="btn hero-secondary" id="hero-show-all">Vedi tutto ${icon('arrow')}</button></div>
        </div>
        <div class="hero-value"><span>Valore da acquistare</span><strong id="hero-value">€ 0,00</strong><div class="hero-track"><div id="hero-progress"></div></div><small id="hero-progress-text">Nessun articolo ancora</small></div>
      </section>
      <section class="stats" aria-label="Riepilogo">
        <div class="stat"><span class="stat-icon olive">${icon('bookmark')}</span><div><span>Totale articoli</span><strong id="stat-total">0</strong></div></div>
        <div class="stat"><span class="stat-icon sand">${icon('bag')}</span><div><span>Da acquistare</span><strong id="stat-wanted">0</strong></div></div>
        <div class="stat"><span class="stat-icon mint">${icon('check')}</span><div><span>Acquistati</span><strong id="stat-purchased">0</strong></div></div>
      </section>
      <section class="collection" aria-labelledby="collection-title">
        <div class="section-head"><div><h2 id="collection-title">Tutti gli articoli</h2><p id="result-count">0 articoli</p></div><div class="view-switch" aria-label="Visualizzazione"><button id="grid-view" title="Vista a schede" aria-label="Vista a schede">${icon('grid')}</button><button id="list-view" title="Vista elenco" aria-label="Vista elenco">${icon('list')}</button></div></div>
        <div class="mobile-status" id="mobile-status"></div>
        <div class="toolbar">
          <label class="search-input">${icon('search')}<input id="search" type="search" placeholder="Cerca nella wishlist…" aria-label="Cerca nella wishlist" /></label>
          <label class="select-wrap">${icon('filter')}<select id="category-filter" aria-label="Filtra categoria"></select>${icon('chevron','select-chevron')}</label>
          <label class="select-wrap sort-select"><select id="sort" aria-label="Ordina articoli"><option value="newest">Più recenti</option><option value="priority">Priorità</option><option value="priceAsc">Prezzo crescente</option><option value="priceDesc">Prezzo decrescente</option><option value="name">Nome A–Z</option></select>${icon('chevron','select-chevron')}</label>
        </div>
        <div id="items" class="items-grid" aria-live="polite"></div>
      </section>
      <footer class="main-footer"><span>wishlist<span class="brand-dot">.</span></span><button class="text-btn mobile-only" id="backup-mobile">${icon('download')} JSON</button><button class="text-btn mobile-only" id="publish-mobile">${icon('upload')} Pubblica</button><span id="local-status">Salvata nel tuo browser</span></footer>
    </main>
  </div>
  <dialog id="item-dialog" class="modal">
    <form id="item-form">
      <div class="modal-head"><div><h2 id="item-dialog-title">Nuovo articolo</h2><p>Aggiungi i dettagli che ti interessano.</p></div><button type="button" class="icon-btn" data-close="item-dialog" aria-label="Chiudi">${icon('x')}</button></div>
      <input type="hidden" name="id">
      <div class="form-grid">
        <label class="field full">Nome articolo <span class="required">*</span><input name="name" required maxlength="120" placeholder="Es. Orologio automatico" /></label>
        <label class="field">Categoria<input name="category" list="category-suggestions" maxlength="45" placeholder="Es. Tecnologia" /><datalist id="category-suggestions"></datalist></label>
        <label class="field">Prezzo (€)<input name="price" type="number" min="0" max="100000000" step="0.01" placeholder="0,00" /></label>
        <label class="field">Priorità<select name="priority"><option value="high">Alta</option><option value="normal">Media</option><option value="low">Bassa</option></select></label>
        <label class="field">Stato<select name="status"><option value="wanted">Da acquistare</option><option value="purchased">Acquistato</option></select></label>
        <label class="field full">Link del prodotto<input name="url" type="url" placeholder="https://…" /></label>
        <label class="field full">URL immagine <span class="optional">(facoltativo)</span><input name="image" type="url" placeholder="https://…" /></label>
        <label class="field full">Note<textarea name="notes" rows="3" maxlength="1200" placeholder="Modello, colore, dettagli, offerte da tenere d'occhio…"></textarea></label>
      </div>
      <p class="form-error" id="item-error" role="alert"></p>
      <div class="modal-actions"><button type="button" class="btn outlined" data-close="item-dialog">Annulla</button><button type="submit" class="btn primary" id="item-save">${icon('check')} Salva articolo</button></div>
    </form>
  </dialog>
  <dialog id="github-dialog" class="modal">
    <form id="github-form">
      <div class="modal-head"><div><h2>Sincronizzazione GitHub</h2><p>Modifica il JSON direttamente dal sito.</p></div><button type="button" class="icon-btn" data-close="github-dialog" aria-label="Chiudi">${icon('x')}</button></div>
      <div class="form-grid">
        <label class="field">Proprietario<input name="owner" required placeholder="onitnas" autocomplete="off"/></label>
        <label class="field">Repository<input name="repo" required placeholder="wishlist" autocomplete="off"/></label>
        <label class="field">Branch<input name="branch" required placeholder="main" /></label>
        <label class="field">File JSON<input name="path" required placeholder="public/wishlist.json" /></label>
        <label class="field full">Token GitHub<input name="token" type="password" placeholder="github_pat_…" autocomplete="off" spellcheck="false" /><small>Usa un token fine-grained limitato a questo repository, con permesso Contents: Read and write. Resta in memoria solo per questa sessione.</small></label>
      </div>
      <div class="notice">${icon('github')}<span>Il sito è statico: pubblicando le modifiche viene creato un commit sul repository. Il token non viene salvato nel browser o nel codice. <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">Crea un token</a>.</span></div>
      <p class="form-error" id="github-error" role="alert"></p>
      <div class="modal-actions sync-actions"><button type="button" id="disconnect" class="btn outlined">Disconnetti</button><button type="button" id="pull-button" class="btn outlined">${icon('refresh')} Carica JSON</button><button type="submit" class="btn primary">Connetti</button></div>
    </form>
  </dialog>
  <dialog id="backup-dialog" class="modal small-modal">
    <div class="modal-head"><div><h2>Backup JSON</h2><p>Porta con te tutta la wishlist.</p></div><button class="icon-btn" data-close="backup-dialog" aria-label="Chiudi">${icon('x')}</button></div>
    <button class="backup-option" id="export-button"><span class="stat-icon olive">${icon('download')}</span><span><strong>Esporta JSON</strong><small>Scarica una copia completa delle tue modifiche.</small></span>${icon('arrow')}</button>
    <button class="backup-option" id="import-button"><span class="stat-icon mint">${icon('upload')}</span><span><strong>Importa JSON</strong><small>Sostituisci la lista con un backup valido.</small></span>${icon('arrow')}</button>
    <input type="file" id="import-file" hidden accept=".json,application/json">
    <p class="form-error" id="backup-error" role="alert"></p>
  </dialog>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>
`;

function render(){
  const wanted=items.filter(i=>i.status==='wanted'), purchased=items.filter(i=>i.status==='purchased');
  $('#stat-total').textContent=items.length;
  $('#stat-wanted').textContent=wanted.length;
  $('#stat-purchased').textContent=purchased.length;
  const known=wanted.filter(i=>i.price!==null);
  $('#hero-value').textContent=money(known.reduce((sum,i)=>sum+i.price,0));
  const missing=wanted.length-known.length;
  const pct=items.length?Math.round(purchased.length/items.length*100):0;
  $('#hero-progress').style.width=pct+'%';
  $('#hero-progress-text').textContent=items.length?`${purchased.length} di ${items.length} acquistati · ${pct}%${missing?` · ${missing} senza prezzo`:''}`:'Nessun articolo ancora';
  $('#sync-label').textContent=syncLabel();
  $('#local-status').textContent=storageError?'Modifiche in memoria: esporta il JSON':'Salvata nel tuo browser';
  $('#sync-state').classList.toggle('pending',dirty||storageError);
  $('#sync-state').classList.toggle('synced',Boolean(baseSha&&!dirty));
  $('#repo-caption').textContent=config.owner&&config.repo?`${config.owner}/${config.repo}`:'Non collegato';
  $('#publish-side').disabled=busy; $('#publish-mobile').disabled=busy; $('#publish-top').disabled=busy;
  $('#publish-side').innerHTML=icon('upload')+(busy?' In corso…':' Pubblica modifiche');
  const statusOptions=[['all','Tutti gli articoli','grid',items.length],['wanted','Da acquistare','bag',wanted.length],['purchased','Acquistati','check',purchased.length]];
  $('#status-nav').innerHTML=statusOptions.map(([v,label,ic,n])=>`<button class="nav-item ${filter.status===v?'active':''}" data-status="${v}">${icon(ic)}<span>${label}</span><small>${n}</small></button>`).join('');
  $('#mobile-status').innerHTML=statusOptions.map(([v,label,,n])=>`<button class="status-chip ${filter.status===v?'active':''}" data-status="${v}">${v==='all'?'Tutti':label} <small>${n}</small></button>`).join('');
  const cats=categories();
  if(filter.category!=='all'&&!cats.includes(filter.category))filter.category='all';
  $('#category-nav').innerHTML=cats.map(c=>`<button class="nav-item category-item ${filter.category===c?'active':''}" data-category="${esc(c)}">${icon(categoryIcon(c))}<span>${displayCategory(c)}</span><small>${items.filter(i=>i.category===c).length}</small></button>`).join('');
  $('#category-filter').innerHTML='<option value="all">Tutte le categorie</option>'+cats.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('');
  $('#category-filter').value=filter.category;
  $('#category-suggestions').innerHTML=cats.map(c=>`<option value="${esc(c)}"></option>`).join('');
  $('#grid-view').classList.toggle('selected',view==='grid');$('#grid-view').setAttribute('aria-pressed',String(view==='grid'));
  $('#list-view').classList.toggle('selected',view==='list');$('#list-view').setAttribute('aria-pressed',String(view==='list'));
  renderItems();
}
function renderItems(){
  const selected=filterItems(items,filter);
  const title=filter.category!=='all'?filter.category:({all:'Tutti gli articoli',wanted:'Da acquistare',purchased:'Acquistati'})[filter.status];
  $('#collection-title').textContent=title;
  $('#result-count').textContent=selected.length+(selected.length===1?' articolo':' articoli');
  const area=$('#items'); area.className=view==='list'?'items-grid list-view':'items-grid';
  if(!selected.length){
    const trulyEmpty=!items.length;
    area.innerHTML=`<div class="empty"><div class="empty-mark">${icon(trulyEmpty?'bookmark':'search')}</div><h3>${trulyEmpty?'La tua wishlist inizia qui.':'Nessun articolo trovato'}</h3><p>${trulyEmpty?'Aggiungi il primo prodotto che desideri: prezzo, link, priorità e tutto quello che ti serve.':'Prova a cambiare i filtri o la ricerca.'}</p><div class="empty-actions"><button class="btn primary" id="empty-action">${icon(trulyEmpty?'plus':'refresh')}${trulyEmpty?'Aggiungi il primo articolo':'Azzera filtri'}</button>${trulyEmpty?'<button class="text-btn" id="demo-button">Prova con articoli di esempio</button>':''}</div></div>`;
    $('#empty-action').onclick=trulyEmpty?()=>openItem():resetFilters;
    if(trulyEmpty)$('#demo-button').onclick=loadExamples;
    return;
  }
  area.innerHTML=selected.map(card).join('');
  area.querySelectorAll('img').forEach(img=>img.addEventListener('error',()=>{img.hidden=true;img.closest('.item-visual').classList.remove('has-image');},{once:true}));
}
function card(i){
  const bought=i.status==='purchased';
  const categoryClass=({Tecnologia:'tech',Orologi:'watch',Casa:'house',Sport:'sports',Viaggi:'travel',Moda:'fashion'})[i.category]||'other';
  const img=safeUrl(i.image);
  const link=safeUrl(i.url);
  return `<article class="item-card ${bought?'purchased':''}" data-id="${esc(i.id)}">
    <div class="item-visual ${categoryClass} ${img?'has-image':''}">
      <div class="category-symbol">${icon(categoryIcon(i.category))}</div>
      ${img?`<img src="${esc(img)}" alt="${esc(i.name)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:''}
      <span class="priority ${i.priority}"><span></span>${PRIORITY_LABELS[i.priority]}</span>
      ${bought?`<span class="bought-tag">${icon('check')} Acquistato</span>`:''}
    </div>
    <div class="item-body"><div class="item-category">${esc(i.category)}</div><h3>${esc(i.name)}</h3><p class="item-notes">${i.notes?esc(i.notes):''}</p><div class="price-row"><strong>${i.price===null?'—':money(i.price)}</strong>${link?`<a href="${esc(link)}" target="_blank" rel="noopener noreferrer" class="product-link" title="Apri prodotto">${icon('external')} <span>Prodotto</span></a>`:''}</div></div>
    <div class="card-actions"><button class="item-toggle ${bought?'done':''}" data-action="toggle" aria-label="${bought?'Da acquistare':'Segna acquistato'}">${icon(bought?'check':'circle')}<span>${bought?'Acquistato':'Da acquistare'}</span></button><button class="icon-btn" data-action="edit" title="Modifica" aria-label="Modifica ${esc(i.name)}">${icon('edit')}</button><button class="icon-btn delete" data-action="delete" title="Elimina" aria-label="Elimina ${esc(i.name)}">${icon('trash')}</button></div>
  </article>`;
}
function resetFilters(){filter={status:'all',category:'all',query:'',sort:'newest'};$('#search').value='';$('#sort').value='newest';render();}
function openItem(item){
  const form=$('#item-form');form.reset();$('#item-error').textContent='';
  $('#item-dialog-title').textContent=item?'Modifica articolo':'Nuovo articolo';
  const values=item||{id:'',name:'',category:'',price:'',priority:'normal',status:'wanted',url:'',image:'',notes:''};
  Object.keys(values).forEach(k=>{if(form.elements.namedItem(k))form.elements.namedItem(k).value=values[k]??'';});
  $('#item-dialog').showModal();form.elements.name.focus();
}
$('#item-form').addEventListener('submit',e=>{
  e.preventDefault(); const f=e.currentTarget, data=Object.fromEntries(new FormData(f));
  try{
    if((data.url&&!safeUrl(data.url))||(data.image&&!safeUrl(data.image)))throw new Error('Usa un URL http:// o https:// valido.');
    const old=items.find(i=>i.id===data.id);
    const i=normalizeItem({...data,id:old?.id||uid(),createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()});
    const next=old?items.map(x=>x.id===old.id?i:x):[i,...items];
    if(!old)resetFilters();
    $('#item-dialog').close();mutate(next,old?'Articolo aggiornato.':'Articolo aggiunto alla wishlist.');
  }catch(err){$('#item-error').textContent=err.message;}
});
$('#items').addEventListener('click',e=>{
  const action=e.target.closest('[data-action]'); if(!action)return;
  const item=items.find(i=>i.id===action.closest('[data-id]')?.dataset.id); if(!item)return;
  switch(action.dataset.action){
    case 'edit':openItem(item);break;
    case 'toggle':{
      const status=item.status==='wanted'?'purchased':'wanted';
      mutate(items.map(i=>i.id===item.id?{...i,status,updatedAt:new Date().toISOString()}:i),status==='purchased'?'Articolo segnato come acquistato.':'Articolo riportato nella lista.');break;
    }
    case 'delete':if(confirm(`Eliminare “${item.name}” dalla wishlist?`))mutate(items.filter(i=>i.id!==item.id),'Articolo eliminato.');break;
  }
});
function loadExamples(){
  if(!confirm('Aggiungere cinque articoli dimostrativi? Potrai modificarli o eliminarli.'))return;
  const examples=[
    {name:'Robot aspirapolvere e lavapavimenti',category:'Casa',price:399,priority:'high',notes:'Esempio · confrontare le offerte'},
    {name:'Orologio automatico',category:'Orologi',price:450,priority:'normal',notes:'Esempio · quadrante chiaro'},
    {name:'Cuffie wireless',category:'Tecnologia',price:199,priority:'normal',notes:'Esempio · cancellazione del rumore'},
    {name:'Racchetta da tennis',category:'Sport',price:180,priority:'low',notes:'Esempio · provare prima di acquistare'},
    {name:'Zaino da viaggio',category:'Viaggi',price:75,priority:'normal',status:'purchased',notes:'Esempio'}
  ].map(normalizeItem);
  mutate([...examples,...items],'Articoli di esempio aggiunti.');
}
function openBackup(){$('#backup-error').textContent='';$('#backup-dialog').showModal();}
$('#export-button').onclick=()=>{
  const url=URL.createObjectURL(new Blob([serialize(items)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='wishlist.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  toast('Backup JSON esportato.');$('#backup-dialog').close();
};
$('#import-button').onclick=()=>$('#import-file').click();
$('#import-file').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    if(file.size>5*1024*1024)throw new Error('Il file supera 5 MB.');
    const imported=parseWishlist(await file.text());
    if(!confirm(`Sostituire la wishlist corrente con ${imported.length} articoli importati?`))return;
    resetFilters();mutate(imported,'Wishlist importata.');$('#backup-dialog').close();
  }catch(err){$('#backup-error').textContent=err.message;}finally{e.target.value='';}
};
function openGithub(){
  const f=$('#github-form');Object.entries(config).forEach(([k,v])=>{if(f.elements.namedItem(k))f.elements.namedItem(k).value=v;});
  f.elements.token.value=token;$('#github-error').textContent='';$('#github-dialog').showModal();
}
function readSettings(){
  const f=new FormData($('#github-form'));return {cfg:validateConfig(Object.fromEntries(f)),secret:String(f.get('token')||'').trim()};
}
function setBusy(val){
  busy=val;
  $('#github-form').querySelectorAll('button:not([data-close])').forEach(b=>b.disabled=val);
  render();
}
async function connect(e){
  e.preventDefault();if(busy)return;
  $('#github-error').textContent='';
  try{
    const {cfg,secret}=readSettings();
    if(!secret)throw new Error('Inserisci un token per poter pubblicare le modifiche.');
    setBusy(true);
    const remote=await readRemote(cfg,secret);
    const key=configKey(cfg);
    if(dirty&&!sameItems(items,remote.items)){
      if(remoteKey===key&&baseSha&&baseSha!==remote.sha){
        token=secret;config=cfg;persist();throw new Error('Il JSON remoto è cambiato. Esporta un backup locale, poi usa Carica JSON per partire dalla versione aggiornata.');
      }
      if(!baseSha||remoteKey!==key){
        if(!confirm(`GitHub contiene ${remote.items.length} articoli diversi dalla lista locale. Mantenere la lista locale come versione da pubblicare? Il JSON remoto sarà sostituito solo premendo Pubblica modifiche.`))return;
      }
    }else{
      items=remote.items;dirty=false;
    }
    config=cfg;token=secret;remoteKey=key;baseSha=remote.sha;persist();
    $('#github-dialog').close();toast('GitHub collegato per questa sessione.');
  }catch(err){$('#github-error').textContent=err.message;}finally{setBusy(false);}
}
$('#github-form').addEventListener('submit',connect);
$('#pull-button').onclick=async()=>{
  if(busy)return;$('#github-error').textContent='';
  try{
    const {cfg,secret}=readSettings();
    if(dirty&&!confirm('Caricare il JSON da GitHub e sostituire le modifiche locali non pubblicate?'))return;
    const before=items;setBusy(true);const remote=await readRemote(cfg,secret);
    if(!sameItems(before,items))throw new Error('Hai modificato la lista durante il caricamento. Riprova dopo aver esportato un backup.');
    config=cfg;token=secret;items=remote.items;baseSha=remote.sha;remoteKey=configKey(cfg);dirty=false;persist();resetFilters();
    $('#github-dialog').close();toast('Wishlist caricata da GitHub.');
  }catch(err){$('#github-error').textContent=err.message;}finally{setBusy(false);}
};
$('#disconnect').onclick=()=>{token='';$('#github-form').elements.token.value='';$('#github-dialog').close();render();toast('Token rimosso dalla memoria.');};
async function publish(){
  if(busy)return;
  if(!connected()){openGithub();return;}
  if(!dirty){toast('Il JSON è già sincronizzato.');return;}
  const publishedItems=items;
  try{
    setBusy(true);
    const result=await publishRemote(config,token,publishedItems,baseSha);
    baseSha=result.sha;dirty=!sameItems(items,publishedItems);persist();
    toast(dirty?'Pubblicazione completata. Hai altre modifiche locali.':'Modifiche pubblicate su GitHub.');
  }catch(err){toast(err.message,true);}finally{setBusy(false);}
}

for(const sel of ['#add-top','#add-hero'])$(sel).onclick=()=>openItem();
for(const sel of ['#backup-button','#backup-side','#backup-mobile'])$(sel).onclick=openBackup;
$('#github-button').onclick=openGithub;
for(const sel of ['#publish-side','#publish-mobile','#publish-top'])$(sel).onclick=publish;
$('#hero-show-all').onclick=()=>{resetFilters();$('.collection').scrollIntoView({behavior:'smooth'});};
for(const el of document.querySelectorAll('[data-close]'))el.onclick=()=>$('#'+el.dataset.close).close();
document.addEventListener('click',e=>{
  const status=e.target.closest('[data-status]');
  if(status){filter.status=status.dataset.status;filter.category='all';render();}
  const cat=e.target.closest('[data-category]');
  if(cat){filter.category=filter.category===cat.dataset.category?'all':cat.dataset.category;filter.status='all';render();}
});
$('#search').oninput=e=>{filter.query=e.target.value;renderItems();};
$('#sort').onchange=e=>{filter.sort=e.target.value;renderItems();};
$('#category-filter').onchange=e=>{filter.category=e.target.value;renderItems();};
$('#grid-view').onclick=()=>{view='grid';persist();render();};
$('#list-view').onclick=()=>{view='list';persist();render();};
for(const d of document.querySelectorAll('dialog'))d.addEventListener('click',e=>{if(e.target===d)d.close();});
$('#github-dialog').addEventListener('close',()=>{$('#github-form').elements.token.value='';});
async function initialize(){
  render();
  try{
    if(!snapshot?.config){
      const res=await fetch(import.meta.env.BASE_URL+'config.json',{cache:'no-store'});
      if(res.ok){
        const c=await res.json();
        if(c.owner&&c.repo)config=validateConfig({...DEFAULT_CONFIG,...c});
      }
    }
  }catch{}
  if(!snapshot&&!dirty){
    try{
      const res=await fetch(import.meta.env.BASE_URL+'wishlist.json',{cache:'no-store'});
      if(res.ok){const initial=parseWishlist(await res.json());if(!dirty)items=initial;}
    }catch{toast('Impossibile leggere il JSON iniziale. Il salvataggio locale resta disponibile.',true);}
  }
  if(config.owner&&config.repo&&!dirty){
    try{
      const remote=await readRemote(config);
      if(!dirty){items=remote.items;baseSha=remote.sha;remoteKey=configKey(config);}
    }catch{/* Il JSON distribuito o la copia locale rimangono disponibili. */}
  }
  persist();render();
}
initialize();
