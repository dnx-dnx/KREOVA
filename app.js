const DB_NAME="kreova-local",DB_VERSION=3,FORMAT="KREOVA_PROJECT";
let db,activeProjectId=null;
const $=id=>document.getElementById(id);
const labels={general:"General",voice:"Voice",edit:"Edit",studio:"Studio",convert:"Convert"};
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB_NAME,DB_VERSION);r.onupgradeneeded=()=>{const d=r.result;let projects;if(!d.objectStoreNames.contains("projects"))projects=d.createObjectStore("projects",{keyPath:"id"});let assets;if(!d.objectStoreNames.contains("assets"))assets=d.createObjectStore("assets",{keyPath:"id"});else assets=r.transaction.objectStore("assets");if(!assets.indexNames.contains("projectId"))assets.createIndex("projectId","projectId",{unique:false});};r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();resolve(r.result);};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error("Cierra otras pestañas de KREOVA y vuelve a cargar."));});}
function req(r){return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function txDone(t){return new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}
async function getAll(){return (await req(db.transaction("projects").objectStore("projects").getAll())).sort((a,b)=>b.updatedAt-a.updatedAt);}
async function getProject(id){return req(db.transaction("projects").objectStore("projects").get(id));}
async function putProject(p){return req(db.transaction("projects","readwrite").objectStore("projects").put(p));}
async function removeProject(id){const t=db.transaction(["projects","assets"],"readwrite");const projects=t.objectStore("projects"),assets=t.objectStore("assets");projects.delete(id);const cursorReq=assets.index("projectId").openKeyCursor(IDBKeyRange.only(id));cursorReq.onsuccess=()=>{const cursor=cursorReq.result;if(cursor){assets.delete(cursor.primaryKey);cursor.continue();}};return txDone(t);}
async function getAssets(pid){return req(db.transaction("assets").objectStore("assets").index("projectId").getAll(IDBKeyRange.only(pid)));}
async function putAsset(a){return req(db.transaction("assets","readwrite").objectStore("assets").put(a));}
async function removeAsset(id){return req(db.transaction("assets","readwrite").objectStore("assets").delete(id));}
function uid(){return crypto.randomUUID?crypto.randomUUID():Date.now()+"-"+Math.random().toString(16).slice(2);}
function safe(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function date(ts){return new Intl.DateTimeFormat("es-GT",{dateStyle:"medium"}).format(new Date(ts));}
function tag(t){return labels[t]||"General";}
function toast(m){const e=$("toast");e.textContent=m;e.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>e.classList.remove("show"),2700);}
function cleanName(s){return s.trim().replace(/[^a-z0-9-_ ]/gi,"").replace(/\s+/g,"_")||"KREOVA_Project";}
function crc32(bytes){let c=~0;for(let i=0;i<bytes.length;i++){c^=bytes[i];for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (~c)>>>0;}
const enc=new TextEncoder(),dec=new TextDecoder();
function u16(v){return [v&255,(v>>>8)&255];}function u32(v){return [v&255,(v>>>8)&255,(v>>>16)&255,(v>>>24)&255];}
function concat(chunks){let n=chunks.reduce((s,a)=>s+a.length,0),o=new Uint8Array(n),p=0;for(const a of chunks){o.set(a,p);p+=a.length;}return o;}
function makeZip(entries){
 let locals=[],centrals=[],offset=0;
 for(const entry of entries){
  const name=enc.encode(entry.name),data=entry.data instanceof Uint8Array?entry.data:new Uint8Array(entry.data),crc=crc32(data);
  const lh=concat([new Uint8Array([0x50,0x4b,0x03,0x04,...u16(20),...u16(0),...u16(0),...u16(0),...u16(0),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0)]),name,data]);
  const ch=concat([new Uint8Array([0x50,0x4b,0x01,0x02,...u16(20),...u16(20),...u16(0),...u16(0),...u16(0),...u16(0),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(offset)]),name]);
  locals.push(lh);centrals.push(ch);offset+=lh.length;
 }
 const central=concat(centrals),end=new Uint8Array([0x50,0x4b,0x05,0x06,...u16(0),...u16(0),...u16(entries.length),...u16(entries.length),...u32(central.length),...u32(offset),...u16(0)]);
 return new Blob([concat([...locals,central,end])],{type:"application/vnd.kreova"});
}
async function readZip(blob){
 const bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let eocd=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){if(view.getUint32(i,true)===0x06054b50){eocd=i;break;}}
 if(eocd<0)throw Error("El archivo no contiene una estructura ZIP válida.");
 const count=view.getUint16(eocd+10,true),cdSize=view.getUint32(eocd+12,true),cdOffset=view.getUint32(eocd+16,true);
 if(count>2000||cdOffset+cdSize>bytes.length)throw Error("El paquete supera los límites o tiene un directorio ZIP inválido.");
 let pos=cdOffset,total=0;const out=Object.create(null),maxEntry=256*1024*1024,maxTotal=512*1024*1024;
 for(let i=0;i<count;i++){
  if(pos+46>bytes.length||view.getUint32(pos,true)!==0x02014b50)throw Error("Directorio ZIP inválido.");
  const flags=view.getUint16(pos+8,true),method=view.getUint16(pos+10,true),crc=view.getUint32(pos+16,true),compressed=view.getUint32(pos+20,true),size=view.getUint32(pos+24,true),nameLen=view.getUint16(pos+28,true),extraLen=view.getUint16(pos+30,true),commentLen=view.getUint16(pos+32,true),localOffset=view.getUint32(pos+42,true);
  if(flags&1)throw Error("No se admiten paquetes ZIP cifrados.");
  if(size>maxEntry||(total+=size)>maxTotal)throw Error("El paquete supera el límite seguro de memoria (512 MB).");
  const name=dec.decode(bytes.slice(pos+46,pos+46+nameLen));
  if(!name||name.startsWith("/")||name.includes("\\")||name.split("/").includes(".."))throw Error("El paquete contiene una ruta de archivo no permitida.");
  if(Object.prototype.hasOwnProperty.call(out,name))throw Error("El paquete contiene nombres de archivo duplicados.");
  if(localOffset+30>bytes.length||view.getUint32(localOffset,true)!==0x04034b50)throw Error("Encabezado de archivo ZIP inválido.");
  const localNameLen=view.getUint16(localOffset+26,true),localExtraLen=view.getUint16(localOffset+28,true),dataStart=localOffset+30+localNameLen+localExtraLen,dataEnd=dataStart+compressed;
  if(dataEnd>bytes.length)throw Error("Un archivo del paquete está truncado.");
  const packed=bytes.slice(dataStart,dataEnd);let data;
  if(method===0)data=packed;
  else if(method===8){if(typeof DecompressionStream==="undefined")throw Error("Este navegador no puede abrir ZIP comprimidos. Exporta el proyecto como .kreova desde KREOVA.");try{const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));data=new Uint8Array(await new Response(stream).arrayBuffer());}catch(_){throw Error("No se pudo descomprimir un archivo del paquete ZIP.");}}
  else throw Error("El paquete utiliza un método de compresión ZIP no compatible.");
  if(data.length!==size||crc32(data)!==crc)throw Error("La verificación de integridad de un archivo del paquete falló.");
  out[name]=data;pos+=46+nameLen+extraLen+commentLen;
 }
 return out;
}
async function projectTile(p){
 const assets=await getAssets(p.id),bytes=assets.reduce((sum,a)=>sum+(a.size||0),0);
 return `<article class="project-card"><div class="project-preview">✧</div><span class="project-tag">${tag(p.type)}</span><h3>${safe(p.name)}</h3><p>Última modificación: ${date(p.updatedAt)}</p><p class="project-usage">${assets.length} ${assets.length===1?"archivo":"archivos"} · ${formatBytes(bytes)}</p><div class="project-actions"><button class="primary" data-open="${safe(p.id)}">Abrir</button><button class="secondary" data-export="${safe(p.id)}">↓ .kreova</button><button class="secondary" data-export-zip="${safe(p.id)}">↓ ZIP</button><button class="secondary" data-duplicate="${safe(p.id)}">Duplicar</button><button class="secondary" data-rename="${safe(p.id)}">Renombrar</button><button class="secondary" data-delete="${safe(p.id)}">Eliminar</button></div></article>`;
}
async function render(){
 const list=await getAll(),q=$("projectSearch").value.trim().toLowerCase(),filtered=list.filter(p=>p.name.toLowerCase().includes(q));
 $("projectCount").textContent=`${list.length} ${list.length===1?"proyecto":"proyectos"}`;
 $("allProjectList").innerHTML=filtered.length?(await Promise.all(filtered.map(projectTile))).join(""):'<div class="empty">No se encontraron proyectos. Crea uno o importa un archivo .kreova.</div>';
 $("recentProjects").innerHTML=list.length?(await Promise.all(list.slice(0,4).map(async p=>{const a=await getAssets(p.id);return `<div class="recent-item"><div><strong>${safe(p.name)}</strong><small>${tag(p.type)} · ${date(p.updatedAt)} · ${formatBytes(a.reduce((n,x)=>n+(x.size||0),0))}</small></div><button data-open="${safe(p.id)}">Abrir</button></div>`;}))).join(""):'<div class="empty">Todavía no tienes proyectos. Crea uno para comenzar.</div>';
}
function showView(n){["home","projects","voice","studio","convert","enhance"].forEach(view=>{const el=$(view+"View");if(el)el.classList.toggle("hidden",view!==n);});$("currentSection").textContent=({home:"Inicio",projects:"Mis proyectos",voice:"KREOVA Voice",studio:"KREOVA Studio",convert:"KREOVA Convert",enhance:"KREOVA Enhance"})[n]||"Inicio";document.querySelectorAll("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===n));$("sidebar").classList.remove("open");if(n==="voice")requestVoicePermission();}
async function openWorkspace(pid){const p=await getProject(pid);if(!p)return;activeProjectId=pid;$("workspaceTitle").textContent=p.name;$("workspaceInfo").textContent=`${tag(p.type)} · Recursos guardados localmente`;$("allProjectList").classList.add("hidden");$("workspace").classList.remove("hidden");await renderAssets();}
let studioProjectId=null,studioSaveTimer=null,studioSaveBusy=false,studioSavePending=false,studioLastSaved=0,studioRestoreReady=false;
function setStudioSaveState(message,error=false){const a=$("studioSaveState"),b=$("studioAutosaveLabel");if(a){a.textContent=message;a.classList.toggle("error",error);}if(b)b.textContent=message;}
function floatBufferBlob(buffer){const parts=[];for(let c=0;c<buffer.numberOfChannels;c++)parts.push(buffer.getChannelData(c).slice());return new Blob(parts,{type:"application/x-kreova-pcm-f32"});}
async function restoreFloatBuffer(asset){const bytes=new Float32Array(await asset.blob.arrayBuffer()),ctx=new (window.AudioContext||window.webkitAudioContext)();try{const frames=asset.frames||Math.floor(bytes.length/(asset.channels||1)),channels=asset.channels||1,buffer=ctx.createBuffer(channels,frames,asset.sampleRate||44100);for(let c=0;c<channels;c++)buffer.copyToChannel(bytes.subarray(c*frames,(c+1)*frames),c);return buffer;}finally{await ctx.close().catch(()=>{});}}
function studioTrackDocument(track){return {id:track.id,name:track.name,volume:track.volume,muted:!!track.muted,eq:{...(track.eq||{})},effects:{...(track.effects||{})},clips:track.clips.map(c=>({id:c.id,start:c.start,inPoint:c.inPoint,outPoint:c.outPoint,volume:c.volume,fadeIn:c.fadeIn,fadeOut:c.fadeOut,envelope:(c.envelope||null)?.map(p=>({...p}))||null,panEnvelope:(c.panEnvelope||null)?.map(p=>({...p}))||null,pan:c.pan}))};}
async function ensureStudioProject(){if(studioProjectId){const found=await getProject(studioProjectId);if(found)return found;}const all=await getAll();let project=all.find(p=>p.type==="studio"&&p.content?.studio?.session===true);if(!project){const now=Date.now();project={id:uid(),name:"KREOVA Studio — Sesión principal",type:"studio",createdAt:now,updatedAt:now,version:1,content:{timeline:[],assets:[],notes:"",studio:{session:true,tracks:[]}}};await putProject(project);}studioProjectId=project.id;try{localStorage.setItem("kreova-studio-project",studioProjectId);}catch(_){}return project;}
async function saveStudioSession(showToast=false){if(!db)return;if(studioSaveBusy){studioSavePending=true;return;}studioSaveBusy=true;setStudioSaveState("Guardando sesión…");try{const project=await ensureStudioProject(),old=await getAssets(project.id);const tracks=[],newAssetIds=[];for(const track of voiceTracks){const assetId=uid(),blob=floatBufferBlob(track.buffer);newAssetIds.push(assetId);await putAsset({id:assetId,projectId:project.id,name:track.name,type:blob.type,kind:"audio",role:"studio-track",trackId:track.id,sampleRate:track.buffer.sampleRate,channels:track.buffer.numberOfChannels,frames:track.buffer.length,size:blob.size,blob});tracks.push({...studioTrackDocument(track),assetId});}project.content=project.content||{};project.content.studio={session:true,savedAt:Date.now(),tracks,master:{volume:Number($("masterVolume")?.value||100),limiter:!!$("masterLimiter")?.checked}};project.updatedAt=Date.now();project.version=(project.version||1)+1;await putProject(project);for(const asset of old.filter(a=>a.role==="studio-track"&&!newAssetIds.includes(a.id)))await removeAsset(asset.id);studioLastSaved=project.updatedAt;setStudioSaveState("Guardado · "+new Intl.DateTimeFormat("es-GT",{hour:"2-digit",minute:"2-digit",second:"2-digit"}).format(new Date(studioLastSaved)));const label=$("studioSessionLabel");if(label)label.textContent=project.name;await render();updateStorageMeter();if(showToast)toast("Sesión de Studio guardada en este dispositivo.");}catch(error){console.error("KREOVA autosave:",error);setStudioSaveState("Error al guardar · exporta una copia",true);if(showToast)toast(error.message||"No se pudo guardar la sesión.");}finally{studioSaveBusy=false;if(studioSavePending){studioSavePending=false;scheduleStudioAutosave();}}}
function scheduleStudioAutosave(){if(!db||!voiceTracks||!studioRestoreReady)return;clearTimeout(studioSaveTimer);setStudioSaveState("Cambios pendientes…");studioSaveTimer=setTimeout(()=>saveStudioSession(false),1100);}
async function restoreStudioSession(){try{const project=await ensureStudioProject(),doc=project.content?.studio;if(!doc?.tracks?.length){const label=$("studioSessionLabel");if(label)label.textContent=project.name;setStudioSaveState("Sesión lista · sin pistas guardadas");studioRestoreReady=true;return;}const assets=await getAssets(project.id),byId=new Map(assets.map(a=>[a.id,a])),restored=[];for(const meta of doc.tracks){const asset=byId.get(meta.assetId);if(!asset)continue;const buffer=await restoreFloatBuffer(asset);restored.push({...meta,buffer,eq:{...(meta.eq||{})},effects:{...(meta.effects||{})},clips:(meta.clips||[]).map(c=>({...c,buffer,envelope:(c.envelope||null)?.map(p=>({...p}))||null,panEnvelope:(c.panEnvelope||null)?.map(p=>({...p}))||null}))});}voiceTracks=restored;voiceTimelineUndo=[];voiceTimelineRedo=[];voiceSelectedClips.clear();if(doc.master){if($("masterVolume"))$("masterVolume").value=doc.master.volume??100;if($("masterLimiter"))$("masterLimiter").checked=doc.master.limiter!==false;updateMasterControls();}voiceTrackId=Math.max(voiceTrackId,...restored.map(t=>Number(t.id)||0));voiceClipId=Math.max(voiceClipId,...restored.flatMap(t=>t.clips.map(c=>Number(c.id)||0)));studioRestoreReady=true;renderVoiceTracks();const label=$("studioSessionLabel");if(label)label.textContent=project.name;setStudioSaveState("Sesión recuperada · "+date(doc.savedAt||project.updatedAt));toast("Se recuperó la última sesión de KREOVA Studio.");}catch(error){studioRestoreReady=true;console.error("KREOVA restore:",error);setStudioSaveState("No se pudo recuperar la sesión",true);}}
async function updateStorageMeter(){try{if(!navigator.storage?.estimate){$("storageUsage").textContent="No disponible";return;}const q=await navigator.storage.estimate(),used=q.usage||0,quota=q.quota||0,pct=quota?Math.min(100,used/quota*100):0;$("storageUsage").textContent=`${formatBytes(used)} / ${formatBytes(quota)}`;$("storageProgress").value=pct;$("storageHint").textContent=`Uso aproximado: ${pct.toFixed(1)} %. La cuota depende del navegador y del espacio disponible.`;}catch(_){$("storageUsage").textContent="No disponible";}}
async function duplicateProject(id){const p=await getProject(id);if(!p)return;const now=Date.now(),copy={...p,id:uid(),name:p.name+" (copia)",createdAt:now,updatedAt:now,content:JSON.parse(JSON.stringify(p.content||{}))};const idMap=new Map();for(const a of await getAssets(id)){const nextId=uid();idMap.set(a.id,nextId);await putAsset({...a,id:nextId,projectId:copy.id,blob:a.blob});}if(copy.content?.studio?.tracks)copy.content.studio.tracks=copy.content.studio.tracks.map(t=>({...t,assetId:idMap.get(t.assetId)||t.assetId}));await putProject(copy);await render();toast("Proyecto duplicado con sus recursos.");}
async function renameProject(id){const p=await getProject(id);if(!p)return;const name=prompt("Nuevo nombre del proyecto:",p.name);if(!name||!name.trim())return;p.name=name.trim().slice(0,70);p.updatedAt=Date.now();await putProject(p);await render();toast("Proyecto renombrado.");}
function formatBytes(bytes){
 if(!bytes)return "0 B";
 const units=["B","KB","MB","GB"];let i=0,n=bytes;
 while(n>=1024&&i<units.length-1){n/=1024;i++;}
 return `${n.toFixed(i===0?0:1)} ${units[i]}`;
}
function formatDuration(seconds){
 if(!Number.isFinite(seconds)||seconds<0)return "Duración no disponible";
 const m=Math.floor(seconds/60),sec=Math.floor(seconds%60);
 return `${m}:${String(sec).padStart(2,"0")}`;
}
function mediaKindLabel(kind){return kind==="image"?"Imagen":kind==="audio"?"Audio":"Video";}
async function renderAssets(){
 const assets=await getAssets(activeProjectId);
 const total=assets.reduce((sum,a)=>sum+(a.size||0),0);
 $("workspaceInfo").textContent=`${assets.length} ${assets.length===1?"recurso":"recursos"} · ${formatBytes(total)} · Guardados localmente`;
 // Revoke previous object URLs to avoid leaking memory on repeated renders.
 if(window.kreovaAssetUrls)window.kreovaAssetUrls.forEach(URL.revokeObjectURL);
 window.kreovaAssetUrls=[];
 $("assetList").innerHTML=assets.length?assets.map(a=>{
  const url=URL.createObjectURL(a.blob);window.kreovaAssetUrls.push(url);
  let preview="";
  if(a.kind==="image")preview=`<img src="${url}" alt="${safe(a.name)}">`;
  else if(a.kind==="video")preview=`<video src="${url}" controls preload="metadata" data-duration="${safe(a.id)}"></video>`;
  else preview=`<div class="asset-audio"><span>♫</span><audio src="${url}" controls preload="metadata" data-duration="${safe(a.id)}"></audio></div>`;
  return `<article class="asset-card" data-asset-card="${safe(a.id)}">${preview}<div class="asset-info"><strong title="${safe(a.name)}">${safe(a.name)}</strong><small>${mediaKindLabel(a.kind)} · ${safe(a.type||"tipo desconocido")} · ${formatBytes(a.size||0)}</small><small class="asset-duration" id="duration-${safe(a.id)}">${a.kind==="image"?"Imagen": "Calculando duración…"}</small><div class="asset-actions"><button class="text-button" data-download-asset="${safe(a.id)}">↓ Descargar</button><button class="text-button danger" data-remove-asset="${safe(a.id)}">Quitar</button></div></div></article>`;
 }).join(""):'<div class="empty">Este proyecto aún no tiene recursos. Añade imágenes, audios o videos.</div>';
 $("assetList").querySelectorAll("[data-duration]").forEach(media=>{
  const update=()=>{const el=$(`duration-${media.dataset.duration}`);if(el)el.textContent=`Duración: ${formatDuration(media.duration)}`;};
  media.addEventListener("loadedmetadata",update,{once:true});
  if(media.readyState>=1)update();
 });
}
async function downloadAsset(id){
 const a=(await getAssets(activeProjectId)).find(x=>x.id===id);if(!a)return;
 const url=URL.createObjectURL(a.blob),link=document.createElement("a");
 link.href=url;link.download=a.name||"kreova-resource";document.body.appendChild(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),10000);toast("Descarga iniciada.");
}
async function exportProject(pid,extension="kreova"){const p=await getProject(pid);if(!p)return;const assets=await getAssets(pid),manifest={format:FORMAT,formatVersion:1,project:{...p,assets:assets.map(a=>({id:a.id,name:a.name,type:a.type,kind:a.kind,size:a.size,role:a.role||null,trackId:a.trackId||null,sampleRate:a.sampleRate||null,channels:a.channels||null,frames:a.frames||null,path:`assets/${a.kind==="image"?"images":a.kind==="audio"?"audio":"video"}/${a.id}_${cleanName(a.name)}`}))}};const entries=[{name:"project.json",data:enc.encode(JSON.stringify(manifest,null,2))}];for(let i=0;i<assets.length;i++)entries.push({name:manifest.project.assets[i].path,data:new Uint8Array(await assets[i].blob.arrayBuffer())});const blob=makeZip(entries),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=cleanName(p.name)+"."+extension;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);toast("Paquete .kreova ZIP exportado.");}
async function importPackage(file){
 if(!file||file.size>600*1024*1024)throw Error("El archivo supera el límite de importación de 600 MB.");
 let doc,entries={};const bytes=new Uint8Array(await file.arrayBuffer());
 if(bytes[0]===0x7b){doc=JSON.parse(dec.decode(bytes));}
 else{entries=await readZip(file);if(!entries["project.json"])throw Error("El paquete no contiene project.json.");doc=JSON.parse(dec.decode(entries["project.json"]));}
 if(doc.format!==FORMAT||!doc.project||!doc.project.name)throw Error("El formato del proyecto no es compatible.");
 if(doc.formatVersion!==1)throw Error("La versión del formato no es compatible.");
 const p=doc.project,metas=Array.isArray(p.assets)?p.assets:[],prepared=[];
 for(const meta of metas){if(!meta||typeof meta.path!=="string"||!meta.id)throw Error("El manifiesto contiene un recurso inválido.");const data=entries[meta.path];if(!data)throw Error("Falta un recurso del proyecto: "+(meta.name||meta.path));prepared.push({meta,data});}
 const now=Date.now(),newId=uid(),newProject={id:newId,name:String(p.name).slice(0,100)+" (importado)",type:["general","voice","edit","studio","convert"].includes(p.type)?p.type:"general",createdAt:now,updatedAt:now,version:1,content:p.content||{timeline:[],notes:""}},assetIdMap=new Map(),newAssets=[];
 for(const {meta,data} of prepared){const newAssetId=uid();assetIdMap.set(meta.id,newAssetId);const mime=meta.type||"application/octet-stream";newAssets.push({id:newAssetId,projectId:newId,name:String(meta.name||"recurso").slice(0,240),type:mime,kind:["image","audio","video"].includes(meta.kind)?meta.kind:"image",size:data.length,role:meta.role||null,trackId:meta.trackId||null,sampleRate:meta.sampleRate||null,channels:meta.channels||null,frames:meta.frames||null,blob:new Blob([data],{type:mime})});}
 if(newProject.content?.studio?.tracks){for(const t of newProject.content.studio.tracks){if(t.assetId&&!assetIdMap.has(t.assetId))throw Error("La sesión de Studio hace referencia a una pista de audio ausente.");}newProject.content.studio.tracks=newProject.content.studio.tracks.map(t=>({...t,assetId:assetIdMap.get(t.assetId)||t.assetId}));}
 const tx=db.transaction(["projects","assets"],"readwrite"),done=txDone(tx);tx.objectStore("projects").put(newProject);const assetStore=tx.objectStore("assets");for(const asset of newAssets)assetStore.put(asset);await done;
 await render();updateStorageMeter();toast("Proyecto y "+newAssets.length+" recursos importados correctamente.");
}
async function addFiles(files){for(const f of files){const kind=f.type.startsWith("image/")?"image":f.type.startsWith("audio/")?"audio":f.type.startsWith("video/")?"video":null;if(!kind)continue;await putAsset({id:uid(),projectId:activeProjectId,name:f.name,type:f.type,kind,size:f.size,blob:f});}await renderAssets();const p=await getProject(activeProjectId);p.updatedAt=Date.now();await putProject(p);await render();toast("Recursos añadidos al proyecto.");}
let sourceImage=null,convertedBlob=null,convertedUrl=null;
function imageStatus(message,error=false){const el=$("convertStatus");el.textContent=message;el.classList.toggle("error",error);}
function loadImageFile(file){
 if(!file)return;
 if(!file.type.startsWith("image/")){imageStatus("El archivo seleccionado no es una imagen compatible.",true);return;}
 if(sourceImage?.url)URL.revokeObjectURL(sourceImage.url);
 const url=URL.createObjectURL(file),img=new Image();
 img.onload=()=>{sourceImage={file,url,img,width:img.naturalWidth,height:img.naturalHeight};$("imagePreview").src=url;$("imagePreviewWrap").classList.remove("hidden");$("imageSourceInfo").classList.remove("hidden");$("imageSourceInfo").textContent=`${file.name} · ${img.naturalWidth} × ${img.naturalHeight} px · ${formatBytes(file.size)}`;$("outputWidth").value=img.naturalWidth;$("outputHeight").value=img.naturalHeight;$("convertImage").disabled=false;$("imageResult").classList.add("hidden");imageStatus("Imagen lista para convertir.");};
 img.onerror=()=>{URL.revokeObjectURL(url);imageStatus("El navegador no pudo abrir esta imagen.",true);};
 img.src=url;
}
function syncImageDimensions(changed){
 if(!sourceImage||!$("keepRatio").checked)return;
 const ratio=sourceImage.width/sourceImage.height;
 if(changed==="width"){const w=Number($("outputWidth").value);if(w>0)$("outputHeight").value=Math.max(1,Math.round(w/ratio));}
 else{const h=Number($("outputHeight").value);if(h>0)$("outputWidth").value=Math.max(1,Math.round(h*ratio));}
}
async function convertSelectedImage(){
 if(!sourceImage)return;
 const button=$("convertImage");button.disabled=true;imageStatus("Procesando imagen localmente…");
 try{
  let width=Number($("outputWidth").value)||sourceImage.width,height=Number($("outputHeight").value)||sourceImage.height;
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>12000||height>12000)throw Error("Las dimensiones deben estar entre 1 y 12,000 píxeles.");
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("No se pudo iniciar el procesador de imágenes.");
  const mime=$("outputFormat").value,quality=Number($("outputQuality").value)/100;
  if(mime==="image/jpeg"){ctx.fillStyle="#ffffff";ctx.fillRect(0,0,width,height);}
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";ctx.drawImage(sourceImage.img,0,0,width,height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,mime,quality));
  if(!blob)throw Error("El navegador no pudo generar el formato solicitado.");
  if(mime!=="image/png"&&blob.type!==mime)throw Error("Este navegador no admite la codificación solicitada. Prueba PNG.");
  if(convertedUrl)URL.revokeObjectURL(convertedUrl);
  convertedBlob=blob;convertedUrl=URL.createObjectURL(blob);
  const ext=mime==="image/jpeg"?"jpg":mime==="image/webp"?"webp":"png";
  const baseName=sourceImage.file.name.replace(/\.[^.]+$/,"")||"imagen";
  $("resultName").textContent=`${baseName}-convertida.${ext}`;
  $("resultPreview").src=convertedUrl;
  $("resultMeta").textContent=`${width} × ${height} px · ${formatBytes(blob.size)} · ${mime}`;
  $("resultInfo").textContent=`Original: ${formatBytes(sourceImage.file.size)} · Resultado: ${formatBytes(blob.size)}`;
  $("imageResult").classList.remove("hidden");imageStatus("Conversión completada. El archivo está listo para descargar.");
 }catch(err){imageStatus(err.message||"No se pudo convertir la imagen.",true);}
 finally{button.disabled=false;}
}
function downloadConvertedImage(){
 if(!convertedBlob||!convertedUrl)return;
 const a=document.createElement("a");a.href=convertedUrl;a.download=$("resultName").textContent;document.body.appendChild(a);a.click();a.remove();toast("Descarga de imagen iniciada.");
}
// KREOVA Enhance: Real-ESRGAN ONNX runs locally. Model cache uses a separate IndexedDB database.
const AI_MODEL_URL="https://huggingface.co/openpixels-app/browser-models/resolve/e618190d21568175ea4d6d73a85dc599c4e36139/realesr_general_x4v3.onnx";
const AI_MODEL_SHA256="0e121299bf9b23a764d3f9e2120d0d0727d5ac5032e03a46cb78d28bcc7c6872";
const AI_MODEL_DB="kreova-ai-models",AI_MODEL_KEY="realesr-general-x4v3";
let enhanceFile=null,enhanceImage=null,enhanceBitmap=null,enhanceSourceUrl=null,enhancedBlob=null,enhancedUrl=null,ortReady=null,aiModelPromise=null;
const enhanceDiag={stage:"Esperando imagen",source:"—",output:"—",engine:"No iniciado",tile:"—",error:"Ninguno",updated:new Date().toLocaleTimeString()};
function renderEnhanceDiag(){const map={diagStage:enhanceDiag.stage,diagSource:enhanceDiag.source,diagOutput:enhanceDiag.output,diagEngine:enhanceDiag.engine,diagTile:enhanceDiag.tile,diagError:enhanceDiag.error,diagUpdated:enhanceDiag.updated,diagWebgpu:("gpu" in navigator)?"Disponible en navegador":"No disponible",diagOnline:navigator.onLine?"Con conexión":"Sin conexión"};for(const [id,val] of Object.entries(map)){const el=$(id);if(el)el.textContent=val;}}
function setEnhanceDiag(patch){Object.assign(enhanceDiag,patch,{updated:new Date().toLocaleTimeString()});renderEnhanceDiag();}
function aiStatus(t,error=false){const e=$("enhanceStatus");if(e){e.textContent=t;e.classList.toggle("error",error);}setEnhanceDiag({stage:error?"Error":"En proceso",error:error?t:"Ninguno"});}
function openAiDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(AI_MODEL_DB,1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains("models"))r.result.createObjectStore("models");};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function getCachedModel(){const d=await openAiDB();return new Promise((resolve,reject)=>{const r=d.transaction("models").objectStore("models").get(AI_MODEL_KEY);r.onsuccess=()=>{d.close();resolve(r.result||null);};r.onerror=()=>{d.close();reject(r.error);};});}
async function saveCachedModel(blob){const d=await openAiDB();return new Promise((resolve,reject)=>{const t=d.transaction("models","readwrite");t.objectStore("models").put(blob,AI_MODEL_KEY);t.oncomplete=()=>{d.close();resolve();};t.onerror=()=>{d.close();reject(t.error);};});}
async function loadOrt(){if(ortReady)return ortReady;ortReady=new Promise((resolve,reject)=>{if(window.ort){resolve(window.ort);return;}const sc=document.createElement("script");sc.src="https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.webgpu.min.js";sc.onload=()=>window.ort?resolve(window.ort):reject(Error("No se pudo iniciar ONNX Runtime Web."));sc.onerror=()=>reject(Error("No se pudo descargar el motor de IA. Conéctate a Internet e inténtalo de nuevo."));document.head.appendChild(sc);});return ortReady;}
async function fetchAiModel(){
 let blob=await getCachedModel();
 if(blob){$("aiModelStatus").textContent="Modelo IA guardado en este dispositivo · listo";return blob;}
 if(!navigator.onLine)throw Error("No hay conexión. Conéctate a Internet para descargar el modelo por primera vez.");
 const status=$("aiModelStatus");if(status)status.textContent="Conectando con el repositorio del modelo…";
 let res;
 try{res=await fetch(AI_MODEL_URL,{method:"GET",mode:"cors",credentials:"omit",cache:"no-store"});}
 catch(err){throw Error("No se pudo conectar con Hugging Face. Comprueba tu conexión o prueba otra red. Detalle: "+(err.message||"error de red"));}
 if(!res.ok)throw Error("El servidor del modelo respondió HTTP "+res.status+". Inténtalo más tarde.");
 const blobOut=await res.blob();
 if(blobOut.size<1000000)throw Error("La descarga llegó incompleta ("+formatBytes(blobOut.size)+"). No se guardó.");
 if(status)status.textContent="Verificando modelo IA…";
 const digest=await crypto.subtle.digest("SHA-256",await blobOut.arrayBuffer());
 const checksum=[...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,"0")).join("");
 if(checksum!==AI_MODEL_SHA256)throw Error("La verificación SHA-256 falló. El archivo no coincide con el modelo oficial y no se guardó.");
 await saveCachedModel(blobOut);
 if(status)status.textContent="Modelo descargado y guardado localmente · listo";
 return blobOut;
}
async function createAiSession(provider){setEnhanceDiag({stage:`Inicializando motor ${provider.toUpperCase()}`,engine:provider.toUpperCase()});const ort=await loadOrt();ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;ort.env.wasm.wasmPaths="https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/";const model=await fetchAiModel();const bytes=await model.arrayBuffer();const session=await ort.InferenceSession.create(bytes,{executionProviders:[provider],graphOptimizationLevel:"all"});return {ort,session,provider,modelBytes:bytes};}
async function getAiSession(){if(aiModelPromise)return aiModelPromise;aiModelPromise=(async()=>{try{return await createAiSession("webgpu");}catch(webgpuError){setEnhanceDiag({stage:"WebGPU no disponible; cambiando a WASM",engine:"WASM (alternativo)",error:"WebGPU: "+(webgpuError.message||webgpuError)});return await createAiSession("wasm");}})();try{return await aiModelPromise;}catch(e){aiModelPromise=null;setEnhanceDiag({stage:"No se pudo iniciar el motor",engine:"Fallido",error:e.message||String(e)});throw e;}}
async function loadEnhanceFile(file,sourceMethod="Selector de archivos"){
 if(!file)return;
 const imageExt=/\.(jpe?g|png|webp|bmp|gif|avif|heic|heif)$/i.test(file.name||"");
 if(!(file.type||"").startsWith("image/")&&!imageExt){aiStatus(`El elemento seleccionado no parece una imagen (${file.type||"tipo desconocido"}). Elige un archivo de imagen.`,true);setEnhanceDiag({stage:"Archivo rechazado",source:`${file.name} · ${formatBytes(file.size)}`,error:"El archivo seleccionado no es una imagen."});return;}
 if(enhanceSourceUrl)URL.revokeObjectURL(enhanceSourceUrl);
 if(enhanceBitmap){try{enhanceBitmap.close();}catch(_){}}
 enhanceFile=file;enhanceImage=null;enhanceBitmap=null;enhanceSourceUrl=URL.createObjectURL(file);setEnhanceDiag({stage:"Leyendo archivo seleccionado",source:`${file.name} · ${formatBytes(file.size)} · ${sourceMethod}`,output:"Pendiente",engine:"No iniciado",tile:"—",error:"Ninguno"});
 $("runEnhance").disabled=true;aiStatus("Leyendo el archivo original…");
 try{
  if("createImageBitmap" in window){
   try{enhanceBitmap=await createImageBitmap(file,{imageOrientation:"from-image"});}catch(_){enhanceBitmap=await createImageBitmap(file);}
   if(!enhanceBitmap.width||!enhanceBitmap.height)throw Error("El archivo no contiene dimensiones de imagen válidas.");
   const preview=new Image();preview.src=enhanceSourceUrl;await preview.decode().catch(()=>{});enhanceImage=preview;
   $("enhanceOriginal").src=enhanceSourceUrl;
   $("enhanceSourceInfo").textContent=`Archivo recibido: ${file.name} · ${enhanceBitmap.width} × ${enhanceBitmap.height} px · ${formatBytes(file.size)}`;
  }else{
   const im=new Image();im.src=enhanceSourceUrl;await im.decode();enhanceImage=im;
   $("enhanceOriginal").src=enhanceSourceUrl;
   $("enhanceSourceInfo").textContent=`Archivo recibido: ${file.name} · ${im.naturalWidth} × ${im.naturalHeight} px · ${formatBytes(file.size)}`;
  }
  $("enhanceSourceInfo").classList.remove("hidden");$("runEnhance").disabled=false;$("enhanceResult").classList.add("hidden");
  const sw=enhanceBitmap?enhanceBitmap.width:enhanceImage.naturalWidth,sh=enhanceBitmap?enhanceBitmap.height:enhanceImage.naturalHeight;
  const mp=(sw*sh/1e6).toFixed(2);setEnhanceDiag({stage:"Imagen cargada",source:`${sw} × ${sh} px (${mp} MP) · ${formatBytes(file.size)} · ${sourceMethod}`,output:`${sw*4} × ${sh*4} px esperado`,error:"Ninguno"});
  aiStatus(`Archivo recibido: ${sw} × ${sh} px (${mp} MP), ${formatBytes(file.size)}. Salida 4× esperada: ${sw*4} × ${sh*4} px. KREOVA procesa exactamente el archivo recibido; no puede recuperar píxeles que Android no entregue.`);
  if(sw<800||sh<800){const warning=`El archivo recibido mide ${sw} × ${sh} px (${formatBytes(file.size)}). Puede ser una copia reducida entregada por el proveedor de galería. Usa “Buscar archivo original” y selecciónalo desde DCIM/Camera o Pictures.`;aiStatus(warning,true);setEnhanceDiag({stage:"Fuente de baja resolución detectada",error:warning});}
 }catch(err){URL.revokeObjectURL(enhanceSourceUrl);enhanceSourceUrl=null;enhanceFile=null;enhanceImage=null;if(enhanceBitmap){try{enhanceBitmap.close();}catch(_){}}enhanceBitmap=null;$("runEnhance").disabled=true;aiStatus(err.message||"El navegador no pudo leer la imagen original.",true);}
}
function setAiProgress(p,t){$("enhanceProgress").classList.remove("hidden");$("enhanceProgressBar").value=p;$("enhanceProgressPct").textContent=Math.round(p)+"%";$("enhanceProgressText").textContent=t;setEnhanceDiag({stage:t});}
function makeTensorInput(canvas,ort){const ctx=canvas.getContext("2d",{willReadFrequently:true}),im=ctx.getImageData(0,0,canvas.width,canvas.height),w=canvas.width,h=canvas.height,data=new Float32Array(3*w*h);for(let i=0;i<w*h;i++){data[i]=im.data[i*4]/255;data[w*h+i]=im.data[i*4+1]/255;data[2*w*h+i]=im.data[i*4+2]/255;}return new ort.Tensor("float32",data,[1,3,h,w]);}
async function runModelTile(tileCanvas,runtime){
 if(!tileCanvas.width||!tileCanvas.height)throw Error("Bloque de imagen vacío; se canceló la inferencia.");
 const input=makeTensorInput(tileCanvas,runtime.ort);
 const result=await runtime.session.run({[runtime.session.inputNames[0]]:input});
 const output=result[runtime.session.outputNames[0]],dims=output.dims,data=output.data;
 let oh,ow,layout;
 if(dims.length!==4)throw Error("El modelo devolvió una salida no compatible: "+dims.join("×"));
 if(dims[3]===3){layout="NHWC";oh=dims[1];ow=dims[2];}
 else if(dims[1]===3){layout="NCHW";oh=dims[2];ow=dims[3];}
 else throw Error("No se reconoció el formato de salida: "+dims.join("×"));
 const scaleX=ow/tileCanvas.width,scaleY=oh/tileCanvas.height;
 if(Math.abs(scaleX-4)>.01||Math.abs(scaleY-4)>.01)throw Error(`El modelo no produjo escala 4×. Entrada ${tileCanvas.width}×${tileCanvas.height}; salida ${ow}×${oh}.`);
 const plane=oh*ow,out=document.createElement("canvas");out.width=ow;out.height=oh;
 const ctx=out.getContext("2d"),img=ctx.createImageData(ow,oh);
 for(let i=0;i<plane;i++){
  const r=layout==="NHWC"?i*3:i,g=layout==="NHWC"?i*3+1:plane+i,b=layout==="NHWC"?i*3+2:plane*2+i;
  img.data[i*4]=Math.max(0,Math.min(255,Math.round(data[r]*255)));
  img.data[i*4+1]=Math.max(0,Math.min(255,Math.round(data[g]*255)));
  img.data[i*4+2]=Math.max(0,Math.min(255,Math.round(data[b]*255)));
  img.data[i*4+3]=255;
 }
 ctx.putImageData(img,0,0);return out;
}
function tileStarts(length,tileSize=256,stride=224){if(length<=tileSize)return [0];const a=[];for(let p=0;p+tileSize<length;p+=stride)a.push(p);const last=length-tileSize;if(a[a.length-1]!==last)a.push(last);return a;}
function makePaddedTile(source,x,y,tileSize=256){const w=Math.min(tileSize,source.width-x),h=Math.min(tileSize,source.height-y),tile=document.createElement("canvas");tile.width=tileSize;tile.height=tileSize;const c=tile.getContext("2d");c.drawImage(source,x,y,w,h,0,0,w,h);if(w<tileSize)c.drawImage(source,x+w-1,y,1,h,w,0,tileSize-w,h);if(h<tileSize)c.drawImage(source,x,y+h-1,w,1,0,h,w,tileSize-h);if(w<tileSize&&h<tileSize)c.drawImage(source,x+w-1,y+h-1,1,1,w,h,tileSize-w,tileSize-h);return {canvas:tile,validW:w,validH:h};}
async function runRealEsrgan(sourceCanvas){
 const w=sourceCanvas.width,h=sourceCanvas.height;
 if(w*h>2000000)throw Error(`La imagen original mide ${w} × ${h} (${(w*h/1e6).toFixed(2)} MP). El límite IA móvil es 2 MP; no se reducirá automáticamente.`);
 const output=document.createElement("canvas");output.width=w*4;output.height=h*4;
 if(output.width*output.height>36000000)throw Error("La salida 4× supera el límite de memoria de KREOVA.");
 const outCtx=output.getContext("2d");if(!outCtx)throw Error("No se pudo reservar memoria para el resultado.");
 let runtime=await getAiSession();
 const size=256,xs=tileStarts(w,size),ys=tileStarts(h,size),total=xs.length*ys.length;let done=0;
 for(let yi=0;yi<ys.length;yi++){const y=ys[yi];for(let xi=0;xi<xs.length;xi++){const x=xs[xi],tileData=makePaddedTile(sourceCanvas,x,y,size);let enhanced;
  setEnhanceDiag({stage:"Inferencia IA",engine:runtime.provider.toUpperCase(),tile:`${done+1}/${total} · origen ${x},${y} · bloque 256×256`});
  try{enhanced=await runModelTile(tileData.canvas,runtime);}catch(err){if(runtime.provider!=="webgpu")throw err;setEnhanceDiag({stage:"WebGPU falló; reintentando este bloque con WASM",engine:"WASM (alternativo)",tile:`${done+1}/${total}`,error:err.message||String(err)});try{runtime.session.release?.();}catch(_){}runtime=await createAiSession("wasm");aiModelPromise=Promise.resolve(runtime);enhanced=await runModelTile(tileData.canvas,runtime);}
  const prevX=xi>0?xs[xi-1]+size-x:0,nextX=xi<xs.length-1?x+size-xs[xi+1]:0;
  const prevY=yi>0?ys[yi-1]+size-y:0,nextY=yi<ys.length-1?y+size-ys[yi+1]:0;
  const cropL=xi>0?Math.floor(prevX/2):0,cropR=xi<xs.length-1?Math.floor(nextX/2):0,cropT=yi>0?Math.floor(prevY/2):0,cropB=yi<ys.length-1?Math.floor(nextY/2):0;
  const validW=tileData.validW,validH=tileData.validH;
  const sx=cropL*4,sy=cropT*4,sw=(validW-cropL-cropR)*4,sh=(validH-cropT-cropB)*4;
  if(sw<=0||sh<=0)throw Error("El recorte de un bloque quedó vacío; se detuvo para evitar una imagen incompleta.");
  outCtx.drawImage(enhanced,sx,sy,sw,sh,(x+cropL)*4,(y+cropT)*4,sw,sh);
  done++;setAiProgress(15+(done/total)*64,`Mejorando bloque ${done} de ${total}…`);
  tileData.canvas.width=tileData.canvas.height=1;enhanced.width=enhanced.height=1;
 }}
 if(output.width!==w*4||output.height!==h*4)throw Error(`Salida incorrecta: ${output.width}×${output.height}; se esperaba ${w*4}×${h*4}.`);
 setEnhanceDiag({stage:"Superresolución terminada",engine:runtime.provider.toUpperCase(),tile:`${total}/${total} bloques`,output:`${output.width} × ${output.height} px`,error:"Ninguno"});return output;
}
function applyEnhanceFilters(canvas){
 const sharp=Number($("enhanceSharp").value)/100,light=Number($("enhanceLight").value),color=Number($("enhanceColor").value);
 // Procesa en pequeños bloques sobre el mismo lienzo para no reservar otro bitmap de 27 MP.
 if(sharp===0&&light===0&&color===100)return canvas;
 const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw Error("No hay memoria suficiente para aplicar los ajustes.");
 const size=384,temp=document.createElement("canvas");temp.width=size;temp.height=size;const tc=temp.getContext("2d",{alpha:false});
 const filter=`brightness(${100+light}%) saturate(${color}%)${sharp>0?` contrast(${1+sharp*.12})`:""}`;
 for(let y=0;y<canvas.height;y+=size){for(let x=0;x<canvas.width;x+=size){const w=Math.min(size,canvas.width-x),h=Math.min(size,canvas.height-y);temp.width=w;temp.height=h;tc.filter=filter;tc.drawImage(canvas,x,y,w,h,0,0,w,h);tc.filter="none";ctx.drawImage(temp,x,y);}}
 temp.width=temp.height=1;return canvas;
}
async function enhanceSelected(){
 if(!enhanceFile||(!enhanceBitmap&&!enhanceImage))return;
 const btn=$("runEnhance");btn.disabled=true;
 let canvas=document.createElement("canvas");
 const sourceW=enhanceBitmap?enhanceBitmap.width:enhanceImage.naturalWidth;
 const sourceH=enhanceBitmap?enhanceBitmap.height:enhanceImage.naturalHeight;
 if(!sourceW||!sourceH){btn.disabled=false;aiStatus("No se pudieron leer las dimensiones del archivo original.",true);return;}
 if(sourceW*sourceH>2000000&&$("enhanceAi").checked){btn.disabled=false;aiStatus(`La imagen original mide ${sourceW} × ${sourceH} (${(sourceW*sourceH/1e6).toFixed(2)} MP). El límite actual para IA en móviles es 2 MP.`,true);return;}
 canvas.width=sourceW;canvas.height=sourceH;
 const sourceCtx=canvas.getContext("2d");if(!sourceCtx){btn.disabled=false;aiStatus("No se pudo preparar el lienzo de la imagen.",true);return;}
 sourceCtx.drawImage(enhanceBitmap||enhanceImage,0,0,sourceW,sourceH);
 try{
  setEnhanceDiag({stage:"Preparando imagen original",source:`${sourceW} × ${sourceH} px`,output:$("enhanceAi").checked?`${sourceW*4} × ${sourceH*4} px esperado`:`${sourceW} × ${sourceH} px`,error:"Ninguno"});setAiProgress(5,`Preparando archivo original ${sourceW} × ${sourceH}…`);
  aiStatus(`Fuente confirmada: ${sourceW} × ${sourceH}. No se usa miniatura ni redimensionamiento previo. Salida requerida: ${sourceW*4} × ${sourceH*4}.`);
  if($("enhanceAi").checked){setAiProgress(12,"Cargando modelo de IA…");canvas=await runRealEsrgan(canvas);if(canvas.width!==sourceW*4||canvas.height!==sourceH*4)throw Error(`Verificación 4× fallida: original ${sourceW} × ${sourceH}; resultado ${canvas.width} × ${canvas.height}. No se exportó.`);setAiProgress(82,"Aplicando restauración visual…");}
  else setAiProgress(45,"Aplicando ajustes visuales…");
  const finalCanvas=applyEnhanceFilters(canvas);
  if($("enhanceAi").checked && (finalCanvas.width!==sourceW*4 || finalCanvas.height!==sourceH*4))throw Error(`Dimensiones incorrectas: se esperaba ${sourceW*4} × ${sourceH*4}, se obtuvo ${finalCanvas.width} × ${finalCanvas.height}.`);
  if($("enhanceAi").checked&&(finalCanvas.width!==sourceW*4||finalCanvas.height!==sourceH*4))throw Error("La imagen final no conserva la escala 4× esperada. No se exportó.");
  setAiProgress(95,"Generando archivo PNG…");
  const blob=await new Promise(resolve=>finalCanvas.toBlob(resolve,"image/png"));if(!blob)throw Error("El navegador no pudo generar el PNG. Puede faltar memoria disponible.");
  if(enhancedUrl)URL.revokeObjectURL(enhancedUrl);enhancedBlob=blob;enhancedUrl=URL.createObjectURL(blob);
  const name=(enhanceFile.name.replace(/\.[^.]+$/," ").trim()||"imagen")+"-mejorada.png";
  $("enhanceResultName").textContent=name;$("enhanceFinalPreview").src=enhancedUrl;$("enhanceOutput").src=enhancedUrl;$("enhanceOutput").classList.remove("hidden");$("enhancePlaceholder").classList.add("hidden");
  $("enhanceResultMeta").textContent=`${finalCanvas.width} × ${finalCanvas.height} px · ${formatBytes(blob.size)} · PNG`;
  $("enhanceResultInfo").textContent=$("enhanceAi").checked?`IA 4× verificada desde ${sourceW} × ${sourceH} px`:"Ajustes visuales aplicados sin IA";
  $("enhanceResult").classList.remove("hidden");setAiProgress(100,"Completado");setEnhanceDiag({stage:"Completado",source:`${sourceW} × ${sourceH} px`,output:`${finalCanvas.width} × ${finalCanvas.height} px`,error:"Ninguno"});aiStatus($("enhanceAi").checked?`Mejora completada: ${sourceW} × ${sourceH} → ${finalCanvas.width} × ${finalCanvas.height} px.`:"Mejora completada. Puedes descargar el resultado.");
  }catch(e){console.error(e);setEnhanceDiag({stage:"Procesamiento detenido",error:e.message||String(e)});aiStatus(e.message||"No se pudo mejorar la imagen.",true);}
 finally{btn.disabled=false;setTimeout(()=>$("enhanceProgress").classList.add("hidden"),1800);}
}
function downloadEnhanced(){if(!enhancedBlob||!enhancedUrl)return;const a=document.createElement("a");a.href=enhancedUrl;a.download=$("enhanceResultName").textContent;document.body.appendChild(a);a.click();a.remove();}


// KREOVA Voice 0.1 — local capture, trim, gain and WAV export.
let voiceBlob=null,voiceUrl=null,voiceDuration=0,voiceBuffer=null,voiceRecorder=null,voiceChunks=[],voiceStream=null,voiceStartedAt=0,voiceTimer=null;

let voicePermissionState="unknown",voicePermissionRequest=null;
async function requestVoicePermission(){
 if(voicePermissionState==="granted"||voicePermissionRequest)return voicePermissionRequest;
 if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
  voiceMessage("Se requiere HTTPS para habilitar el micrófono. Abre KREOVA desde su dirección segura.",true);
  $("voiceRecordStatus").textContent="HTTPS requerido";
  return;
 }
 voiceMessage("Solicitando permiso para usar el micrófono…");
 voicePermissionRequest=(async()=>{
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   stream.getTracks().forEach(track=>track.stop());
   voicePermissionState="granted";
   $("voiceRecordStatus").textContent="Micrófono habilitado";
   voiceMessage("Micrófono autorizado. Ya puedes grabar cuando quieras.");
  }catch(error){
   voicePermissionState="denied";
   $("voiceRecordStatus").textContent="Permiso pendiente";
   const denied=error?.name==="NotAllowedError"||error?.name==="PermissionDeniedError";
   voiceMessage(denied?"No se concedió permiso al micrófono. Puedes habilitarlo desde los permisos del sitio.":(error?.message||"No se pudo acceder al micrófono."),true);
  }finally{voicePermissionRequest=null;}
 })();
 return voicePermissionRequest;
}
function voiceMessage(message,isError=false){const el=$("voiceStatus");el.textContent=message;el.classList.toggle("error",isError);}
function voiceClock(seconds){const m=Math.floor(seconds/60),s=Math.floor(seconds%60);return `${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;}
function voiceReleaseUrl(){if(voiceUrl)URL.revokeObjectURL(voiceUrl);voiceUrl=null;}

let waveDrag=false,waveAnchor=0,waveRange={start:0,end:1};
function waveCanvasPoint(event){const canvas=$("voiceWaveCanvas"),rect=canvas.getBoundingClientRect();return Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));}
function drawVoiceWave(){
 const canvas=$("voiceWaveCanvas");if(!canvas||!voiceBuffer)return;
 const rect=canvas.getBoundingClientRect(),dpr=Math.max(1,window.devicePixelRatio||1),w=Math.max(320,Math.floor(rect.width*dpr)),h=Math.floor(150*dpr);
 canvas.width=w;canvas.height=h;const c=canvas.getContext("2d");c.clearRect(0,0,w,h);
 c.fillStyle="#081426";c.fillRect(0,0,w,h);
 const mid=h/2,channels=voiceBuffer.numberOfChannels,step=Math.max(1,Math.floor(voiceBuffer.length/w));
 c.strokeStyle="rgba(100,125,160,.18)";c.lineWidth=1;c.beginPath();c.moveTo(0,mid);c.lineTo(w,mid);c.stroke();
 const data=voiceBuffer.getChannelData(0);c.fillStyle="#39c7e8";
 for(let x=0;x<w;x++){let peak=0,from=x*step,to=Math.min(data.length,from+step);for(let i=from;i<to;i++)peak=Math.max(peak,Math.abs(data[i]));if(channels>1){const d=voiceBuffer.getChannelData(1);for(let i=from;i<to;i++)peak=Math.max(peak,Math.abs(d[i]));}const amp=Math.max(1,peak*(h*.43));c.fillRect(x,mid-amp,Math.max(1,dpr),amp*2);}
 const a=Number($("voiceTrimStart").value)/voiceDuration,b=Number($("voiceTrimEnd").value)/voiceDuration;
 c.fillStyle="rgba(3,8,18,.58)";c.fillRect(0,0,w,h*a);c.fillRect(w*b,0,w*(1-b),h);
 c.strokeStyle="#b6f2ff";c.lineWidth=Math.max(1,dpr);c.strokeRect(w*a,1,w*(b-a),h-2);
 if(waveRange){const x1=Math.min(waveRange.start,waveRange.end)*w,x2=Math.max(waveRange.start,waveRange.end)*w;c.fillStyle="rgba(79,190,255,.22)";c.fillRect(x1,0,Math.max(1,x2-x1),h);c.strokeStyle="#8de8ff";c.strokeRect(x1,1,Math.max(1,x2-x1),h-2);}
}
function updateWaveSelectionLabel(){const a=Math.min(waveRange.start,waveRange.end)*voiceDuration,b=Math.max(waveRange.start,waveRange.end)*voiceDuration;$("waveSelectionLabel").textContent=voiceBuffer?`${a.toFixed(1)} s – ${b.toFixed(1)} s`:"Sin selección";}
function initWaveEditor(){
 const canvas=$("voiceWaveCanvas");if(!canvas)return;
 canvas.addEventListener("pointerdown",e=>{if(!voiceBuffer)return;waveDrag=true;waveAnchor=waveCanvasPoint(e);waveRange={start:waveAnchor,end:waveAnchor};canvas.setPointerCapture?.(e.pointerId);drawVoiceWave();updateWaveSelectionLabel();});
 canvas.addEventListener("pointermove",e=>{if(!waveDrag)return;waveRange.end=waveCanvasPoint(e);drawVoiceWave();updateWaveSelectionLabel();});
 const finish=()=>{waveDrag=false;};
 canvas.addEventListener("pointerup",finish);canvas.addEventListener("pointercancel",finish);
 $("waveSelectAll").onclick=()=>{if(!voiceBuffer)return;waveRange={start:0,end:1};drawVoiceWave();updateWaveSelectionLabel();};
 $("waveApplySelection").onclick=()=>{if(!voiceBuffer)return;const a=Math.min(waveRange.start,waveRange.end)*voiceDuration,b=Math.max(waveRange.start,waveRange.end)*voiceDuration;if(b-a<.05){voiceMessage("Selecciona un fragmento más amplio.",true);return;}$("voiceTrimStart").value=a;$("voiceTrimEnd").value=b;updateVoiceSelection();drawVoiceWave();voiceMessage("Selección visual aplicada al recorte.");};
 $("waveResetSelection").onclick=()=>{if(!voiceBuffer)return;waveRange={start:0,end:1};$("voiceTrimStart").value=0;$("voiceTrimEnd").value=voiceDuration;updateVoiceSelection();drawVoiceWave();updateWaveSelectionLabel();};
 window.addEventListener("resize",()=>{if(voiceBuffer)drawVoiceWave();});
}


let voiceUndoStack=[],voiceRedoStack=[],voiceClipboard=null,voiceSplitPoints=[];
let voiceClips=[];
function cloneAudioBuffer(source){const Ctx=window.AudioContext||window.webkitAudioContext,ctx=new Ctx(),copy=ctx.createBuffer(source.numberOfChannels,source.length,source.sampleRate);for(let c=0;c<source.numberOfChannels;c++)copy.copyToChannel(source.getChannelData(c).slice(),c);ctx.close();return copy;}
function refreshVoiceEditButtons(){
 const has=!!voiceBuffer,sel=has&&Number($("voiceTrimEnd").value)>Number($("voiceTrimStart").value);
 $("voiceUndo").disabled=!voiceUndoStack.length;$("voiceRedo").disabled=!voiceRedoStack.length;
 $("voiceCut").disabled=$("voiceCopy").disabled=!sel;
 $("voicePaste").disabled=!voiceClipboard||!has;$("voiceSplit").disabled=!has||!sel;
 $("voiceClips").textContent=voiceClips.length>1?`${voiceClips.length} clips independientes · duración total ${formatDuration(voiceClips.reduce((n,c)=>n+c.duration,0))}`:"1 pista · 1 clip";
 renderVoiceClipList();
}

function renderVoiceClipList(){
 const host=$("voiceClipList");if(!host)return;
 if(!voiceClips.length){host.innerHTML="";return;}
 host.innerHTML=voiceClips.map((clip,i)=>`<div class="voice-clip-item" draggable="true" data-clip-index="${i}"><div><strong>Clip ${i+1}</strong><small>${formatDuration(clip.duration)} · ${clip.numberOfChannels} canal(es)</small></div><div class="voice-clip-controls"><button class="secondary small" data-clip-move="-1" data-index="${i}" aria-label="Mover clip ${i+1} a la izquierda" ${i===0?"disabled":""}>←</button><button class="secondary small" data-clip-move="1" data-index="${i}" aria-label="Mover clip ${i+1} a la derecha" ${i===voiceClips.length-1?"disabled":""}>→</button></div></div>`).join("");
 host.querySelectorAll("[data-clip-move]").forEach(btn=>btn.addEventListener("click",()=>moveVoiceClip(Number(btn.dataset.index),Number(btn.dataset.clipMove))));
 host.querySelectorAll("[data-clip-index]").forEach(el=>{
  el.addEventListener("dragstart",e=>{e.dataTransfer.setData("text/plain",el.dataset.clipIndex);el.classList.add("dragging");});
  el.addEventListener("dragend",()=>el.classList.remove("dragging"));
  el.addEventListener("dragover",e=>e.preventDefault());
  el.addEventListener("drop",e=>{e.preventDefault();const from=Number(e.dataTransfer.getData("text/plain")),to=Number(el.dataset.clipIndex);if(Number.isInteger(from)&&from!==to)moveVoiceClip(from,to-from);});
 });
}
function composeVoiceClips(clips){
 if(!clips.length)throw Error("No hay clips para construir la pista.");
 const rate=clips[0].sampleRate,channels=Math.max(...clips.map(c=>c.numberOfChannels)),length=clips.reduce((n,c)=>n+Math.round(c.duration*rate),0),ctx=new (window.AudioContext||window.webkitAudioContext)(),out=ctx.createBuffer(channels,length,rate);let offset=0;
 for(const clip of clips){for(let ch=0;ch<channels;ch++){const source=clip.getChannelData(Math.min(ch,clip.numberOfChannels-1));out.getChannelData(ch).set(source,offset);}offset+=clip.length;}
 ctx.close();return out;
}
function moveVoiceClip(index,delta){
 const target=delta===1||delta===-1?index+delta:delta;
 if(target<0||target>=voiceClips.length||index<0||index>=voiceClips.length)return;
 const next=voiceClips.slice(),[item]=next.splice(index,1);next.splice(target,0,item);
 const combined=composeVoiceClips(next);voiceClips=next;voiceSplitPoints=[];setVoiceBuffer(combined,"Orden de clips actualizado.",true);refreshVoiceEditButtons();
}

function pushVoiceHistory(){if(!voiceBuffer)return;voiceUndoStack.push(cloneAudioBuffer(voiceBuffer));if(voiceUndoStack.length>20)voiceUndoStack.shift();voiceRedoStack=[];refreshVoiceEditButtons();}
function setVoiceBuffer(buffer,message,preserveClips=false){
 voiceBuffer=buffer;if(!preserveClips)voiceClips=[buffer];voiceDuration=buffer.duration;
 const wav=audioBufferToWav(buffer,0,buffer.duration,1,0,0,false);voiceBlob=wav;voiceReleaseUrl();voiceUrl=URL.createObjectURL(wav);
 $("voicePlayer").src=voiceUrl;$("voicePlayer").classList.remove("hidden");$("voiceEmpty").classList.add("hidden");
 $("voiceFileMeta").textContent=`Audio editado · ${formatDuration(voiceDuration)} · ${formatBytes(wav.size)}`;
 $("voiceTrimStart").max=voiceDuration;$("voiceTrimEnd").max=voiceDuration;$("voiceTrimStart").value=0;$("voiceTrimEnd").value=voiceDuration;
 waveRange={start:0,end:1};updateVoiceSelection();drawVoiceWave();updateWaveSelectionLabel();refreshVoiceEditButtons();if(message)voiceMessage(message);
}
function selectedVoiceBounds(){return [Math.max(0,Math.min(voiceDuration,Number($("voiceTrimStart").value))),Math.max(0,Math.min(voiceDuration,Number($("voiceTrimEnd").value)))];}
function sliceVoiceBuffer(buffer,start,end){const rate=buffer.sampleRate,from=Math.floor(start*rate),to=Math.floor(end*rate),len=Math.max(0,to-from),out=(window.AudioContext||window.webkitAudioContext);const ctx=new out(),b=ctx.createBuffer(buffer.numberOfChannels,len,rate);for(let c=0;c<buffer.numberOfChannels;c++)b.copyToChannel(buffer.getChannelData(c).slice(from,to),c);ctx.close();return b;}
function joinVoiceBuffers(first,second){const rate=first.sampleRate,channels=Math.max(first.numberOfChannels,second.numberOfChannels),ctx=new (window.AudioContext||window.webkitAudioContext)(),out=ctx.createBuffer(channels,first.length+second.length,rate);for(let c=0;c<channels;c++){const a=first.getChannelData(Math.min(c,first.numberOfChannels-1)),b=second.getChannelData(Math.min(c,second.numberOfChannels-1)),dst=out.getChannelData(c);dst.set(a,0);dst.set(b,first.length);}ctx.close();return out;}
function performVoiceEdit(action){
 if(!voiceBuffer)return;const [a,b]=selectedVoiceBounds();if(!(b>a)){voiceMessage("Selecciona un fragmento primero.",true);return;}
 if(action==="copy"){voiceClipboard=sliceVoiceBuffer(voiceBuffer,a,b);refreshVoiceEditButtons();voiceMessage("Fragmento copiado.");return;}
 if(action==="cut"){voiceClipboard=sliceVoiceBuffer(voiceBuffer,a,b);pushVoiceHistory();const left=sliceVoiceBuffer(voiceBuffer,0,a),right=sliceVoiceBuffer(voiceBuffer,b,voiceDuration);if(!left.length||!right.length){voiceMessage("No se puede cortar todo el audio. Usa el recorte para conservar el fragmento deseado.",true);return;}setVoiceBuffer(joinVoiceBuffers(left,right),"Fragmento cortado.");voiceSplitPoints=[];return;}
 if(action==="paste"){if(!voiceClipboard)return;pushVoiceHistory();const left=sliceVoiceBuffer(voiceBuffer,0,a),right=sliceVoiceBuffer(voiceBuffer,b,voiceDuration);setVoiceBuffer(joinVoiceBuffers(joinVoiceBuffers(left,voiceClipboard),right),"Fragmento pegado en la selección.");voiceSplitPoints=[];return;}
 if(action==="split"){pushVoiceHistory();const pieces=[];if(a>0)pieces.push(sliceVoiceBuffer(voiceBuffer,0,a));pieces.push(sliceVoiceBuffer(voiceBuffer,a,b));if(b<voiceDuration)pieces.push(sliceVoiceBuffer(voiceBuffer,b,voiceDuration));voiceClips=pieces.filter(p=>p.length>0);voiceSplitPoints=[a,b];const combined=composeVoiceClips(voiceClips);setVoiceBuffer(combined,"Selección dividida en clips independientes. Ahora puedes reordenarlos.");return;}
}
function undoVoiceEdit(){if(!voiceUndoStack.length)return;voiceRedoStack.push(cloneAudioBuffer(voiceBuffer));setVoiceBuffer(voiceUndoStack.pop(),"Cambio deshecho.");refreshVoiceEditButtons();}
function redoVoiceEdit(){if(!voiceRedoStack.length)return;voiceUndoStack.push(cloneAudioBuffer(voiceBuffer));setVoiceBuffer(voiceRedoStack.pop(),"Cambio restaurado.");refreshVoiceEditButtons();}

async function loadVoiceBlob(blob,name){
 if(!blob||!blob.size)throw Error("El archivo de audio está vacío.");
 const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)throw Error("Este navegador no admite Web Audio API.");
 const ctx=new Ctx();try{const bytes=await blob.arrayBuffer();voiceBuffer=await ctx.decodeAudioData(bytes.slice(0));}finally{await ctx.close().catch(()=>{});}
 voiceBlob=blob;voiceDuration=voiceBuffer.duration;voiceUndoStack=[];voiceRedoStack=[];voiceClipboard=null;voiceSplitPoints=[];voiceClips=[voiceBuffer];voiceReleaseUrl();voiceUrl=URL.createObjectURL(blob);
 const player=$("voicePlayer");player.src=voiceUrl;player.classList.remove("hidden");$("voiceEmpty").classList.add("hidden");
 $("voiceFileMeta").textContent=`${name||"Audio"} · ${formatDuration(voiceDuration)} · ${formatBytes(blob.size)}`;
 const start=$("voiceTrimStart"),end=$("voiceTrimEnd");start.max=voiceDuration;end.max=voiceDuration;start.value=0;end.value=voiceDuration;start.disabled=end.disabled=false;["voiceVolume","voiceFadeIn","voiceFadeOut","voiceNormalize"].forEach(id=>$(id).disabled=false);$("voiceFadeIn").max=Math.min(5,voiceDuration/2);$("voiceFadeOut").max=Math.min(5,voiceDuration/2);$("voiceFadeIn").value=0;$("voiceFadeOut").value=0;$("voiceNormalize").checked=false;
 $("exportVoice").disabled=false;$("saveVoiceProject").disabled=false;
 ["waveSelectAll","waveApplySelection","waveResetSelection"].forEach(id=>$(id).disabled=false);
 waveRange={start:0,end:1};updateVoiceSelection();drawVoiceWave();updateWaveSelectionLabel();refreshVoiceEditButtons();voiceMessage("Audio cargado. Puedes seleccionar fragmentos directamente en la forma de onda.");
}
function updateVoiceSelection(){const a=Number($("voiceTrimStart").value),b=Number($("voiceTrimEnd").value),v=Number($("voiceVolume").value),fi=Number($("voiceFadeIn").value),fo=Number($("voiceFadeOut").value);$("voiceTrimStartLabel").textContent=a.toFixed(1)+" s";$("voiceTrimEndLabel").textContent=b.toFixed(1)+" s";$("voiceVolumeLabel").textContent=v+"%";$("voiceFadeInLabel").textContent=fi.toFixed(1)+" s";$("voiceFadeOutLabel").textContent=fo.toFixed(1)+" s";$("voiceSelection").textContent=b>a?`Selección: ${formatDuration(b-a)} · ${a.toFixed(1)}–${b.toFixed(1)} s`:"El final debe ser posterior al inicio.";$("exportVoice").disabled=!(voiceBuffer&&b>a);}
function audioBufferToWav(buffer,start,end,gain,fadeIn=0,fadeOut=0,normalize=false){const rate=buffer.sampleRate,from=Math.max(0,Math.floor(start*rate)),to=Math.min(buffer.length,Math.floor(end*rate)),length=to-from,channels=Math.min(buffer.numberOfChannels,2);if(length<=0)throw Error("El intervalo seleccionado no contiene audio.");let peak=0;if(normalize){for(let c=0;c<channels;c++){const data=buffer.getChannelData(c);for(let i=from;i<to;i++)peak=Math.max(peak,Math.abs(data[i]));}}const norm=normalize&&peak>0?0.8912509/peak:1,fi=Math.min(length/2,Math.max(0,fadeIn*rate)),fo=Math.min(length/2,Math.max(0,fadeOut*rate));const bytes=44+length*channels*2,ab=new ArrayBuffer(bytes),v=new DataView(ab);const write=(o,t)=>{for(let i=0;i<t.length;i++)v.setUint8(o+i,t.charCodeAt(i));};write(0,"RIFF");v.setUint32(4,bytes-8,true);write(8,"WAVE");write(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,rate,true);v.setUint32(28,rate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);write(36,"data");v.setUint32(40,length*channels*2,true);let offset=44;for(let i=0;i<length;i++){let fade=1;if(fi>0&&i<fi)fade=Math.min(fade,i/fi);if(fo>0&&i>length-fo)fade=Math.min(fade,(length-i)/fo);for(let c=0;c<channels;c++){const sample=Math.max(-1,Math.min(1,buffer.getChannelData(c)[from+i]*gain*norm*fade));v.setInt16(offset,sample<0?sample*32768:sample*32767,true);offset+=2;}}return new Blob([ab],{type:"audio/wav"});}
async function exportVoice(){try{const a=Number($("voiceTrimStart").value),b=Number($("voiceTrimEnd").value),gain=Number($("voiceVolume").value)/100,fi=Number($("voiceFadeIn").value),fo=Number($("voiceFadeOut").value),norm=$("voiceNormalize").checked;if(!(b>a))throw Error("Ajusta el inicio y el final del recorte.");const out=audioBufferToWav(voiceBuffer,a,b,gain,fi,fo,norm),url=URL.createObjectURL(out),link=document.createElement("a");link.href=url;link.download="KREOVA_Voice_"+Date.now()+".wav";document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);voiceMessage("WAV exportado correctamente.");}catch(e){voiceMessage(e.message||"No se pudo exportar el audio.",true);}}
async function saveVoiceToProject(){try{let projects=await getAll(),project=projects.find(p=>p.type==="voice");if(!project){const now=Date.now();project={id:uid(),name:"KREOVA Voice",type:"voice",createdAt:now,updatedAt:now,version:1,content:{timeline:[],assets:[],notes:""}};await putProject(project);}const a=Number($("voiceTrimStart").value),b=Number($("voiceTrimEnd").value),gain=Number($("voiceVolume").value)/100,fi=Number($("voiceFadeIn").value),fo=Number($("voiceFadeOut").value),norm=$("voiceNormalize").checked,blob=audioBufferToWav(voiceBuffer,a,b,gain,fi,fo,norm);await putAsset({id:uid(),projectId:project.id,name:"KREOVA_Voice_"+new Date().toISOString().replace(/[:.]/g,"-")+".wav",type:"audio/wav",kind:"audio",size:blob.size,blob});project.updatedAt=Date.now();await putProject(project);await render();voiceMessage("Audio WAV guardado en Mis proyectos → KREOVA Voice.");toast("Audio guardado en el proyecto Voice.");}catch(e){voiceMessage(e.message||"No se pudo guardar el audio.",true);}}
async function startVoiceRecording(){try{if(!navigator.mediaDevices?.getUserMedia)throw Error("El navegador no ofrece acceso al micrófono. Comprueba HTTPS y los permisos.");voiceStream=await navigator.mediaDevices.getUserMedia({audio:true});const preferred=["audio/webm;codecs=opus","audio/webm","audio/ogg;codecs=opus"],mime=preferred.find(t=>window.MediaRecorder&&MediaRecorder.isTypeSupported(t));voiceRecorder=new MediaRecorder(voiceStream,mime?{mimeType:mime}:undefined);voiceChunks=[];voiceRecorder.ondataavailable=e=>{if(e.data?.size)voiceChunks.push(e.data);};voiceRecorder.onerror=e=>voiceMessage(e.error?.message||"Error durante la grabación.",true);voiceRecorder.onstop=async()=>{try{const blob=new Blob(voiceChunks,{type:voiceRecorder.mimeType||"audio/webm"});await loadVoiceBlob(blob,"Grabación "+new Date().toLocaleString("es-GT"));}catch(e){voiceMessage("No se pudo leer la grabación: "+e.message,true);}finally{voiceStream?.getTracks().forEach(t=>t.stop());voiceStream=null;$("startRecording").disabled=false;$("voiceRecordStatus").textContent="En espera";$("recordHint").textContent="La grabación se procesa localmente";}};voiceRecorder.start(250);voiceStartedAt=Date.now();$("startRecording").disabled=true;$("stopRecording").disabled=false;$("recordLight").classList.add("recording");$("voiceRecordStatus").textContent="Grabando";$("recordHint").textContent="Pulsa Detener para finalizar";voiceTimer=setInterval(()=>$("recordTimer").textContent=voiceClock((Date.now()-voiceStartedAt)/1000),250);voiceMessage("Grabación en curso.");}catch(e){voiceStream?.getTracks().forEach(t=>t.stop());voiceStream=null;voiceMessage(e.message||"No se pudo iniciar la grabación.",true);}}
function stopVoiceRecording(){if(voiceRecorder&&voiceRecorder.state!=="inactive"){voiceRecorder.stop();}clearInterval(voiceTimer);$("stopRecording").disabled=true;$("recordLight").classList.remove("recording");$("voiceRecordStatus").textContent="Procesando";$("recordHint").textContent="Preparando el audio grabado…";}
function initVoice(){
 $("startRecording").onclick=startVoiceRecording;$("stopRecording").onclick=stopVoiceRecording;$("importAudio").onclick=()=>$("voiceFileInput").click();
 $("voiceFileInput").onchange=async e=>{const f=e.target.files[0];if(f){try{await loadVoiceBlob(f,f.name);}catch(err){voiceMessage(err.message||"Formato de audio no compatible.",true);}}e.target.value="";};
 ["voiceTrimStart","voiceTrimEnd","voiceVolume","voiceFadeIn","voiceFadeOut","voiceNormalize"].forEach(id=>$(id).addEventListener("input",()=>{updateVoiceSelection();if(voiceBuffer){drawVoiceWave();refreshVoiceEditButtons();}}));initWaveEditor();
 $("voiceCut").onclick=()=>performVoiceEdit("cut");$("voiceCopy").onclick=()=>performVoiceEdit("copy");$("voicePaste").onclick=()=>performVoiceEdit("paste");$("voiceSplit").onclick=()=>performVoiceEdit("split");
 $("voiceUndo").onclick=undoVoiceEdit;$("voiceRedo").onclick=redoVoiceEdit;
 $("exportVoice").onclick=exportVoice;$("saveVoiceProject").onclick=saveVoiceToProject;
 $("showAllTrackPanels").onclick=()=>document.querySelectorAll("#voiceTrackList details").forEach(d=>d.open=true);
 $("hideAllTrackPanels").onclick=()=>document.querySelectorAll("#voiceTrackList details").forEach(d=>d.open=false);
 $("openMasterPanel").onclick=()=>{$("masterAudioPanel").scrollIntoView({behavior:"smooth",block:"center"});};
 $("openEffectsPanels").onclick=()=>{const panels=[...document.querySelectorAll("#voiceTrackList .track-effects")];panels.forEach(d=>d.open=true);if(panels.length)panels[0].scrollIntoView({behavior:"smooth",block:"center"});else toast("Añade una pista de audio para abrir su FX Rack.");};
 $("openEQPanels").onclick=()=>{const panels=[...document.querySelectorAll("#voiceTrackList .track-eq")];panels.forEach(d=>d.open=true);if(panels.length)panels[0].scrollIntoView({behavior:"smooth",block:"center"});else toast("Añade una pista de audio para abrir su ecualizador.");};
 $("focusTimeline").onclick=()=>$("voiceTimelineWrap").scrollIntoView({behavior:"smooth",block:"center"});
 $("addVoiceTracks").onclick=()=>$("voiceTrackFiles").click();
 $("voiceTrackFiles").onchange=async e=>{try{await addVoiceTrackFiles(e.target.files);}catch(err){$("voiceMixStatus").textContent=err.message||"No se pudieron cargar las pistas.";}e.target.value="";};
 $("exportVoiceMix").onclick=async()=>{try{await exportVoiceMultitrack();}catch(err){$("voiceMixStatus").textContent=err.message||"No se pudo exportar la mezcla."; $("exportVoiceMix").disabled=false;}};
 $("playVoiceMix").onclick=async()=>{try{await playVoiceMix();}catch(err){stopVoiceMix();$("voiceMixStatus").textContent=err.message||"No se pudo reproducir la mezcla.";}};
 $("stopVoiceMix").onclick=stopVoiceMix;
 $("timelineUndo").onclick=undoTimeline;$("timelineRedo").onclick=redoTimeline;
 $("timelineSelectAll").onclick=selectAllTimelineClips;$("timelineClearSelection").onclick=clearTimelineSelection;
 $("timelineNudgeLeft").onclick=()=>nudgeSelectedClips(-0.5);$("timelineNudgeRight").onclick=()=>nudgeSelectedClips(0.5);
 renderVoiceTracks();refreshTimelineHistoryUI();bindClipAutomation();updateClipAutomation();bindMasterAudio();
 $("timelineZoom").addEventListener("input",e=>{const old=VOICE_TIMELINE_PPS;VOICE_TIMELINE_PPS=Number(e.target.value);$("timelineZoomValue").textContent=VOICE_TIMELINE_PPS+" px/s";renderVoiceTracks();});
 $("clipStartExact").addEventListener("change",e=>{const selected=selectedTimelineClip();if(!selected)return;const value=Number(e.target.value);if(!Number.isFinite(value)||value<0){e.target.value=selected.clip.start.toFixed(2);return;}pushTimelineHistory();selected.clip.start=Math.round(value*100)/100;renderVoiceTracks();$("voiceMixStatus").textContent="Inicio del clip ajustado con precisión.";});
}


async function runSystemDiagnostics(){
 const checks=[];const add=(name,state,detail)=>checks.push({name,state:state===true?"ok":state===false?"bad":state,detail});
 add("Base de datos local",!!window.indexedDB,"IndexedDB disponible para proyectos y recursos");
 add("Motor de audio",!!(window.AudioContext||window.webkitAudioContext),"Web Audio API para Voice y Studio");
 add("Canvas",!!document.createElement("canvas").getContext("2d"),"Procesamiento y conversión de imágenes");
 add("Service Worker",!!navigator.serviceWorker,"Instalación PWA y caché offline");
 add("WebGPU",navigator.gpu?"ok":"warn","Aceleración opcional para Enhance; se puede usar WASM como alternativa");
 add("Descompresión ZIP",typeof DecompressionStream!=="undefined"?"ok":"warn","Importación de ZIP comprimidos; los paquetes .kreova propios siguen disponibles");
 add("Conexión",navigator.onLine?"ok":"warn","Conexión necesaria para descargar el modelo IA si aún no está en caché");
 let storage="No disponible",storageState="warn";try{const q=await navigator.storage?.estimate?.();if(q){storage=`${formatBytes(q.usage||0)} usados de ${formatBytes(q.quota||0)}`;storageState=(q.quota&&q.usage/q.quota>.9)?"warn":"ok";}}catch(_){}add("Almacenamiento",storageState,storage);
 const grid=$("systemDiagnosticGrid");if(grid)grid.innerHTML=checks.map(c=>`<div class="diagnostic-item" data-state="${c.state}"><strong>${c.state==="ok"?"Disponible":c.state==="warn"?"Opcional / revisar":"No disponible"} · ${safe(c.name)}</strong><small>${safe(c.detail)}</small></div>`).join("");
 const failed=checks.filter(c=>c.state==="bad");const warnings=checks.filter(c=>c.state==="warn");const summary=$("systemDiagnosticSummary");if(summary)summary.textContent=failed.length?`${failed.length} capacidad(es) no disponible(s); ${warnings.length} aviso(s). Algunas funciones pueden usar alternativas o quedar deshabilitadas.`:warnings.length?`Capacidades principales disponibles con ${warnings.length} aviso(s) opcional(es). Las funciones principales pueden continuar.`:"Capacidades principales comprobadas. La disponibilidad de funciones avanzadas depende del navegador y del dispositivo.";
}
const KREOVA_PREFS_KEY="kreova-user-preferences-v1";
const DEFAULT_PREFS={theme:"dark",accent:"cyan",density:"comfortable",textScale:100,reducedMotion:false,workspacePreset:"balanced"};
function readPreferences(){try{const value=JSON.parse(localStorage.getItem(KREOVA_PREFS_KEY)||"null");return {...DEFAULT_PREFS,...(value&&typeof value==="object"?value:{})};}catch(_){return {...DEFAULT_PREFS};}}
let kreovaPreferences=readPreferences();
function applyPreferences(prefs=kreovaPreferences){const root=document.documentElement;const resolvedTheme=prefs.theme==="system"?(window.matchMedia&&window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"):prefs.theme;root.dataset.theme=resolvedTheme;root.dataset.accent=prefs.accent;root.dataset.density=prefs.density;root.style.setProperty("--user-scale",String(Math.max(90,Math.min(120,Number(prefs.textScale)||100))/100));root.classList.toggle("reduce-motion",!!prefs.reducedMotion);const themeMeta=document.querySelector('meta[name="theme-color"]');if(themeMeta)themeMeta.content=resolvedTheme==="light"?"#eef2f8":"#090d18";}
function syncPreferencesForm(){const p=kreovaPreferences;$("prefTheme").value=p.theme;$("prefAccent").value=p.accent;$("prefDensity").value=p.density;$("prefTextScale").value=p.textScale;$("prefTextScaleValue").textContent=p.textScale+"%";$("prefReducedMotion").checked=!!p.reducedMotion;$("prefWorkspacePreset").value=p.workspacePreset;}
function readPreferencesForm(){return {theme:$("prefTheme").value,accent:$("prefAccent").value,density:$("prefDensity").value,textScale:Number($("prefTextScale").value),reducedMotion:$("prefReducedMotion").checked,workspacePreset:$("prefWorkspacePreset").value};}
function savePreferences(){kreovaPreferences=readPreferencesForm();try{localStorage.setItem(KREOVA_PREFS_KEY,JSON.stringify(kreovaPreferences));applyPreferences();toast("Preferencias guardadas en este dispositivo.");}catch(e){toast("No se pudieron guardar las preferencias: almacenamiento no disponible.");}}
function applyWorkspacePreset(preset=kreovaPreferences.workspacePreset){const ids=["voiceView","studioView","convertView","enhanceView"];ids.forEach(id=>{const view=$(id);if(!view)return;view.querySelectorAll(".workspace-accordion").forEach((panel,i)=>{if(preset==="expanded")panel.open=true;else if(preset==="focus")panel.open=false;else panel.open=panel.dataset.defaultOpen==="true";});const panels=[...view.querySelectorAll(".workspace-accordion")];try{localStorage.setItem(`kreova-workspace-layout-v1:${id}`,JSON.stringify(panels.map((panel,index)=>({index,open:panel.open}))));}catch(_){}});toast("Distribución aplicada a los espacios de trabajo.");}
function initPreferences(){applyPreferences();syncPreferencesForm();$("openPreferences").onclick=()=>{$("preferencesDialog").showModal();syncPreferencesForm();};$("closePreferences").onclick=()=>$("preferencesDialog").close();$("prefTextScale").oninput=()=>$("prefTextScaleValue").textContent=$("prefTextScale").value+"%";["prefTheme","prefAccent","prefDensity","prefTextScale","prefReducedMotion"].forEach(id=>$(id).addEventListener("change",()=>applyPreferences({...kreovaPreferences,...readPreferencesForm()})));$("savePreferences").onclick=()=>{savePreferences();$("preferencesDialog").close();};$("resetPreferences").onclick=()=>{kreovaPreferences={...DEFAULT_PREFS};syncPreferencesForm();applyPreferences();try{localStorage.setItem(KREOVA_PREFS_KEY,JSON.stringify(kreovaPreferences));}catch(_){}toast("Preferencias restablecidas.");};$("applyWorkspacePreset").onclick=()=>{kreovaPreferences.workspacePreset=$("prefWorkspacePreset").value;try{localStorage.setItem(KREOVA_PREFS_KEY,JSON.stringify(kreovaPreferences));}catch(_){}applyWorkspacePreset();};$("exportPreferences").onclick=()=>{const blob=new Blob([JSON.stringify(kreovaPreferences,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="KREOVA-preferencias.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};$("importPreferences").onclick=()=>$("preferencesFile").click();$("preferencesFile").onchange=async e=>{const file=e.target.files?.[0];if(!file)return;try{const data=JSON.parse(await file.text());if(!data||typeof data!=="object"||! ["dark","light","system"].includes(data.theme)||! ["cyan","blue","violet","green","orange"].includes(data.accent)||! ["comfortable","compact"].includes(data.density))throw Error("El archivo no contiene preferencias KREOVA válidas.");kreovaPreferences={...DEFAULT_PREFS,...data,textScale:Math.max(90,Math.min(120,Number(data.textScale)||100)),reducedMotion:!!data.reducedMotion};syncPreferencesForm();applyPreferences();localStorage.setItem(KREOVA_PREFS_KEY,JSON.stringify(kreovaPreferences));toast("Preferencias importadas.");}catch(err){toast(err.message||"No se pudo importar el archivo.");}finally{e.target.value="";}};}

async function init(){
initPreferences();try{db=await openDB();}catch(e){console.error(e);toast("No se pudo iniciar IndexedDB.");return;}await render();
try{studioProjectId=localStorage.getItem("kreova-studio-project");}catch(_){}
$("newProjectHero").onclick=$("newProjectPage").onclick=()=>$("projectDialog").showModal();$("viewProjects").onclick=$("allProjects").onclick=()=>showView("projects");$("closeDialog").onclick=$("cancelDialog").onclick=()=>$("projectDialog").close();
$("projectForm").onsubmit=async e=>{e.preventDefault();const name=$("projectName").value.trim(),now=Date.now();if(!name)return;await putProject({id:uid(),name,type:$("projectType").value,createdAt:now,updatedAt:now,version:1,content:{timeline:[],assets:[],notes:""}});$("projectDialog").close();$("projectForm").reset();await render();toast("Proyecto creado.");};
$("importProject").onclick=()=>$("importFile").click();$("importFile").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{await importPackage(f);}catch(err){toast(err.message||"No se pudo importar el paquete.");}finally{$("importFile").value="";}};
$("projectSearch").oninput=render;$("closeWorkspace").onclick=()=>{$("workspace").classList.add("hidden");$("allProjectList").classList.remove("hidden");activeProjectId=null;};
$("addAssets").onclick=()=>$("assetFiles").click();$("assetFiles").onchange=e=>{if(e.target.files.length)addFiles([...e.target.files]);e.target.value="";};
$("exportWorkspace").onclick=()=>activeProjectId&&exportProject(activeProjectId);
$("saveStudioNow").onclick=$("studioSaveButton").onclick=()=>saveStudioSession(true);$("exportStudioBackup").onclick=async()=>{const p=await ensureStudioProject();await saveStudioSession(false);await exportProject(p.id,"kreova");};$("openStudioFromProjects").onclick=$("studioProjectsButton").onclick=()=>showView("studio");updateStorageMeter();
document.addEventListener("click",async e=>{const open=e.target.closest("[data-open]")?.dataset.open,dup=e.target.closest("[data-duplicate]")?.dataset.duplicate,ren=e.target.closest("[data-rename]")?.dataset.rename,ex=e.target.closest("[data-export]")?.dataset.export,exzip=e.target.closest("[data-export-zip]")?.dataset.exportZip,del=e.target.closest("[data-delete]")?.dataset.delete,ra=e.target.closest("[data-remove-asset]")?.dataset.removeAsset,da=e.target.closest("[data-download-asset]")?.dataset.downloadAsset;try{if(open){showView("projects");await openWorkspace(open);}if(dup)await duplicateProject(dup);if(ren)await renameProject(ren);if(ex)await exportProject(ex,"kreova");if(exzip)await exportProject(exzip,"zip");if(del&&confirm("¿Eliminar el proyecto y todos sus recursos locales?")){await removeProject(del);await render();toast("Proyecto eliminado.");}if(ra){await removeAsset(ra);await renderAssets();await render();toast("Recurso quitado.");}if(da)await downloadAsset(da);}catch(err){console.error(err);toast(err.message||"No se pudo completar la acción.");}});
document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>showView(b.dataset.view));document.querySelectorAll("[data-open-view]").forEach(b=>{b.onclick=()=>showView(b.dataset.openView);b.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();showView(b.dataset.openView);}};});document.querySelectorAll("[data-module]").forEach(b=>b.onclick=()=>toast("Este módulo se incorporará en una próxima fase."));
 document.querySelectorAll(".feature-category").forEach(group=>group.addEventListener("toggle",()=>{if(group.open)document.querySelectorAll(".feature-category[open]").forEach(other=>{if(other!==group)other.open=false;});}));
 function revealWorkspaceNode(node){if(!node)return;let parent=node.parentElement;while(parent){if(parent.tagName==="DETAILS")parent.open=true;parent=parent.parentElement;}}
 document.querySelectorAll(".feature-launch").forEach(btn=>btn.addEventListener("click",()=>{
  const view=btn.dataset.featureView||"home",action=btn.dataset.featureAction,target=btn.dataset.featureTarget;
  showView(view);
  requestAnimationFrame(()=>{
   if(action){const control=$(action);if(control){revealWorkspaceNode(control);if(control.disabled){toast("Primero carga o selecciona un archivo para utilizar esta función.");control.scrollIntoView({behavior:"smooth",block:"center"});}else control.click();}else toast("Esta función no está disponible en esta pantalla.");}
   else if(target){const node=$(target);if(node){revealWorkspaceNode(node);node.scrollIntoView({behavior:"smooth",block:"center"});}else toast("El panel solicitado no está disponible.");}
   else window.scrollTo({top:0,behavior:"smooth"});
  });
 }));
 document.querySelectorAll("[data-workspace-target]").forEach(btn=>btn.addEventListener("click",()=>{const node=$(btn.dataset.workspaceTarget);if(!node)return;revealWorkspaceNode(node);node.scrollIntoView({behavior:"smooth",block:"center"});}));
 // Workspace layouts: remember each module's panel arrangement without forcing a single open panel.
 const viewIds=["voiceView","studioView","convertView","enhanceView"];
 const viewStorageKey=id=>`kreova-workspace-layout-v1:${id}`;
 function workspacePanels(view){return [...view.querySelectorAll(".workspace-accordion")];}
 function saveWorkspaceLayout(view){try{const panels=workspacePanels(view);localStorage.setItem(viewStorageKey(view.id),JSON.stringify(panels.map((panel,index)=>({index,open:panel.open}))));}catch(error){console.warn("KREOVA: no se pudo guardar la distribución",error);}}
 function restoreWorkspaceLayout(view){try{const saved=JSON.parse(localStorage.getItem(viewStorageKey(view.id))||"null");if(!Array.isArray(saved))return;workspacePanels(view).forEach((panel,index)=>{const item=saved.find(x=>x&&x.index===index);if(item&&typeof item.open==="boolean")panel.open=item.open;});}catch(error){console.warn("KREOVA: distribución guardada no disponible",error);}}
 viewIds.forEach(id=>{const view=$(id);if(!view)return;workspacePanels(view).forEach(panel=>panel.dataset.defaultOpen=panel.open?"true":"false");restoreWorkspaceLayout(view);workspacePanels(view).forEach(panel=>panel.addEventListener("toggle",()=>saveWorkspaceLayout(view)));const tools=view.querySelector(".workspace-view-tools");if(!tools)return;tools.querySelector("[data-view-expand]")?.addEventListener("click",()=>{workspacePanels(view).forEach(panel=>panel.open=true);saveWorkspaceLayout(view);});tools.querySelector("[data-view-collapse]")?.addEventListener("click",()=>{workspacePanels(view).forEach(panel=>panel.open=false);saveWorkspaceLayout(view);});tools.querySelector("[data-view-reset]")?.addEventListener("click",()=>{workspacePanels(view).forEach(panel=>panel.open=panel.dataset.defaultOpen==="true");saveWorkspaceLayout(view);toast("Distribución del módulo restablecida.");});});
 $("menuButton").onclick=()=>$("sidebar").classList.toggle("open");
$("imageInput").onchange=e=>loadImageFile(e.target.files[0]);
$("outputWidth").oninput=()=>syncImageDimensions("width");
$("outputHeight").oninput=()=>syncImageDimensions("height");
$("keepRatio").onchange=()=>{if($("keepRatio").checked)syncImageDimensions("width");};
$("outputQuality").oninput=()=>$("qualityValue").textContent=$("outputQuality").value+"%";
$("convertImage").onclick=convertSelectedImage;
$("downloadConverted").onclick=downloadConvertedImage;
const drop=$("imageDrop");["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add("dragover");}));["dragleave","drop"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.remove("dragover");}));drop.addEventListener("drop",e=>loadImageFile(e.dataTransfer.files[0]));
$("refreshSystemDiagnostics").onclick=runSystemDiagnostics;runSystemDiagnostics();
// KREOVA Voice events
initVoice();
await restoreStudioSession();updateStorageMeter();
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"&&voiceTracks.length)saveStudioSession(false);});window.addEventListener("pagehide",()=>{if(voiceTracks.length)saveStudioSession(false);});
// KREOVA Enhance events
$("enhanceInput").onchange=e=>{loadEnhanceFile(e.target.files[0],"Galería Android");e.target.value="";};
$("enhanceFileInput").onchange=e=>{loadEnhanceFile(e.target.files[0],"Selector de archivos");e.target.value="";};
$("pickEnhanceGallery").onclick=()=>$("enhanceInput").click();
$("pickEnhanceFile").onclick=()=>$("enhanceFileInput").click();
$("downloadAiModel").onclick=async()=>{const b=$("downloadAiModel");b.disabled=true;try{await fetchAiModel();aiStatus("Modelo IA descargado y guardado en este dispositivo.");toast("Modelo IA listo para usar localmente.");}catch(e){console.error("KREOVA model download:",e);aiStatus(e.message||"No se pudo descargar el modelo.",true);}finally{b.disabled=false;}};
$("runEnhance").onclick=enhanceSelected;$("downloadEnhanced").onclick=downloadEnhanced;
$("enhancePreset").onchange=()=>{const presets={photo:[20,15,0,100],denoise:[12,65,5,100],detail:[65,5,0,110],illustration:[35,8,0,115]};const v=presets[$("enhancePreset").value];["enhanceSharp","enhanceDenoise","enhanceLight","enhanceColor"].forEach((id,i)=>{$(id).value=v[i];$(id+"Val").textContent=i===2?String(v[i]):v[i]+"%";});};
["enhanceSharp","enhanceDenoise","enhanceLight","enhanceColor"].forEach(id=>$(id).oninput=()=>{$(id+"Val").textContent=id==="enhanceLight"?$(id).value:$(id).value+"%";});
const edrop=$("enhanceDrop");["dragenter","dragover"].forEach(ev=>edrop.addEventListener(ev,e=>{e.preventDefault();edrop.classList.add("dragover");}));["dragleave","drop"].forEach(ev=>edrop.addEventListener(ev,e=>{e.preventDefault();edrop.classList.remove("dragover");}));edrop.addEventListener("drop",e=>loadEnhanceFile(e.dataTransfer.files[0]));
getCachedModel().then(m=>{if(m)$("aiModelStatus").textContent="Modelo IA guardado en este dispositivo · listo";}).catch(()=>{});
// PWA: instalación y estado de conexión. No modifica ni reinicializa IndexedDB.
if("serviceWorker" in navigator && location.protocol.startsWith("http")){
 navigator.serviceWorker.register("./sw.js?v=1.7.0",{updateViaCache:"none"}).then(reg=>{
  reg.update().catch(()=>{});
  reg.addEventListener("updatefound",()=>{
   const worker=reg.installing;if(!worker)return;
   worker.addEventListener("statechange",()=>{
    if(worker.state==="installed"&&navigator.serviceWorker.controller){worker.postMessage({type:"SKIP_WAITING"});}
   });
  });
 }).catch(err=>console.warn("KREOVA: no se pudo actualizar el Service Worker",err));
 navigator.serviceWorker.addEventListener("controllerchange",()=>{
  if(!window.__kreovaReloading){window.__kreovaReloading=true;location.reload();}
 });
}
const installButton=$("installApp");
let installPrompt=null;
window.addEventListener("beforeinstallprompt",event=>{event.preventDefault();installPrompt=event;if(installButton)installButton.classList.remove("hidden");});
if(installButton)installButton.onclick=async()=>{if(!installPrompt){toast("Usa el menú del navegador y selecciona Instalar aplicación o Añadir a pantalla de inicio.");return;}installPrompt.prompt();const choice=await installPrompt.userChoice;installPrompt=null;installButton.classList.add("hidden");if(choice?.outcome==="accepted")toast("Instalación de KREOVA aceptada.");};
window.addEventListener("appinstalled",()=>{if(installButton)installButton.classList.add("hidden");toast("KREOVA quedó instalada en este dispositivo.");});
function updateConnectionStatus(){const status=$("connectionStatus");if(!status)return;status.innerHTML=navigator.onLine?'<i></i> Tus archivos permanecen en tu dispositivo':'<i class="offline-dot"></i> Sin conexión · modo local';}
window.addEventListener("online",updateConnectionStatus);window.addEventListener("offline",updateConnectionStatus);updateConnectionStatus();
}
document.addEventListener("DOMContentLoaded",init);
/* KREOVA Voice multitrack timeline */
let voiceTracks=[],voiceTrackId=0,voiceClipId=0,voiceTimelineUndo=[],voiceTimelineRedo=[],voiceSelectedClips=new Set(),voiceMixContext=null,voiceMixMaster=null,voiceMixSources=[],voiceMixStartedAt=0,voiceMixTimer=null,voiceMixPosition=0,masterMeterTimer=null,masterMeterAnalyser=null,voiceMixTrackEQ=new Map(),voiceMixTrackFX=new Map();
let VOICE_TIMELINE_PPS=60;
function snapTimelineTime(value){if(!$("timelineSnap")?.checked)return Math.max(0,value);const step=Number($("timelineSnapStep")?.value||0.1);return Math.max(0,Math.round(value/step)*step);}
function voiceTimelineDuration(){return Math.max(15,...voiceTracks.flatMap(t=>t.clips.map(c=>c.start+c.outPoint-c.inPoint)));}
function timelineSnapshot(){return voiceTracks.map(t=>({...t,eq:{...(t.eq||{})},effects:{...(t.effects||{})},clips:t.clips.map(c=>({...c,envelope:(c.envelope||null)?.map(p=>({...p}))||null,panEnvelope:(c.panEnvelope||null)?.map(p=>({...p}))||null}))}));}
function pushTimelineHistory(){voiceTimelineUndo.push(timelineSnapshot());if(voiceTimelineUndo.length>50)voiceTimelineUndo.shift();voiceTimelineRedo=[];refreshTimelineHistoryUI();}
function refreshTimelineHistoryUI(){
 const set=(id,disabled)=>{const el=$(id);if(el)el.disabled=disabled;};
 set("timelineUndo",!voiceTimelineUndo.length);set("timelineRedo",!voiceTimelineRedo.length);
 set("timelineSelectAll",!voiceTracks.some(t=>t.clips.length));set("timelineClearSelection",!voiceSelectedClips.size);
 set("timelineNudgeLeft",!voiceSelectedClips.size);set("timelineNudgeRight",!voiceSelectedClips.size);
}
function restoreTimelineSnapshot(snapshot){voiceTracks=snapshot.map(t=>({...t,eq:{...(t.eq||{})},effects:{...(t.effects||{})},clips:t.clips.map(c=>({...c,envelope:(c.envelope||null)?.map(p=>({...p}))||null,panEnvelope:(c.panEnvelope||null)?.map(p=>({...p}))||null}))}));const valid=new Set(voiceTracks.flatMap(t=>t.clips.map(c=>`${t.id}:${c.id}`)));voiceSelectedClips=new Set([...voiceSelectedClips].filter(k=>valid.has(k)));renderVoiceTracks();voiceTracks.forEach(t=>{updateLiveTrackEQ(t);updateLiveTrackFX(t);});refreshTimelineHistoryUI();}
function undoTimeline(){if(!voiceTimelineUndo.length)return;voiceTimelineRedo.push(timelineSnapshot());restoreTimelineSnapshot(voiceTimelineUndo.pop());$("voiceMixStatus").textContent="Edición de línea de tiempo deshecha.";}
function redoTimeline(){if(!voiceTimelineRedo.length)return;voiceTimelineUndo.push(timelineSnapshot());restoreTimelineSnapshot(voiceTimelineRedo.pop());$("voiceMixStatus").textContent="Edición de línea de tiempo restaurada.";}
function selectAllTimelineClips(){voiceSelectedClips=new Set(voiceTracks.flatMap(t=>t.clips.map(c=>`${t.id}:${c.id}`)));renderVoiceTracks();}
function clearTimelineSelection(){voiceSelectedClips.clear();renderVoiceTracks();}
function nudgeSelectedClips(delta){if(!voiceSelectedClips.size)return;pushTimelineHistory();for(const t of voiceTracks)for(const c of t.clips)if(voiceSelectedClips.has(`${t.id}:${c.id}`))c.start=Math.max(0,c.start+delta);renderVoiceTracks();$("voiceMixStatus").textContent=`Selección movida ${Math.abs(delta).toFixed(1)} segundos ${delta<0?"a la izquierda":"a la derecha"}.`;}
function selectedTimelineClip(){
 const key=[...voiceSelectedClips][0];if(!key)return null;const [tid,cid]=key.split(":").map(Number),track=voiceTracks.find(t=>t.id===tid),clip=track?.clips.find(c=>c.id===cid);return track&&clip?{track,clip}:null;
}
function normalizedEnvelope(clip){
 const points=Array.isArray(clip.envelope)&&clip.envelope.length>=2?clip.envelope:[{x:0,y:1},{x:1,y:1}];
 return points.map(p=>({x:Math.max(0,Math.min(1,Number(p.x)||0)),y:Math.max(0,Math.min(2,Number(p.y)||0))})).sort((a,b)=>a.x-b.x);
}
function envelopeValue(points,x){if(x<=points[0].x)return points[0].y;for(let i=1;i<points.length;i++){if(x<=points[i].x){const a=points[i-1],b=points[i],f=(x-a.x)/Math.max(.000001,b.x-a.x);return a.y+(b.y-a.y)*f;}}return points[points.length-1].y;}
function envelopeMarkup(clip){const pts=normalizedEnvelope(clip),poly=pts.map(p=>`${(p.x*100).toFixed(2)},${(30-p.y*15).toFixed(2)}`).join(' ');return `<svg class="clip-envelope" viewBox="0 0 100 30" preserveAspectRatio="none" data-envelope="${clip.id}" aria-label="Envolvente de volumen"> <polyline points="${poly}"/>${pts.map((p,i)=>`<circle data-env-point="${i}" cx="${(p.x*100).toFixed(2)}" cy="${(30-p.y*15).toFixed(2)}" r="2.1"/>`).join('')}</svg>`;}
function envelopeCurve(clip,level,duration,fadeIn,fadeOut){const pts=normalizedEnvelope(clip),n=128,curve=new Float32Array(n);for(let i=0;i<n;i++){const x=i/(n-1),t=x*duration;let fade=1;if(fadeIn>0&&t<fadeIn)fade=Math.min(fade,t/fadeIn);if(fadeOut>0&&t>duration-fadeOut)fade=Math.min(fade,(duration-t)/fadeOut);curve[i]=Math.max(0,level*envelopeValue(pts,x)*fade);}return curve;}
function scheduleClipGain(gain,clip,track,when){const duration=clip.outPoint-clip.inPoint,level=(track.volume/100)*(clip.volume??100)/100,fi=Math.min(clip.fadeIn??0,duration/2),fo=Math.min(clip.fadeOut??0,duration/2);gain.gain.setValueAtTime(0,when);gain.gain.setValueCurveAtTime(envelopeCurve(clip,level,duration,fi,fo),when,duration);}
function clipPanValue(clip){return Math.max(-1,Math.min(1,Number(clip.pan)||0));}
function normalizedPanEnvelope(clip){const points=Array.isArray(clip.panEnvelope)&&clip.panEnvelope.length>=2?clip.panEnvelope:[{x:0,y:clipPanValue(clip)},{x:1,y:clipPanValue(clip)}];return points.map(p=>({x:Math.max(0,Math.min(1,Number(p.x)||0)),y:Math.max(-1,Math.min(1,Number(p.y)||0))})).sort((a,b)=>a.x-b.x);}
function panEnvelopeValue(points,x){if(x<=points[0].x)return points[0].y;for(let i=1;i<points.length;i++){if(x<=points[i].x){const a=points[i-1],b=points[i],f=(x-a.x)/Math.max(.000001,b.x-a.x);return a.y+(b.y-a.y)*f;}}return points[points.length-1].y;}
function panEnvelopeMarkup(clip){const pts=normalizedPanEnvelope(clip),poly=pts.map(p=>`${(p.x*100).toFixed(2)},${(11-p.y*9).toFixed(2)}`).join(' ');return `<svg class="clip-pan-envelope" viewBox="0 0 100 22" preserveAspectRatio="none" data-pan-envelope="${clip.id}" aria-label="Automatización panorámica"><line class="pan-center" x1="0" y1="11" x2="100" y2="11"/><polyline points="${poly}"/>${pts.map((p,i)=>`<circle data-pan-point="${i}" cx="${(p.x*100).toFixed(2)}" cy="${(11-p.y*9).toFixed(2)}" r="2.3"/>`).join('')}</svg>`;}
function scheduleClipPan(panner,clip,when,duration){const pts=normalizedPanEnvelope(clip),curve=new Float32Array(128);for(let i=0;i<curve.length;i++)curve[i]=panEnvelopeValue(pts,i/(curve.length-1));panner.pan.setValueCurveAtTime(curve,when,duration);}
function panLabel(value){const v=Math.round(value*100);return v===0?'Centro':v<0?`Izquierda ${Math.abs(v)}%`:`Derecha ${v}%`; }
function bindEnvelopeEditor(svg,track,clip){let drag=null,longPress=null;const pointFromEvent=e=>{const r=svg.getBoundingClientRect(),x=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y=Math.max(0,Math.min(2,(r.bottom-e.clientY)/r.height*2));return {x,y};};
 svg.addEventListener('pointerdown',e=>{e.stopPropagation();e.preventDefault();const idx=e.target.dataset.envPoint;pushTimelineHistory();let pts=normalizedEnvelope(clip);if(idx!==undefined){drag=Number(idx);svg.setPointerCapture(e.pointerId);}else{const p=pointFromEvent(e);pts.push(p);pts.sort((a,b)=>a.x-b.x);clip.envelope=pts;drag=pts.indexOf(p);renderVoiceTracks();const fresh=document.querySelector(`.voice-timeline-clip[data-track-id="${track.id}"][data-clip-id="${clip.id}"] .clip-envelope`);if(fresh){fresh.setPointerCapture(e.pointerId);bindEnvelopeEditor(fresh,track,clip);}return;} });
 svg.addEventListener('pointermove',e=>{if(drag===null)return;const pts=normalizedEnvelope(clip),p=pointFromEvent(e);if(drag===0)p.x=0;else if(drag===pts.length-1)p.x=1;else p.x=Math.max(pts[drag-1].x+.005,Math.min(pts[drag+1].x-.005,p.x));pts[drag]=p;clip.envelope=pts;const line=svg.querySelector('polyline');line.setAttribute('points',pts.map(v=>`${(v.x*100).toFixed(2)},${(30-v.y*15).toFixed(2)}`).join(' '));svg.querySelectorAll('circle').forEach((c,i)=>{c.setAttribute('cx',pts[i].x*100);c.setAttribute('cy',30-pts[i].y*15);});});
 const finish=()=>{if(drag!==null)scheduleStudioAutosave();drag=null;};svg.addEventListener('pointerup',finish);svg.addEventListener('pointercancel',finish);
 svg.addEventListener('contextmenu',e=>{const idx=e.target.dataset.envPoint;if(idx===undefined)return;e.preventDefault();const pts=normalizedEnvelope(clip);if(pts.length<=2)return;pushTimelineHistory();pts.splice(Number(idx),1);clip.envelope=pts;renderVoiceTracks();});
}
function bindPanEnvelopeEditor(svg,track,clip){let drag=null;const pointFromEvent=e=>{const r=svg.getBoundingClientRect(),x=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y=Math.max(-1,Math.min(1,(11-(e.clientY-r.top)/r.height*22)/9));return {x,y};};
 svg.addEventListener('pointerdown',e=>{e.stopPropagation();e.preventDefault();pushTimelineHistory();let pts=normalizedPanEnvelope(clip);const idx=e.target.dataset.panPoint;if(idx!==undefined){drag=Number(idx);svg.setPointerCapture(e.pointerId);}else{const point=pointFromEvent(e);pts.push(point);pts.sort((a,b)=>a.x-b.x);clip.panEnvelope=pts;drag=pts.indexOf(point);renderVoiceTracks();const fresh=document.querySelector(`.voice-timeline-clip[data-track-id="${track.id}"][data-clip-id="${clip.id}"] .clip-pan-envelope`);if(fresh){fresh.setPointerCapture(e.pointerId);bindPanEnvelopeEditor(fresh,track,clip);}return;}});
 svg.addEventListener('pointermove',e=>{if(drag===null)return;const pts=normalizedPanEnvelope(clip),point=pointFromEvent(e);if(drag===0)point.x=0;else if(drag===pts.length-1)point.x=1;else point.x=Math.max(pts[drag-1].x+.005,Math.min(pts[drag+1].x-.005,point.x));pts[drag]=point;clip.panEnvelope=pts;const line=svg.querySelector('polyline:not(.pan-center)');line.setAttribute('points',pts.map(v=>`${(v.x*100).toFixed(2)},${(11-v.y*9).toFixed(2)}`).join(' '));svg.querySelectorAll('circle').forEach((c,i)=>{c.setAttribute('cx',pts[i].x*100);c.setAttribute('cy',11-pts[i].y*9);});});
 const finish=()=>{if(drag!==null)scheduleStudioAutosave();drag=null;};svg.addEventListener('pointerup',finish);svg.addEventListener('pointercancel',finish);svg.addEventListener('contextmenu',e=>{const idx=e.target.dataset.panPoint;if(idx===undefined)return;e.preventDefault();const pts=normalizedPanEnvelope(clip);if(pts.length<=2)return;pushTimelineHistory();pts.splice(Number(idx),1);clip.panEnvelope=pts;renderVoiceTracks();});
}
function updateClipAutomation(){
 const selected=selectedTimelineClip(),ids=["clipGain","clipFadeIn","clipFadeOut","clipPan"];$("resetClipPanEnvelope").disabled=!selected;
 const name=$("clipAutomationName");if(!selected){name.textContent="Selecciona un clip en la línea de tiempo";ids.forEach(id=>$(id).disabled=true);$("resetClipEnvelope").disabled=true;$("clipStartExact").disabled=true;$("clipStartExact").value="0";return;}
 const {track,clip}=selected;clip.volume??=100;clip.fadeIn??=0;clip.fadeOut??=0;clip.pan??=0;
 $("clipStartExact").disabled=false;$("resetClipEnvelope").disabled=false;$("clipStartExact").value=clip.start.toFixed(2);
 name.textContent=track.name+" · clip "+clip.id;
 $("clipGain").disabled=$("clipFadeIn").disabled=$("clipFadeOut").disabled=$("clipPan").disabled=false;
 $("clipGain").value=clip.volume;$("clipFadeIn").value=Math.min(5,clip.fadeIn);$("clipFadeOut").value=Math.min(5,clip.fadeOut);
 $("clipGainValue").textContent=clip.volume+"%";$("clipFadeInValue").textContent=clip.fadeIn.toFixed(1)+" s";$("clipFadeOutValue").textContent=clip.fadeOut.toFixed(1)+" s";$("clipPan").value=Math.round(clip.pan*100);$("clipPanValue").textContent=panLabel(clip.pan);
}
function bindClipAutomation(){
 $("resetClipPanEnvelope").addEventListener("click",()=>{const selected=selectedTimelineClip();if(!selected)return;pushTimelineHistory();selected.clip.panEnvelope=[{x:0,y:clipPanValue(selected.clip)},{x:1,y:clipPanValue(selected.clip)}];renderVoiceTracks();});
 $("resetClipEnvelope").addEventListener("click",()=>{const selected=selectedTimelineClip();if(!selected)return;pushTimelineHistory();selected.clip.envelope=[{x:0,y:1},{x:1,y:1}];renderVoiceTracks();});
 for(const [id,prop,out,suffix] of [["clipGain","volume","clipGainValue","%"],["clipFadeIn","fadeIn","clipFadeInValue"," s"],["clipFadeOut","fadeOut","clipFadeOutValue"," s"],["clipPan","pan","clipPanValue","pan"]]){
  const el=$(id);el.addEventListener("pointerdown",()=>{if(selectedTimelineClip())pushTimelineHistory();},{once:false});
  el.addEventListener("input",()=>{const selected=selectedTimelineClip();if(!selected)return;let value=Number(el.value);if(prop==="pan")value=Math.max(-1,Math.min(1,value/100));else if(prop!=="volume")value=Math.min(value,(selected.clip.outPoint-selected.clip.inPoint)/2);selected.clip[prop]=value;$(out).textContent=prop==="pan"?panLabel(value):value+(suffix==="%"?suffix:value.toFixed(1)+suffix);scheduleStudioAutosave();const node=document.querySelector(`.voice-timeline-clip[data-track-id="${selected.track.id}"][data-clip-id="${selected.clip.id}"]`);if(node&&prop!=="volume"){node.querySelector(prop==="fadeIn"?".clip-fade-overlay.fade-in-overlay":".clip-fade-overlay.fade-out-overlay")?.style.setProperty("width",`${Math.min(50,value/(selected.clip.outPoint-selected.clip.inPoint)*100)}%`);const label=node.querySelector(prop==="fadeIn"?".fade-in-label":".fade-out-label");if(label){label.style.width=`${Math.min(50,value/(selected.clip.outPoint-selected.clip.inPoint)*100)}%`;label.textContent=value>0?(prop==="fadeIn"?"IN":"OUT"):"";}}});
 }
}
function clipWaveformMarkup(clip){
 const buffer=clip.buffer,start=Math.max(0,Math.floor(clip.inPoint*buffer.sampleRate)),end=Math.min(buffer.length,Math.floor(clip.outPoint*buffer.sampleRate)),span=Math.max(1,end-start),points=[];
 const channel=buffer.getChannelData(0),count=120;
 for(let i=0;i<count;i++){const a=start+Math.floor(i*span/count),b=Math.min(end,start+Math.floor((i+1)*span/count));let peak=0;for(let j=a;j<Math.max(a+1,b);j+=Math.max(1,Math.floor((b-a)/24)))peak=Math.max(peak,Math.abs(channel[Math.min(end-1,j)]||0));points.push(`${(i/(count-1)*100).toFixed(2)},${(15-peak*12).toFixed(2)}`);}
 const fi=Math.min(clip.fadeIn||0,span/buffer.sampleRate/2),fo=Math.min(clip.fadeOut||0,span/buffer.sampleRate/2),duration=span/buffer.sampleRate;
 const left=(fi/duration*100).toFixed(2),right=(fo/duration*100).toFixed(2);
 return `<svg class="clip-waveform" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points.join(' ')}"/><polyline class="wave-mirror" points="${points.map(v=>{const [x,y]=v.split(',');return `${x},${(30-Number(y)).toFixed(2)}`;}).join(' ')}"/></svg><span class="clip-fade-overlay fade-in-overlay" style="width:${left}%"></span><span class="clip-fade-overlay fade-out-overlay" style="width:${right}%"></span>`;
}
function renderVoiceTracks(){
 const host=$("voiceTrackList"),ruler=$("voiceTimelineRuler");if(!host||!ruler)return;
 const total=voiceTimelineDuration(),width=Math.ceil(total*VOICE_TIMELINE_PPS);
 ruler.style.width=width+"px";ruler.innerHTML='<span>Tiempo (s)</span>'+Array.from({length:Math.ceil(total/5)+1},(_,i)=>`<i class="timeline-tick" style="left:${i*5*VOICE_TIMELINE_PPS}px">${i*5}s</i>`).join("");
 if(!voiceTracks.length){host.innerHTML='<p class="helper">Añade archivos de audio para comenzar una mezcla multipista.</p>';$("exportVoiceMix").disabled=$("playVoiceMix").disabled=true;scheduleStudioAutosave();return;}
 host.style.width=width+"px";
 host.innerHTML=voiceTracks.map(t=>`<div class="voice-track ${t.muted?'muted':''}" data-track="${t.id}">
  <div class="voice-track-head"><strong>${escapeVoiceText(t.name)}</strong><button class="secondary small" data-remove-track="${t.id}">Quitar pista</button></div>
  <div class="voice-track-controls"><label>Volumen</label><input type="range" min="0" max="200" value="${t.volume}" data-track-volume="${t.id}"><strong>${t.volume}%</strong></div>
  <details class="track-eq"><summary>Ecualizador paramétrico · 5 bandas</summary><div class="track-eq-grid">${[['low','Graves · 120 Hz'],['lowMid','Medios bajos · 400 Hz'],['mid','Medios · 1 kHz'],['highMid','Medios altos · 4 kHz'],['high','Agudos · 10 kHz']].map(([band,label])=>`<label>${label}<input type="range" min="-12" max="12" step="0.5" value="${Number(t.eq?.[band]||0)}" data-track-eq="${t.id}" data-eq-band="${band}"><output>${Number(t.eq?.[band]||0).toFixed(1)} dB</output></label>`).join('')}<button class="secondary small" type="button" data-eq-reset="${t.id}">Ecualizador plano</button></div></details>
  <details class="track-effects" open><summary>FX Rack · Efectos de pista</summary><div class="track-effects-grid">
   ${[['reverb','Reverb','reverbMix','Mezcla'],['delay','Delay','delayMix','Mezcla'],['chorus','Chorus','chorusMix','Mezcla'],['distortion','Distorsión','distortionMix','Mezcla']].map(([key,label,mix,labelMix])=>`<div class="fx-control"><label><input type="checkbox" data-fx-toggle="${key}" data-fx-track="${t.id}" ${t.effects?.[key]?'checked':''}> <b>${label}</b></label><label class="fx-mix">${labelMix} <output>${Number(t.effects?.[mix]??20)}%</output><input type="range" min="0" max="80" step="1" value="${Number(t.effects?.[mix]??20)}" data-fx-mix="${mix}" data-fx-track="${t.id}" data-fx-key="${key}"></label></div>`).join('')}
   <label class="fx-extra">Tiempo Delay <output>${Number(t.effects?.delayTime??280)} ms</output><input type="range" min="60" max="900" step="10" value="${Number(t.effects?.delayTime??280)}" data-fx-param="delayTime" data-fx-track="${t.id}"></label>
   <label class="fx-extra">Drive distorsión <output>${Number(t.effects?.drive??18)}</output><input type="range" min="1" max="60" value="${Number(t.effects?.drive??18)}" data-fx-param="drive" data-fx-track="${t.id}"></label>
   <button class="secondary small" type="button" data-fx-reset="${t.id}">Desactivar / restablecer FX</button>
  </div></details>
  <div class="voice-track-head"><small>${t.clips.length} clip(s) · ${t.muted?'silenciada':'activa'}</small><button class="secondary small" data-mute-track="${t.id}">${t.muted?'Activar':'Silenciar'}</button></div>
  <div class="voice-track-lane" style="width:${width}px">${t.clips.map(c=>`<div class="voice-timeline-clip ${voiceSelectedClips.has(`${t.id}:${c.id}`)?"selected":""}" data-clip-id="${c.id}" data-track-id="${t.id}" style="left:${c.start*VOICE_TIMELINE_PPS}px;width:${Math.max(24,(c.outPoint-c.inPoint)*VOICE_TIMELINE_PPS)}px">${clipWaveformMarkup(c)}${envelopeMarkup(c)}${panEnvelopeMarkup(c)}<span class="clip-fade-label fade-in-label" style="width:${Math.min(50,(c.fadeIn||0)/(c.outPoint-c.inPoint)*100)}%">${c.fadeIn>0?'IN':''}</span><span class="clip-fade-label fade-out-label" style="width:${Math.min(50,(c.fadeOut||0)/(c.outPoint-c.inPoint)*100)}%">${c.fadeOut>0?'OUT':''}</span><span class="clip-trim-handle left" data-trim="left" aria-label="Recortar inicio"></span><span class="clip-name">${escapeVoiceText(t.name)}</span><button class="clip-split" data-split-clip="${c.id}" data-split-track="${t.id}" title="Dividir clip">✂</button><span class="clip-trim-handle right" data-trim="right" aria-label="Recortar final"></span></div>`).join("")}</div>
 </div>`).join("");
 host.querySelectorAll("[data-track-volume]").forEach(el=>el.addEventListener("input",()=>{const t=voiceTracks.find(x=>x.id===Number(el.dataset.trackVolume));if(t){t.volume=Number(el.value);el.nextElementSibling.textContent=t.volume+"%";scheduleStudioAutosave();}}));
 host.querySelectorAll("[data-track-eq]").forEach(el=>{el.addEventListener("pointerdown",()=>{if(!el.dataset.historyPushed){pushTimelineHistory();el.dataset.historyPushed="1";}});el.addEventListener("change",()=>{delete el.dataset.historyPushed;});el.addEventListener("input",()=>{const t=voiceTracks.find(x=>x.id===Number(el.dataset.trackEq)),band=el.dataset.eqBand;if(!t)return;t.eq=t.eq||{};t.eq[band]=Number(el.value);el.nextElementSibling.textContent=Number(el.value).toFixed(1)+" dB";updateLiveTrackEQ(t);scheduleStudioAutosave();});});
 host.querySelectorAll("[data-eq-reset]").forEach(btn=>btn.addEventListener("click",()=>{const t=voiceTracks.find(x=>x.id===Number(btn.dataset.eqReset));if(!t)return;pushTimelineHistory();t.eq={low:0,lowMid:0,mid:0,highMid:0,high:0};renderVoiceTracks();if(voiceMixContext)updateLiveTrackEQ(t);}));
 host.querySelectorAll("[data-fx-toggle]").forEach(el=>{el.addEventListener("pointerdown",()=>pushTimelineHistory(),{once:true});el.addEventListener("change",()=>{const t=voiceTracks.find(x=>x.id===Number(el.dataset.fxTrack));if(!t)return;pushTimelineHistory();t.effects=t.effects||{};t.effects[el.dataset.fxToggle]=el.checked;updateLiveTrackFX(t);scheduleStudioAutosave();});});
 host.querySelectorAll("[data-fx-mix]").forEach(el=>{el.addEventListener("pointerdown",()=>{if(!el.dataset.historyPushed){pushTimelineHistory();el.dataset.historyPushed="1";}});el.addEventListener("change",()=>delete el.dataset.historyPushed);el.addEventListener("input",()=>{const t=voiceTracks.find(x=>x.id===Number(el.dataset.fxTrack));if(!t)return;t.effects=t.effects||{};t.effects[el.dataset.fxMix]=Number(el.value);el.previousElementSibling.textContent=el.value+"%";updateLiveTrackFX(t);scheduleStudioAutosave();});});
 host.querySelectorAll("[data-fx-param]").forEach(el=>{el.addEventListener("pointerdown",()=>{if(!el.dataset.historyPushed){pushTimelineHistory();el.dataset.historyPushed="1";}});el.addEventListener("change",()=>delete el.dataset.historyPushed);el.addEventListener("input",()=>{const t=voiceTracks.find(x=>x.id===Number(el.dataset.fxTrack));if(!t)return;t.effects=t.effects||{};t.effects[el.dataset.fxParam]=Number(el.value);el.previousElementSibling.textContent=el.dataset.fxParam==="delayTime"?el.value+" ms":el.value;updateLiveTrackFX(t);scheduleStudioAutosave();});});
 host.querySelectorAll("[data-fx-reset]").forEach(btn=>btn.addEventListener("click",()=>{const t=voiceTracks.find(x=>x.id===Number(btn.dataset.fxReset));if(!t)return;pushTimelineHistory();t.effects={reverb:false,reverbMix:25,delay:false,delayMix:20,delayTime:280,chorus:false,chorusMix:18,distortion:false,distortionMix:12,drive:18};renderVoiceTracks();updateLiveTrackFX(t);}));
 host.querySelectorAll("[data-mute-track]").forEach(el=>el.addEventListener("click",()=>{const t=voiceTracks.find(x=>x.id===Number(el.dataset.muteTrack));if(t){t.muted=!t.muted;renderVoiceTracks();}}));
 host.querySelectorAll("[data-remove-track]").forEach(el=>el.addEventListener("click",()=>{pushTimelineHistory();stopVoiceMix();voiceTracks=voiceTracks.filter(t=>t.id!==Number(el.dataset.removeTrack));renderVoiceTracks();}));
 host.querySelectorAll("[data-split-clip]").forEach(btn=>btn.addEventListener("click",()=>splitTimelineClip(Number(btn.dataset.splitTrack),Number(btn.dataset.splitClip))));
 host.querySelectorAll(".voice-timeline-clip").forEach(el=>{
  const et=voiceTracks.find(t=>t.id===Number(el.dataset.trackId)),ec=et?.clips.find(c=>c.id===Number(el.dataset.clipId)),env=el.querySelector(".clip-envelope");if(et&&ec&&env)bindEnvelopeEditor(env,et,ec);
  el.addEventListener("pointerdown",e=>{
   const track=voiceTracks.find(t=>t.id===Number(el.dataset.trackId)),clip=track?.clips.find(c=>c.id===Number(el.dataset.clipId));if(!clip)return;
   const handle=e.target.closest("[data-trim]"),mode=handle?handle.dataset.trim:"move";if(e.target.closest("button"))return;
   const key=`${track.id}:${clip.id}`;if(e.shiftKey||e.ctrlKey||e.metaKey){if(voiceSelectedClips.has(key))voiceSelectedClips.delete(key);else voiceSelectedClips.add(key);renderVoiceTracks();return;}
   if(!voiceSelectedClips.has(key)){voiceSelectedClips.clear();voiceSelectedClips.add(key);}updateClipAutomation();
   const moving=mode==="move"?voiceTracks.flatMap(t=>t.clips.filter(c=>voiceSelectedClips.has(`${t.id}:${c.id}`)).map(c=>({track:t,clip:c,start:c.start}))):[{track,clip,start:clip.start}];
   pushTimelineHistory();e.preventDefault();el.setPointerCapture(e.pointerId);const x=e.clientX,initialStart=clip.start,initialIn=clip.inPoint,initialOut=clip.outPoint;
   const move=ev=>{const delta=(ev.clientX-x)/VOICE_TIMELINE_PPS;
    if(mode==="move"){for(const item of moving)item.clip.start=snapTimelineTime(item.start+delta);}
    else if(mode==="left"){const d=Math.max(-initialIn,Math.min(initialOut-initialIn-.08,delta));clip.inPoint=initialIn+d;clip.start=Math.max(0,initialStart+d);}
    else {clip.outPoint=Math.max(clip.inPoint+.08,Math.min(clip.buffer.duration,initialOut+delta));}
    if(mode==="move"){for(const item of moving){const node=host.querySelector(`[data-track-id="${item.track.id}"][data-clip-id="${item.clip.id}"]`);if(node)node.style.left=item.clip.start*VOICE_TIMELINE_PPS+"px";}}
    else {el.style.left=clip.start*VOICE_TIMELINE_PPS+"px";el.style.width=Math.max(24,(clip.outPoint-clip.inPoint)*VOICE_TIMELINE_PPS)+"px";}
   };
   const finish=()=>{el.removeEventListener("pointermove",move);el.removeEventListener("pointerup",finish);el.removeEventListener("pointercancel",finish);renderVoiceTracks();};
   el.addEventListener("pointermove",move);el.addEventListener("pointerup",finish);el.addEventListener("pointercancel",finish);
  });
 });
 $("exportVoiceMix").disabled=!voiceTracks.length;$("playVoiceMix").disabled=!voiceTracks.length;refreshTimelineHistoryUI();updateClipAutomation();scheduleStudioAutosave();
}
function splitTimelineClip(trackId,clipId){
 const track=voiceTracks.find(t=>t.id===trackId),idx=track?.clips.findIndex(c=>c.id===clipId)??-1;if(!track||idx<0)return;
 const c=track.clips[idx],duration=c.outPoint-c.inPoint;if(duration<.16){$("voiceMixStatus").textContent="El clip es demasiado corto para dividirlo.";return;}
 pushTimelineHistory();const mid=c.inPoint+duration/2,base=normalizedEnvelope(c),slice=(a,b)=>{const values=[{x:0,y:envelopeValue(base,a)},{x:1,y:envelopeValue(base,b)},...base.filter(p=>p.x>a&&p.x<b).map(p=>({x:(p.x-a)/(b-a),y:p.y}))].sort((x,y)=>x.x-y.x);return values;},first={...c,id:++voiceClipId,outPoint:mid,envelope:slice(0,.5)},second={...c,id:++voiceClipId,start:c.start+duration/2,inPoint:mid,envelope:slice(.5,1)};
 track.clips.splice(idx,1,first,second);voiceSelectedClips.delete(`${trackId}:${clipId}`);voiceSelectedClips.add(`${trackId}:${first.id}`);voiceSelectedClips.add(`${trackId}:${second.id}`);renderVoiceTracks();$("voiceMixStatus").textContent="Clip dividido en dos fragmentos independientes. Puedes mover y recortar cada uno.";
}
function escapeVoiceText(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
async function addVoiceTrackFiles(fileList){
 const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)throw Error("Web Audio API no disponible.");
 const incoming=Array.from(fileList||[]).filter(file=>file.type.startsWith("audio/"));if(incoming.length)pushTimelineHistory();
 for(const file of incoming){const ctx=new Ctx();try{const decoded=await ctx.decodeAudioData((await file.arrayBuffer()).slice(0));voiceTracks.push({id:++voiceTrackId,name:file.name,buffer:decoded,volume:100,muted:false,eq:{low:0,lowMid:0,mid:0,highMid:0,high:0},effects:{reverb:false,reverbMix:25,delay:false,delayMix:20,delayTime:280,chorus:false,chorusMix:18,distortion:false,distortionMix:12,drive:18},clips:[{id:++voiceClipId,buffer:decoded,start:0,inPoint:0,outPoint:decoded.duration,volume:100,fadeIn:0,fadeOut:0}]});}finally{await ctx.close().catch(()=>{});}}
 renderVoiceTracks();$("voiceMixStatus").textContent=`${voiceTracks.length} pista(s) cargada(s). Arrastra cada clip para definir su posición de inicio.`;
}
function updateVoicePlayhead(){
 const wrap=$("voiceTimelineWrap");if(!wrap)return;let head=wrap.querySelector(".timeline-playhead");if(!head){head=document.createElement("div");head.className="timeline-playhead";wrap.appendChild(head);}
 head.style.left=(8+voiceMixPosition*VOICE_TIMELINE_PPS-wrap.scrollLeft)+"px";head.style.display=voiceMixSources.length?"block":"none";
}
const EQ_BANDS=[
 {key:"low",type:"lowshelf",frequency:120,q:.707},
 {key:"lowMid",type:"peaking",frequency:400,q:.85},
 {key:"mid",type:"peaking",frequency:1000,q:.85},
 {key:"highMid",type:"peaking",frequency:4000,q:.85},
 {key:"high",type:"highshelf",frequency:10000,q:.707}
];
function createTrackEQ(ctx,track){return KREOVAAudioEngine.createTrackEQ(ctx,track);}
function updateLiveTrackEQ(track){const chains=voiceMixTrackEQ.get(track.id)||[];if(!voiceMixContext)return;chains.forEach(filters=>filters.forEach((f,i)=>f.gain.setTargetAtTime(Number(track.eq?.[EQ_BANDS[i].key]||0),voiceMixContext.currentTime,.015)));}
function connectTrackEQ(source,panner,master,ctx,track,live=false){const chain=KREOVAAudioEngine.connectTrackEQ(source,panner,master,ctx,track,true);if(live){const eqs=voiceMixTrackEQ.get(track.id)||[];eqs.push(chain.filters);voiceMixTrackEQ.set(track.id,eqs);const fxs=voiceMixTrackFX.get(track.id)||[];fxs.push(chain.fx);voiceMixTrackFX.set(track.id,fxs);}return chain;}
function updateLiveTrackFX(track){const chains=voiceMixTrackFX.get(track.id)||[];chains.forEach(fx=>{if(!fx)return;for(const key of ['reverb','delay','chorus','distortion'])fx.set(key,!!track.effects?.[key],Number(track.effects?.[key+'Mix']??20),key==='delay'?track.effects?.delayTime:track.effects?.drive);});}
function masterSettings(){return {volume:Math.max(0,Math.min(150,Number($("masterVolume")?.value??100))/100),limiter:$("masterLimiter")?.checked!==false};}
function createMasterChain(ctx,withMeter=false){
 const chain=KREOVAAudioEngine.createMasterChain(ctx,masterSettings(),{withMeter});
 if(chain.analyser){masterMeterAnalyser=chain.analyser;startMasterMeter();}
 return chain;
}
function startMasterMeter(){
 if(masterMeterTimer)clearInterval(masterMeterTimer);
 const fill=$("masterMeterFill"),value=$("masterMeterValue");if(!masterMeterAnalyser)return;
 const data=new Float32Array(masterMeterAnalyser.fftSize);
 masterMeterTimer=setInterval(()=>{if(!masterMeterAnalyser)return;masterMeterAnalyser.getFloatTimeDomainData(data);let peak=0;for(let i=0;i<data.length;i++)peak=Math.max(peak,Math.abs(data[i]));const db=peak>0?20*Math.log10(peak):-Infinity,pct=Number.isFinite(db)?Math.max(0,Math.min(100,(db+60)/60*100)):0;if(fill)fill.style.width=pct+"%";if(value)value.textContent=Number.isFinite(db)?db.toFixed(1)+" dBFS":"−∞ dBFS";const bar=fill?.parentElement;if(bar)bar.setAttribute("aria-valuenow",String(Math.round(pct)));},80);
}
function stopMasterMeter(){if(masterMeterTimer){clearInterval(masterMeterTimer);masterMeterTimer=null;}masterMeterAnalyser=null;const fill=$("masterMeterFill"),value=$("masterMeterValue");if(fill)fill.style.width="0%";if(value)value.textContent="−∞ dBFS";}
function updateMasterControls(){const volume=Number($("masterVolume")?.value??100),limiter=$("masterLimiter")?.checked!==false;if($("masterVolumeValue"))$("masterVolumeValue").textContent=volume+"%";if($("masterLimiterStatus"))$("masterLimiterStatus").textContent=limiter?"Protección activa":"Protección desactivada";}
function bindMasterAudio(){["masterVolume","masterLimiter"].forEach(id=>$(id)?.addEventListener("input",()=>{updateMasterControls();scheduleStudioAutosave();if(voiceMixContext&&voiceMixMaster){const settings=masterSettings();voiceMixMaster.input.gain.setTargetAtTime(settings.volume,voiceMixContext.currentTime,.015);if(voiceMixMaster.compressor){const enabled=settings.limiter;voiceMixMaster.input.disconnect();voiceMixMaster.input.connect(enabled?voiceMixMaster.compressor:voiceMixMaster.analyser);}}}));updateMasterControls();}
function stopVoiceMix(){
 if(voiceMixTimer){clearInterval(voiceMixTimer);voiceMixTimer=null;}
 voiceMixSources.forEach(s=>{try{s.stop();}catch(_){}});voiceMixSources=[];
 if(voiceMixContext){voiceMixContext.close().catch(()=>{});voiceMixContext=null;}
 voiceMixMaster=null;voiceMixTrackEQ.clear();voiceMixTrackFX.forEach(list=>list.forEach(fx=>fx?.dispose?.()));voiceMixTrackFX.clear();stopMasterMeter();
 $("stopVoiceMix").disabled=true;$("playVoiceMix").disabled=!voiceTracks.length;$("playVoiceMix").textContent="▶ Reproducir mezcla";
 const head=$("voiceTimelineWrap").querySelector(".timeline-playhead");if(head)head.style.display="none";
}
async function playVoiceMix(){
 stopVoiceMix();if(!voiceTracks.length)return;
 const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)throw Error("Web Audio API no disponible.");
 voiceMixContext=new Ctx();await voiceMixContext.resume();const ctx=voiceMixContext,now=ctx.currentTime+.08;voiceMixPosition=0;
 voiceMixMaster=createMasterChain(ctx,true);
 for(const t of voiceTracks){if(t.muted||t.volume<=0)continue;for(const c of t.clips){const source=ctx.createBufferSource(),gain=ctx.createGain(),panner=ctx.createStereoPanner(),duration=c.outPoint-c.inPoint;source.buffer=c.buffer;scheduleClipGain(gain,c,t,now+c.start);scheduleClipPan(panner,c,now+c.start,duration);source.connect(gain).connect(panner);connectTrackEQ(source,panner,voiceMixMaster.input,ctx,t,true);source.start(now+c.start,c.inPoint,duration);voiceMixSources.push(source);}}
 const end=Math.max(...voiceTracks.flatMap(t=>t.clips.map(c=>c.start+c.outPoint-c.inPoint)));voiceMixStartedAt=now;
 $("stopVoiceMix").disabled=false;$("playVoiceMix").disabled=true;$("playVoiceMix").textContent="Reproduciendo…";
 voiceMixTimer=setInterval(()=>{voiceMixPosition=Math.max(0,ctx.currentTime-voiceMixStartedAt);updateVoicePlayhead();if(voiceMixPosition>=end){stopVoiceMix();voiceMixPosition=0;}},80);
}
async function exportVoiceMultitrack(){
 if(!voiceTracks.length)return;
 const rate=Math.max(...voiceTracks.map(t=>t.buffer.sampleRate)),channels=Math.min(2,Math.max(...voiceTracks.map(t=>t.buffer.numberOfChannels))),duration=voiceTimelineDuration(),length=Math.ceil(duration*rate);
 const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!Offline)throw Error("Este navegador no admite exportación multipista.");
 const ctx=new Offline(channels,length,rate),settings=masterSettings(),masterGain=ctx.createGain(),limiter=ctx.createDynamicsCompressor();masterGain.gain.value=settings.volume;
 limiter.threshold.value=-1;limiter.knee.value=0;limiter.ratio.value=20;limiter.attack.value=.003;limiter.release.value=.12;
 if(settings.limiter){masterGain.connect(limiter);limiter.connect(ctx.destination);}else masterGain.connect(ctx.destination);
 for(const track of voiceTracks){if(track.muted||track.volume===0)continue;for(const clip of track.clips){const source=ctx.createBufferSource(),gain=ctx.createGain(),panner=ctx.createStereoPanner();source.buffer=clip.buffer;const clipDuration=clip.outPoint-clip.inPoint;scheduleClipGain(gain,clip,track,clip.start);scheduleClipPan(panner,clip,clip.start,clipDuration);source.connect(gain).connect(panner);connectTrackEQ(source,panner,masterGain,ctx,track,false);source.start(clip.start,clip.inPoint,clipDuration);}}
 $("exportVoiceMix").disabled=true;$("voiceMixStatus").textContent="Procesando mezcla con volumen maestro y protección de picos…";
 try{const mixed=await ctx.startRendering(),wav=audioBufferToWav(mixed,0,mixed.duration,1,0,0,false),url=URL.createObjectURL(wav),a=document.createElement("a");a.href=url;a.download="KREOVA-mezcla-multipista.wav";a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);$("voiceMixStatus").textContent=`Mezcla exportada · ${formatDuration(mixed.duration)} · WAV · Master ${Math.round(settings.volume*100)}% · ${settings.limiter?"protección de picos":"sin limitador"}`;}finally{$("exportVoiceMix").disabled=false;}
}


// KREOVA 1.7.0 — local MIDI piano roll and Web Audio synth
(()=>{'use strict';
 const $=id=>document.getElementById(id);const grid=$('pianoGrid');if(!grid)return;
 const ROWS=24,ROW_H=22,STEP_W=48;let notes=[],selected=null,ctx=null,playing=false,timer=null,playhead=0;
 const keyName=n=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][n%12]+(Math.floor(n/12)-1);
 const load=()=>{try{const d=JSON.parse(localStorage.getItem('kreova-midi-pattern-v1')||'{}');notes=Array.isArray(d.notes)?d.notes:[];if($('midiTempo'))$('midiTempo').value=d.tempo||120;}catch(_){notes=[];}};
 const save=()=>{try{localStorage.setItem('kreova-midi-pattern-v1',JSON.stringify({notes,tempo:Number($('midiTempo').value)||120}));}catch(_){$('midiStatus').textContent='No se pudo guardar: almacenamiento local lleno.';}};
 function dimensions(){return {steps:Number($('midiBars').value)*16,grid:Number($('midiGrid').value)||4};}
 function draw(){const {steps}=dimensions();grid.style.width=(steps*STEP_W)+'px';grid.style.height=(ROWS*ROW_H)+'px';grid.innerHTML='';$('pianoKeys').innerHTML='';$('pianoRuler').innerHTML='';for(let r=0;r<ROWS;r++){const midi=83-r,k=document.createElement('div');k.className='piano-key '+([1,3,6,8,10].includes(midi%12)?'black':'');k.textContent=keyName(midi);$('pianoKeys').append(k);const line=document.createElement('div');line.className='piano-row-label '+(midi%12===0?'octave':'');line.style.top=(r*ROW_H)+'px';grid.append(line);}for(let b=0;b<steps/4;b++){const x=document.createElement('span');x.textContent=String(b+1);$('pianoRuler').append(x);}notes=notes.filter(n=>n.step<steps);notes.forEach((n,i)=>{const el=document.createElement('button');el.type='button';el.className='midi-note'+(selected===i?' selected':'');el.style.left=(n.step*STEP_W+2)+'px';el.style.top=((83-n.pitch)*ROW_H+2)+'px';el.style.width=(Math.max(1,n.len)*STEP_W-4)+'px';el.setAttribute('aria-label',keyName(n.pitch)+', compás '+(Math.floor(n.step/16)+1));el.title=keyName(n.pitch)+' · '+(n.len*16)+' ticks';el.addEventListener('click',e=>{e.stopPropagation();if(selected===i){notes.splice(i,1);selected=null;save();draw();}else{selected=i;draw();}});el.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button!==0)return;el.setPointerCapture?.(e.pointerId);});grid.append(el);});$('midiNoteCount').textContent=notes.length+' notas';}
 function addAt(step,pitch){const {steps,grid:g}=dimensions();step=Math.max(0,Math.min(steps-g,Math.floor(step/g)*g));const found=notes.findIndex(n=>n.step===step&&n.pitch===pitch);if(found>=0){notes.splice(found,1);selected=null;}else{notes.push({step,pitch,len:g});selected=notes.length-1;}save();draw();}
 grid.addEventListener('click',e=>{const r=grid.getBoundingClientRect(),step=Math.floor((e.clientX-r.left+grid.scrollLeft)/STEP_W),row=Math.floor((e.clientY-r.top+grid.scrollTop)/ROW_H);if(row>=0&&row<ROWS)addAt(step,83-row);});
 $('midiAddNote').onclick=()=>{const {steps,grid:g}=dimensions();addAt(Math.min(steps-g,Math.max(0,Math.floor(playhead/g)*g)),60);};$('midiClear').onclick=()=>{if(!notes.length)return;if(confirm('¿Eliminar todas las notas del patrón MIDI?')){notes=[];selected=null;save();draw();}};
 $('midiBars').onchange=draw;$('midiGrid').onchange=draw;$('midiTempo').onchange=save;
 function noteOn(pitch,when,duration){if(!ctx)return;const osc=ctx.createOscillator(),gain=ctx.createGain();osc.type=$('midiWave').value;osc.frequency.value=440*Math.pow(2,(pitch-69)/12);gain.gain.setValueAtTime(.0001,when);gain.gain.exponentialRampToValueAtTime(.16,when+.012);gain.gain.setTargetAtTime(.0001,when+Math.max(.025,duration-.04),.025);osc.connect(gain).connect(ctx.destination);osc.start(when);osc.stop(when+duration+.08);}
 async function play(){if(playing)return;const C=window.AudioContext||window.webkitAudioContext;if(!C){$('midiStatus').textContent='Web Audio API no disponible.';return;}ctx=new C();await ctx.resume();playing=true;$('midiPlay').disabled=true;$('midiStop').disabled=false;const bpm=Math.max(40,Math.min(240,Number($('midiTempo').value)||120)),secondsBeat=60/bpm,stepsPerSecond=4/secondsBeat,{steps}=dimensions(),start=ctx.currentTime+.08;let index=0;timer=setInterval(()=>{const now=ctx.currentTime;while(index<steps&&start+index/stepsPerSecond<now+.12){notes.filter(n=>n.step===index).forEach(n=>noteOn(n.pitch,start+index/stepsPerSecond,n.len/stepsPerSecond*.92));index++;}playhead=index;if(index>=steps&&now>=start+steps/stepsPerSecond+.15)stop();},25);$('midiStatus').textContent='Reproduciendo patrón · '+bpm+' BPM';}
 async function stop(){playing=false;if(timer)clearInterval(timer);timer=null;$('midiPlay').disabled=false;$('midiStop').disabled=true;if(ctx){const c=ctx;ctx=null;await c.close().catch(()=>{});}playhead=0;$('midiStatus').textContent='Reproducción detenida.';}
 $('midiPlay').onclick=play;$('midiStop').onclick=stop;
 function exportMidi(){const bpm=Math.max(40,Math.min(240,Number($('midiTempo').value)||120)),ticks=480,events=[];notes.forEach(n=>{const t=Math.round(n.step*ticks/4),end=Math.round((n.step+n.len)*ticks/4);events.push({t,data:[0x90,n.pitch,96]},{t:end,data:[0x80,n.pitch,0]});});events.sort((a,b)=>a.t-b.t||(a.data[0]&0xf0)-(b.data[0]&0xf0));const vlq=v=>{let b=v&127;while((v>>=7)){b<<=8;b|=((v&127)|128);}const out=[];while(true){out.push(b&255);if(b&128)b>>=8;else break;}return out;};let track=[],last=0;for(const e of events){track.push(...vlq(e.t-last),...e.data);last=e.t;}track.push(0,0xff,0x2f,0);const tempo=Math.round(60000000/bpm),header=[0x4d,0x54,0x68,0x64,0,0,0,6,0,0,0,1,1,0xe0],chunk=[0x4d,0x54,0x72,0x6b,(track.length>>>24)&255,(track.length>>>16)&255,(track.length>>>8)&255,track.length&255,...track];const tempoEvent=[0,0xff,0x51,3,(tempo>>16)&255,(tempo>>8)&255,tempo&255];chunk.splice(8,0,...tempoEvent);const len=chunk.length-8;chunk[4]=(len>>>24)&255;chunk[5]=(len>>>16)&255;chunk[6]=(len>>>8)&255;chunk[7]=len&255;const bytes=new Uint8Array([...header,...chunk]),blob=new Blob([bytes],{type:'audio/midi'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='KREOVA-patron-midi.mid';a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);$('midiStatus').textContent='Archivo MIDI exportado.';}
 $('midiExport').onclick=exportMidi;load();draw();
})();
