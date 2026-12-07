/* Optional web-wrapper keyboard. Never changes the preserved lexicon. */
(() => {
  "use strict";
  const letters = "αβγδεζηθικλμνξοπρσςτυφχψω";
  const beta = "ABGDEZHQIKLMNCOPRSTUFXYW";
  const marks = [
    ["acute","\u0301","◌́","Οξεία","accent","αεηιουω"],
    ["grave","\u0300","◌̀","Βαρεία","accent","αεηιουω"],
    ["circumflex","\u0342","◌͂","Περισπωμένη","accent","αηιυω"],
    ["smooth","\u0313","◌̓","Ψιλή","breathing","αεηιουωρ"],
    ["rough","\u0314","◌̔","Δασεία","breathing","αεηιουωρ"],
    ["diaeresis","\u0308","◌̈","Διαλυτικά","breathing","ιυ"],
    ["subscript","\u0345","◌ͅ","Υπογεγραμμένη","iota","αηω"],
    ["macron","\u0304","◌̄","Μακρό","length","αιυ"],
    ["breve","\u0306","◌̆","Βραχύ","length","αιυ"]
  ].map(([id,char,label,name,group,allowed])=>({id,char,label,name,group,allowed}));
  const groups = ["length","breathing","accent","iota"];
  function target(value,start,end) {
    if (start !== end) return {start,end,text:value.slice(start,end)};
    const left = value.slice(0,start);
    const match = left.match(/\P{M}\p{M}*$/u);
    if (!match) return null;
    // A caret inside decomposed combining marks should operate on the whole letter.
    const right = value.slice(end).match(/^\p{M}*/u)[0];
    return {start:start-match[0].length,end:end+right.length,text:match[0]+right};
  }
  function markEdit(value,start,end,id) {
    const t = target(value,start,end);
    if (!t) return null;
    const [base,...existing] = Array.from(t.text.normalize("NFD"));
    if (!base || !/^\p{Script=Greek}$/u.test(base) || existing.some(c=>!/^\p{M}$/u.test(c))) return null;
    const mark = marks.find(m=>m.id===id);
    if (id !== "clear" && (!mark || !mark.allowed.includes(base.toLowerCase()))) return null;
    if (id === "clear") return {...t,text:base.normalize("NFC")};
    const selected = new Map();
    const unknown = [];
    for (const c of existing) {
      const known=marks.find(m=>m.char===c);
      if (known) selected.set(known.group,c);
      else unknown.push(c);
    }
    // A second press removes the same mark; a different mark replaces its group.
    if (selected.get(mark.group)===mark.char) selected.delete(mark.group);
    else selected.set(mark.group,mark.char);
    return {...t,text:(base+groups.map(g=>selected.get(g)||"").join("")+unknown.join("")).normalize("NFC")};
  }
  function deleteEdit(value,start,end) {
    if(start!==end) return {start,end,text:""};
    if(start===0) return null;
    const t=target(value,start,end);
    return t ? {...t,text:""} : null;
  }
  function init() {
    const input=document.getElementById("lexicon-query");
    const panel=document.getElementById("polytonic-keyboard");
    if(!input||!panel) return;
    const keys=document.getElementById("keyboard-letters");
    const symbols=document.getElementById("keyboard-symbols");
    const status=document.getElementById("keyboard-status");
    const greekMode=document.getElementById("keyboard-greek");
    const betaMode=document.getElementById("keyboard-beta");
    const shift=document.getElementById("keyboard-shift");
    const help=document.getElementById("keyboard-help");
    let mode="greek", upper=false;
    const selection=()=>[input.selectionStart??input.value.length,input.selectionEnd??input.value.length];
    const change=(edit)=>{
      if(!edit){status.textContent="Επιλέξτε ένα κατάλληλο γράμμα ή τοποθετήστε τον δρομέα αμέσως μετά από αυτό.";return;}
      input.setRangeText(edit.text,edit.start,edit.end,"end");
      input.dispatchEvent(new Event("input",{bubbles:true}));
      status.textContent="";
    };
    const insert=(text)=>{const [start,end]=selection();change({start,end,text});};
    function key(container,label,name,action) {
      const button=document.createElement("button");
      button.type="button";button.className="keyboard-key";button.textContent=label;
      button.setAttribute("aria-label",name);
      // Preserve the text selection on pointer activation; Tab/Enter remain available.
      button.addEventListener("mousedown",event=>event.preventDefault());
      button.addEventListener("click",action);
      container.append(button);
      return button;
    }
    function render() {
      greekMode.setAttribute("aria-pressed",String(mode==="greek"));
      betaMode.setAttribute("aria-pressed",String(mode==="beta"));
      shift.hidden=mode==="beta";
      shift.setAttribute("aria-pressed",String(upper));
      keys.replaceChildren();symbols.replaceChildren();
      if(mode==="greek"){
        for(const letter of letters) {
          const value=upper?letter.toUpperCase():letter;
          if(upper&&letter==="ς") continue;
          key(keys,value,value,()=>insert(value));
        }
        for(const m of marks) key(symbols,m.label,m.name,()=>{
          const [start,end]=selection();change(markEdit(input.value,start,end,m.id));
        });
        key(symbols,"◌","Αφαίρεση διακριτικών",()=>{
          const [start,end]=selection();change(markEdit(input.value,start,end,"clear"));
        });
        help.textContent="Πληκτρολογήστε πρώτα το γράμμα και μετά τα διακριτικά του. Μπορείτε επίσης να επιλέξετε ένα ήδη γραμμένο γράμμα. Δεύτερο πάτημα του ίδιου διακριτικού το αφαιρεί.";
      } else {
        for(const letter of beta) key(keys,letter,letter,()=>insert(letter));
        for(const [symbol,name] of [["/","Οξεία"],["\\","Βαρεία"],["=","Περισπωμένη"],[")","Ψιλή"],["(","Δασεία"],["+","Διαλυτικά"],["|","Υπογεγραμμένη"],["_","Μακρό"],["*","Κεφαλαίο"]])
          key(symbols,symbol,name,()=>insert(symbol));
        help.textContent="Εισαγωγή συμβόλων Beta Code χωρίς αυτόματη μεταγραφή. Παράδειγμα: A)/NQRWPOS. Χρησιμοποιήστε έναν τρόπο γραφής ανά αναζήτηση.";
      }
      status.textContent="";
    }
    greekMode.addEventListener("click",()=>{mode="greek";render();});
    betaMode.addEventListener("click",()=>{mode="beta";render();});
    shift.addEventListener("click",()=>{upper=!upper;render();});
    document.getElementById("keyboard-delete").addEventListener("click",()=>{
      const [start,end]=selection();if(start===0&&end===0)return;
      change(deleteEdit(input.value,start,end));
    });
    document.getElementById("keyboard-return").addEventListener("click",()=>input.focus());
    document.getElementById("lexicon-reset").addEventListener("click",()=>{mode="greek";upper=false;render();});
    render();
  }
  // Export only for the Node regression harness; in the browser use native input events.
  if(typeof module!=="undefined"&&module.exports) module.exports={markEdit,deleteEdit};
  else document.addEventListener("DOMContentLoaded",init);
})();
