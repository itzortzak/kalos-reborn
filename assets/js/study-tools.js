/* Local, optional study tools. No server, account or telemetry. */
(() => {
  "use strict";
  const KEY = "kalos-reborn.study.v1";
  const LIMITS = { favorites:100, history:20 };
  const cleanText = (value) => typeof value === "string" ? value.slice(0,300) : "";
  function entryRef(entry) {
    return {u:cleanText(entry.u),b:cleanText(entry.b),t:cleanText(entry.t)};
  }
  const refKey = (entry) => JSON.stringify([entry.u,entry.b,entry.t]);
  function sanitize(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const favorites = Array.isArray(source.favorites) ? source.favorites.filter(e=>e&&typeof e==="object").map(entryRef).filter(e=>e.u||e.b) : [];
    const historyEnabled = source.historyEnabled === true;
    const history = historyEnabled && Array.isArray(source.history) ? source.history.filter(e=>typeof e==="string").map(cleanText).filter(Boolean) : [];
    return {favorites:[...new Map(favorites.map(e=>[refKey(e),e])).values()].slice(0,LIMITS.favorites),
      history:[...new Set(history)].slice(0,LIMITS.history),historyEnabled};
  }
  function load(storage) {
    try {return sanitize(JSON.parse(storage.getItem(KEY)||"null"));} catch {return sanitize(null);}
  }
  function save(storage,state) {
    try {storage.setItem(KEY,JSON.stringify(sanitize(state)));return true;} catch {return false;}
  }
  function toggleFavorite(state,entry) {
    const e=entryRef(entry),id=refKey(e);
    const at=state.favorites.findIndex(item=>refKey(item)===id);
    if(at>=0){state.favorites.splice(at,1);return false;}
    state.favorites.unshift(e);state.favorites.length=Math.min(state.favorites.length,LIMITS.favorites);return true;
  }
  function addHistory(state,query) {
    if(!state.historyEnabled||!query)return;
    const q=cleanText(query).trim();if(!q)return;
    state.history=[q,...state.history.filter(item=>item!==q)].slice(0,LIMITS.history);
  }
  function visibleMeanings(entry,language) {
    const result={};
    for(const lang of ["en","es","fr"]){
      if(language!=="all"&&language!==lang)continue;
      if(Array.isArray(entry.m?.[lang])&&entry.m[lang].length)result[lang]=entry.m[lang].map(String);
    }
    return result;
  }
  function entryText(entry,language) {
    const lines=[...new Set([entry.u||entry.b||"",entry.b||"",entry.t||""].filter(Boolean))];
    for(const [lang,meanings] of Object.entries(visibleMeanings(entry,language)))lines.push(lang.toUpperCase()+": "+meanings.join("; "));
    return lines.join("\n");
  }
  function init() {
    const byId=id=>document.getElementById(id);
    const favorites=byId("study-favorites"),history=byId("study-history"),status=byId("study-status"),language=byId("meaning-language");
    if(!favorites||!history||!status||!language)return;
    // Access to localStorage itself can throw in restricted browser environments.
    let storage;try{storage=window.localStorage;}catch{storage=null;}
    const state=load(storage);
    const historyToggle=byId("history-enabled");
    const pageCopy=byId("copy-page"),pageExport=byId("export-page");
    let rows=[],rowButtons=[];
    function tell(message){status.textContent=message;}
    function persist(){if(!save(storage,state)){tell("Η τοπική αποθήκευση δεν είναι διαθέσιμη. Οι επιλογές ισχύουν μόνο μέχρι την ανανέωση.");return false;}return true;}
    function search(entry){
      byId("lexicon-query").value=entry.u||entry.b;
      byId("location-mode").value="exact";
      byId("ignore-mode").value="nothing";
      byId("case-sensitive").checked=Boolean(entry.u);
      const filters=[...document.querySelectorAll('input[name="pos"]')];
      const known=filters.some(node=>node.value===entry.t);
      for(const node of filters)node.checked=!known||node.value===entry.t;
      window.KalosStudy.search?.();
      byId("lexicon-query").focus();
    }
    function button(label,fn){
      const b=document.createElement("button");b.type="button";b.className="button secondary study-small";b.textContent=label;b.addEventListener("click",fn);return b;
    }
    function refresh(){
      const focused=document.activeElement;
      const list=favorites.contains(focused)?favorites:history.contains(focused)?history:null;
      const focusIndex=list?[...list.querySelectorAll("button")].indexOf(focused):-1;
      favorites.replaceChildren();history.replaceChildren();
      for(const entry of state.favorites){
        const li=document.createElement("li"),label=entry.u||entry.b;
        li.append(button(label+" · "+entry.t,()=>search(entry)));
        const remove=button("Αφαίρεση",()=>{toggleFavorite(state,entry);persist();refresh();});
        remove.setAttribute("aria-label","Αφαίρεση "+label+" από τα αγαπημένα");li.append(remove);favorites.append(li);
      }
      for(const query of state.history){
        const li=document.createElement("li");li.append(button(query,()=>{
          byId("lexicon-query").value=query;
          byId("location-mode").value="beginning";
          byId("ignore-mode").value="all";
          byId("case-sensitive").checked=false;
          document.querySelectorAll('input[name="pos"]').forEach(node=>{node.checked=true;});
          window.KalosStudy.search?.();byId("lexicon-query").focus();
        }));history.append(li);
      }
      byId("favorites-empty").hidden=state.favorites.length>0;
      byId("history-empty").hidden=state.history.length>0;
      byId("history-empty").textContent=state.historyEnabled?"Δεν υπάρχουν αποθηκευμένες αναζητήσεις.":"Το ιστορικό είναι απενεργοποιημένο.";
      historyToggle.checked=state.historyEnabled;
      if(list&&focusIndex>=0){
        const buttons=list.querySelectorAll("button");
        (buttons[Math.min(focusIndex,buttons.length-1)]||byId(list===favorites?"clear-favorites":"clear-history")).focus();
      }
      for(const {button:b,entry} of rowButtons){
        const selected=state.favorites.some(e=>refKey(e)===refKey(entryRef(entry)));
        b.setAttribute("aria-pressed",String(selected));b.textContent=selected?"★ Αγαπημένο":"☆ Αγαπημένο";
      }
    }
    async function copy(text) {
      try {await navigator.clipboard.writeText(text);tell("Το κείμενο αντιγράφηκε.");}
      catch {
        const field=byId("study-copy-text");field.value=text;byId("study-copy-fallback").hidden=false;
        field.focus();field.select();tell("Επιλέξτε Αντιγραφή από το πληκτρολόγιο ή το μενού της συσκευής.");
      }
    }
    function setRows(entries,cards) {
      rows=entries;rowButtons=[];
      pageCopy.disabled=pageExport.disabled=!rows.length;
      for(let i=0;i<rows.length;i++){
        const entry=rows[i],card=cards[i];if(!card)continue;
        const actions=document.createElement("div");actions.className="study-actions";
        const copyButton=button("Αντιγραφή",()=>copy(entryText(entry,language.value)));
        const favorite=button("☆ Αγαπημένο",()=>{
          const added=toggleFavorite(state,entry);
          if(persist())tell(added?"Το λήμμα προστέθηκε στα αγαπημένα.":"Το λήμμα αφαιρέθηκε από τα αγαπημένα.");
          refresh();
        });
        favorite.setAttribute("aria-label","Αγαπημένο: "+(entry.u||entry.b));
        actions.append(copyButton,favorite);
        if(entry.t==="VER"){
          const link=document.createElement("a");link.className="button ghost study-small";link.href="https://github.com/itzortzak/Ancient-Greek-Verb-Lab";link.target="_blank";link.rel="noopener";link.textContent="Ancient Greek Verb Lab ↗";actions.append(link);
        }
        card.append(actions);rowButtons.push({button:favorite,entry});
      }
      applyLanguage();refresh();
    }
    function applyLanguage(){
      document.querySelectorAll("#search-results .meanings [data-language]").forEach(node=>{node.hidden=language.value!=="all"&&node.dataset.language!==language.value;});
      document.querySelectorAll("#search-results .meanings").forEach(node=>{
        const fallback=node.querySelector(".meaning-unavailable");
        if(fallback)fallback.hidden=[...node.querySelectorAll("[data-language]")].some(row=>!row.hidden);
      });
    }
    historyToggle.addEventListener("change",()=>{state.historyEnabled=historyToggle.checked;if(!state.historyEnabled)state.history=[];persist();refresh();});
    byId("clear-history").addEventListener("click",()=>{state.history=[];persist();refresh();});
    byId("clear-favorites").addEventListener("click",()=>{state.favorites=[];persist();refresh();});
    language.addEventListener("change",applyLanguage);
    pageCopy.addEventListener("click",()=>copy(rows.map(e=>entryText(e,language.value)).join("\n\n")));
    pageExport.addEventListener("click",()=>{
      if(!rows.length)return;
      const data={source:"Kalós 4.15 — Kalos Reborn, current results page",language:language.value,entries:rows.map(e=>({...entryRef(e),meanings:visibleMeanings(e,language.value)}))};
      const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json;charset=utf-8"}));
      const a=document.createElement("a");a.href=url;a.download="kalos-results-page.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
      tell("Εξήχθη η τρέχουσα σελίδα αποτελεσμάτων.");
    });
    byId("close-copy-fallback").addEventListener("click",()=>{byId("study-copy-fallback").hidden=true;byId("study-copy-text").value="";});
    window.KalosStudy={setRows,record(query){addHistory(state,query);if(state.historyEnabled)persist();refresh();},search:null};
    refresh();
  }
  if(typeof module!=="undefined"&&module.exports)module.exports={sanitize,load,save,entryRef,refKey,toggleFavorite,addHistory,visibleMeanings,entryText,LIMITS};
  else document.addEventListener("DOMContentLoaded",init);
})();
