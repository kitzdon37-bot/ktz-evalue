// Moteur de tableur (formules type Excel) des exercices « tableur ».
//
// Écrit UNE SEULE FOIS, en JavaScript ancien (ES5), dans une chaîne : la même source sert
//  - dans le navigateur du candidat (page de test légère, vieux Android) pour afficher les résultats ;
//  - dans l'éditeur du recruteur (aperçu des valeurs attendues) ;
//  - sur le serveur pour la correction.
// Ainsi l'affichage et la note ne peuvent jamais diverger. Les formules du candidat sont lues par
// notre propre analyseur : aucun code du candidat n'est exécuté.
//
// Contenu d'une cellule : texte, nombre (« 1 500 », « 2,5 », « 15 % »), VRAI/FAUX, ou formule « =… ».
// Séparateur d'arguments : « ; » (Excel français) ou « , » (Excel anglais). Si la formule contient
// un « ; », la virgule est lue comme séparateur décimal (=ARRONDI(A1;2) ou =ROUND(A1,2)).

export type SheetValue = number | string | boolean | null;

export type SheetEngine = {
  /** Calcule toutes les cellules. Les erreurs sont des chaînes « #DIV/0! », « #NOM? »… */
  evaluate(cells: Record<string, string>): Record<string, SheetValue>;
  /** Valeur d'une cellule telle qu'affichée à l'écran. */
  display(v: SheetValue): string;
  /** Nom de colonne : 0 → A, 1 → B… */
  col(i: number): string;
  isError(v: SheetValue): boolean;
};

export const SHEET_ENGINE_JS = String.raw`var KTZSheet=(function(){
function col(i){var s='';i=i+1;while(i>0){var m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s}
function colIndex(s){var n=0;for(var i=0;i<s.length;i++){n=n*26+(s.charCodeAt(i)-64)}return n-1}
function isErr(v){return typeof v==='string'&&v.charAt(0)==='#'&&/^#(DIV\/0!|NOM\?|VALEUR!|REF!|N\/A|CIRC!|NOMBRE!)$/.test(v)}
function literal(raw){
  var s=String(raw==null?'':raw).replace(/^\s+|\s+$/g,'');
  if(s==='')return null;
  var u=s.toUpperCase();
  if(u==='VRAI'||u==='TRUE')return true;
  if(u==='FAUX'||u==='FALSE')return false;
  var t=s.replace(/[\s  ]/g,'');
  var pct=false;
  if(/%$/.test(t)){pct=true;t=t.slice(0,-1)}
  if(/^[-+]?\d+(,\d+)?$/.test(t))t=t.replace(',','.');
  if(/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)){var n=parseFloat(t);return pct?n/100:n}
  return s;
}
var FN_ALIASES={SUM:'SOMME',AVERAGE:'MOYENNE',COUNT:'NB',COUNTA:'NBVAL',ROUND:'ARRONDI',ROUNDUP:'ARRONDI.SUP',ROUNDDOWN:'ARRONDI.INF',
 IF:'SI',AND:'ET',OR:'OU',NOT:'NON',SUMIF:'SOMME.SI',COUNTIF:'NB.SI',AVERAGEIF:'MOYENNE.SI',CONCATENATE:'CONCATENER',CONCAT:'CONCATENER',
 PRODUCT:'PRODUIT',INT:'ENT',SQRT:'RACINE',POWER:'PUISSANCE',VLOOKUP:'RECHERCHEV',UPPER:'MAJUSCULE',LOWER:'MINUSCULE',LEN:'NBCAR',
 LEFT:'GAUCHE',RIGHT:'DROITE',IFERROR:'SIERREUR',ISBLANK:'ESTVIDE',MEDIAN:'MEDIANE','CONCATÉNER':'CONCATENER',
 'MÉDIANE':'MEDIANE'};
function tokenize(src){
  var semi=src.indexOf(';')>=0,toks=[],i=0,c;
  while(i<src.length){
    c=src.charAt(i);
    if(/\s/.test(c)){i++;continue}
    if(c==='"'){var j=i+1,str='';while(j<src.length){if(src.charAt(j)==='"'){if(src.charAt(j+1)==='"'){str+='"';j+=2;continue}break}str+=src.charAt(j);j++}
      if(j>=src.length)throw '#NOM?';toks.push({t:'str',v:str});i=j+1;continue}
    var m=/^\$?([A-Za-z]{1,3})\$?(\d{1,4})(?::\$?([A-Za-z]{1,3})\$?(\d{1,4}))?(?![A-Za-z0-9_.(])/.exec(src.slice(i));
    if(m){if(m[3])toks.push({t:'range',a:[colIndex(m[1].toUpperCase()),parseInt(m[2],10)-1],b:[colIndex(m[3].toUpperCase()),parseInt(m[4],10)-1]});
      else toks.push({t:'ref',c:colIndex(m[1].toUpperCase()),r:parseInt(m[2],10)-1});i+=m[0].length;continue}
    var num=semi?/^(\d+(,\d+)?|,\d+)/.exec(src.slice(i)):/^(\d+(\.\d+)?|\.\d+)/.exec(src.slice(i));
    if(!num&&semi)num=/^(\d+(\.\d+)?)/.exec(src.slice(i));
    if(num){toks.push({t:'num',v:parseFloat(num[0].replace(',','.'))});i+=num[0].length;continue}
    var id=/^[A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_.]*/.exec(src.slice(i));
    if(id){var name=id[0].toUpperCase();i+=id[0].length;
      if(name==='VRAI'||name==='TRUE'){toks.push({t:'bool',v:true});continue}
      if(name==='FAUX'||name==='FALSE'){toks.push({t:'bool',v:false});continue}
      toks.push({t:'name',v:name});continue}
    var two=src.substr(i,2);
    if(two==='<='||two==='>='||two==='<>'){toks.push({t:'op',v:two});i+=2;continue}
    if('+-*/^&=<>%()'.indexOf(c)>=0){toks.push({t:'op',v:c});i++;continue}
    if(c===';'||(c===','&&!semi)){toks.push({t:'sep'});i++;continue}
    throw '#NOM?';
  }
  return toks;
}
function parse(src){
  var toks=tokenize(src),p=0;
  function peek(){return toks[p]}
  function isOp(v){var k=toks[p];return k&&k.t==='op'&&k.v===v}
  function expr(){return cmp()}
  function cmp(){var l=cat();while(peek()&&peek().t==='op'&&/^(=|<>|<|>|<=|>=)$/.test(peek().v)){var o=toks[p++].v;l={k:'bin',o:o,l:l,r:cat()}}return l}
  function cat(){var l=add();while(isOp('&')){p++;l={k:'bin',o:'&',l:l,r:add()}}return l}
  function add(){var l=mul();while(isOp('+')||isOp('-')){var o=toks[p++].v;l={k:'bin',o:o,l:l,r:mul()}}return l}
  function mul(){var l=pow();while(isOp('*')||isOp('/')){var o=toks[p++].v;l={k:'bin',o:o,l:l,r:pow()}}return l}
  function pow(){var l=un();while(isOp('^')){p++;l={k:'bin',o:'^',l:l,r:un()}}return l}
  function un(){if(isOp('-')){p++;return {k:'neg',e:un()}}if(isOp('+')){p++;return un()}return post()}
  function post(){var e=prim();while(isOp('%')){p++;e={k:'pct',e:e}}return e}
  function prim(){var k=toks[p++];if(!k)throw '#NOM?';
    if(k.t==='num'||k.t==='str'||k.t==='bool')return {k:'lit',v:k.v};
    if(k.t==='ref')return {k:'ref',c:k.c,r:k.r};
    if(k.t==='range')return {k:'range',a:k.a,b:k.b};
    if(k.t==='op'&&k.v==='('){var e=expr();if(!isOp(')'))throw '#NOM?';p++;return e}
    if(k.t==='name'){if(!isOp('('))throw '#NOM?';p++;var args=[];
      if(isOp(')')){p++}else{for(;;){args.push(expr());var n=toks[p];if(n&&n.t==='sep'){p++;continue}if(isOp(')')){p++;break}throw '#NOM?'}}
      var nm=FN_ALIASES[k.v]||k.v;return {k:'fn',n:nm,a:args}}
    throw '#NOM?'}
  var e=expr();if(p<toks.length)throw '#NOM?';return e;
}
function evaluate(cells){
  var out={},state={},asts={};
  function key(c,r){return col(c)+(r+1)}
  function cellValue(k){
    if(state[k]===2)return out[k];
    if(state[k]===1)return '#CIRC!';
    var raw=cells[k];
    if(raw==null||String(raw).replace(/\s/g,'')===''){state[k]=2;out[k]=null;return null}
    raw=String(raw);
    if(raw.charAt(0)!=='='){state[k]=2;out[k]=literal(raw);return out[k]}
    state[k]=1;var v;
    try{var ast=asts[k]||(asts[k]=parse(raw.slice(1)));v=ev(ast);if(v&&v.range)v=v.vals.length?v.vals[0][0]:null}
    catch(e){v=typeof e==='string'&&isErr(e)?e:'#VALEUR!'}
    if(typeof v==='number'&&!isFinite(v))v='#NOMBRE!';
    state[k]=2;out[k]=v;return v;
  }
  function rangeVals(a,b){var c1=Math.min(a[0],b[0]),c2=Math.max(a[0],b[0]),r1=Math.min(a[1],b[1]),r2=Math.max(a[1],b[1]);
    if((c2-c1+1)*(r2-r1+1)>5000)throw '#REF!';var rows=[];
    for(var r=r1;r<=r2;r++){var row=[];for(var c=c1;c<=c2;c++)row.push(cellValue(key(c,r)));rows.push(row)}return {range:true,vals:rows}}
  function num(v){if(isErr(v))throw v;if(v===null)return 0;if(typeof v==='boolean')return v?1:0;if(typeof v==='number')return v;
    var l=literal(v);if(typeof l==='number')return l;throw '#VALEUR!'}
  function txt(v){if(isErr(v))throw v;if(v===null)return '';if(typeof v==='boolean')return v?'VRAI':'FAUX';if(typeof v==='number')return fmtNum(v);return String(v)}
  function bool(v){if(isErr(v))throw v;if(typeof v==='boolean')return v;if(v===null)return false;if(typeof v==='number')return v!==0;
    var u=String(v).toUpperCase();if(u==='VRAI'||u==='TRUE')return true;if(u==='FAUX'||u==='FALSE')return false;throw '#VALEUR!'}
  function scalar(v){if(v&&v.range){if(v.vals.length===1&&v.vals[0].length===1)return v.vals[0][0];throw '#VALEUR!'}return v}
  function flat(args,onlyNums){var r=[];for(var i=0;i<args.length;i++){var v=ev(args[i]);
    if(v&&v.range){for(var a=0;a<v.vals.length;a++)for(var b=0;b<v.vals[a].length;b++){var x=v.vals[a][b];if(isErr(x))throw x;if(onlyNums){if(typeof x==='number')r.push(x)}else r.push(x)}}
    else{if(isErr(v))throw v;r.push(onlyNums?num(v):v)}}return r}
  function crit(c){var s=String(c===null?'':c),m=/^(<=|>=|<>|<|>|=)?(.*)$/.exec(s),o=m[1]||'=',t=m[2],n=literal(t);
    return function(x){if(x===null)x='';if(typeof n==='number'&&(typeof x==='number'||typeof literal(x)==='number')){var xv=typeof x==='number'?x:literal(x);return compare(o,xv,n)}
      return compare(o,String(x).toUpperCase(),String(t).toUpperCase())}}
  function compare(o,a,b){switch(o){case '=':return a===b;case '<>':return a!==b;case '<':return a<b;case '>':return a>b;case '<=':return a<=b;case '>=':return a>=b}return false}
  function roundTo(x,d,mode){var f=Math.pow(10,d),y=x*f;if(mode==='up')y=(y<0?-1:1)*Math.ceil(Math.abs(y)-1e-9);else if(mode==='down')y=(y<0?-1:1)*Math.floor(Math.abs(y)+1e-9);else y=(y<0?-1:1)*Math.round(Math.abs(y)+1e-9);return y/f}
  function ev(n){
    switch(n.k){
      case 'lit':return n.v;
      case 'ref':if(n.c<0||n.r<0)throw '#REF!';var v=cellValue(key(n.c,n.r));if(isErr(v))throw v;return v;
      case 'range':return rangeVals(n.a,n.b);
      case 'neg':return -num(scalar(ev(n.e)));
      case 'pct':return num(scalar(ev(n.e)))/100;
      case 'bin':var l=scalar(ev(n.l)),r=scalar(ev(n.r));
        if(isErr(l))throw l;if(isErr(r))throw r;
        switch(n.o){
          case '+':return num(l)+num(r);case '-':return num(l)-num(r);case '*':return num(l)*num(r);
          case '/':var d=num(r);if(d===0)throw '#DIV/0!';return num(l)/d;
          case '^':return Math.pow(num(l),num(r));
          case '&':return txt(l)+txt(r);
          default:
            if(l===null)l=typeof r==='number'?0:'';if(r===null)r=typeof l==='number'?0:'';
            if(typeof l==='string'&&typeof r==='string'){l=l.toUpperCase();r=r.toUpperCase()}
            else if(typeof l!==typeof r){var tl=typeof l==='number'?0:typeof l==='string'?1:2,tr=typeof r==='number'?0:typeof r==='string'?1:2;return compare(n.o,tl,tr)}
            return compare(n.o,l,r)}
      case 'fn':return call(n.n,n.a);
    }
    throw '#VALEUR!';
  }
  function call(f,a){
    var i,s,xs;
    switch(f){
      case 'SOMME':xs=flat(a,true);s=0;for(i=0;i<xs.length;i++)s+=xs[i];return s;
      case 'PRODUIT':xs=flat(a,true);s=1;for(i=0;i<xs.length;i++)s*=xs[i];return xs.length?s:0;
      case 'MOYENNE':xs=flat(a,true);if(!xs.length)throw '#DIV/0!';s=0;for(i=0;i<xs.length;i++)s+=xs[i];return s/xs.length;
      case 'MEDIANE':xs=flat(a,true).sort(function(x,y){return x-y});if(!xs.length)throw '#NOMBRE!';i=Math.floor(xs.length/2);return xs.length%2?xs[i]:(xs[i-1]+xs[i])/2;
      case 'MIN':xs=flat(a,true);return xs.length?Math.min.apply(null,xs):0;
      case 'MAX':xs=flat(a,true);return xs.length?Math.max.apply(null,xs):0;
      case 'NB':return flat(a,true).length;
      case 'NBVAL':xs=flat(a,false);s=0;for(i=0;i<xs.length;i++)if(xs[i]!==null&&xs[i]!=='')s++;return s;
      case 'ARRONDI':return roundTo(num(scalar(ev(a[0]))),a[1]?num(scalar(ev(a[1]))):0,'');
      case 'ARRONDI.SUP':return roundTo(num(scalar(ev(a[0]))),a[1]?num(scalar(ev(a[1]))):0,'up');
      case 'ARRONDI.INF':return roundTo(num(scalar(ev(a[0]))),a[1]?num(scalar(ev(a[1]))):0,'down');
      case 'ENT':return Math.floor(num(scalar(ev(a[0]))));
      case 'ABS':return Math.abs(num(scalar(ev(a[0]))));
      case 'RACINE':s=num(scalar(ev(a[0])));if(s<0)throw '#NOMBRE!';return Math.sqrt(s);
      case 'PUISSANCE':return Math.pow(num(scalar(ev(a[0]))),num(scalar(ev(a[1]))));
      case 'MOD':s=num(scalar(ev(a[1])));if(s===0)throw '#DIV/0!';i=num(scalar(ev(a[0])));return i-s*Math.floor(i/s);
      case 'SI':if(a.length<2)throw '#VALEUR!';return bool(scalar(ev(a[0])))?scalar(ev(a[1])):(a.length>2?scalar(ev(a[2])):false);
      case 'SIERREUR':try{s=scalar(ev(a[0]));if(isErr(s))throw s;return s}catch(e){if(isErr(e))return scalar(ev(a[1]));throw e}
      case 'ET':xs=flat(a,false);for(i=0;i<xs.length;i++)if(!bool(xs[i]))return false;return true;
      case 'OU':xs=flat(a,false);for(i=0;i<xs.length;i++)if(bool(xs[i]))return true;return false;
      case 'NON':return !bool(scalar(ev(a[0])));
      case 'ESTVIDE':s=scalar(ev(a[0]));return s===null||s==='';
      case 'CONCATENER':xs=flat(a,false);s='';for(i=0;i<xs.length;i++)s+=txt(xs[i]);return s;
      case 'MAJUSCULE':return txt(scalar(ev(a[0]))).toUpperCase();
      case 'MINUSCULE':return txt(scalar(ev(a[0]))).toLowerCase();
      case 'NBCAR':return txt(scalar(ev(a[0]))).length;
      case 'GAUCHE':return txt(scalar(ev(a[0]))).substr(0,a[1]?num(scalar(ev(a[1]))):1);
      case 'DROITE':s=txt(scalar(ev(a[0])));i=a[1]?num(scalar(ev(a[1]))):1;return i>=s.length?s:s.substr(s.length-i);
      case 'NB.SI':case 'SOMME.SI':case 'MOYENNE.SI':
        var rg=ev(a[0]);if(!rg||!rg.range)throw '#VALEUR!';var test=crit(scalar(ev(a[1])));
        var sr=a.length>2?ev(a[2]):rg;if(!sr||!sr.range)throw '#VALEUR!';var cnt=0,tot=0;
        for(var y=0;y<rg.vals.length;y++)for(var x=0;x<rg.vals[y].length;x++){if(test(rg.vals[y][x])){cnt++;var sv=sr.vals[y]?sr.vals[y][x]:null;if(typeof sv==='number')tot+=sv}}
        if(f==='NB.SI')return cnt;if(f==='SOMME.SI')return tot;if(!cnt)throw '#DIV/0!';return tot/cnt;
      case 'RECHERCHEV':
        var look=scalar(ev(a[0])),tb=ev(a[1]),ci=num(scalar(ev(a[2])));if(!tb||!tb.range)throw '#VALEUR!';
        if(ci<1||ci>tb.vals[0].length)throw '#REF!';
        for(var z=0;z<tb.vals.length;z++){var cv=tb.vals[z][0];
          if(cv===look||(typeof cv==='string'&&typeof look==='string'&&cv.toUpperCase()===look.toUpperCase())||(typeof cv==='number'&&typeof look!=='number'&&literal(look)===cv))return tb.vals[z][ci-1]}
        throw '#N/A';
    }
    throw '#NOM?';
  }
  for(var k in cells){if(Object.prototype.hasOwnProperty.call(cells,k))cellValue(k)}
  return out;
}
function fmtNum(n){if(Math.abs(n)>=1e15||(Math.abs(n)<1e-9&&n!==0))return n.toExponential(4).replace('.',',');
  var r=Math.round(n*1e9)/1e9,s=String(r);return s.replace('.',',')}
function display(v){if(v===null||v===undefined)return '';if(typeof v==='boolean')return v?'VRAI':'FAUX';if(typeof v==='number')return fmtNum(v);return String(v)}
return {evaluate:evaluate,display:display,col:col,isError:isErr,literal:literal};
})();`;

let cached: SheetEngine | undefined;

/** Charge le moteur (la même source que celle envoyée au navigateur). */
export function loadSheetEngine(): SheetEngine {
  cached ??= new Function(`${SHEET_ENGINE_JS}\nreturn KTZSheet;`)() as SheetEngine;
  return cached;
}

/** Adresse de cellule : (colonne 0, ligne 0) → « A1 ». */
export function cellName(c: number, r: number) {
  return loadSheetEngine().col(c) + (r + 1);
}
