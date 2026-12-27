import { parseWishlist, serialize, validateConfig } from './model.js';
const encode = str => {
  const bytes=new TextEncoder().encode(str);
  let binary='';
  for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
};
const decode = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64),c=>c.charCodeAt(0)));
function endpoint(config) {
  const {owner,repo,path}=validateConfig(config);
  return `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
}
function headers(token) {
  return {'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(token?{'Authorization':'Bearer '+token}:{})};
}
async function error(response) {
  let message='';
  try {message=(await response.json()).message||'';}catch{}
  const hint = ({401:'Token non valido o scaduto.',403:'Permessi insufficienti o limite API raggiunto.',404:'Repository, branch o file non trovato.',409:'Conflitto: il file è stato modificato su GitHub.',422:'GitHub ha rifiutato il commit.'})[response.status] || 'GitHub non ha completato la richiesta.';
  throw new Error(`${hint} (HTTP ${response.status})${message ? ' ' + message : ''}`);
}
export async function readRemote(c,token='') {
  const response=await fetch(endpoint(c)+'?ref='+encodeURIComponent(c.branch),{headers:headers(token),cache:'no-store'});
  if(!response.ok) return error(response);
  const data=await response.json();
  if(data.type!=='file'||!data.sha||data.encoding!=='base64'||typeof data.content!=='string') throw new Error('Il percorso deve indicare un file JSON valido, di dimensioni contenute.');
  return {sha:data.sha,items:parseWishlist(decode(data.content.replace(/\s/g,'')))};
}
export async function publishRemote(c,token,items,sha) {
  if(!token) throw new Error('Inserisci prima un token GitHub.');
  if(!sha) throw new Error('Leggi prima il file GitHub per evitare sovrascritture.');
  const response=await fetch(endpoint(c),{method:'PUT',headers:{...headers(token),'Content-Type':'application/json'},body:JSON.stringify({message:'Aggiorna wishlist dal sito',content:encode(serialize(items)),branch:c.branch,sha})});
  if(!response.ok) return error(response);
  const data=await response.json();
  if(!data.content?.sha) throw new Error('GitHub non ha restituito la versione del file.');
  return {sha:data.content.sha,commit:data.commit?.html_url||''};
}
