const DB_NAME = "kreova-local";
const DB_VERSION = 1;
let db;
const $ = (id) => document.getElementById(id);

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("projects")) {
        const store = database.createObjectStore("projects", { keyPath: "id" });
        store.createIndex("updatedAt", "updatedAt");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function store(mode = "readonly") { return db.transaction("projects", mode).objectStore("projects"); }
function getAllProjects() {
  return new Promise((resolve, reject) => {
    const req = store().getAll();
    req.onsuccess = () => resolve(req.result.sort((a,b) => b.updatedAt-a.updatedAt));
    req.onerror = () => reject(req.error);
  });
}
function saveProject(project) {
  return new Promise((resolve, reject) => {
    const req = store("readwrite").put(project);
    req.onsuccess = () => resolve(project);
    req.onerror = () => reject(req.error);
  });
}
function deleteProject(id) {
  return new Promise((resolve, reject) => {
    const req = store("readwrite").delete(id);
    req.onsuccess = resolve;
    req.onerror = () => reject(req.error);
  });
}
function makeId() { return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`; }
function dateLabel(ts) { return new Intl.DateTimeFormat("es-GT",{dateStyle:"medium"}).format(new Date(ts)); }
function typeLabel(type) { return ({general:"General",voice:"Voice",edit:"Edit",studio:"Studio",convert:"Convert"})[type] || "General"; }
function toast(message) {
  const el = $("toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(toast.timer); toast.timer = setTimeout(()=>el.classList.remove("show"),2500);
}
function projectCard(p) {
  return `<article class="project-card"><span class="project-tag">${typeLabel(p.type)}</span><h3>${escapeHTML(p.name)}</h3><p>Modificado: ${dateLabel(p.updatedAt)}</p><div class="project-actions"><button class="secondary" data-export="${p.id}">Exportar</button><button class="secondary" data-delete="${p.id}">Eliminar</button></div></article>`;
}
function escapeHTML(value) { return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
async function renderProjects() {
  const projects = await getAllProjects();
  $("recentProjects").innerHTML = projects.length ? projects.slice(0,4).map(p=>`<div class="recent-item"><div><strong>${escapeHTML(p.name)}</strong><small>${typeLabel(p.type)} · ${dateLabel(p.updatedAt)}</small></div><button data-export="${p.id}">Exportar</button></div>`).join("") : '<div class="empty">Todavía no tienes proyectos. Crea uno para comenzar.</div>';
  $("allProjectList").innerHTML = projects.length ? projects.map(projectCard).join("") : '<div class="empty">No hay proyectos guardados todavía.</div>';
}
function showView(view) {
  $("homeView").classList.toggle("hidden", view !== "home");
  $("projectsView").classList.toggle("hidden", view !== "projects");
  $("currentSection").textContent = view === "home" ? "Inicio" : "Mis proyectos";
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===view));
  $("sidebar").classList.remove("open");
}
function openDialog() { $("projectDialog").showModal(); $("projectName").focus(); }
async function exportProject(id) {
  const p = (await getAllProjects()).find(x=>x.id===id); if (!p) return;
  // Versión inicial: archivo JSON con extensión .kreova. El contenedor ZIP se incorporará en una versión posterior.
  const payload = { format:"KREOVA_PROJECT", formatVersion:1, exportedAt:new Date().toISOString(), project:p };
  const blob = new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
  const url = URL.createObjectURL(blob); const a=document.createElement("a");
  a.href=url; a.download=`${p.name.replace(/[^a-z0-9-_]/gi,"_")}.kreova`; a.click();
  URL.revokeObjectURL(url); toast("Proyecto exportado.");
}
async function handleActions(e) {
  const exportId=e.target.closest("[data-export]")?.dataset.export;
  const deleteId=e.target.closest("[data-delete]")?.dataset.delete;
  if(exportId) await exportProject(exportId);
  if(deleteId && confirm("¿Eliminar este proyecto de este dispositivo?")) {
    await deleteProject(deleteId); await renderProjects(); toast("Proyecto eliminado.");
  }
}
async function init() {
  try { db = await openDB(); }
  catch(err) { console.error(err); toast("No se pudo iniciar el almacenamiento local."); return; }
  await renderProjects();
  $("newProjectHero").onclick = openDialog;
  $("newProjectPage").onclick = openDialog;
  $("viewProjects").onclick = () => showView("projects");
  $("allProjects").onclick = () => showView("projects");
  $("closeDialog").onclick = $("cancelDialog").onclick = () => $("projectDialog").close();
  $("projectForm").onsubmit = async (e) => {
    e.preventDefault();
    const name=$("projectName").value.trim(); if(!name) return;
    const now=Date.now();
    await saveProject({id:makeId(),name,type:$("projectType").value,createdAt:now,updatedAt:now,version:1,content:{timeline:[],assets:[],notes:""}});
    $("projectDialog").close(); $("projectForm").reset(); await renderProjects(); toast("Proyecto creado y guardado localmente.");
  };
  document.addEventListener("click",handleActions);
  document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>showView(b.dataset.view));
  document.querySelectorAll("[data-module]").forEach(b=>b.onclick=()=>toast("Este módulo se incorporará en una próxima fase."));
  $("menuButton").onclick=()=>$("sidebar").classList.toggle("open");
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(err=>console.warn("Service worker:",err));
  }
}
document.addEventListener("DOMContentLoaded",init);