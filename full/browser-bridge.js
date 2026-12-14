/* Standalone browser host adapter. No network sync. */
(function(root){
'use strict';
const NAME='storystudio-full-recovery-v1',STORE='records',FORMAT='storystudio.browser-backup/1',listeners=new Set();
const bus=typeof BroadcastChannel==='function'?new BroadcastChannel(NAME):null;
let opened;
const copy=v=>structuredClone(v);
function valid(p,doc){if(typeof p!=='string'||p.length>500||!p.split('/').every(s=>/^[A-Za-z0-9_.~:@+-]+$/.test(s)&&s!=='.'&&s!=='..')||(p.split('/').length%2===0)!==doc||!/^(projects|presets|art|assets)(\/|$)/.test(p))throw Error('Invalid record path');return p;}
function open(){if(!opened)opened=new Promise((res,rej)=>{const r=indexedDB.open(NAME,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{keyPath:'path'});r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>{db.close();opened=null};res(db)};r.onerror=()=>rej(r.error);r.onblocked=()=>rej(Error('Close other tabs'))}).catch(e=>{opened=null;throw e});return opened}
async function tx(mode,work){const db=await open();return new Promise((res,rej)=>{const t=db.transaction(STORE,mode),s=t.objectStore(STORE);let val,err;t.oncomplete=()=>res(val);t.onabort=()=>rej(err||t.error||Error('Transaction aborted'));t.onerror=()=>{err=err||t.error};const fail=e=>{err=e;try{t.abort()}catch(_){rej(e)}};try{work(s,v=>{val=v},fail)}catch(e){fail(e)}})}
const get=p=>tx('readonly',(s,done)=>{const r=s.get(p);r.onsuccess=()=>done(r.result)});
const all=()=>tx('readonly',(s,done)=>{const r=s.getAll();r.onsuccess=()=>done(r.result)});
const view=(p,r)=>({id:p.split('/').pop(),exists:!!r,data:()=>r?copy(r.data):undefined});
async function collectionView(p){const prefix=p+'/';return{docs:(await all()).filter(r=>r.path.startsWith(prefix)&&!r.path.slice(prefix.length).includes('/')).map(r=>view(r.path,r))}}
function notify(){for(const l of [...listeners])l()}
function changed(){notify();if(bus)bus.postMessage('changed')}
if(bus)bus.onmessage=notify;
function watch(read,next,error){let active=true,rev=0;const refresh=()=>{const n=++rev;Promise.resolve().then(read).then(v=>{if(active&&n===rev)next(v)}).catch(e=>{if(active&&n===rev&&typeof error==='function')error(e)})};listeners.add(refresh);refresh();return()=>{active=false;listeners.delete(refresh)}}
function doc(p){valid(p,true);return{get:async()=>view(p,await get(p)),onSnapshot:(next,error)=>watch(async()=>view(p,await get(p)),next,error),set:async data=>{await tx('readwrite',(s,done)=>{s.put({path:p,data:copy(data)});done(true)});changed()},update:async data=>{await tx('readwrite',(s,done,fail)=>{const r=s.get(p);r.onsuccess=()=>{try{if(!r.result)throw Error('Record not found: '+p);s.put({path:p,data:{...r.result.data,...copy(data)}});done(true)}catch(e){fail(e)}}});changed()},delete:async()=>{await tx('readwrite',(s,done)=>{s.delete(p);done(true)});changed()}}}
const db={doc,collection:p=>{valid(p,false);return{get:()=>collectionView(p),onSnapshot:(next,error)=>watch(()=>collectionView(p),next,error)}}};
const downloads={save:async({filename,data})=>{const blob=data instanceof Blob?data:new Blob([data],{type:'application/octet-stream'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=String(filename||'story.json').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_');document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}};
const assets={upload:async file=>{if(!(file instanceof Blob)||!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>10485760)throw Error('PNG, JPEG, WEBP only; max 10 MB');const url=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(r.error);r.readAsDataURL(file)});const id=crypto.randomUUID(),data={id,url,sizeBytes:file.size,contentType:file.type};await doc('assets/'+id).set(data);return data},delete:async id=>doc('assets/'+id).delete()};
async function exportBackup(){return{format:FORMAT,createdAt:new Date().toISOString(),records:await all()}}
async function importBackup(data){if(!data||data.format!==FORMAT||!Array.isArray(data.records)||data.records.length>50000)throw Error('Invalid backup');const seen=new Set();for(const r of data.records){if(!r||!r.data||typeof r.data!=='object'||Array.isArray(r.data))throw Error('Invalid record');valid(r.path,true);if(seen.has(r.path))throw Error('Duplicate backup record');seen.add(r.path)}await tx('readwrite',(s,done,fail)=>{const r=s.getAllKeys();r.onsuccess=()=>{try{const current=new Set(r.result);if(data.records.some(x=>current.has(x.path)))throw Error('Existing record conflict; nothing overwritten');for(const x of data.records)s.add({path:x.path,data:copy(x.data)});done(true)}catch(e){fail(e)}}});changed();return data.records.length}
const services={db,downloads,assets,user:{can:async p=>p==='data.write'}};
if(!root.claude)root.claude={use:async service=>{if(!Object.hasOwn(services,service))throw Error('Unsupported service');if(service==='db')await open();return services[service]}};
root.StoryStudioBrowserBackup=Object.freeze({exportBackup,importBackup,save:downloads.save});
})(window);
