// Affichage d'un exercice tableur (type Excel) sur la page du candidat : HTML, styles et script
// (JavaScript ancien, ES5, pour les vieux téléphones). Les résultats des formules sont calculés
// dans le téléphone par le même moteur que celui de la correction (src/lib/sheet/engine.ts).
// Les réponses attendues (cellules à remplir) ne sont jamais envoyées au navigateur.
import { cellName, loadSheetEngine } from "@/lib/sheet/engine";
import { givenCells } from "@/lib/scoring/sheet";
import type { SheetSpec } from "@/lib/tests/model";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function sheetField(spec: SheetSpec): { html: string; given: Record<string, string> } {
  const given = givenCells(spec);
  const values = loadSheetEngine().evaluate(given);
  const targets = new Map(spec.targets.map((t) => [t.cell, t]));
  const engine = loadSheetEngine();
  let head = '<tr><th class="cn"></th>';
  for (let c = 0; c < spec.cols; c++) head += `<th>${engine.col(c)}</th>`;
  head += "</tr>";
  let rows = "";
  for (let r = 0; r < spec.rows; r++) {
    rows += `<tr><th class="rn">${r + 1}</th>`;
    for (let c = 0; c < spec.cols; c++) {
      const k = cellName(c, r);
      if (k in given) {
        const v = values[k] ?? null;
        const num = typeof v === "number";
        rows += `<td class="g${num ? " n" : ""}" data-g="${k}">${esc(engine.display(v))}</td>`;
      } else {
        const t = targets.get(k);
        rows += `<td class="e${t ? " tg" : ""}"><input type="text" class="sc" data-c="${k}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Cellule ${k}${t ? " (à remplir)" : ""}"${t ? ` placeholder="${t.formula ? "=…" : "?"}"` : ""}></td>`;
      }
    }
    rows += "</tr>";
  }
  const formulaCells = spec.targets.filter((t) => t.formula).map((t) => t.cell);
  const html = `<div class="sh"><div class="shb"><b id="shn">A1</b><span id="shx">Touchez une cellule orange pour la remplir</span><button type="button" id="shf" class="shf">Plein écran</button></div>
<div class="shw" id="shw"><table class="sht"><thead>${head}</thead><tbody>${rows}</tbody></table></div><p class="shs" id="shs" style="display:none">↔ Faites glisser le tableau vers la gauche pour voir toutes les colonnes</p></div>
<input type="hidden" name="sheet" id="shv" value="{}">
<p class="hint">Cellules <b class="tgc">orange</b> : à compléter (${spec.targets.map((t) => t.cell).join(", ")}). Tapez un nombre, un texte ou une formule qui commence par « = », par exemple <code>=SOMME(B2:B5)</code>, <code>=MOYENNE(…)</code>, <code>=SI(…)</code>.${formulaCells.length ? ` Formule obligatoire en ${formulaCells.join(", ")}.` : ""}</p>`;
  return { html, given };
}

export const SHEET_CSS = `.sh{border:1px solid #e7e5e4;border-radius:14px;overflow:hidden;background:#fff;margin:4px 0 8px}
.shb{display:flex;align-items:center;gap:10px;padding:8px 12px;background:#f5f5f4;border-bottom:1px solid #e7e5e4;font-size:13px;min-height:38px}
.shb b{min-width:34px;padding:2px 6px;border-radius:6px;background:#fff;border:1px solid #d6d3d1;text-align:center;font-size:12px}
.shb span{color:#57534e;font-family:ui-monospace,Menlo,Consolas,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.shb span{flex:1}.shf{margin-left:auto;border:1px solid #d6d3d1;background:#fff;border-radius:8px;padding:4px 10px;font:inherit;font-size:12px;font-weight:600;color:#44403c;white-space:nowrap}
.shw{overflow-x:auto;-webkit-overflow-scrolling:touch}
.sh.fs{position:fixed;top:0;left:0;right:0;bottom:0;z-index:60;margin:0;border-radius:0;display:flex;flex-direction:column}.sh.fs .shw{flex:1;overflow:auto}
.shs{margin:0;padding:6px 12px;font-size:12px;font-weight:600;color:#c2410c;background:#fff7ed;border-top:1px solid #fed7aa}
@media (min-width:640px){.sh.fs .sht td{min-width:110px}}
@media (max-width:480px){.sht{font-size:13px}.sht td{min-width:62px;height:34px}.sht td.g{white-space:normal;line-height:1.15;max-width:118px;padding:2px 6px}.sht td.e input{height:34px;padding:0 6px}.sht th{padding:3px 4px}}
.sht{border-collapse:collapse;font-size:14px;min-width:100%}
.sht th{background:#f5f5f4;color:#78716c;font-weight:600;font-size:12px;padding:4px 6px;border:1px solid #e7e5e4;text-align:center}
.sht th.rn,.sht th.cn{width:34px}
.sht td{border:1px solid #e7e5e4;padding:0;height:36px;min-width:86px;white-space:nowrap}
.sht td.g{padding:0 8px;color:#1c1917;background:#fafaf9}.sht td.n{text-align:right}
.sht td.e input{width:100%;height:36px;border:0;padding:0 8px;font:inherit;background:transparent;outline:none;-webkit-appearance:none;border-radius:0}
.sht td.e input:focus{background:#fff;box-shadow:inset 0 0 0 2px var(--b)}
.sht td.tg{background:#fff7ed}.sht td.tg input{font-weight:600}
.sht td.er input{color:#b91c1c}
.tgc{color:#ea580c}.hint code{background:#f5f5f4;padding:1px 4px;border-radius:4px;font-size:12px}`;

// Script du tableur (ES5). Utilise KTZSheet (moteur) et K.sg (cellules données).
export const SHEET_CLIENT_JS = `(function(){
var G=K.sg||{},raw={},ins=document.querySelectorAll('.sc'),tds=document.querySelectorAll('td[data-g]'),shv=document.getElementById('shv'),shn=document.getElementById('shn'),shx=document.getElementById('shx'),cur=null;
function cells(){var o={},k;for(k in G)o[k]=G[k];for(k in raw)if(raw[k])o[k]=raw[k];return o}
function calc(){var out=KTZSheet.evaluate(cells()),i,k;
for(i=0;i<tds.length;i++){k=tds[i].getAttribute('data-g');tds[i].innerHTML=String(KTZSheet.display(out[k])).replace(/&/g,'&amp;').replace(/</g,'&lt;')}
for(i=0;i<ins.length;i++){var el=ins[i];k=el.getAttribute('data-c');var td=el.parentNode,er=KTZSheet.isError(out[k]);
td.className=td.className.replace(/ er/g,'')+(er?' er':'');if(el!==cur)el.value=raw[k]?KTZSheet.display(out[k]):''}
var keep={};for(k in raw)if(raw[k])keep[k]=raw[k];shv.value=JSON.stringify(keep);
if(window.KTZr)window.KTZr()}
function pos(el){var m=/^([A-Z]+)(\\d+)$/.exec(el.getAttribute('data-c'));return m?{c:m[1],r:parseInt(m[2],10)}:null}
function find(c,r){for(var i=0;i<ins.length;i++){if(ins[i].getAttribute('data-c')===c+r)return ins[i]}return null}
function nextRight(el){for(var j=0;j<ins.length;j++)if(ins[j]===el)return ins[(j+1)%ins.length];return null}
function nextDown(el){var p=pos(el);if(p){for(var r=p.r+1;r<=99;r++){var below=find(p.c,r);if(below)return below;if(!document.querySelector('[data-c="'+p.c+r+'"],[data-g="'+p.c+r+'"]'))break}}
var t=document.querySelectorAll('.tg input');for(var j=0;j<t.length;j++)if(t[j]===el)return t[(j+1)%t.length];return t.length?t[0]:nextRight(el)}
function bar(el){var k=el.getAttribute('data-c');shn.innerHTML=k;shx.innerHTML=(raw[k]||'').replace(/&/g,'&amp;').replace(/</g,'&lt;')||'(vide)'}
function commit(el){var k=el.getAttribute('data-c');raw[k]=el.value.replace(/^\\s+|\\s+$/g,'');calc()}
for(var i=0;i<ins.length;i++){(function(el){
el.onfocus=function(){cur=el;el.value=raw[el.getAttribute('data-c')]||'';bar(el)};
el.oninput=function(){shx.innerHTML=el.value.replace(/&/g,'&amp;').replace(/</g,'&lt;')||'(vide)'};
el.onblur=function(){cur=null;commit(el)};
el.onkeydown=function(e){e=e||window.event;var k=e.keyCode||e.which;
if(k==38||k==40){var p=pos(el),t=null;if(p){for(var r=p.r+(k==40?1:-1);r>=1&&r<=99;r+=(k==40?1:-1)){t=find(p.c,r);if(t)break;if(!document.querySelector('[data-c="'+p.c+r+'"],[data-g="'+p.c+r+'"]'))break}}
if(t){if(e.preventDefault)e.preventDefault();el.blur();t.focus();return false}}if(k==13||k==9){if(e.preventDefault)e.preventDefault();if(e.stopPropagation)e.stopPropagation();
var n=k==9?nextRight(el):nextDown(el);el.blur();if(n)n.focus();return false}};
el.onpaste=function(e){if(window.KTZev)window.KTZev('PASTE');if(K.bp){if(e&&e.preventDefault)e.preventDefault();if(window.KTZshow)window.KTZshow('er','Le copier-coller est désactivé pour ce test.');return false}};
})(ins[i])}
calc();
var shw=document.getElementById('shw'),shs=document.getElementById('shs');
function wide(){if(shw&&shs)shs.style.display=shw.scrollWidth>shw.clientWidth+4&&shw.scrollLeft+shw.clientWidth<shw.scrollWidth-4?'block':'none'}
wide();if(window.addEventListener){window.addEventListener('resize',wide);if(shw)shw.addEventListener('scroll',wide)}
var sh=document.querySelector('.sh'),shf=document.getElementById('shf');
if(sh&&shf)shf.onclick=function(){var on=sh.className.indexOf(' fs')<0;sh.className=on?sh.className+' fs':sh.className.replace(/ fs/g,'');wide();shf.innerHTML=on?'Réduire':'Plein écran';document.body.style.overflow=on?'hidden':''};
var first=document.querySelector('.tg input');if(first&&!('ontouchstart' in window))try{first.focus()}catch(e){}
})();`;
