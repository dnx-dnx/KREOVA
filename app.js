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
 const b=new Uint8Array(await blob.arrayBuffer()),v=new DataView(b.buffer,b.byteOffset,b.byteLength);let eocd=-1;
 for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--){if(v.getUint32(i,true)===0x06054b50){eocd=i;break;}}
 if(eocd<0)throw Error("El archivo no contiene una estructura ZIP válida.");
 const count=v.getUint16(eocd+10,true),cdOff=v.getUint32(eocd+16,true);let p=cdOff,out={};
 for(let i=0;i<count;i++){
  if(v.getUint32(p,true)!==0x02014b50)throw Error("Directorio ZIP inválido.");
  const method=v.getUint16(p+10,true),size=v.getUint32(p+20,true),nl=v.getUint16(p+28,true),el=v.getUint16(p+30,true),cl=v.getUint16(p+32,true),off=v.getUint32(p+42,true);
  const name=dec.decode(b.slice(p+46,p+46+nl));if(method!==0)throw Error("Este paquete usa compresión no compatible con esta versión.");
  const lnl=v.getUint16(off+26,true),lel=v.getUint16(off+28,true),start=off+30+lnl+lel;
  out[name]=b.slice(start,start+size);p+=46+nl+el+cl;
 }
 return out;
}
async function projectTile(p){
 const assets=await getAssets(p.id),bytes=assets.reduce((sum,a)=>sum+(a.size||0),0);
 return `<article class="project-card"><div class="project-preview">✧</div><span class="project-tag">${tag(p.type)}</span><h3>${safe(p.name)}</h3><p>Última modificación: ${date(p.updatedAt)}</p><p class="project-usage">${assets.length} ${assets.length===1?"archivo":"archivos"} · ${formatBytes(bytes)}</p><div class="project-actions"><button class="primary" data-open="${safe(p.id)}">Abrir</button><button class="secondary" data-export="${safe(p.id)}">↓ .kreova</button><button class="secondary" data-export-zip="${safe(p.id)}">↓ ZIP</button><button class="secondary" data-delete="${safe(p.id)}">Eliminar</button></div></article>`;
}
async function render(){
 const list=await getAll(),q=$("projectSearch").value.trim().toLowerCase(),filtered=list.filter(p=>p.name.toLowerCase().includes(q));
 $("projectCount").textContent=`${list.length} ${list.length===1?"proyecto":"proyectos"}`;
 $("allProjectList").innerHTML=filtered.length?(await Promise.all(filtered.map(projectTile))).join(""):'<div class="empty">No se encontraron proyectos. Crea uno o importa un archivo .kreova.</div>';
 $("recentProjects").innerHTML=list.length?(await Promise.all(list.slice(0,4).map(async p=>{const a=await getAssets(p.id);return `<div class="recent-item"><div><strong>${safe(p.name)}</strong><small>${tag(p.type)} · ${date(p.updatedAt)} · ${formatBytes(a.reduce((n,x)=>n+(x.size||0),0))}</small></div><button data-open="${safe(p.id)}">Abrir</button></div>`;}))).join(""):'<div class="empty">Todavía no tienes proyectos. Crea uno para comenzar.</div>';
}
function showView(n){$("homeView").classList.toggle("hidden",n!=="home");$("projectsView").classList.toggle("hidden",n!=="projects");$("voiceView").classList.toggle("hidden",n!=="voice");$("convertView").classList.toggle("hidden",n!=="convert");$("enhanceView").classList.toggle("hidden",n!=="enhance");$("currentSection").textContent=({home:"Inicio",projects:"Mis proyectos",voice:"KREOVA Voice",convert:"KREOVA Convert",enhance:"KREOVA Enhance"})[n]||"Inicio";document.querySelectorAll("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===n));$("sidebar").classList.remove("open");if(n==="voice")requestVoicePermission();}
async function openWorkspace(pid){const p=await getProject(pid);if(!p)return;activeProjectId=pid;$("workspaceTitle").textContent=p.name;$("workspaceInfo").textContent=`${tag(p.type)} · Recursos guardados localmente`;$("allProjectList").classList.add("hidden");$("workspace").classList.remove("hidden");await renderAssets();}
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
async function exportProject(pid,extension="kreova"){const p=await getProject(pid);if(!p)return;const assets=await getAssets(pid),manifest={format:FORMAT,formatVersion:1,project:{...p,assets:assets.map(a=>({id:a.id,name:a.name,type:a.type,kind:a.kind,size:a.size,path:`assets/${a.kind==="image"?"images":a.kind==="audio"?"audio":"video"}/${a.id}_${cleanName(a.name)}`}))}};const entries=[{name:"project.json",data:enc.encode(JSON.stringify(manifest,null,2))}];for(let i=0;i<assets.length;i++)entries.push({name:manifest.project.assets[i].path,data:new Uint8Array(await assets[i].blob.arrayBuffer())});const blob=makeZip(entries),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=cleanName(p.name)+"."+extension;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);toast("Paquete .kreova ZIP exportado.");}
async function importPackage(file){let doc,entries={};const bytes=new Uint8Array(await file.arrayBuffer());if(bytes[0]===0x7b){doc=JSON.parse(dec.decode(bytes));}else{entries=await readZip(file);if(!entries["project.json"])throw Error("El paquete no contiene project.json.");doc=JSON.parse(dec.decode(entries["project.json"]));}if(doc.format!==FORMAT||!doc.project||!doc.project.name)throw Error("El formato del proyecto no es compatible.");if(doc.formatVersion!==1)throw Error("La versión del formato no es compatible.");const p=doc.project,now=Date.now(),newId=uid();const newProject={id:newId,name:p.name+" (importado)",type:["general","voice","edit","studio","convert"].includes(p.type)?p.type:"general",createdAt:now,updatedAt:now,version:1,content:p.content||{timeline:[],notes:""}};await putProject(newProject);for(const meta of (p.assets||[])){const data=entries[meta.path];if(!data)continue;const mime=meta.type||"application/octet-stream";await putAsset({id:uid(),projectId:newId,name:meta.name||"recurso",type:mime,kind:meta.kind||"image",size:data.length,blob:new Blob([data],{type:mime})});}await render();toast(entries["project.json"]?"Proyecto y recursos importados correctamente.":"Proyecto JSON antiguo importado.");}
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
async function loadVoiceBlob(blob,name){
 if(!blob||!blob.size)throw Error("El archivo de audio está vacío.");
 const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)throw Error("Este navegador no admite Web Audio API.");
 const ctx=new Ctx();try{const bytes=await blob.arrayBuffer();voiceBuffer=await ctx.decodeAudioData(bytes.slice(0));}finally{await ctx.close().catch(()=>{});}
 voiceBlob=blob;voiceDuration=voiceBuffer.duration;voiceReleaseUrl();voiceUrl=URL.createObjectURL(blob);
 const player=$("voicePlayer");player.src=voiceUrl;player.classList.remove("hidden");$("voiceEmpty").classList.add("hidden");
 $("voiceFileMeta").textContent=`${name||"Audio"} · ${formatDuration(voiceDuration)} · ${formatBytes(blob.size)}`;
 const start=$("voiceTrimStart"),end=$("voiceTrimEnd");start.max=voiceDuration;end.max=voiceDuration;start.value=0;end.value=voiceDuration;start.disabled=end.disabled=false;$("voiceVolume").disabled=false;
 $("exportVoice").disabled=false;$("saveVoiceProject").disabled=false;updateVoiceSelection();voiceMessage("Audio cargado y listo para editar.");
}
function updateVoiceSelection(){const a=Number($("voiceTrimStart").value),b=Number($("voiceTrimEnd").value),v=Number($("voiceVolume").value);$("voiceTrimStartLabel").textContent=a.toFixed(1)+" s";$("voiceTrimEndLabel").textContent=b.toFixed(1)+" s";$("voiceVolumeLabel").textContent=v+"%";$("voiceSelection").textContent=b>a?`Selección: ${formatDuration(b-a)} · ${a.toFixed(1)}–${b.toFixed(1)} s`:"El final debe ser posterior al inicio.";$("exportVoice").disabled=!(voiceBuffer&&b>a);}
function audioBufferToWav(buffer,start,end,gain){const rate=buffer.sampleRate,from=Math.max(0,Math.floor(start*rate)),to=Math.min(buffer.length,Math.floor(end*rate)),length=to-from,channels=Math.min(buffer.numberOfChannels,2);if(length<=0)throw Error("El intervalo seleccionado no contiene audio.");const bytes=44+length*channels*2,ab=new ArrayBuffer(bytes),v=new DataView(ab);const write=(o,t)=>{for(let i=0;i<t.length;i++)v.setUint8(o+i,t.charCodeAt(i));};write(0,"RIFF");v.setUint32(4,bytes-8,true);write(8,"WAVE");write(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,rate,true);v.setUint32(28,rate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);write(36,"data");v.setUint32(40,length*channels*2,true);let offset=44;for(let i=0;i<length;i++)for(let c=0;c<channels;c++){const sample=Math.max(-1,Math.min(1,buffer.getChannelData(c)[from+i]*gain));v.setInt16(offset,sample<0?sample*32768:sample*32767,true);offset+=2;}return new Blob([ab],{type:"audio/wav"});}
async function exportVoice(){try{const a=Number($("voiceTrimStart").value),b=Number($("voiceTrimEnd").value),gain=Number($("voiceVolume").value)/100;if(!(b>a))throw Error("Ajusta el inicio y el final del recorte.");const out=audioBufferToWav(voiceBuffer,a,b,gain),url=URL.createObjectURL(out),link=document.createElement("a");link.href=url;link.download="KREOVA_Voice_"+Date.now()+".wav";document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);voiceMessage("WAV exportado correctamente.");}catch(e){voiceMessage(e.message||"No se pudo exportar el audio.",true);}}
async function saveVoiceToProject(){try{let projects=await getAll(),project=projects.find(p=>p.type==="voice");if(!project){const now=Date.now();project={id:uid(),name:"KREOVA Voice",type:"voice",createdAt:now,updatedAt:now,version:1,content:{timeline:[],assets:[],notes:""}};await putProject(project);}const a=Number($("voiceTrimStart").value),b=Number($("voiceTrimEnd").value),gain=Number($("voiceVolume").value)/100,blob=audioBufferToWav(voiceBuffer,a,b,gain);await putAsset({id:uid(),projectId:project.id,name:"KREOVA_Voice_"+new Date().toISOString().replace(/[:.]/g,"-")+".wav",type:"audio/wav",kind:"audio",size:blob.size,blob});project.updatedAt=Date.now();await putProject(project);await render();voiceMessage("Audio WAV guardado en Mis proyectos → KREOVA Voice.");toast("Audio guardado en el proyecto Voice.");}catch(e){voiceMessage(e.message||"No se pudo guardar el audio.",true);}}
async function startVoiceRecording(){try{if(!navigator.mediaDevices?.getUserMedia)throw Error("El navegador no ofrece acceso al micrófono. Comprueba HTTPS y los permisos.");voiceStream=await navigator.mediaDevices.getUserMedia({audio:true});const preferred=["audio/webm;codecs=opus","audio/webm","audio/ogg;codecs=opus"],mime=preferred.find(t=>window.MediaRecorder&&MediaRecorder.isTypeSupported(t));voiceRecorder=new MediaRecorder(voiceStream,mime?{mimeType:mime}:undefined);voiceChunks=[];voiceRecorder.ondataavailable=e=>{if(e.data?.size)voiceChunks.push(e.data);};voiceRecorder.onerror=e=>voiceMessage(e.error?.message||"Error durante la grabación.",true);voiceRecorder.onstop=async()=>{try{const blob=new Blob(voiceChunks,{type:voiceRecorder.mimeType||"audio/webm"});await loadVoiceBlob(blob,"Grabación "+new Date().toLocaleString("es-GT"));}catch(e){voiceMessage("No se pudo leer la grabación: "+e.message,true);}finally{voiceStream?.getTracks().forEach(t=>t.stop());voiceStream=null;$("startRecording").disabled=false;$("voiceRecordStatus").textContent="En espera";$("recordHint").textContent="La grabación se procesa localmente";}};voiceRecorder.start(250);voiceStartedAt=Date.now();$("startRecording").disabled=true;$("stopRecording").disabled=false;$("recordLight").classList.add("recording");$("voiceRecordStatus").textContent="Grabando";$("recordHint").textContent="Pulsa Detener para finalizar";voiceTimer=setInterval(()=>$("recordTimer").textContent=voiceClock((Date.now()-voiceStartedAt)/1000),250);voiceMessage("Grabación en curso.");}catch(e){voiceStream?.getTracks().forEach(t=>t.stop());voiceStream=null;voiceMessage(e.message||"No se pudo iniciar la grabación.",true);}}
function stopVoiceRecording(){if(voiceRecorder&&voiceRecorder.state!=="inactive"){voiceRecorder.stop();}clearInterval(voiceTimer);$("stopRecording").disabled=true;$("recordLight").classList.remove("recording");$("voiceRecordStatus").textContent="Procesando";$("recordHint").textContent="Preparando el audio grabado…";}
function initVoice(){
 $("startRecording").onclick=startVoiceRecording;$("stopRecording").onclick=stopVoiceRecording;$("importAudio").onclick=()=>$("voiceFileInput").click();
 $("voiceFileInput").onchange=async e=>{const f=e.target.files[0];if(f){try{await loadVoiceBlob(f,f.name);}catch(err){voiceMessage(err.message||"Formato de audio no compatible.",true);}}e.target.value="";};
 ["voiceTrimStart","voiceTrimEnd","voiceVolume"].forEach(id=>$(id).oninput=updateVoiceSelection);$("exportVoice").onclick=exportVoice;$("saveVoiceProject").onclick=saveVoiceToProject;
}

async function init(){try{db=await openDB();}catch(e){console.error(e);toast("No se pudo iniciar IndexedDB.");return;}await render();
$("newProjectHero").onclick=$("newProjectPage").onclick=()=>$("projectDialog").showModal();$("viewProjects").onclick=$("allProjects").onclick=()=>showView("projects");$("closeDialog").onclick=$("cancelDialog").onclick=()=>$("projectDialog").close();
$("projectForm").onsubmit=async e=>{e.preventDefault();const name=$("projectName").value.trim(),now=Date.now();if(!name)return;await putProject({id:uid(),name,type:$("projectType").value,createdAt:now,updatedAt:now,version:1,content:{timeline:[],assets:[],notes:""}});$("projectDialog").close();$("projectForm").reset();await render();toast("Proyecto creado.");};
$("importProject").onclick=()=>$("importFile").click();$("importFile").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{await importPackage(f);}catch(err){toast(err.message||"No se pudo importar el paquete.");}finally{$("importFile").value="";}};
$("projectSearch").oninput=render;$("closeWorkspace").onclick=()=>{$("workspace").classList.add("hidden");$("allProjectList").classList.remove("hidden");activeProjectId=null;};
$("addAssets").onclick=()=>$("assetFiles").click();$("assetFiles").onchange=e=>{if(e.target.files.length)addFiles([...e.target.files]);e.target.value="";};
$("exportWorkspace").onclick=()=>activeProjectId&&exportProject(activeProjectId);
document.addEventListener("click",async e=>{const open=e.target.closest("[data-open]")?.dataset.open,ex=e.target.closest("[data-export]")?.dataset.export,exzip=e.target.closest("[data-export-zip]")?.dataset.exportZip,del=e.target.closest("[data-delete]")?.dataset.delete,ra=e.target.closest("[data-remove-asset]")?.dataset.removeAsset,da=e.target.closest("[data-download-asset]")?.dataset.downloadAsset;try{if(open){showView("projects");await openWorkspace(open);}if(ex)await exportProject(ex,"kreova");if(exzip)await exportProject(exzip,"zip");if(del&&confirm("¿Eliminar el proyecto y todos sus recursos locales?")){await removeProject(del);await render();toast("Proyecto eliminado.");}if(ra){await removeAsset(ra);await renderAssets();await render();toast("Recurso quitado.");}if(da)await downloadAsset(da);}catch(err){console.error(err);toast(err.message||"No se pudo completar la acción.");}});
document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>showView(b.dataset.view));document.querySelectorAll("[data-open-view]").forEach(b=>{b.onclick=()=>showView(b.dataset.openView);b.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();showView(b.dataset.openView);}};});document.querySelectorAll("[data-module]").forEach(b=>b.onclick=()=>toast("Este módulo se incorporará en una próxima fase."));$("menuButton").onclick=()=>$("sidebar").classList.toggle("open");
$("imageInput").onchange=e=>loadImageFile(e.target.files[0]);
$("outputWidth").oninput=()=>syncImageDimensions("width");
$("outputHeight").oninput=()=>syncImageDimensions("height");
$("keepRatio").onchange=()=>{if($("keepRatio").checked)syncImageDimensions("width");};
$("outputQuality").oninput=()=>$("qualityValue").textContent=$("outputQuality").value+"%";
$("convertImage").onclick=convertSelectedImage;
$("downloadConverted").onclick=downloadConvertedImage;
const drop=$("imageDrop");["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add("dragover");}));["dragleave","drop"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.remove("dragover");}));drop.addEventListener("drop",e=>loadImageFile(e.dataTransfer.files[0]));
// KREOVA Voice events
initVoice();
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
 navigator.serviceWorker.register("./sw.js?v=0.8.1",{updateViaCache:"none"}).then(reg=>{reg.update().catch(()=>{});}).catch(console.warn);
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