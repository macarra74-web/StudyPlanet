// ======================================================
// STUDYPLANET - gestión académica y preparación Supabase
// Funciona en modo local. Al configurar Supabase, sincroniza
// asignaturas, unidades, exámenes y documentos por usuario.
// ======================================================

const SUPABASE_URL = "https://zxsaulavhxttyuvofnls.supabase.co/"; // Pega aquí la URL de tu proyecto Supabase
const SUPABASE_ANON_KEY = "sb_publishable_L9gNZDovWSkrmQiLahmAMg_2817UCEf"; // Pega aquí la clave anon/public
const STORAGE_BUCKET = "studyplanet-files";

const hasSupabaseConfig = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
const supabaseClient = hasSupabaseConfig
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

let currentUser = null;
let subjects = [];
let units = [];
let exams = [];
let documents = [];
let selectedSubjectId = null;
let selectedUnitId = null;
let selectedDate = dateKey(new Date());
let calendarCursor = new Date();
let authMode = "login";
let activeUnitTab = "documents";
let editingExamId = null;

let appSettings = loadAppSettings();
function loadAppSettings(){try{return JSON.parse(localStorage.getItem("sp-settings"))||{language:"es",theme:"dark",courseYear:"2026-2027"}}catch{return {language:"es",theme:"dark",courseYear:"2026-2027"}}}

const $ = id => document.getElementById(id);
const svgIcon = (name, cls = "") => {
  const paths = { book:'<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M4 4.5V21M8 6h8M8 10h8"/>',
    layers:'<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
    refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 1M4 17l2 1a7 7 0 0 0 12.5-3"/>',
    check:'<path d="m5 12 4 4L19 6"/>' };
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.book}</svg>`;
};
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function dateKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function niceDate(value) {
  if (!value) return "Fecha pendiente";
  const [y,m,d] = value.split("-").map(Number);
  return new Date(y,m-1,d).toLocaleDateString("es-ES",{day:"numeric",month:"long",year:"numeric"});
}
function toast(message) {
  const el = $("toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(toast.timer); toast.timer = setTimeout(()=>el.classList.remove("show"),2600);
}
function getGradeStatus(grade) {
  if (grade === null || grade === undefined || grade === "") return "pending";
  return Number(grade) >= 5 ? "pass" : "fail";
}
function statusLabel(status) {
  return status === "pass" ? "Aprobado" : status === "fail" ? "Suspenso" : "Pendiente";
}
function latestExam(unitId) {
  // El último registro guardado manda. Así, al añadir la nota a una fecha
  // que ya estaba en el calendario, no gana por error el registro antiguo.
  return exams.filter(e=>e.unit_id===unitId).sort((a,b)=>{
    const created=String(b.created_at||"").localeCompare(String(a.created_at||""));
    if(created!==0) return created;
    return String(b.exam_date||"").localeCompare(String(a.exam_date||""));
  })[0] || null;
}
function localLoad() {
  const parse = key => { try { return JSON.parse(localStorage.getItem("sp-"+key)) || []; } catch { return []; } };
  subjects = parse("subjects"); units = parse("units"); exams = parse("exams"); documents = parse("documents");
  // Compatibility with the previous StudyPlanet prototype
  if (!subjects.length) {
    try {
      const old = JSON.parse(localStorage.getItem("studyplanet-subjects")) || [];
      subjects = old.map(name=>({id:uid(),name,created_at:new Date().toISOString()}));
    } catch {}
  }
}
function localSave() {
  localStorage.setItem("sp-subjects",JSON.stringify(subjects));
  localStorage.setItem("sp-units",JSON.stringify(units));
  localStorage.setItem("sp-exams",JSON.stringify(exams));
  localStorage.setItem("sp-documents",JSON.stringify(documents));
}
async function dbLoad() {
  const [s,u,e,d] = await Promise.all([
    supabaseClient.from("subjects").select("*").order("created_at"),
    supabaseClient.from("units").select("*").order("position"),
    supabaseClient.from("exams").select("*").order("exam_date"),
    supabaseClient.from("documents").select("*").order("created_at")
  ]);
  for (const result of [s,u,e,d]) if (result.error) throw result.error;
  subjects=s.data||[]; units=u.data||[]; exams=e.data||[]; documents=d.data||[];
}
async function refreshData() {
  if (currentUser && supabaseClient) await dbLoad();
  else localLoad();
  renderAll();
}
async function insertRow(table,row) {
  if (currentUser && supabaseClient) {
    const {data,error}=await supabaseClient.from(table).insert(row).select().single();
    if(error) throw error; return data;
  }
  return row;
}
async function updateRow(table,id,changes) {
  if (currentUser && supabaseClient) {
    const {error}=await supabaseClient.from(table).update(changes).eq("id",id);
    if(error) throw error;
  }
}
async function deleteRow(table,id) {
  if (currentUser && supabaseClient) {
    const {error}=await supabaseClient.from(table).delete().eq("id",id);
    if(error) throw error;
  }
}
function saveLocalIfNeeded() { if (!currentUser) localSave(); }

function showPage(name) {
  document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id===`page-${name}`));
  document.querySelectorAll(".nav-link").forEach(a=>a.classList.toggle("active",a.dataset.page===name));
  const titles={inicio:"Resumen",calendario:"Calendario",asignaturas:"Asignaturas",recuperaciones:"Recuperaciones",configuracion:"Configuración",cuenta:"Cuenta"};
  $("page-title").textContent=titles[name]||"StudyPlanet";
  if(name==="calendario") renderCalendar();
  
  if(name==="configuracion") renderSettings();
  if(name==="cuenta") updateUserUI();
}
function saveNavigationState(state, hash, replace=false) {
  const method = replace ? "replaceState" : "pushState";
  history[method](state, "", hash);
}
function navigateToPage(name) {
  selectedSubjectId = null;
  selectedUnitId = null;
  $("unit-backdrop").classList.add("hidden");
  showPage(name);
  saveNavigationState({studyPlanet:true, page:name}, `#${name}`);
}
document.querySelectorAll(".nav-link").forEach(a=>a.addEventListener("click",e=>{e.preventDefault();navigateToPage(a.dataset.page)}));
const brandHome=document.querySelector(".brand");
if(brandHome) brandHome.addEventListener("click",e=>{e.preventDefault();navigateToPage("inicio")});
document.querySelectorAll("[data-go]").forEach(a=>a.addEventListener("click",e=>{e.preventDefault();navigateToPage(a.dataset.go)}));
function openRecoveryView(view, addHistory=true){
  selectedSubjectId = null;
  selectedUnitId = null;
  $("unit-backdrop").classList.add("hidden");
  showPage("recuperaciones");
  document.querySelectorAll("[data-status-view]").forEach(b=>b.classList.toggle("active",b.dataset.statusView===view));
  $("recovery-list").classList.toggle("hidden",view!=="recover");
  $("approved-list").classList.toggle("hidden",view!=="passed");
  $("pending-list").classList.toggle("hidden",view!=="pending");
  if(addHistory) saveNavigationState({studyPlanet:true, page:"recuperaciones", recoveryView:view}, "#recuperaciones");
}
document.querySelectorAll("[data-dashboard-go]").forEach(card=>{
  const go=()=>{const destination=card.dataset.dashboardGo;if(destination==="recover"||destination==="passed"||destination==="pending")openRecoveryView(destination);else navigateToPage(destination)};
  card.addEventListener("click",go);card.addEventListener("keydown",ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();go()}});
});
window.addEventListener("popstate", event => {
  const state = event.state;
  if (!state || !state.studyPlanet) {
    // Si el navegador vuelve a una entrada anterior a StudyPlanet, no forzamos
    // la salida: recuperamos la pantalla principal de la aplicación.
    selectedSubjectId = null;
    selectedUnitId = null;
    $("unit-backdrop").classList.add("hidden");
    showPage("inicio");
    saveNavigationState({studyPlanet:true, page:"inicio"}, "#inicio", true);
    return;
  }
  selectedSubjectId = state.subjectId || null;
  selectedUnitId = null;
  $("unit-backdrop").classList.add("hidden");
  showPage(state.page || "inicio");
  if (selectedSubjectId) renderSubjects();
  if (state.recoveryView) openRecoveryView(state.recoveryView, false);
  if (state.unitId) {
    selectedUnitId = state.unitId;
    openUnit(state.unitId, false);
  }
});
function renderAll() { renderSubjects(); renderDashboard(); renderCalendar(); renderRecoveries(); updateUserUI(); }
function renderDashboard() {
  $("stat-subjects").textContent=subjects.length;
  const activity=$("dashboard-activity");if(activity){const recent=[...exams].sort((a,b)=>String(b.created_at||b.exam_date||"").localeCompare(String(a.created_at||a.exam_date||""))).slice(0,4);activity.innerHTML=recent.length?recent.map(e=>{const s=subjects.find(x=>x.id===e.subject_id);return `<div class="list-row activity-row"><span class="mini-icon">${svgIcon("book")}</span><div class="list-row-copy"><strong>${esc(s?.name||"Asignatura")}</strong><small>${e.exam_date?niceDate(e.exam_date):"Fecha pendiente"}</small></div><span class="pill ${getGradeStatus(e.grade)}">${e.grade==null?"Pendiente":`${e.grade}/10`}</span></div>`}).join(""):'<div class="empty">Tus últimas actividades aparecerán aquí.</div>';}
  // En el resumen solo contamos el examen más reciente de cada unidad.
  // Si ya tiene nota (aprobado o suspendido), está completado y no aparece como próximo.
  const upcoming=units.map(unit=>latestExam(unit.id)).filter(e=>e && e.exam_date && e.exam_date>=dateKey(new Date()) && getGradeStatus(e.grade)==="pending").sort((a,b)=>a.exam_date.localeCompare(b.exam_date));
  $("stat-exams").textContent=upcoming.length;
  $("stat-passed").textContent=units.filter(u=>latestExam(u.id) && getGradeStatus(latestExam(u.id).grade)==="pass").length;
  $("stat-failed").textContent=units.filter(u=>latestExam(u.id) && getGradeStatus(latestExam(u.id).grade)==="fail").length;
  const host=$("dashboard-exams"); host.innerHTML="";
  if(!upcoming.length) host.innerHTML='<div class="empty">Todavía no tienes exámenes programados.</div>';
  upcoming.slice(0,5).forEach(e=>{
    const unit=units.find(u=>u.id===e.unit_id), subject=subjects.find(s=>s.id===e.subject_id);
    const row=document.createElement("div"); row.className="list-row exam-row dashboard-clickable"; row.tabIndex=0; row.setAttribute("role","button"); row.innerHTML=`<span class="mini-icon calendar-mini">${svgIcon("layers")}</span><div class="list-row-copy"><strong>${esc(e.title||unit?.name||"Examen")}</strong><small>${esc(subject?.name||"Asignatura")} · ${esc(unit?.name||"Unidad")} · ${niceDate(e.exam_date)}</small></div><span class="pill">Próximo</span>`;
    const goCalendar=()=>{navigateToPage("calendario");calendarCursor=new Date(e.exam_date+"T12:00:00");selectedDate=e.exam_date;renderCalendar()};
    row.addEventListener("click",goCalendar); row.addEventListener("keydown",ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();goCalendar()}}); host.appendChild(row);
  });
  const progress=$("dashboard-progress"); progress.innerHTML="";
  if(!subjects.length){progress.innerHTML='<div class="empty">Añade asignaturas para ver tu progreso.</div>';return;}
  subjects.forEach(s=>{
    const su=units.filter(u=>u.subject_id===s.id), passed=su.filter(u=>{const e=latestExam(u.id);return e&&getGradeStatus(e.grade)==="pass"}).length;
    const percent=su.length?Math.round(passed/su.length*100):0;
    const row=document.createElement("div"); row.className="progress-row dashboard-clickable"; row.tabIndex=0; row.setAttribute("role","button"); row.innerHTML=`<div class="progress-label"><span>${esc(s.name)}</span><span>${passed}/${su.length} aprobadas</span></div><div class="progress-track"><div class="progress-fill" style="width:${percent}%"></div></div>`;
    const goSubjects=()=>{navigateToPage("asignaturas");renderSubjects()};
    row.addEventListener("click",goSubjects); row.addEventListener("keydown",ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();goSubjects()}}); progress.appendChild(row);
  });
}
function renderSubjects() {
  const grid=$("subjects-grid"); grid.classList.toggle("hidden",Boolean(selectedSubjectId)); grid.innerHTML="";
  if(!subjects.length) grid.innerHTML='<div class="panel empty">Todavía no has creado asignaturas. Pulsa «Nueva asignatura» para empezar.</div>';
  subjects.forEach((s,i)=>{
    const su=units.filter(u=>u.subject_id===s.id), failed=su.filter(u=>{const e=latestExam(u.id);return e&&getGradeStatus(e.grade)==="fail"}).length;
    const card=document.createElement("article"); card.className="subject-card"; card.style.position="relative";
    card.innerHTML=`<div class="subject-card-top"><div class="subject-icon">${svgIcon("book")}</div><span class="pill">${su.length} UT</span></div><h3>${esc(s.name)}</h3><p>${failed?`${failed} unidad(es) suspendida(s)`:"Organiza tus unidades y apuntes"}</p><div class="subject-stats"><span>${svgIcon("layers")} ${su.length} unidades</span><span>${svgIcon("refresh")} ${failed} por recuperar</span></div>`;
    const actions=document.createElement("div"); actions.className="subject-management-actions";
    actions.style.cssText="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;position:relative;z-index:2";
    actions.innerHTML='<button type="button" class="small-button" data-subject-edit>Editar nombre</button><button type="button" class="small-button" data-subject-delete>Eliminar asignatura</button>';
    actions.querySelector("[data-subject-edit]").addEventListener("click",event=>{event.stopPropagation();editSubject(s.id)});
    actions.querySelector("[data-subject-delete]").addEventListener("click",event=>{event.stopPropagation();removeSubject(s.id)});
    card.addEventListener("click",()=>openSubject(s.id)); card.appendChild(actions); grid.appendChild(card);
  });
  $("subject-detail").classList.toggle("hidden",!selectedSubjectId);
  if(selectedSubjectId) renderSubjectDetail();
}
function openSubject(id, addHistory=true) {
  selectedSubjectId=id;
  renderSubjects();
  if(addHistory) saveNavigationState({studyPlanet:true, page:"asignaturas", subjectId:id}, "#asignaturas");
}
function renderSubjectDetail() {
  const s=subjects.find(x=>x.id===selectedSubjectId); if(!s){selectedSubjectId=null;renderSubjects();return;}
  $("detail-name").textContent=s.name; $("detail-icon").innerHTML=svgIcon("book");
  const host=$("units-list"); host.innerHTML="";
  const list=units.filter(u=>u.subject_id===s.id).sort((a,b)=>(a.position||0)-(b.position||0));
  if(!list.length) host.innerHTML='<div class="empty">Esta asignatura todavía no tiene unidades. Añade la primera UT.</div>';
  list.forEach(u=>{
    const e=latestExam(u.id), status=e?getGradeStatus(e.grade):"pending";
    const docs=documents.filter(d=>d.unit_id===u.id).length;
    const node=document.createElement("article");node.className="unit-card";
    node.innerHTML=`<div class="unit-card-head"><div><h3>${esc(u.name)}</h3><p>${docs} documento(s) · ${e?.exam_date?`Examen: ${niceDate(e.exam_date)}`:"Sin fecha de examen"}</p></div><div class="unit-actions"><button class="small-button" data-open="${esc(u.id)}">Abrir unidad</button><button class="small-button" data-edit="${esc(u.id)}">Renombrar</button><button class="small-button" data-delete="${esc(u.id)}">Eliminar</button></div></div><div class="unit-meta"><span>Resultado: <b class="pill ${status}">${e&&e.grade!==null?`${statusLabel(status)} · ${e.grade}/10`:"Sin nota"}</b></span></div>`;
    node.querySelector("[data-open]").addEventListener("click",()=>openUnit(u.id));
    node.querySelector("[data-edit]").addEventListener("click",()=>editUnit(u.id));
    node.querySelector("[data-delete]").addEventListener("click",()=>removeUnit(u.id));
    host.appendChild(node);
  });
}
$("subject-add").addEventListener("click",()=>openFormModal("Nueva asignatura","Nombre de la asignatura",[{name:"name",label:"Nombre",placeholder:"Ej. Matemáticas",required:true}],async v=>{
  if(subjects.some(s=>s.name.toLowerCase()===v.name.toLowerCase())) throw Error("Ya existe esa asignatura.");
  const row={id:uid(),name:v.name.trim(),created_at:new Date().toISOString()};
  if(currentUser) row.user_id=currentUser.id;
  const saved=await insertRow("subjects",row);subjects.push(saved);saveLocalIfNeeded();renderAll();toast("Asignatura creada.");
}));
async function editSubject(id){
  const subject=subjects.find(item=>item.id===id); if(!subject) return;
  openFormModal("Editar asignatura","Cambia el nombre sin perder su contenido",[{name:"name",label:"Nombre de la asignatura",value:subject.name,required:true}],async values=>{
    const name=values.name.trim();
    if(!name) throw Error("Escribe un nombre para la asignatura.");
    if(subjects.some(item=>item.id!==id&&item.name.trim().toLocaleLowerCase()===name.toLocaleLowerCase())) throw Error("Ya existe una asignatura con ese nombre.");
    await updateRow("subjects",id,{name});
    subject.name=name; saveLocalIfNeeded(); renderAll();
    if(selectedSubjectId===id) renderSubjectDetail();
    toast("Nombre de la asignatura actualizado.");
  });
}

async function removeSubject(id){
  const subject=subjects.find(item=>item.id===id); if(!subject) return;
  const subjectUnits=units.filter(unit=>unit.subject_id===id);
  const unitIds=subjectUnits.map(unit=>unit.id);
  const subjectDocs=documents.filter(doc=>unitIds.includes(doc.unit_id));
  const subjectExams=exams.filter(exam=>exam.subject_id===id||unitIds.includes(exam.unit_id));
  const summary=`Se eliminará «${subject.name}» y todo su contenido:\n\n• ${subjectUnits.length} unidad(es)\n• ${subjectExams.length} examen(es) y sus notas\n• ${subjectDocs.length} documento(s) y sus archivos\n\nEsta acción no se puede deshacer. ¿Continuar?`;
  if(!window.confirm(summary)) return;
  try{
    // Primero se eliminan los objetos del bucket privado. Si Storage falla,
    // no se borran las filas de la base de datos.
    if(currentUser&&supabaseClient){
      const paths=subjectDocs.map(doc=>doc.file_path).filter(Boolean);
      for(let i=0;i<paths.length;i+=100){
        const {error}=await supabaseClient.storage.from(STORAGE_BUCKET).remove(paths.slice(i,i+100));
        if(error) throw error;
      }
      for(const doc of subjectDocs) await deleteRow("documents",doc.id);
      for(const exam of subjectExams) await deleteRow("exams",exam.id);
      for(const unit of subjectUnits) await deleteRow("units",unit.id);
      await deleteRow("subjects",id);
    }
    documents=documents.filter(doc=>!unitIds.includes(doc.unit_id));
    exams=exams.filter(exam=>exam.subject_id!==id&&!unitIds.includes(exam.unit_id));
    units=units.filter(unit=>unit.subject_id!==id);
    subjects=subjects.filter(item=>item.id!==id);
    if(selectedSubjectId===id){selectedSubjectId=null;selectedUnitId=null;$("unit-backdrop").classList.add("hidden");}
    saveLocalIfNeeded(); renderAll(); showPage("asignaturas");
    toast("Asignatura y todo su contenido eliminados.");
  }catch(error){
    console.error("Error eliminando asignatura:",error);
    alert("No se pudo completar el borrado. No se ha actualizado la vista local. Detalle: "+(error.message||"Error desconocido"));
    try{await refreshData()}catch(refreshError){console.error(refreshError)}
  }
}

$("back-subjects").addEventListener("click",(event)=>{
  event.preventDefault();
  // Volver directamente al listado; no depender del historial del navegador.
  selectedSubjectId = null;
  selectedUnitId = null;
  $("unit-backdrop").classList.add("hidden");
  renderSubjects();
  showPage("asignaturas");
  saveNavigationState({studyPlanet:true,page:"asignaturas"},"#asignaturas",true);
});
$("unit-add").addEventListener("click",()=>openFormModal("Nueva unidad","Organiza el temario",[{name:"name",label:"Nombre de la unidad",placeholder:"Ej. UT1 · Números",required:true}],async v=>{
  const row={id:uid(),subject_id:selectedSubjectId,name:v.name.trim(),position:units.filter(u=>u.subject_id===selectedSubjectId).length,user_id:currentUser?.id||null};
  const saved=await insertRow("units",row);units.push(saved);saveLocalIfNeeded();renderSubjectDetail();renderDashboard();toast("Unidad creada.");
}));
async function editUnit(id){const u=units.find(x=>x.id===id);openFormModal("Renombrar unidad","",[{name:"name",label:"Nombre",value:u.name,required:true}],async v=>{await updateRow("units",id,{name:v.name.trim()});u.name=v.name.trim();saveLocalIfNeeded();renderSubjectDetail();renderDashboard();toast("Unidad actualizada.")})}
async function removeUnit(id){
  if(documents.some(d=>d.unit_id===id)){toast("Primero elimina los documentos de esta unidad.");return;}
  if(!confirm("¿Eliminar esta unidad y sus exámenes?"))return;
  for(const e of exams.filter(x=>x.unit_id===id))await deleteRow("exams",e.id);
  exams=exams.filter(x=>x.unit_id!==id);await deleteRow("units",id);units=units.filter(x=>x.id!==id);saveLocalIfNeeded();renderSubjectDetail();renderAll();toast("Unidad eliminada.");
}

function openUnit(id, addHistory=true) {
  selectedUnitId=id;activeUnitTab="documents";
  const u=units.find(x=>x.id===id),s=subjects.find(x=>x.id===u.subject_id);
  $("unit-modal-title").textContent=u.name;$("unit-subject-label").textContent=s?.name||"UNIDAD";
  $("unit-backdrop").classList.remove("hidden");showUnitTab("documents");renderDocuments();renderExamEditor();
  if(addHistory) saveNavigationState({studyPlanet:true, page:"asignaturas", subjectId:selectedSubjectId, unitId:id}, "#asignaturas");
}
function closeUnit(){$("unit-backdrop").classList.add("hidden");selectedUnitId=null}
$("unit-close").addEventListener("click",closeUnit);
$("unit-backdrop").addEventListener("click",e=>{if(e.target===$("unit-backdrop"))closeUnit()});
document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>showUnitTab(b.dataset.tab)));
function showUnitTab(tab){activeUnitTab=tab;document.querySelectorAll("[data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));$("unit-documents").classList.toggle("hidden",tab!=="documents");$("unit-exam").classList.toggle("hidden",tab!=="exam")}
function renderDocuments(){
  const host=$("documents-list");host.innerHTML="";const list=documents.filter(d=>d.unit_id===selectedUnitId);
  if(!list.length)host.innerHTML='<div class="empty">Todavía no hay apuntes subidos.</div>';
  list.forEach(d=>{
    const row=document.createElement("div");row.className="document-row";
    row.innerHTML=`<div><strong>📄 ${esc(d.file_name)}</strong><small>${d.file_size?`${(d.file_size/1024/1024).toFixed(2)} MB · `:""}${new Date(d.created_at).toLocaleDateString("es-ES")}</small></div><div class="document-actions"><button class="small-button" data-download>Descargar</button><button class="small-button" data-remove>Eliminar</button></div>`;
    row.querySelector("[data-download]").addEventListener("click",()=>downloadDocument(d));
    row.querySelector("[data-remove]").addEventListener("click",()=>removeDocument(d));
    host.appendChild(row);
  });
}
$("upload-form").addEventListener("submit",async e=>{
  e.preventDefault();const file=$("document-file").files[0];if(!file||!selectedUnitId)return;
  try{
    if(currentUser&&supabaseClient){
      const path=`${currentUser.id}/${selectedUnitId}/${uid()}-${file.name}`;
      const {error:upErr}=await supabaseClient.storage.from(STORAGE_BUCKET).upload(path,file,{upsert:false});
      if(upErr)throw upErr;
      const row={id:uid(),unit_id:selectedUnitId,file_name:file.name,file_path:path,file_size:file.size,mime_type:file.type,user_id:currentUser.id,created_at:new Date().toISOString()};
      const {data,error}=await supabaseClient.from("documents").insert(row).select().single();if(error)throw error;documents.push(data);
    }else{
      const dataUrl=await fileToDataURL(file);
      documents.push({id:uid(),unit_id:selectedUnitId,file_name:file.name,file_size:file.size,mime_type:file.type,data_url:dataUrl,created_at:new Date().toISOString()});
      saveLocalIfNeeded();
    }
    $("upload-form").reset();renderDocuments();renderSubjectDetail();toast("Documento añadido.");
  }catch(err){alert("No se pudo subir el documento: "+err.message)}
});
function fileToDataURL(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file)})}
async function downloadDocument(d){
  try{
    let url=d.data_url;
    if(currentUser&&supabaseClient){const {data,error}=await supabaseClient.storage.from(STORAGE_BUCKET).createSignedUrl(d.file_path,60);if(error)throw error;url=data.signedUrl}
    if(!url)throw Error("No se encontró el archivo.");
    const a=document.createElement("a");a.href=url;a.download=d.file_name;a.target="_blank";document.body.appendChild(a);a.click();a.remove();
  }catch(err){alert("No se pudo descargar: "+err.message)}
}
async function removeDocument(d){
  if(!confirm(`¿Eliminar ${d.file_name}?`))return;
  try{
    if(currentUser&&supabaseClient){const {error}=await supabaseClient.storage.from(STORAGE_BUCKET).remove([d.file_path]);if(error)throw error;await deleteRow("documents",d.id)}
    documents=documents.filter(x=>x.id!==d.id);saveLocalIfNeeded();renderDocuments();renderSubjectDetail();toast("Documento eliminado.");
  }catch(err){alert("No se pudo eliminar: "+err.message)}
}

function renderExamEditor(){
  const e=latestExam(selectedUnitId);
  editingExamId=e?.id||null;
  $("exam-date").value=e?.exam_date||"";$("exam-grade").value=e?.grade??"";$("exam-notes").value=e?.notes||"";
  updateExamStatus();
  const host=$("exam-history");host.innerHTML="";
  const history=exams.filter(x=>x.unit_id===selectedUnitId).sort((a,b)=>(b.exam_date||"").localeCompare(a.exam_date||""));
  if(history.length){
    host.innerHTML='<div class="history-heading"><h3>Registro de exámenes</h3><button type="button" class="small-button" id="new-exam-entry">＋ Nuevo examen</button></div>';
    history.forEach(x=>{
      const row=document.createElement("div");row.className="list-row";
      row.innerHTML=`<div><strong>${x.exam_date?niceDate(x.exam_date):"Sin fecha"}</strong><small>${esc(x.notes||"Sin observaciones")}</small></div><div class="history-actions"><span class="pill ${getGradeStatus(x.grade)}">${x.grade===null?"Sin nota":`${statusLabel(getGradeStatus(x.grade))} · ${x.grade}/10`}</span><button type="button" class="small-button" data-edit-exam>Editar</button></div>`;
      row.querySelector('[data-edit-exam]').addEventListener('click',()=>{
        editingExamId=x.id;$("exam-date").value=x.exam_date||"";$("exam-grade").value=x.grade??"";$("exam-notes").value=x.notes||"";updateExamStatus();toast("Puedes modificar la fecha, la nota y las observaciones.");
      });
      host.appendChild(row);
    });
    $("new-exam-entry").addEventListener("click",()=>{editingExamId=null;$("exam-date").value="";$("exam-grade").value="";$("exam-notes").value="";updateExamStatus();toast("Nuevo examen: completa sus datos.")});
  }
}

function updateExamStatus(){
  const value=$("exam-grade").value;const status=getGradeStatus(value);
  $("exam-status").textContent=value===""?"Añade una nota para conocer el resultado.":`Resultado automático: ${statusLabel(status)} (${value}/10).`;
  $("exam-status").style.color=status==="pass"?"#80e4b5":status==="fail"?"#ff9aaa":"";
}
$("exam-grade").addEventListener("input",updateExamStatus);
$("exam-form").addEventListener("submit",async e=>{
  e.preventDefault();const date=$("exam-date").value||null,grade=$("exam-grade").value===""?null:Number($("exam-grade").value),notes=$("exam-notes").value.trim();
  if(grade!==null&&(grade<0||grade>10)){alert("La nota debe estar entre 0 y 10.");return}
  try{
    const existing=editingExamId?exams.find(x=>x.id===editingExamId):null;
    if(existing){
      const changes={exam_date:date,grade,notes,created_at:new Date().toISOString()};
      await updateRow("exams",existing.id,changes);Object.assign(existing,changes);
    }else{
      const row={id:uid(),unit_id:selectedUnitId,subject_id:units.find(u=>u.id===selectedUnitId).subject_id,exam_date:date,grade,notes,user_id:currentUser?.id||null,created_at:new Date().toISOString()};
      const saved=await insertRow("exams",row);exams.push(saved);editingExamId=saved.id;
    }
    saveLocalIfNeeded();renderExamEditor();renderSubjectDetail();renderAll();toast("Examen guardado correctamente.");
  }catch(err){alert("No se pudo guardar el examen: "+err.message)}
});

// El campo input type=date abre el calendario nativo del navegador al seleccionarlo.


function renderRecoveries(){
  const views={recover:$("recovery-list"),passed:$("approved-list"),pending:$("pending-list")};
  Object.values(views).forEach(host=>host.innerHTML="");
  if(!subjects.length){Object.values(views).forEach(host=>host.innerHTML='<div class="panel empty">Primero añade alguna asignatura y sus unidades.</div>');return}
  const groups={recover:[],passed:[],pending:[]};
  subjects.forEach(subject=>{
    const rows=units.filter(u=>u.subject_id===subject.id).map(unit=>({unit,exam:latestExam(unit.id)}));
    for(const row of rows){const status=row.exam?getGradeStatus(row.exam.grade):"pending";groups[status==="fail"?"recover":status==="pass"?"passed":"pending"].push({...row,subject})}
  });
  const empty={recover:"No tienes unidades suspendidas. ¡Buen trabajo!",passed:"Todavía no tienes exámenes aprobados registrados.",pending:"No hay unidades pendientes de evaluar."};
  Object.entries(groups).forEach(([key,rows])=>{
    const host=views[key];
    if(!rows.length){host.innerHTML=`<div class="panel empty">${empty[key]}</div>`;return}
    const bySubject=new Map();rows.forEach(row=>{if(!bySubject.has(row.subject.id))bySubject.set(row.subject.id,{subject:row.subject,items:[]});bySubject.get(row.subject.id).items.push(row)});
    bySubject.forEach(group=>{
      const section=document.createElement("section");section.className="recovery-group";
      section.innerHTML=`<h3>${esc(group.subject.name)} <span class="pill ${key==="passed"?"pass":key==="recover"?"fail":"pending"}">${group.items.length} ${key==="passed"?"aprobado(s)":key==="recover"?"por recuperar":"sin evaluar"}</span></h3>`;
      group.items.forEach(({unit,exam})=>{
        const item=document.createElement("div");item.className="recovery-item";
        item.innerHTML=`<div><strong>${esc(unit.name)}</strong><small>${exam?.grade!==null&&exam?.grade!==undefined?`Nota: ${exam.grade}/10`:("Todavía sin nota")}${exam?.exam_date?` · ${niceDate(exam.exam_date)}`:""}</small></div><span class="pill ${key==="passed"?"pass":key==="recover"?"fail":"pending"}">${key==="passed"?"Aprobado":key==="recover"?"Recuperar":"Sin evaluar"}</span>`;
        item.addEventListener("click",()=>{
        navigateToPage("asignaturas");
        openSubject(group.subject.id);
        setTimeout(()=>{openUnit(unit.id);showUnitTab("exam")},0);
      });section.appendChild(item);
      });host.appendChild(section);
    });
  });
}
document.querySelectorAll("[data-status-view]").forEach(button=>button.addEventListener("click",()=>openRecoveryView(button.dataset.statusView)));

function renderCalendar(){
  const year=calendarCursor.getFullYear(),month=calendarCursor.getMonth();
  $("calendar-month").textContent=new Date(year,month,1).toLocaleDateString("es-ES",{month:"long",year:"numeric"});
  const first=new Date(year,month,1),offset=(first.getDay()+6)%7,days=new Date(year,month+1,0).getDate(),prevDays=new Date(year,month,0).getDate();
  const host=$("calendar-days");host.innerHTML="";
  for(let i=0;i<42;i++){
    let date,muted=false;
    if(i<offset){date=new Date(year,month-1,prevDays-offset+i+1);muted=true}
    else if(i>=offset+days){date=new Date(year,month+1,i-offset-days+1);muted=true}
    else date=new Date(year,month,i-offset+1);
    const key=dateKey(date),events=exams.filter(e=>e.exam_date===key);
    const cell=document.createElement("button");cell.className="day-cell"+(muted?" muted-day":"")+(key===selectedDate?" selected":"")+(key===dateKey(new Date())?" today":"");
    cell.innerHTML=`<span class="day-number">${date.getDate()}</span><span class="day-dots">${events.slice(0,4).map(e=>{const st=getGradeStatus(e.grade);return `<i class="dot ${st==="pass"?"green-dot":st==="fail"?"red-dot":"purple-dot"}"></i>`}).join("")}</span>`;
    cell.addEventListener("click",()=>{selectedDate=key;renderCalendar()});host.appendChild(cell);
  }
  const todays=exams.filter(e=>e.exam_date===selectedDate);
  $("selected-date-title").textContent=niceDate(selectedDate);
  const eventHost=$("selected-day-events");eventHost.innerHTML="";
  if(!todays.length)eventHost.innerHTML='<div class="empty">No tienes exámenes apuntados para este día.</div>';
  todays.forEach(e=>{
    const s=subjects.find(x=>x.id===e.subject_id),u=units.find(x=>x.id===e.unit_id),st=getGradeStatus(e.grade);
    eventHost.insertAdjacentHTML("beforeend",`<div class="list-row"><div><strong>${esc(s?.name||"Asignatura")} · ${esc(u?.name||"Unidad")}</strong><small>${esc(e.title||"Examen")} ${e.grade!==null?`· Nota: ${e.grade}/10`:""}</small></div><span class="pill ${st}">${statusLabel(st)}</span></div>`);
  });
}
$("prev-month").addEventListener("click",()=>{calendarCursor.setMonth(calendarCursor.getMonth()-1);renderCalendar()});
$("next-month").addEventListener("click",()=>{calendarCursor.setMonth(calendarCursor.getMonth()+1);renderCalendar()});
$("calendar-add").addEventListener("click",()=>startExamCreation());
function startExamCreation(){
  if(!subjects.length){toast("Primero crea una asignatura y una unidad.");showPage("asignaturas");return}
  const choices=units.map(u=>({value:u.id,label:`${subjects.find(s=>s.id===u.subject_id)?.name||"Asignatura"} — ${u.name}`}));
  if(!choices.length){toast("Primero crea una unidad dentro de una asignatura.");showPage("asignaturas");return}
  openFormModal("Añadir fecha de examen","Selecciona la unidad",[
    {name:"unit_id",label:"Asignatura y unidad",type:"select",options:choices,required:true},
    {name:"date",label:"Fecha del examen",type:"date",required:true}
  ],async v=>{
    const unit=units.find(u=>u.id===v.unit_id);
    const row={id:uid(),unit_id:unit.id,subject_id:unit.subject_id,exam_date:v.date,grade:null,notes:"",user_id:currentUser?.id||null,created_at:new Date().toISOString()};
    const saved=await insertRow("exams",row);exams.push(saved);saveLocalIfNeeded();renderAll();calendarCursor=new Date(v.date+"T12:00:00");selectedDate=v.date;renderCalendar();toast("Fecha de examen añadida.");
  });
}

function openFormModal(title,eyebrow,fields,onSave){
  $("modal-title").textContent=title;$("modal-eyebrow").textContent=eyebrow||"STUDYPLANET";
  const host=$("modal-fields");host.innerHTML="";
  fields.forEach(f=>{
    const label=document.createElement("label");label.textContent=f.label;
    let input;
    if(f.type==="select"){input=document.createElement("select");input.innerHTML='<option value="">Selecciona...</option>'+f.options.map(o=>`<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("")}
    else{input=document.createElement("input");input.type=f.type||"text";input.placeholder=f.placeholder||"";if(f.value)input.value=f.value}
    input.name=f.name;input.required=Boolean(f.required);label.appendChild(input);host.appendChild(label);
  });
  $("modal-backdrop").classList.remove("hidden");
  $("modal-form").onsubmit=async e=>{
    e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget).entries());
    try{await onSave(values);$("modal-backdrop").classList.add("hidden");}catch(err){alert(err.message||"Ha ocurrido un error.")}
  };
  $("modal-form").reset();
  fields.forEach(f=>{const el=$("modal-fields").querySelector(`[name="${f.name}"]`);if(el&&f.value)el.value=f.value});
}
function closeModal(){$("modal-backdrop").classList.add("hidden")}
$("modal-close").addEventListener("click",closeModal);$("modal-cancel").addEventListener("click",closeModal);
$("modal-backdrop").addEventListener("click",e=>{if(e.target===$("modal-backdrop"))closeModal()});

function updateUserUI(){
  const status=$("account-status"),email=$("account-email"),button=$("auth-open");
  if(status) status.textContent=currentUser?"Cuenta conectada":"Modo de prueba";
  if(email) email.textContent=currentUser?(currentUser.email||"Sesión iniciada")+" · Datos sincronizados con Supabase":"Los datos se guardan en este dispositivo.";
  if(button) button.textContent=currentUser?"Gestionar cuenta":"Iniciar sesión / Crear cuenta";
}
function clearAuthFields(){
  $("auth-form").reset();
  $("auth-email").value="";
  $("auth-password").value="";
}
function closeAuthModal(){
  $("auth-backdrop").classList.add("hidden");
  clearAuthFields();
}
$("auth-open").addEventListener("click",()=>{
  clearAuthFields();
  $("auth-backdrop").classList.remove("hidden");
  $("auth-logout").classList.toggle("hidden",!currentUser);
  $("auth-delete").classList.toggle("hidden",!currentUser);
  $("auth-message").textContent=hasSupabaseConfig?"":"Primero tendremos que añadir la URL y la clave de Supabase en script.js.";
  if(currentUser) $("auth-message").textContent="Tu sesión ya está iniciada.";
});
$("auth-close").addEventListener("click",closeAuthModal);
document.querySelectorAll("[data-auth]").forEach(b=>b.addEventListener("click",()=>{
  authMode=b.dataset.auth;
  document.querySelectorAll("[data-auth]").forEach(x=>x.classList.toggle("active",x===b));
  $("auth-submit").textContent=authMode==="login"?"Iniciar sesión":"Crear cuenta";
  $("auth-message").textContent="";
  clearAuthFields();
}));
$("auth-form").addEventListener("submit",async e=>{
  e.preventDefault();
  if(!supabaseClient){
    $("auth-message").textContent="La conexión con Supabase todavía no está configurada. La app sigue funcionando en modo de prueba.";
    return;
  }
  const email=$("auth-email").value.trim();
  const password=$("auth-password").value;
  const result=authMode==="signup"
    ? await supabaseClient.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin }
      })
    : await supabaseClient.auth.signInWithPassword({email,password});
  if(result.error){
    $("auth-message").textContent=result.error.message;
    return;
  }
  currentUser=result.data.user;
  clearAuthFields();
  if(authMode==="signup" && !result.data.session){
    $("auth-message").textContent="Cuenta creada. Revisa tu correo para confirmar la dirección antes de iniciar sesión.";
    return;
  }
  try{
    await refreshData();
  }catch(err){
    $("auth-message").textContent="Cuenta conectada, pero hubo un problema cargando los datos: "+err.message;
    return;
  }
  updateUserUI();
  $("auth-logout").classList.remove("hidden");
  closeAuthModal();
  showPage("inicio");
  toast("Sesión iniciada correctamente.");
});
$("auth-logout").addEventListener("click",async()=>{
  if(supabaseClient) await supabaseClient.auth.signOut();
  currentUser=null;
  localLoad();
  renderAll();
  clearAuthFields();
  $("auth-message").textContent="Has cerrado sesión.";
  $("auth-logout").classList.add("hidden");
  updateUserUI();
});

$("auth-delete").addEventListener("click",async()=>{
  if(!supabaseClient || !currentUser){
    $("auth-message").textContent="Debes iniciar sesión para eliminar tu cuenta.";
    return;
  }
  const confirmed=window.confirm(
    "¿Seguro que quieres eliminar tu cuenta de StudyPlanet? Se borrarán permanentemente tu cuenta, asignaturas, unidades, exámenes y documentos. Esta acción no se puede deshacer."
  );
  if(!confirmed) return;

  const button=$("auth-delete");
  button.disabled=true;
  button.textContent="Eliminando cuenta...";
  $("auth-message").textContent="Estamos eliminando tu cuenta y tus archivos...";
  try{
    const {data,error}=await supabaseClient.functions.invoke("delete-account");
    if(error) throw error;
    if(data?.error) throw new Error(data.error);

    await supabaseClient.auth.signOut();
    currentUser=null;
    subjects=[]; units=[]; exams=[]; documents=[];
    localStorage.removeItem("sp-subjects");
    localStorage.removeItem("sp-units");
    localStorage.removeItem("sp-exams");
    localStorage.removeItem("sp-documents");
    renderAll();
    closeAuthModal();
    $("auth-logout").classList.add("hidden");
    $("auth-delete").classList.add("hidden");
    updateUserUI();
    showPage("inicio");
    toast("Tu cuenta y sus datos se han eliminado.");
  }catch(err){
    console.error(err);
    $("auth-message").textContent="No se pudo eliminar la cuenta: "+(err.message||"Error desconocido")+". Comprueba que la función delete-account esté configurada en Supabase.";
  }finally{
    button.disabled=false;
    button.textContent="Eliminar mi cuenta";
  }
});

function renderSettings(){
  if($("app-language")) $("app-language").value=appSettings.language||"es";
  if($("app-theme")) $("app-theme").value=appSettings.theme||"dark";
}
function saveSettings(){
  appSettings={...appSettings,language:$("app-language").value,theme:$("app-theme").value};
  localStorage.setItem("sp-settings",JSON.stringify(appSettings));
  applyTheme();
  applyLanguage();
  $("settings-status").textContent=appSettings.language==="en"?"Preferences saved on this device.":appSettings.language==="ca"?"Preferències desades en aquest dispositiu.":"Preferencias guardadas en este dispositivo.";
  toast(appSettings.language==="en"?"Settings saved.":appSettings.language==="ca"?"Configuració desada.":"Configuración guardada.");
}
function applyTheme(){document.body.classList.toggle("light-theme",appSettings.theme==="light")}
const translations={
  ca:{"MI ESPACIO":"EL MEU ESPAI","TU ESPACIO DE ESTUDIO":"EL TEU ESPAI D'ESTUDI","Resumen":"Resum","Calendario":"Calendari","Asignaturas":"Assignatures","Mis asignaturas":"Les meves assignatures","Recuperaciones":"Recuperacions","Mis recuperaciones":"Les meves recuperacions","Configuración":"Configuració","Cuenta":"Compte","Curso académico":"Curs acadèmic","¡Hola!":"Hola!","Cada pequeño avance cuenta. Sigue a tu ritmo.":"Cada petit avanç compta. Continua al teu ritme.","Próximos exámenes":"Propers exàmens","Unidades aprobadas":"Unitats aprovades","Por recuperar":"Per recuperar","LO QUE VIENE":"EL QUE VE","Ver calendario →":"Veure calendari →","TU PROGRESO":"EL TEU PROGRÉS","Tu progreso general":"El teu progrés general","TU ACTIVIDAD":"LA TEVA ACTIVITAT","Últimas actividades":"Últimes activitats","UN CONSEJO PARA TI":"UN CONSELL PER A TU","Consejo de StudyPlanet":"Consell de StudyPlanet","Añadir examen":"Afegir examen","Nueva asignatura":"Nova assignatura","Todas las asignaturas":"Totes les assignatures","Añadir unidad":"Afegir unitat","PLANIFICACIÓN":"PLANIFICACIÓ","Calendario de exámenes":"Calendari d'exàmens","AGENDA":"AGENDA","Preferencias":"Preferències","Idioma":"Idioma","Apariencia":"Aparença","Modo oscuro":"Mode fosc","Modo claro":"Mode clar","Guardar configuración":"Desar configuració","TU PERFIL":"EL TEU PERFIL","Iniciar sesión / Crear cuenta":"Iniciar sessió / Crear compte"},
  en:{"MI ESPACIO":"MY SPACE","TU ESPACIO DE ESTUDIO":"YOUR STUDY SPACE","Resumen":"Dashboard","Calendario":"Calendar","Asignaturas":"Subjects","Mis asignaturas":"My subjects","Recuperaciones":"Resits","Mis recuperaciones":"My resits","Configuración":"Settings","Cuenta":"Account","Curso académico":"Academic year","¡Hola!":"Hello!","Cada pequeño avance cuenta. Sigue a tu ritmo.":"Every small step counts. Keep going at your own pace.","Próximos exámenes":"Upcoming exams","Unidades aprobadas":"Units passed","Por recuperar":"To resit","LO QUE VIENE":"COMING UP","Ver calendario →":"View calendar →","TU PROGRESO":"YOUR PROGRESS","Tu progreso general":"Overall progress","TU ACTIVIDAD":"YOUR ACTIVITY","Últimas actividades":"Recent activity","UN CONSEJO PARA TI":"A TIP FOR YOU","Consejo de StudyPlanet":"StudyPlanet tip","Añadir examen":"Add exam","Nueva asignatura":"New subject","Todas las asignaturas":"All subjects","Añadir unidad":"Add unit","PLANIFICACIÓN":"PLANNING","Calendario de exámenes":"Exam calendar","AGENDA":"AGENDA","Preferencias":"Preferences","Idioma":"Language","Apariencia":"Appearance","Modo oscuro":"Dark mode","Modo claro":"Light mode","Guardar configuración":"Save settings","TU PERFIL":"YOUR PROFILE","Iniciar sesión / Crear cuenta":"Log in / Sign up"}
};
const originalTextNodes=new WeakMap();
function applyLanguage(){
  const lang=appSettings.language||"es", dict=translations[lang]||{};
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  let node; while((node=walker.nextNode())){
    if(!originalTextNodes.has(node)) originalTextNodes.set(node,node.nodeValue);
    const original=originalTextNodes.get(node), key=original.trim();
    if(!key) continue;
    const translated=dict[key];
    if(translated){const next=original.replace(key,translated);if(node.nodeValue!==next) node.nodeValue=next;}
    else if(lang==="es" && node.nodeValue!==original) node.nodeValue=original;
  }
  document.documentElement.lang=lang;
  const titleMap={es:"Resumen",ca:"Resum",en:"Dashboard"};
  const pageTitle=$("page-title"); if(pageTitle && !$("page-inicio").classList.contains("active")){
    const page=document.querySelector(".page.active")?.id?.replace("page-","");
    const names={es:{calendario:"Calendario",asignaturas:"Asignaturas",recuperaciones:"Recuperaciones",configuracion:"Configuración",cuenta:"Cuenta"},ca:{calendario:"Calendari",asignaturas:"Assignatures",recuperaciones:"Recuperacions",configuracion:"Configuració",cuenta:"Compte"},en:{calendario:"Calendar",asignaturas:"Subjects",recuperaciones:"Resits",configuracion:"Settings",cuenta:"Account"}};
    pageTitle.textContent=(names[lang]||names.es)[page]||titleMap[lang];
  } else if(pageTitle) pageTitle.textContent=titleMap[lang];
}
const languageObserver=new MutationObserver(()=>{if(!languageObserver.busy){languageObserver.busy=true;requestAnimationFrame(()=>{applyLanguage();languageObserver.busy=false;});}});
languageObserver.observe(document.body,{childList:true,subtree:true,characterData:true});
$("app-language")?.addEventListener("change",()=>{appSettings.language=$("app-language").value;localStorage.setItem("sp-settings",JSON.stringify(appSettings));applyLanguage();});
function setupCourseYear(){const select=$("course-year");if(!select)return;const now=new Date(),year=now.getMonth()>=8?now.getFullYear():now.getFullYear()-1;const current=appSettings.courseYear||`${year}-${year+1}`;select.innerHTML="";for(let y=year-2;y<=year+2;y++){const value=`${y}-${y+1}`,o=document.createElement("option");o.value=value;o.textContent=value;select.appendChild(o)}select.value=current;select.addEventListener("change",()=>{appSettings.courseYear=select.value;localStorage.setItem("sp-settings",JSON.stringify(appSettings))})}
$("settings-save")?.addEventListener("click",saveSettings);
$("subject-exam-add")?.addEventListener("click",()=>startExamCreation());
async function initialize(){
  $("today-label").textContent=new Date().toLocaleDateString("es-ES",{weekday:"long",day:"numeric",month:"long"});
  setupCourseYear();applyTheme();applyLanguage();
  const firstName=currentUser?.user_metadata?.name||currentUser?.email?.split("@")[0]||"estudiante";
  if($("welcome-greeting")) $("welcome-greeting").textContent=`¡Hola, ${firstName}!`;
  if(supabaseClient){
    const {data}=await supabaseClient.auth.getSession();currentUser=data.session?.user||null;
    supabaseClient.auth.onAuthStateChange(async(event,session)=>{
      currentUser=session?.user||null;
      try{
        await refreshData();
        if(event==="SIGNED_IN" && currentUser){
          updateUserUI();
          $("auth-logout").classList.remove("hidden");
          closeAuthModal();
          showPage("inicio");
          toast("Correo confirmado. Has iniciado sesión.");
        }
      }catch(err){
        console.error(err);
        toast("Error sincronizando: "+err.message);
      }
    });
  }
  try{await refreshData()}catch(err){console.error(err);toast("No se pudieron cargar los datos: "+err.message)}
  const hash=location.hash.replace("#","");
  const initialPage=["inicio","calendario","asignaturas","recuperaciones","configuracion","cuenta"].includes(hash)?hash:"inicio";
  showPage(initialPage);
  saveNavigationState({studyPlanet:true, page:initialPage}, `#${initialPage}`, true);
}
initialize();
