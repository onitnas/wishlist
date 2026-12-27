export const CATEGORIES = ['Tecnologia', 'Orologi', 'Casa', 'Sport', 'Viaggi', 'Moda', 'Altro'];
export const PRIORITIES = ['high', 'normal', 'low'];
export const PRIORITY_LABELS = {high:'Alta', normal:'Media', low:'Bassa'};
export const DEFAULT_CONFIG = {owner:'', repo:'', branch:'main', path:'public/wishlist.json'};
export const money = n => new Intl.NumberFormat('it-IT', {style:'currency',currency:'EUR'}).format(n);
export const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const trim = (v, max=200) => String(v ?? '').trim().slice(0,max);
export function safeUrl(value) {
  const s = trim(value, 2048);
  if (!s) return '';
  try { const u = new URL(s); return ['http:', 'https:'].includes(u.protocol) ? u.href : ''; }
  catch { return ''; }
}
export function normalizeItem(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Articolo non valido.');
  const name = trim(raw.name,120);
  if (!name) throw new Error('Ogni articolo deve avere un nome.');
  const number = raw.price === null || raw.price === '' || raw.price === undefined ? null : Number(raw.price);
  if (number !== null && (!Number.isFinite(number) || number < 0 || number > 100000000)) throw new Error('Prezzo non valido.');
  return {
    id: trim(raw.id,100) || uid(),
    name,
    category: trim(raw.category,45) || 'Altro',
    price:number === null ? null : Math.round(number*100)/100,
    priority:PRIORITIES.includes(raw.priority) ? raw.priority : 'normal',
    status:raw.status === 'purchased' ? 'purchased' : 'wanted',
    url:safeUrl(raw.url),
    image:safeUrl(raw.image),
    notes:trim(raw.notes,1200),
    createdAt:typeof raw.createdAt==='string' && !isNaN(Date.parse(raw.createdAt)) ? new Date(raw.createdAt).toISOString() : new Date().toISOString(),
    updatedAt:typeof raw.updatedAt==='string' && !isNaN(Date.parse(raw.updatedAt)) ? new Date(raw.updatedAt).toISOString() : new Date().toISOString()
  };
}
export function parseWishlist(raw) {
  const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
  const items = Array.isArray(data) ? data : data?.items;
  if (!Array.isArray(items)) throw new Error('Il JSON deve contenere un array "items".');
  if (items.length > 2000) throw new Error('La wishlist supera il limite di 2000 articoli.');
  const normalized = items.map(normalizeItem);
  if (new Set(normalized.map(i=>i.id)).size !== normalized.length) throw new Error('Il JSON contiene ID duplicati.');
  return normalized;
}
export function serialize(items) {
  return JSON.stringify({schemaVersion:1,items},null,2)+'\n';
}
export function inferConfig(hostname,pathname) {
  if (!hostname.endsWith('.github.io')) return {...DEFAULT_CONFIG};
  const owner=hostname.slice(0,-'.github.io'.length);
  const repo=pathname.split('/').filter(Boolean)[0] || hostname;
  return {...DEFAULT_CONFIG, owner, repo};
}
export function validateConfig(c) {
  const owner=trim(c.owner,100), repo=trim(c.repo,100), branch=trim(c.branch,200), path=trim(c.path,300);
  if(!/^[a-zA-Z0-9][a-zA-Z0-9-]*$/.test(owner) || !/^[a-zA-Z0-9_.-]+$/.test(repo) || !branch || !path || path.startsWith('/') || path.split('/').some(s=>!s||s==='..'||s==='.') || !path.endsWith('.json')) throw new Error('Controlla proprietario, repository, branch e percorso del file JSON.');
  return {owner,repo,branch,path};
}
export const configKey = c => [c.owner.toLowerCase(), c.repo.toLowerCase(), c.branch, c.path].join('/');
export const sameItems = (a,b) => JSON.stringify(a)===JSON.stringify(b);
export function filterItems(items,{status='all',category='all',query='',sort='newest'}={}) {
  const q=query.toLocaleLowerCase('it').trim();
  const out=items.filter(i=>(status==='all'||i.status===status)&&(category==='all'||i.category===category)&&(!q||[i.name,i.category,i.notes].some(s=>s.toLocaleLowerCase('it').includes(q))));
  const p={high:0,normal:1,low:2};
  out.sort((a,b)=>{
    if(sort==='priority') return p[a.priority]-p[b.priority] || b.createdAt.localeCompare(a.createdAt);
    if(sort==='priceAsc') return (a.price??Infinity)-(b.price??Infinity);
    if(sort==='priceDesc') return (b.price??-Infinity)-(a.price??-Infinity);
    if(sort==='name') return a.name.localeCompare(b.name,'it');
    return b.createdAt.localeCompare(a.createdAt);
  });
  return out;
}
