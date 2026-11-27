/* 共通ロジック（メインプロセスとブラウザの両方から使う）
   日付フォーマット / タイムゾーン / 既定値 / 設定の正規化 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.DTS=factory();
})(typeof self!=='undefined'?self:this,function(){
'use strict';

const uid=()=>Math.random().toString(36).slice(2,9);
const p2=n=>String(n).padStart(2,'0');
const WD_JA=['日','月','火','水','木','金','土'];
const WD_EN=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const MO_EN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/* ---------- プリセット・タイムゾーン ---------- */
const PRESETS=[
  {n:'日付 + 時刻',f:'YYYY年MM月DD日(ddd)\nHH:mm:ss',s:'0.45,1'},
  {n:'時刻のみ（時分秒）',f:'HH:mm:ss',s:'1'},
  {n:'時刻のみ（時分）',f:'HH:mm',s:'1'},
  {n:'日付のみ',f:'YYYY/MM/DD (ddd)',s:'1'},
  {n:'12時間表記',f:'hh:mm:ss A',s:'1'},
  {n:'英語表記',f:'dddd, MMM D YYYY\nhh:mm:ss A',s:'0.45,1'},
];
const TZ_LIST=[
  ['local','このPCの時刻'],['Asia/Tokyo','東京'],['UTC','UTC'],
  ['America/New_York','ニューヨーク'],['America/Los_Angeles','ロサンゼルス'],
  ['Europe/London','ロンドン'],['Europe/Paris','パリ / ベルリン'],
  ['Asia/Seoul','ソウル'],['Asia/Shanghai','北京 / 上海'],
  ['Asia/Singapore','シンガポール'],['Asia/Dubai','ドバイ'],['Australia/Sydney','シドニー'],
];

/* ---------- 日付の部品取得（タイムゾーン対応） ---------- */
const dtfCache=new Map();
function getParts(d,tz){
  if(!tz||tz==='local'){
    return{Y:d.getFullYear(),M:d.getMonth()+1,D:d.getDate(),w:d.getDay(),h:d.getHours(),m:d.getMinutes(),s:d.getSeconds()};
  }
  let f=dtfCache.get(tz);
  if(f===undefined){
    try{
      f=new Intl.DateTimeFormat('en-US',{timeZone:tz,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric',weekday:'short'});
    }catch(e){f=null;}
    dtfCache.set(tz,f);
  }
  if(!f)return getParts(d,'local');
  const o={};
  for(const p of f.formatToParts(d))o[p.type]=p.value;
  return{Y:+o.year,M:+o.month,D:+o.day,w:WD_EN.indexOf(o.weekday),h:(+o.hour)%24,m:+o.minute,s:+o.second};
}
function validTz(tz){
  if(!tz||tz==='local')return true;
  try{new Intl.DateTimeFormat('en-US',{timeZone:tz});return true;}catch(e){return false;}
}

function tok(p,t){
  switch(t){
    case'YYYY':return p.Y;
    case'YY':return p2(p.Y%100);
    case'MMM':return MO_EN[p.M-1];
    case'MM':return p2(p.M);
    case'M':return p.M;
    case'DD':return p2(p.D);
    case'D':return p.D;
    case'dddd':return WD_EN[p.w];
    case'ddd':return WD_JA[p.w];
    case'HH':return p2(p.h);
    case'H':return p.h;
    case'hh':return p2(p.h%12||12);
    case'h':return p.h%12||12;
    case'mm':return p2(p.m);
    case'ss':return p2(p.s);
    case'A':return p.h<12?'AM':'PM';
  }
  return t;
}
/* 書式を「断片」の配列にする。k: 'n'=数値トークン 's'=秒 'x'=ただの文字 */
function fmtSegs(p,f){
  const segs=[];
  const push=(t,k,fx)=>{t=String(t);if(t!=='')segs.push({t,k,fx:!!fx});};
  f.split(/(\[[^\]]*\])/).forEach(part=>{
    if(part.length>1&&part[0]==='['&&part[part.length-1]===']'){push(part.slice(1,-1),'x');return;}
    const re=/YYYY|YY|MMM|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|ss|A/g;
    let last=0,m;
    while((m=re.exec(part))){
      if(m.index>last)push(part.slice(last,m.index),'x');
      // fx=true: 時・分・秒の数字（幅をそろえる対象。日付の数字は対象外）
      push(tok(p,m[0]),m[0]==='ss'?'s':'n',/^(HH|H|hh|h|mm|ss)$/.test(m[0]));
      last=m.index+m[0].length;
    }
    if(last<part.length)push(part.slice(last),'x');
  });
  // 秒の直前の「:」は秒と一緒に扱う（秒だけ小さくしたとき、コロンも揃うように）
  for(let i=1;i<segs.length;i++){
    if(segs[i].k==='s'&&segs[i-1].k==='x'){
      const prev=segs[i-1].t,c=prev.slice(-1);
      if(c===':'||c==='.'){segs[i-1]={t:prev.slice(0,-1),k:'x'};segs[i]={t:c+segs[i].t,k:'s',fx:true};}
    }
  }
  return segs.filter(s=>s.t!=='');
}
const fmtText=(d,f,tz)=>fmtSegs(getParts(d,tz),f).map(s=>s.t).join('');

/* ---------- フォント既定値 ---------- */
const BUNDLED=[
  ['noto-sans-jp','Noto Sans JP'],['m-plus-rounded-1c','M PLUS Rounded 1c'],['zen-maru-gothic','Zen Maru Gothic'],
  ['kosugi-maru','Kosugi Maru'],['dotgothic16','DotGothic16'],['dela-gothic-one','Dela Gothic One'],
  ['rocknroll-one','RocknRoll One'],['yusei-magic','Yusei Magic'],['zen-antique','Zen Antique'],
  ['orbitron','Orbitron'],['share-tech-mono','Share Tech Mono'],['press-start-2p','Press Start 2P'],
  ['bebas-neue','Bebas Neue'],['roboto-mono','Roboto Mono'],
];
const defFonts=()=>[
  ...BUNDLED.map(([pkg,fam],i)=>({id:'b'+i,label:fam,kind:'bundled',family:fam,pkg})),
  {id:'s0',label:'Meiryo',kind:'system',family:'Meiryo'},
  {id:'s1',label:'Yu Gothic UI',kind:'system',family:'Yu Gothic UI'},
];
const KIND_LABEL={bundled:'内蔵',google:'Google',system:'インストール済み',file:'ファイル'};


/* ---------- 表示アニメーション ---------- */
const ANIMS=[
  {id:'none',name:'なし（すぐ出る）',css:''},
  {id:'fade',name:'フェード',css:'from{opacity:0}to{opacity:1}'},
  {id:'up',name:'下から上へスッと',css:'from{opacity:0;transform:translateY(40px)}to{opacity:1;transform:none}'},
  {id:'down',name:'上から下へスッと',css:'from{opacity:0;transform:translateY(-40px)}to{opacity:1;transform:none}'},
  {id:'left',name:'左からスライド',css:'from{opacity:0;transform:translateX(-70px)}to{opacity:1;transform:none}'},
  {id:'right',name:'右からスライド',css:'from{opacity:0;transform:translateX(70px)}to{opacity:1;transform:none}'},
  {id:'zoom',name:'ズームイン',css:'from{opacity:0;transform:scale(0.6)}to{opacity:1;transform:none}'},
  {id:'pop',name:'ポンッと弾む',css:'0%{opacity:0;transform:scale(0.3)}60%{opacity:1;transform:scale(1.12)}100%{opacity:1;transform:scale(1)}'},
  {id:'drop',name:'落ちてバウンド',css:'0%{opacity:0;transform:translateY(-70px)}55%{opacity:1;transform:translateY(10px)}75%{transform:translateY(-5px)}100%{opacity:1;transform:none}'},
  {id:'flip',name:'めくれる',css:'from{opacity:0;transform:perspective(600px) rotateX(-90deg)}to{opacity:1;transform:perspective(600px) rotateX(0deg)}'},
  {id:'blur',name:'ぼやけて現れる',css:'from{opacity:0;filter:blur(14px)}to{opacity:1;filter:blur(0px)}'},
  {id:'spin',name:'くるっと回る',css:'from{opacity:0;transform:rotate(-180deg) scale(0.4)}to{opacity:1;transform:none}'},
];
const ANIM_PROPS=new Set(['opacity','transform','filter','clip-path','letter-spacing','transform-origin','translate','scale','rotate']);
/* 自作アニメーションの検証：@keyframes の中身（from{…} to{…} 50%{…}）だけを許し、許可した項目以外・外部読み込みは弾く。通ったら整えた文字列を返す */
function cleanKeyframes(src){
  if(typeof src!=='string'||src.length>2000)return null;
  let rest=src.replace(/\/\*[\s\S]*?\*\//g,'').trim();
  const re=/^((?:from|to|\d{1,3}(?:\.\d+)?%)(?:\s*,\s*(?:from|to|\d{1,3}(?:\.\d+)?%))*)\s*\{([^{}]*)\}\s*/i;
  const out=[];
  while(rest){
    const m=re.exec(rest);if(!m)return null;
    const ok=[];
    for(const d of m[2].split(';').map(x=>x.trim()).filter(Boolean)){
      const k=d.indexOf(':');if(k<1)return null;
      const name=d.slice(0,k).trim().toLowerCase(),val=d.slice(k+1).trim();
      if(!ANIM_PROPS.has(name))return null;
      if(/[^a-zA-Z0-9%.,\-\s()#+]/.test(val)||/url|expression|import|var\(|attr\(/i.test(val))return null;
      ok.push(name+':'+val);
    }
    if(!ok.length)return null;
    out.push(m[1]+'{'+ok.join(';')+'}');
    rest=rest.slice(m[0].length);
  }
  return out.length?out.join(''):null;
}
const allAnims=doc=>ANIMS.concat((doc&&doc.anims)||[]);
function keyframesCss(doc){
  return allAnims(doc).filter(a=>a.css).map(a=>`@keyframes dtk_${a.id}{${a.css}}`).join('\n');
}

/* ---------- レイヤー・設定の既定値 ---------- */
function newItem(type,cv){
  const c={id:uid(),type,name:'',x:Math.round(cv.w/2),y:Math.round(cv.h/2),opacity:1,rotate:0,hidden:false,locked:false,gid:''};
  const media={...c,kind:'url',url:'',assetId:'',fileName:'',height:0,lock:true,fit:'fill',radius:0,
    bdW:0,bdC:'#ffffff',bdStyle:'solid',bxGlowB:0,bxGlowC:'#46c2ff'};
  if(type==='group')return{id:c.id,type:'group',name:'フォルダ',collapsed:false,hidden:false,locked:false,gid:'',x:Math.round(cv.w/2),y:Math.round(cv.h/2),opacity:1,rotate:0,
    cv:{on:false,w:300,h:160,bg:'#000000',bgA:0.45,radius:14,clip:true,bdW:0,bdC:'#ffffff',bdStyle:'solid'}};
  if(type==='draw')return{...c,name:'手描き',strokes:[],shadowX:0,shadowY:3,shadowB:6,shadowC:'#000000',shadowA:0,glowB:0,glowC:'#46c2ff'};
  if(type==='image')return{...media,name:'画像 / GIF',width:200};
  if(type==='video')return{...media,name:'動画',width:320,loop:true,muted:true,volume:1};
  if(type==='shape')return{...c,name:'図形',shape:'rect',width:240,height:120,
    fillOn:true,fill:'#1c2029',fillA:0.85,grad:false,fill2:'#46c2ff',gradAngle:90,
    strokeW:3,strokeC:'#46c2ff',strokeA:1,dash:'solid',radius:16,
    shadowX:0,shadowY:4,shadowB:12,shadowC:'#000000',shadowA:0.5,glowB:0,glowC:'#46c2ff'};
  const t={...c,font:'b0',size:64,color:'#ffffff',bold:true,italic:false,spacing:0,lineH:1.15,
    strokeW:0,strokeC:'#000000',
    shadowX:0,shadowY:2,shadowB:6,shadowC:'#000000',shadowA:0.6,
    glowB:0,glowC:'#46c2ff',
    boxC:'#000000',boxA:0,pad:12,radius:8,lineScales:'',
    boxGrad:false,boxC2:'#46c2ff',boxAngle:135,bdW:0,bdC:'#ffffff',bdStyle:'solid',
    bxGlowB:0,bxGlowC:'#46c2ff',bw:0,bh:0};
  if(type==='clock')return{...t,name:'日付/時計',format:PRESETS[0].f,lineScales:PRESETS[0].s,tz:'local',
    fixed:true,secScale:70,secOpacity:0.85,secColorOn:false,secColor:'#ffd166',blink:false};
  return{...t,name:'文字',text:'配信中',size:48};
}
function defaultDoc(){
  const canvas={w:640,h:220};
  return{canvas,bg:'#000000',bgAlpha:0,bgRadius:0,fonts:defFonts(),items:[newItem('clock',canvas)],sel:null};
}
/* フォルダ（グループ）：メンバーは gid にフォルダの id を持つ。配列では「メンバー…、フォルダ本体」の順に並べる */
function normalizeGroups(items){
  const gids=new Set(items.filter(i=>i.type==='group').map(i=>i.id));
  items.forEach(i=>{if(i.type==='group'||!i.gid||!gids.has(i.gid))i.gid='';});
  const members=new Map();
  items.forEach(i=>{if(i.gid){if(!members.has(i.gid))members.set(i.gid,[]);members.get(i.gid).push(i);}});
  const out=[];
  items.forEach(i=>{
    if(i.gid)return;
    if(i.type==='group')(members.get(i.id)||[]).forEach(m=>out.push(m));
    out.push(i);
  });
  return out;
}
const groupOf=(S,it)=>it&&it.gid?S.items.find(g=>g.id===it.gid&&g.type==='group')||null:null;
const effHidden=(S,it)=>{const g=groupOf(S,it);return !!(it.hidden||(g&&g.hidden));};
const effLocked=(S,it)=>{const g=groupOf(S,it);return !!(it.locked||(g&&g.locked));};

/* ボード（＝画面上の時計ウィンドウ1つぶん）：canvas / bg / items を持つ。fonts・userTpls は全ボード共通 */
function normBoard(d){
  d=d&&typeof d==='object'?d:{};
  const canvas={w:640,h:220,...(d.canvas||{})};
  const src=Array.isArray(d.items)?d.items:[newItem('clock',canvas)];
  let items=src.map(i=>
    ({...newItem(i&&['image','video','text','shape','group','draw'].includes(i.type)?i.type:'clock',canvas),...i}));
  items=normalizeGroups(items);
  items.forEach(i=>{if(i.type==='draw'&&!Array.isArray(i.strokes))i.strokes=[];
    if(i.type==='group')i.cv={...newItem('group',canvas).cv,...(i.cv&&typeof i.cv==='object'?i.cv:{})};});
  const sel=items.some(i=>i.id===d.sel)?d.sel:(items.length?items[items.length-1].id:null);
  const rv=d.reveal&&typeof d.reveal==='object'?d.reveal:{};
  const reveal={mode:rv.mode==='hover'?'hover':'always',anim:typeof rv.anim==='string'&&/^[A-Za-z0-9_]{1,24}$/.test(rv.anim)?rv.anim:'fade',
    dur:Math.min(5,Math.max(0.05,+rv.dur||0.4)),hold:Math.min(10,Math.max(0,rv.hold==null?0.8:+rv.hold||0)),
    animOut:rv.animOut==='none'||(typeof rv.animOut==='string'&&/^[A-Za-z0-9_]{1,24}$/.test(rv.animOut))?rv.animOut:'same', // 消えるときの動き（same＝出るときの逆再生）
    durOut:Math.min(5,Math.max(0.05,+rv.durOut||+rv.dur||0.4)),autoHide:Math.min(3600,Math.max(0,+rv.autoHide||0))};
  return{canvas,bg:typeof d.bg==='string'?d.bg:'#000000',bgAlpha:d.bgAlpha==null?0:d.bgAlpha,bgRadius:d.bgRadius||0,items,sel,reveal};
}
function normalizeDoc(d){
  d=d&&typeof d==='object'?d:{};
  const fonts=Array.isArray(d.fonts)&&d.fonts.length?d.fonts:defFonts();
  const raw=Array.isArray(d.boards)&&d.boards.length?d.boards:[{...d,id:'main',name:'ウィンドウ1'}]; // 旧形式（1枚だけ）はそのまま1枚目に
  const seen=new Set(),boards=[];
  raw.slice(0,12).forEach((b,i)=>{
    b=b&&typeof b==='object'?b:{};
    let id=typeof b.id==='string'&&/^[A-Za-z0-9_]{1,24}$/.test(b.id)?b.id:'b'+uid();
    while(seen.has(id))id='b'+uid();
    seen.add(id);
    boards.push({...normBoard(b),id,name:typeof b.name==='string'&&b.name?b.name.slice(0,40):'ウィンドウ'+(i+1),show:b.show!==false});
  });
  const cur=boards.some(b=>b.id===d.cur)?d.cur:boards[0].id;
  const out={fonts,boards,cur};
  if(Array.isArray(d.userTpls))out.userTpls=d.userTpls;
  const ids=new Set(ANIMS.map(a=>a.id));
  out.anims=(Array.isArray(d.anims)?d.anims:[]).slice(0,40).map(a=>{
    if(!a||typeof a!=='object')return null;
    const css=cleanKeyframes(a.css);
    let id=typeof a.id==='string'&&/^[A-Za-z0-9_]{1,24}$/.test(a.id)?a.id:'a'+uid();
    if(!css||ids.has(id))return null;
    ids.add(id);
    return{id,name:String(a.name||'アニメ').slice(0,30),css};
  }).filter(Boolean);
  return out;
}
/* ステージ（描画）に渡す、1枚ぶんの平らな設定 */
function boardDoc(doc,id){
  const b=doc.boards.find(x=>x.id===id)||doc.boards[0];
  return{canvas:b.canvas,bg:b.bg,bgAlpha:b.bgAlpha,bgRadius:b.bgRadius,fonts:doc.fonts,items:b.items,sel:null};
}
/* 設定画面が使う「平らな作業用コピー」と、保存用の形の相互変換。現在のボードの中身は S 直下に持ち、boards にはその枠（名前・表示）だけを残す */
const stub=b=>{const{canvas,bg,bgAlpha,bgRadius,items,sel,...rest}=b;return rest;};
function flatten(doc,id){
  const cur=doc.boards.some(b=>b.id===id)?id:doc.cur;
  const b=doc.boards.find(x=>x.id===cur);
  const S={fonts:doc.fonts,cur,canvas:b.canvas,bg:b.bg,bgAlpha:b.bgAlpha,bgRadius:b.bgRadius,items:b.items,sel:b.sel,anims:doc.anims||[]};
  S.boards=doc.boards.map(x=>x.id===cur?stub(x):x);
  if(doc.userTpls)S.userTpls=doc.userTpls;
  return S;
}
function pack(S){
  const out={fonts:S.fonts,cur:S.cur,anims:S.anims||[],boards:S.boards.map(b=>b.id===S.cur?{...b,canvas:S.canvas,bg:S.bg,bgAlpha:S.bgAlpha,bgRadius:S.bgRadius,items:S.items,sel:S.sel}:b)};
  if(S.userTpls)out.userTpls=S.userTpls;
  return out;
}
const fontById=(S,id)=>S.fonts.find(f=>f.id===id)||S.fonts[0];
const SHAPES=[['rect','四角形（角丸OK）'],['ellipse','円・楕円'],['triangle','三角形'],['diamond','ひし形'],['hexagon','六角形'],['star','星'],['heart','ハート'],['line','線']];

return{stub,ANIMS,allAnims,keyframesCss,cleanKeyframes,boardDoc,flatten,pack,normalizeGroups,groupOf,effHidden,effLocked,SHAPES,uid,PRESETS,TZ_LIST,KIND_LABEL,getParts,validTz,fmtSegs,fmtText,defFonts,newItem,defaultDoc,normalizeDoc,fontById};
});
