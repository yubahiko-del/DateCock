/* 設定画面（配信には映らない。OBS用のサーバーからは配信されない） */
(async function(){
'use strict';
const api=window.api;
const st=await api.getState();
let S=DTS.flatten(st.doc),prefs=st.prefs;
DT.setBase('http://127.0.0.1:'+st.port);
const{PRESETS,TZ_LIST,KIND_LABEL,SHAPES,fontById,effHidden,effLocked}=DTS;
const $=(s,r=document)=>r.querySelector(s);
function el(tag,attrs,...kids){
  const e=document.createElement(tag);
  for(const[k,v]of Object.entries(attrs||{})){
    if(k.startsWith('on'))e.addEventListener(k.slice(2),v);
    else if(k==='class')e.className=v;
    else if(v!==false&&v!=null)e.setAttribute(k,v);
  }
  for(const c of kids.flat())if(c!=null)e.append(c);
  return e;
}
function toast(msg){const t=el('div',{class:'toast'},msg);document.body.appendChild(t);setTimeout(()=>t.remove(),4000);}
const clone=o=>JSON.parse(JSON.stringify(o));
const byId=id=>S.items.find(i=>i.id===id)||null;
const ICON={clock:'🕒',text:'🅣',shape:'◼',image:'🖼',video:'🎞',draw:'✏️',group:'📁'};
const TYPE_NAME={clock:'日付/時計',text:'文字',shape:'図形・枠',image:'画像 / GIF',video:'動画',draw:'手描き',group:'フォルダ'};
const isMedia=i=>i.type==='image'||i.type==='video';

/* ======================================================
   選択・元に戻す・反映
   ====================================================== */
const draw={on:false,tool:'pen',color:'#ff4f9a',w:6,a:1};
let sel=new Set(S.sel?[S.sel]:[]);          // 選択中の部品（複数可。保存はされない）
const primary=()=>byId(S.sel);

let sendT=null;
const commit=()=>{preview.setSettings(S);placeHandles();clearTimeout(sendT);sendT=setTimeout(()=>api.setDoc(DTS.pack(S)),120);};

const undoS=[],redoS=[];let lastSnap='';
function updUndo(){$('#btnUndo').disabled=!undoS.length;$('#btnRedo').disabled=!redoS.length;}
function snap(){ // 変更する直前の状態を覚える
  const j=JSON.stringify(S);
  if(j===lastSnap)return;
  undoS.push(j);if(undoS.length>60)undoS.shift();
  redoS.length=0;lastSnap=j;updUndo();
}
function restore(j){
  S=JSON.parse(j);
  const ids=new Set(S.items.map(i=>i.id));
  sel=new Set([...sel].filter(i=>ids.has(i)));
  if(S.sel&&!ids.has(S.sel))S.sel=null;
  if(!sel.size&&S.sel)sel.add(S.sel);
  rebuildAll();commit();
}
function undo(){if(!undoS.length)return;redoS.push(JSON.stringify(S));restore(undoS.pop());lastSnap='';updUndo();}
function redo(){if(!redoS.length)return;undoS.push(JSON.stringify(S));restore(redoS.pop());lastSnap='';updUndo();}
$('#btnUndo').onclick=undo;$('#btnRedo').onclick=redo;

/* ファイルの後始末（元に戻せるうちは消さない） */
function assetUsed(id){
  return S.items.some(i=>i.assetId===id)||S.boards.some(b=>(b.items||[]).some(i=>i.assetId===id))||S.fonts.some(f=>f.assetId===id)||(S.userTpls||[]).some(t=>t.items.some(i=>i.assetId===id)||(t.fonts||[]).some(f=>f.assetId===id))||undoS.some(j=>j.includes(id))||redoS.some(j=>j.includes(id));
}
function releaseAsset(id){if(id&&!assetUsed(id))api.removeAsset(id);}


/* ======================================================
   複数のウィンドウ（ボード）。画面上にいくつでも置ける
   ====================================================== */
const curBoard=()=>S.boards.find(b=>b.id===S.cur);
function stashCur(){ // 作業中の内容を、保存用の形に戻して boards に入れる
  const i=S.boards.findIndex(b=>b.id===S.cur);
  S.boards[i]={...S.boards[i],canvas:S.canvas,bg:S.bg,bgAlpha:S.bgAlpha,bgRadius:S.bgRadius,items:S.items,sel:S.sel};
}
function openBoard(id){ // boards 内の id を作業用に読み込む（現在のボードの中身は stashCur 済みであること）
  const i=S.boards.findIndex(b=>b.id===id),b=S.boards[i];
  S.cur=id;S.canvas=b.canvas;S.bg=b.bg;S.bgAlpha=b.bgAlpha;S.bgRadius=b.bgRadius;S.items=b.items;S.sel=b.sel;
  S.boards[i]=DTS.stub(b);
  sel=new Set(S.sel?[S.sel]:[]);
}
function switchBoard(id){
  if(id===S.cur)return;
  setDraw(false);
  stashCur();openBoard(id);
  undoS.length=0;redoS.length=0;lastSnap='';
  rebuildAll();commit();
}
function newBoardData(name){
  const canvas={w:640,h:220},it=DTS.newItem('clock',canvas);
  return{id:'b'+DTS.uid(),name,show:true,canvas,bg:'#000000',bgAlpha:0,bgRadius:0,items:[it],sel:it.id,reveal:{mode:'always',anim:'fade',dur:0.4,hold:0.8,animOut:'same',durOut:0.4,autoHide:0}};
}
function addBoard(copy){
  if(S.boards.length>=12){toast('ウィンドウは12個までです');return;}
  stashCur();
  let b;
  if(copy){
    const src=S.boards.find(x=>x.id===S.cur);
    const ids=new Map();
    b=clone(src);b.id='b'+DTS.uid();b.name=src.name+' コピー';
    b.items.forEach(i=>{ids.set(i.id,DTS.uid());});
    b.items.forEach(i=>{i.id=ids.get(i.id);if(i.gid)i.gid=ids.get(i.gid)||'';});
    b.sel=b.items.length?b.items[b.items.length-1].id:null;
  }else b=newBoardData('ウィンドウ'+(S.boards.length+1));
  S.boards.push(b);
  openBoard(b.id);
  undoS.length=0;redoS.length=0;lastSnap='';
  rebuildAll();commit();
  toast('新しいウィンドウを追加しました。画面上に出るので、「ウィンドウを動かす」で好きな場所へ動かせます');
}
function delBoard(){
  if(S.boards.length<2){toast('最後の1つは削除できません');return;}
  const nm=curBoard().name;
  if(!confirm('ウィンドウ「'+nm+'」を削除します。中の部品もすべて消えます。よろしいですか？'))return;
  const gone=S.items.slice();
  const i=S.boards.findIndex(b=>b.id===S.cur);
  S.boards.splice(i,1);
  const next=S.boards[Math.max(0,i-1)];
  stashCurNone(next.id);
  undoS.length=0;redoS.length=0;lastSnap='';
  gone.forEach(g=>releaseAsset(g.assetId));
  rebuildAll();commit();
}
function stashCurNone(id){ // 現在のボードが消えたあとに、別のボードを開く
  S.cur=id;
  openBoard(id);
}
/* その場で名前を書き換える（ダブルクリック）。Enterで確定、Escで取り消し */
function inlineRename(node,cur,fallback,done){
  const inp=el('input',{type:'text',style:'width:'+Math.max(110,node.offsetWidth)+'px'});
  inp.value=cur;
  node.replaceWith(inp);inp.focus();inp.select();
  let fin=false;
  const end=ok=>{if(fin)return;fin=true;if(ok)done((inp.value.trim()||fallback).slice(0,40));else done(null);};
  inp.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter')end(true);else if(e.key==='Escape')end(false);});
  inp.addEventListener('blur',()=>end(true));
  inp.addEventListener('click',e=>e.stopPropagation());
  inp.addEventListener('dblclick',e=>e.stopPropagation());
}
function renderBoards(){
  const box=$('#boards');box.textContent='';
  box.appendChild(el('span',{class:'hint',style:'margin:0'},'🖥 ウィンドウ：'));
  S.boards.forEach(b=>{
    const on=b.id===S.cur;
    const t=el('div',{class:'bt'+(on?' on':'')+(b.show?'':' off'),title:on?'編集中':'クリックで編集するウィンドウに切り替え',onclick:()=>switchBoard(b.id)},
      el('span',{class:'bn',title:'ダブルクリックで名前を変える',ondblclick:e=>{e.stopPropagation();inlineRename(e.currentTarget,b.name,'ウィンドウ',v=>{if(v!=null){S.boards.find(z=>z.id===b.id).name=v;commit();}renderBoards();});}},b.name),
      el('button',{title:b.show?'このウィンドウを画面から隠す':'このウィンドウを画面に出す',onclick:e=>{e.stopPropagation();const x=S.boards.find(z=>z.id===b.id);x.show=!x.show;renderBoards();commit();}},b.show?'👁':'🚫'));
    box.appendChild(t);
  });
  box.appendChild(el('button',{class:'pri',title:'ウィンドウをもう1つ増やします',onclick:()=>addBoard(false)},'＋ 追加'));
  box.appendChild(el('button',{title:'いま編集中のウィンドウを、そっくり複製します',onclick:()=>addBoard(true)},'⧉ 複製'));
  const ni=el('input',{type:'text',title:'いま編集中のウィンドウの名前',placeholder:'名前'});
  ni.value=curBoard().name;
  ni.oninput=()=>{curBoard().name=ni.value||'ウィンドウ';box.querySelectorAll('.bt.on .bn')[0].textContent=curBoard().name;commit();};
  box.appendChild(ni);
  box.appendChild(el('button',{title:'いま編集中のウィンドウを削除',onclick:delBoard},'🗑'));
  $('#obsUrl').value=st.obsUrl+(S.boards[0].id===S.cur?'':'?b='+encodeURIComponent(S.cur));
}

function expandSel(ids){ // フォルダを選んだら中の部品も含める
  const out=new Set(ids);
  S.items.forEach(i=>{if(i.gid&&out.has(i.gid))out.add(i.id);});
  return out;
}
const movable=()=>{
  const a=[...expandSel(sel)].filter(id=>{const i=byId(id);return i&&i.type!=='group'&&!effLocked(S,i);});
  // 中身が空でも、キャンバス枠を持つフォルダは動かせる
  sel.forEach(id=>{const g=byId(id);if(g&&g.type==='group'&&g.cv&&g.cv.on&&!effLocked(S,g)&&!S.items.some(m=>m.gid===g.id))a.push(g.id);});
  return a;
};

function shiftFrames(dx,dy){ // 選んでいるフォルダのキャンバス枠も、中身といっしょに動かす
  if(!dx&&!dy)return;
  sel.forEach(id=>{const g=byId(id);if(g&&g.type==='group'&&g.cv&&g.cv.on&&!effLocked(S,g)){g.x+=dx;g.y+=dy;}});
}
function refreshSel(){preview.setSettings(S);placeHandles();renderLayers();renderInspector();updBtns();}
function setSel(ids,prim){
  sel=new Set(ids);
  S.sel=prim||(ids.length?ids[ids.length-1]:null);
  refreshSel();
}
function syncXY(){
  const p=primary(),fx=$('#f_x'),fy=$('#f_y');
  if(p&&sel.size===1){if(fx)fx.value=p.x;if(fy)fy.value=p.y;}
}

/* プレビューでクリックしたとき。返り値＝このドラッグで一緒に動かす部品 */
function pick(id,ev){
  const mod=ev&&(ev.ctrlKey||ev.metaKey||ev.shiftKey);
  if(mod){
    if(sel.has(id)){sel.delete(id);S.sel=sel.size?[...sel].pop():null;}
    else{sel.add(id);S.sel=id;}
    refreshSel();showTab('part');return [];
  }
  if(!sel.has(id))sel=new Set([id]);   // すでに複数選択の一部なら、そのまま全部いっしょに動かす
  S.sel=id;
  refreshSel();showTab('part');
  return movable();
}
function pickPreview(id,ev){
  const it=byId(id);
  // フォルダの中の部品をクリックしたら、フォルダごと選ぶ（Altで中の部品だけ）
  return pick(it&&it.gid&&!ev.altKey?it.gid:id,ev);
}

/* ======================================================
   プレビュー
   ====================================================== */
const pv=$('#pv'),pvwrap=$('#pvwrap');
const preview=new DT.Stage(window,pv,'preview',{
  isSel:id=>sel.has(id),
  onPick:pickPreview,
  onDragStart:()=>snap(),
  onMove:list=>{
    const f0=list.length?byId(list[0].id):null,ddx=f0?list[0].x-f0.x:0,ddy=f0?list[0].y-f0.y:0;
    list.forEach(({id,x,y})=>{const it=byId(id);if(it){it.x=x;it.y=y;}});
    shiftFrames(ddx,ddy);
    syncXY();commit();
  }
});
function fitPv(){ // プレビューを、使える広さいっぱいに（縦横比はキャンバスのまま）
  const w=pvwrap.clientWidth-20,h=pvwrap.clientHeight-20;
  if(w<=0||h<=0)return;
  const r=S.canvas.w/S.canvas.h;
  let pw=w,ph=w/r;if(ph>h){ph=h;pw=h*r;}
  pv.style.width=Math.max(60,Math.floor(pw))+'px';pv.style.height=Math.max(30,Math.floor(ph))+'px';
}
new ResizeObserver(()=>{fitPv();placeHandles();}).observe(pvwrap);

/* ---------- プレビュー上で大きさを変える（角＝縦横比そのまま、辺＝幅/高さだけ） ---------- */
let rzBox=null,resizing=false;
function resizable(it){return it&&(['clock','text','shape','image','video'].includes(it.type)||(it.type==='group'&&it.cv&&it.cv.on))&&!effLocked(S,it)&&!effHidden(S,it);}
/* 複数選択・フォルダ選択のときは、中身ぜんぶをまとめて拡大縮小する */
function scaleTargets(){
  if(draw.on||!sel.size)return null;
  const single=sel.size===1?primary():null;
  if(single&&single.type!=='group')return null;
  const items=[],groups=[];
  if(single){
    if(effLocked(S,single)||effHidden(S,single))return null;
    S.items.forEach(m=>{if(m.gid===single.id&&!effLocked(S,m)&&!effHidden(S,m))items.push(m);});
    if(single.cv&&single.cv.on)groups.push(single);
  }else{
    movable().forEach(id=>{const m=byId(id);if(!m)return;if(m.type==='group'){if(m.cv&&m.cv.on)groups.push(m);}else if(!effHidden(S,m))items.push(m);});
    sel.forEach(id=>{const g=byId(id);if(g&&g.type==='group'&&g.cv&&g.cv.on&&!effLocked(S,g)&&!groups.includes(g))groups.push(g);});
    if(items.length+groups.length<2)return null;
  }
  if(!items.length&&!groups.length)return null;
  return{items,groups};
}
function scaleRect(t){
  let L=1e9,T=1e9,R=-1e9,B=-1e9;
  const add=id=>{const r=preview.getRect(id);if(r&&r.width>0){L=Math.min(L,r.left);T=Math.min(T,r.top);R=Math.max(R,r.right);B=Math.max(B,r.bottom);}};
  t.items.forEach(m=>{if(m.type==='draw'){ // 手描きは、描いた線の範囲だけで囲む
    const P=m.strokes.flatMap(x=>x.pts);if(!P.length)return;
    const rc=preview.canvas.getBoundingClientRect(),k=preview.k||1,ox=m.x-S.canvas.w/2,oy=m.y-S.canvas.h/2;
    P.forEach(p=>{const x=rc.left+(p[0]+ox)*k,y=rc.top+(p[1]+oy)*k;L=Math.min(L,x);R=Math.max(R,x);T=Math.min(T,y);B=Math.max(B,y);});
  }else add(m.id);});
  t.groups.forEach(g=>add(g.id));
  if(L>R)return null;
  return{left:L,top:T,right:R,bottom:B,width:R-L,height:B-T};
}
function placeHandles(){
  requestAnimationFrame(()=>{
    if(resizing&&rzBox){ // ドラッグ中はつかんでいる点を作り直さず、枠の位置だけ合わせる
      const t=scaleTargets(),it=primary(),rc=t?scaleRect(t):(it&&preview.getRect(it.id)),pr=pv.getBoundingClientRect();
      if(rc)Object.assign(rzBox.style,{left:(rc.left-pr.left)+'px',top:(rc.top-pr.top)+'px',width:rc.width+'px',height:rc.height+'px'});
      return;
    }
    if(rzBox){rzBox.remove();rzBox=null;}
    if(draw.on||!sel.size)return;
    const pr=pv.getBoundingClientRect();
    const st2=scaleTargets();
    let it=null,rc=null,hs=[['nw',0,0],['ne',1,0],['sw',0,1],['se',1,1]];
    if(st2){
      rc=scaleRect(st2);
      it=sel.size===1?primary():null;
      if(it&&it.cv&&it.cv.on)hs.push(['e',1,.5],['s',.5,1]); // フォルダの枠だけの幅・高さ
    }else{
      if(sel.size!==1)return;
      it=primary();if(!resizable(it)||!sel.has(it.id))return;
      rc=preview.getRect(it.id);
      const edges=(it.type==='shape'&&it.shape!=='line')||(isMedia(it)&&!it.lock);
      if(edges)hs.push(['e',1,.5],['s',.5,1]);
    }
    if(!rc||rc.width<1)return;
    rzBox=el('div',{class:'rzbox'});
    Object.assign(rzBox.style,{left:(rc.left-pr.left)+'px',top:(rc.top-pr.top)+'px',width:rc.width+'px',height:rc.height+'px'});
    hs.forEach(([k,fx,fy])=>{
      const h=el('div',{class:'rzh rz-'+k,title:k.length===2?(st2?'ドラッグで、中身ぜんぶの大きさをまとめて変える':'ドラッグで大きさを変える（縦横比そのまま）'):'ドラッグで枠の幅/高さを変える'});
      h.style.left=(fx*100)+'%';h.style.top=(fy*100)+'%';
      h.addEventListener('pointerdown',e=>{if(st2&&k.length===2)startScaleAll(e,st2,rc);else startResize(e,it,k,rc);});
      rzBox.appendChild(h);
    });
    pv.appendChild(rzBox);
  });
}
function startScaleAll(e,t,rc){
  e.stopPropagation();e.preventDefault();
  const h=e.currentTarget;try{h.setPointerCapture(e.pointerId);}catch(_){}
  snap();resizing=true;
  const k0=preview.k||1,cr=preview.canvas.getBoundingClientRect();
  const cx=rc.left+rc.width/2,cy=rc.top+rc.height/2;
  const Cx=(cx-cr.left)/k0,Cy=(cy-cr.top)/k0; // 拡大の中心（キャンバス座標）
  const d0=Math.max(4,Math.hypot(e.clientX-cx,e.clientY-cy));
  const W=S.canvas.w,H=S.canvas.h;
  const orig=t.items.map(m=>({m,x:m.x,y:m.y,size:m.size,width:m.width,height:m.height,bw:m.bw,bh:m.bh,strokeW:m.strokeW,
    strokes:m.type==='draw'?clone(m.strokes):null}));
  const gorig=t.groups.map(g=>({g,x:g.x,y:g.y,w:g.cv.w,h:g.cv.h}));
  const cl=(v,a,b)=>Math.max(a,Math.min(b,v));
  const mv=m=>{
    const f=cl(Math.hypot(m.clientX-cx,m.clientY-cy)/d0,0.05,40);
    orig.forEach(o=>{
      const it=o.m;
      if(it.type==='draw'){
        const ox=o.x-W/2,oy=o.y-H/2,nx=Cx+(ox-Cx)*f,ny=Cy+(oy-Cy)*f;
        it.x=Math.round(nx+W/2);it.y=Math.round(ny+H/2);
        it.strokes=o.strokes.map(s=>({...s,w:Math.max(0.5,Math.round(s.w*f*10)/10),pts:s.pts.map(p=>[Math.round(p[0]*f*10)/10,Math.round(p[1]*f*10)/10])}));
        return;
      }
      it.x=Math.round(Cx+(o.x-Cx)*f);it.y=Math.round(Cy+(o.y-Cy)*f);
      if(it.type==='clock'||it.type==='text'){
        it.size=cl(Math.round(o.size*f),4,2000);
        if(o.bw>0)it.bw=Math.round(o.bw*f);if(o.bh>0)it.bh=Math.round(o.bh*f);
        if(o.strokeW>0)it.strokeW=Math.round(o.strokeW*f*10)/10;
      }else{
        it.width=cl(Math.round(o.width*f),2,8000);
        if(o.height>0)it.height=cl(Math.round(o.height*f),2,8000);
        if(it.type==='shape'&&o.strokeW>0)it.strokeW=Math.round(o.strokeW*f*10)/10;
      }
    });
    gorig.forEach(o=>{
      o.g.x=Math.round(Cx+(o.x-Cx)*f);o.g.y=Math.round(Cy+(o.y-Cy)*f);
      o.g.cv.w=cl(Math.round(o.w*f),20,8000);o.g.cv.h=cl(Math.round(o.h*f),20,8000);
    });
    commit();
  };
  const up=()=>{h.removeEventListener('pointermove',mv);h.removeEventListener('pointerup',up);h.removeEventListener('pointercancel',up);resizing=false;placeHandles();renderInspector();};
  h.addEventListener('pointermove',mv);h.addEventListener('pointerup',up);h.addEventListener('pointercancel',up);
}
function startResize(e,it,k,rc){
  e.stopPropagation();e.preventDefault();
  const h=e.currentTarget;try{h.setPointerCapture(e.pointerId);}catch(_){}
  snap();resizing=true;
  const cx=rc.left+rc.width/2,cy=rc.top+rc.height/2;
  const d0=Math.max(4,Math.hypot(e.clientX-cx,e.clientY-cy));
  const k0=preview.k||1;
  const n=it.type==='group'?null:preview.getNatural(it.id);
  const o={cw:it.cv&&it.cv.w,ch:it.cv&&it.cv.h,width:it.width,height:it.height,size:it.size,bw:it.bw,bh:it.bh,strokeW:it.strokeW};
  if(isMedia(it)&&it.lock){o.height=n&&n.w?o.width*n.h/n.w:o.height;}
  const clampV=(v,a,b)=>Math.max(a,Math.min(b,v));
  const setIn=(id,v)=>{const x=document.getElementById(id);if(x)x.value=Math.round(v);};
  const mv=m=>{
    if(it.type==='group'){
      const c=it.cv;
      if(k.length===2){const f=clampV(Math.hypot(m.clientX-cx,m.clientY-cy)/d0,0.05,40);c.w=clampV(Math.round(o.cw*f),20,8000);c.h=clampV(Math.round(o.ch*f),20,8000);}
      else if(k==='e')c.w=clampV(Math.round(2*Math.abs(m.clientX-cx)/k0),20,8000);
      else c.h=clampV(Math.round(2*Math.abs(m.clientY-cy)/k0),20,8000);
      setIn('f_w',c.w);setIn('f_h',c.h);commit();return;
    }
    if(k.length===2){
      const f=clampV(Math.hypot(m.clientX-cx,m.clientY-cy)/d0,0.05,40);
      if(it.type==='clock'||it.type==='text'){
        it.size=clampV(Math.round(o.size*f),4,2000);
        if(o.bw>0)it.bw=Math.round(o.bw*f);if(o.bh>0)it.bh=Math.round(o.bh*f);
        setIn('f_size',it.size);
      }else{
        it.width=clampV(Math.round(o.width*f),4,8000);setIn('f_width',it.width);
        if(it.type==='shape'||(isMedia(it)&&!it.lock)){it.height=clampV(Math.round((o.height||o.width)*f),4,8000);setIn('f_height',it.height);}
      }
    }else if(k==='e'){ // 中心から右端までの距離 ×2 ＝ 幅
      it.width=clampV(Math.round(2*Math.abs(m.clientX-cx)/k0),4,8000);setIn('f_width',it.width);
    }else if(k==='s'){
      if(!(it.height>0))it.height=Math.round(o.height||o.width);
      it.height=clampV(Math.round(2*Math.abs(m.clientY-cy)/k0),4,8000);setIn('f_height',it.height);
    }
    commit();
  };
  const up=()=>{h.removeEventListener('pointermove',mv);h.removeEventListener('pointerup',up);h.removeEventListener('pointercancel',up);resizing=false;placeHandles();renderInspector();};
  h.addEventListener('pointermove',mv);h.addEventListener('pointerup',up);h.addEventListener('pointercancel',up);
}

/* 空いたところをドラッグして囲んで選ぶ */
pv.addEventListener('pointerdown',e=>{
  if(draw.on||e.button!==0)return;
  if(e.target.closest&&e.target.closest('.dt-l'))return;
  const add=e.ctrlKey||e.metaKey||e.shiftKey;
  const pr=pv.getBoundingClientRect(),x0=e.clientX,y0=e.clientY;
  const box=el('div',{class:'marq'});pv.appendChild(box);
  try{pv.setPointerCapture(e.pointerId);}catch(_){}
  let moved=false;
  const mv=m=>{
    if(Math.abs(m.clientX-x0)+Math.abs(m.clientY-y0)>4)moved=true;
    Object.assign(box.style,{left:(Math.min(x0,m.clientX)-pr.left)+'px',top:(Math.min(y0,m.clientY)-pr.top)+'px',
      width:Math.abs(m.clientX-x0)+'px',height:Math.abs(m.clientY-y0)+'px'});
  };
  const up=m=>{
    pv.removeEventListener('pointermove',mv);pv.removeEventListener('pointerup',up);pv.removeEventListener('pointercancel',up);
    box.remove();
    if(!moved){if(!add)setSel([]);return;}
    const l=Math.min(x0,m.clientX),t=Math.min(y0,m.clientY),r=Math.max(x0,m.clientX),b=Math.max(y0,m.clientY);
    const hit=new Set();
    S.items.forEach(it=>{
      if(it.type==='group'||it.type==='draw'||effHidden(S,it)||effLocked(S,it))return;
      const rc=preview.getRect(it.id);if(!rc)return;
      if(rc.left<r&&rc.right>l&&rc.top<b&&rc.bottom>t)hit.add(it.gid&&!m.altKey?it.gid:it.id);
    });
    const ids=add?new Set([...sel,...hit]):hit;
    setSel([...ids]);
    if(ids.size)showTab('part');
  };
  pv.addEventListener('pointermove',mv);pv.addEventListener('pointerup',up);pv.addEventListener('pointercancel',up);
});

/* ---------- キャンバス・背景 ---------- */
function obsSize(){
  $('#obsSize').textContent=`${S.canvas.w}×${S.canvas.h}`;
  $('#canvasInfo').textContent=`キャンバス ${S.canvas.w}×${S.canvas.h} px`;
}
function setCanvasUi(){
  $('#cw').value=S.canvas.w;$('#ch').value=S.canvas.h;
  $('#cbg').value=S.bg;$('#cba').value=S.bgAlpha;$('#cbaV').textContent=S.bgAlpha;
  $('#cbr').value=S.bgRadius||0;
  obsSize();fitPv();
}
$('#cw').oninput=e=>{const v=parseInt(e.target.value);if(v>=50){S.canvas.w=v;obsSize();fitPv();commit();}};
$('#ch').oninput=e=>{const v=parseInt(e.target.value);if(v>=50){S.canvas.h=v;obsSize();fitPv();commit();}};
$('#cpre').onchange=e=>{
  const v=e.target.value;if(!v)return;
  snap();const[w,h]=v.split('x').map(Number);S.canvas.w=w;S.canvas.h=h;e.target.value='';setCanvasUi();commit();
};
if(st.screen){const o=el('option',{value:st.screen.w+'x'+st.screen.h},`画面いっぱい ${st.screen.w}×${st.screen.h}`);$('#cpre').appendChild(o);}
$('#cbg').oninput=e=>{S.bg=e.target.value;commit();};
$('#cba').oninput=e=>{S.bgAlpha=parseFloat(e.target.value);$('#cbaV').textContent=S.bgAlpha;commit();};
$('#cbr').oninput=e=>{S.bgRadius=Math.max(0,parseInt(e.target.value)||0);commit();};

/* ======================================================
   部品の一覧（フォルダ・鍵・表示）
   ====================================================== */
function visibleItems(){
  return [...S.items].reverse().filter(it=>{const g=it.gid?byId(it.gid):null;return !(g&&g.collapsed);});
}
let dragIds=null,dragNew=null; // dragIds＝一覧で動かしている部品 / dragNew＝新しく置く部品（ボタン・部品テンプレートからのドラッグ）
document.addEventListener('dragend',()=>{dragIds=null;dragNew=null;clearDropMarks();});
function clearDropMarks(){document.querySelectorAll('.drop-above,.drop-below,.drop-into').forEach(n=>n.classList.remove('drop-above','drop-below','drop-into'));}
function zoneOf(e,row,target){ // 行のどこに落とすか：上＝その上の層 / 下＝その下の層 / 中央（フォルダだけ）＝フォルダに入れる
  const r=row.getBoundingClientRect(),y=(e.clientY-r.top)/r.height;
  if(target.type==='group')return y<0.28?'above':y>0.72?'below':'into';
  return y<0.5?'above':'below';
}
/* moved（S.items の中にある部品）を、target の上/下の層（または folder の中）へ並べ替える */
function placeItems(moved,target,zone){
  const all=new Set(moved.map(i=>i.id));
  moved.filter(i=>i.type==='group').forEach(g=>S.items.forEach(m=>{if(m.gid===g.id)all.add(m.id);}));
  const set=S.items.filter(i=>all.has(i.id)); // 元の並び順のまま
  const rest=S.items.filter(i=>!all.has(i.id));
  const hasGroup=set.some(i=>i.type==='group');
  let t=target,gid='',at;
  if(t&&all.has(t.id))return false;
  if(t&&t.gid&&hasGroup)t=rest.find(i=>i.id===t.gid)||t; // フォルダの中にフォルダは作らない
  const idxOf=x=>rest.findIndex(i=>i.id===x.id);
  if(!t){at=0;}
  else if(t.type==='group'){
    const mem=rest.filter(i=>i.gid===t.id);
    if(zone==='into'&&!hasGroup){gid=t.id;at=idxOf(t);}                 // フォルダの一番上に入れる
    else if(zone==='below')at=mem.length?idxOf(mem[0]):idxOf(t);        // フォルダのすぐ下の層
    else at=idxOf(t)+1;                                                 // フォルダのすぐ上の層
  }else{
    gid=t.gid||'';
    at=zone==='below'?idxOf(t):idxOf(t)+1;
  }
  if(at<0)at=0;
  const moving=set.map(i=>(i.type==='group'||i.gid&&all.has(i.gid))?i:Object.assign(i,{gid}));
  rest.splice(at,0,...moving);
  S.items=DTS.normalizeGroups(rest);
  return true;
}
function dropOnRow(target,zone){
  if(dragNew){const items=makeNew(dragNew);dragNew=null;if(!items.length)return;snap();S.items.push(...items);placeItems(items,target,zone);afterInsert(items);return;}
  const moved=(dragIds||[]).map(byId).filter(Boolean);dragIds=null;
  const top=moved.filter(i=>!(i.gid&&moved.some(g=>g.id===i.gid)));
  if(!top.length)return;
  snap();
  if(!placeItems(top,target,zone))return;
  renderLayers();renderInspector();commit();
}
function dropOnEmpty(){ // 一覧の空いたところ＝いちばん下の層
  if(dragNew){const items=makeNew(dragNew);dragNew=null;if(!items.length)return;snap();S.items.push(...items);placeItems(items,null);afterInsert(items);return;}
  const moved=(dragIds||[]).map(byId).filter(Boolean);dragIds=null;
  const top=moved.filter(i=>!(i.gid&&moved.some(g=>g.id===i.gid)));
  if(!top.length)return;
  snap();placeItems(top,null);renderLayers();renderInspector();commit();
}
function afterInsert(items){
  const ids=items.map(i=>i.id);
  setSel(ids.slice(-1));commit();showTab('part');
}
/* 新しく置く部品を作る：{type} は空の部品、{tpl} は部品テンプレート。at があればキャンバス上のその位置に置く */
function makeNew(d,at){
  if(d.tpl){
    const t=(S.userTpls||[]).find(x=>x.id===d.tpl);if(!t)return[];
    const items=buildFromTpl(t);
    const dx=at?Math.round(at.x-t.canvas.w/2):Math.round((S.canvas.w-t.canvas.w)/2);
    const dy=at?Math.round(at.y-t.canvas.h/2):Math.round((S.canvas.h-t.canvas.h)/2);
    items.forEach(i=>{if(i.type==='group'){if(i.cv){i.x+=dx;i.y+=dy;}}else{i.x+=dx;i.y+=dy;}});
    return items;
  }
  const it=DTS.newItem(d.type,S.canvas);
  if(at&&d.type!=='group'){it.x=Math.round(at.x);it.y=Math.round(at.y);}
  return[it];
}
// 一覧の空いたところ
$('#layers').addEventListener('dragover',e=>{if((dragIds||dragNew)&&!e.target.closest('.lay')){e.preventDefault();clearDropMarks();}});
$('#layers').addEventListener('drop',e=>{if(!e.target.closest('.lay')){e.preventDefault();clearDropMarks();dropOnEmpty();}});
// プレビュー：新しい部品を、落とした位置にいちばん上の層として置く
pv.addEventListener('dragover',e=>{if(dragNew)e.preventDefault();});
pv.addEventListener('drop',e=>{
  if(!dragNew)return;e.preventDefault();
  const rc=preview.canvas.getBoundingClientRect(),k=preview.k||1;
  const items=makeNew(dragNew,{x:(e.clientX-rc.left)/k,y:(e.clientY-rc.top)/k});dragNew=null;
  if(!items.length)return;snap();S.items.push(...items);afterInsert(items);
});
function renderLayers(){
  const box=$('#layers');box.textContent='';
  visibleItems().forEach(it=>box.appendChild(layerRow(it)));
  if(!S.items.length)box.appendChild(el('p',{class:'hint',style:'padding:6px'},'部品がありません。上のボタンで追加するか、下の「テンプレート」から選んでください。'));
}
function layerRow(it){
  const isG=it.type==='group',lockedEff=effLocked(S,it),hidEff=effHidden(S,it);
  const count=isG?S.items.filter(m=>m.gid===it.id).length:0;
  const r=el('div',{class:'lay'+(sel.has(it.id)?' on':'')+(it.gid?' ind':''),draggable:'true','data-id':it.id});
  r.addEventListener('dragstart',e=>{
    if(!sel.has(it.id)){sel=new Set([it.id]);S.sel=it.id;}
    e.dataTransfer.setData('text/plain','dt');e.dataTransfer.effectAllowed='move';dragIds=[...sel];
  });
  r.addEventListener('dragover',e=>{
    if(!(dragIds||dragNew))return;
    e.preventDefault();e.stopPropagation();
    const z=zoneOf(e,r,it);clearDropMarks();r.classList.add('drop-'+z);
  });
  r.addEventListener('dragleave',()=>r.classList.remove('drop-above','drop-below','drop-into'));
  r.addEventListener('drop',e=>{e.preventDefault();e.stopPropagation();const z=zoneOf(e,r,it);clearDropMarks();dropOnRow(it,z);});
  r.append(...[
    el('button',{class:'lk'+(it.locked?' act':''),
      title:it.locked?'鍵を外す':(lockedEff?'フォルダに鍵がかかっています':'鍵をかける（プレビューで動かせなくする）'),
      onclick:e=>{e.stopPropagation();snap();it.locked=!it.locked;renderLayers();renderInspector();commit();}},
      (it.locked||lockedEff)?'🔒':'🔓'),
    el('button',{title:it.hidden?'表示する':'一時的に隠す',
      onclick:e=>{e.stopPropagation();snap();it.hidden=!it.hidden;renderLayers();renderInspector();commit();}},
      it.hidden?'🚫':'👁'),
    isG?el('button',{title:'フォルダを開く/閉じる',onclick:e=>{e.stopPropagation();it.collapsed=!it.collapsed;renderLayers();commit();}},it.collapsed?'▸':'▾'):null,
    el('button',{class:'nm'+(hidEff?' off':''),title:'ダブルクリックで名前を変える',onclick:e=>rowClick(it,e)},
      ICON[it.type]+' '+(it.name||'(無題)')+(isG?`（${count}）`:''))].filter(Boolean));
  return r;
}
let lastRowClick={id:'',t:0};
function renameItem(id){ // 一覧の行の名前を、その場で書き換える
  const it=byId(id),row=document.querySelector(`#layers .lay[data-id="${id}"] .nm`);
  if(!it||!row)return;
  row.textContent='';const sp=el('span',{});row.appendChild(sp);
  inlineRename(sp,it.name||'',it.type==='group'?'フォルダ':TYPE_NAME[it.type],v=>{if(v!=null){snap();it.name=v;commit();}renderLayers();renderInspector();});
}
function rowClick(it,ev){
  // クリックのたびに一覧が描き直されるので、ブラウザのダブルクリック判定は当てにせず、自分で2回目のクリックを見分ける
  const now=Date.now();
  if(!ev.shiftKey&&!ev.ctrlKey&&!ev.metaKey&&lastRowClick.id===it.id&&now-lastRowClick.t<450){
    lastRowClick={id:'',t:0};
    sel=new Set([it.id]);S.sel=it.id;refreshSel();renameItem(it.id);return;
  }
  lastRowClick={id:it.id,t:now};
  const vis=visibleItems().map(i=>i.id);
  if(ev.shiftKey&&S.sel&&vis.includes(S.sel)){
    const a=vis.indexOf(S.sel),b=vis.indexOf(it.id),lo=Math.min(a,b),hi=Math.max(a,b);
    sel=new Set(vis.slice(lo,hi+1));S.sel=it.id;
  }else if(ev.ctrlKey||ev.metaKey){
    if(sel.has(it.id)){sel.delete(it.id);S.sel=sel.size?[...sel].pop():null;}else{sel.add(it.id);S.sel=it.id;}
  }else{sel=new Set([it.id]);S.sel=it.id;}
  refreshSel();showTab('part');
}
function updBtns(){
  const n=sel.size,hasG=[...sel].some(i=>{const x=byId(i);return x&&x.type==='group';});
  const nonG=[...sel].filter(i=>{const x=byId(i);return x&&x.type!=='group';}).length;
  $('#bFront').disabled=$('#bBack').disabled=n!==1;
  $('#bDup').disabled=$('#bDel').disabled=!n;
  $('#bGroup').disabled=nonG<1;
  $('#bUngroup').disabled=!hasG;
}

/* ---------- 追加・削除・複製・順序・フォルダ ---------- */
function addItem(type){
  if(type==='group'){
    const ok=[...sel].filter(id=>{const i=byId(id);return i&&i.type!=='group';});
    if(ok.length){groupSel();return;}
  }
  snap();
  const it=DTS.newItem(type,S.canvas);
  S.items.push(it);
  setSel([it.id]);showTab(type==='group'?'part':'part');commit();
}
document.querySelectorAll('[data-add]').forEach(b=>{
  b.onclick=()=>addItem(b.dataset.add);
  b.draggable=true;b.title='クリックで追加 / 好きな位置へドラッグして置く（一覧の好きな層、またはプレビュー）';
  b.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/plain','dt-new');e.dataTransfer.effectAllowed='copy';dragNew={type:b.dataset.add};});
});

function deleteSel(){
  const ids=expandSel(sel);if(!ids.size)return;
  const bigGroup=[...sel].some(id=>{const g=byId(id);return g&&g.type==='group'&&S.items.some(i=>i.gid===id);});
  if(bigGroup&&!confirm('フォルダと、中の部品もすべて削除します。よろしいですか？'))return;
  snap();
  const rem=S.items.filter(i=>ids.has(i.id));
  S.items=S.items.filter(i=>!ids.has(i.id));
  rem.forEach(i=>releaseAsset(i.assetId));
  const last=S.items.length?S.items[S.items.length-1].id:null;
  setSel(last?[last]:[]);commit();
}
function dupSel(){
  const tops=[...sel].map(byId).filter(Boolean).filter(i=>!(i.gid&&sel.has(i.gid)));
  if(!tops.length)return;
  snap();
  const ids=[];
  tops.forEach(it=>{
    if(it.type==='group'){
      const g={...clone(it),id:DTS.uid(),name:it.name+' コピー',x:it.x+20,y:it.y+20};
      const mem=S.items.filter(m=>m.gid===it.id).map(m=>({...clone(m),id:DTS.uid(),gid:g.id,x:m.x+20,y:m.y+20}));
      S.items.push(...mem,g);ids.push(g.id);
    }else{
      const c={...clone(it),id:DTS.uid(),name:it.name+' コピー',x:it.x+20,y:it.y+20};
      S.items.splice(S.items.indexOf(it)+1,0,c);ids.push(c.id);
    }
  });
  S.items=DTS.normalizeGroups(S.items);
  setSel(ids);commit();
}
function units(){ // 並び替えの単位：単独の部品 / フォルダ（メンバー＋フォルダ本体）
  const A=S.items,out=[];let i=0;
  while(i<A.length){
    if(A[i].gid){
      const gid=A[i].gid;let j=i;
      while(j<A.length&&A[j].gid===gid)j++;
      if(A[j]&&A[j].id===gid){out.push(A.slice(i,j+1));i=j+1;}else{out.push([A[i]]);i++;}
    }else{out.push([A[i]]);i++;}
  }
  return out;
}
function moveSel(d){
  const it=primary();if(!it||sel.size!==1)return;
  snap();
  if(it.gid){ // フォルダの中では、中の並びだけ入れ替える
    const idx=S.items.indexOf(it),j=idx+d;
    if(S.items[j]&&S.items[j].gid===it.gid)[S.items[idx],S.items[j]]=[S.items[j],S.items[idx]];
  }else{
    const us=units(),k=us.findIndex(u=>u.includes(it)),j=k+d;
    if(j>=0&&j<us.length){[us[k],us[j]]=[us[j],us[k]];S.items=us.flat();}
  }
  renderLayers();commit();
}
function groupSel(){
  const ids=[...sel].filter(id=>{const i=byId(id);return i&&i.type!=='group';});
  if(ids.length<1){toast('フォルダに入れる部品を選んでください（Ctrl+クリックで複数選択）');return;}
  snap();
  const members=S.items.filter(i=>ids.includes(i.id));
  const oldG=new Set(members.map(m=>m.gid).filter(Boolean));
  const g=DTS.newItem('group',S.canvas);
  const top=Math.max(...members.map(m=>S.items.indexOf(m)));
  members.forEach(m=>{m.gid=g.id;});
  S.items.splice(top+1,0,g);
  S.items=DTS.normalizeGroups(S.items);
  S.items=S.items.filter(i=>!(i.type==='group'&&oldG.has(i.id)&&!S.items.some(m=>m.gid===i.id)));
  setSel([g.id]);commit();
  toast('フォルダにまとめました。フォルダを選ぶと、中の部品がいっしょに動きます');
}
function ungroupSel(){
  const gs=[...sel].map(byId).filter(i=>i&&i.type==='group');
  if(!gs.length)return;
  snap();
  const freed=[];
  gs.forEach(g=>{S.items.forEach(m=>{if(m.gid===g.id){m.gid='';freed.push(m.id);}});});
  S.items=S.items.filter(i=>!gs.includes(i));
  setSel(freed);commit();
}
$('#bFront').onclick=()=>moveSel(1);$('#bBack').onclick=()=>moveSel(-1);
$('#bDup').onclick=dupSel;$('#bDel').onclick=deleteSel;
$('#bGroup').onclick=groupSel;$('#bUngroup').onclick=ungroupSel;
function toggleSel(key){ // 選択中すべての 鍵 / 非表示 を切り替え
  const items=[...sel].map(byId).filter(Boolean);if(!items.length)return;
  snap();
  const v=!items[0][key];
  items.forEach(i=>{i[key]=v;});
  renderLayers();renderInspector();commit();
}

/* ---------- 揃える ---------- */
function unionOf(bs){
  const l=Math.min(...bs.map(x=>x.b.l)),t=Math.min(...bs.map(x=>x.b.t));
  const r=Math.max(...bs.map(x=>x.b.l+x.b.w)),b=Math.max(...bs.map(x=>x.b.t+x.b.h));
  return{l,t,w:r-l,h:b-t};
}
function boxesOfMovable(){return movable().map(id=>({id,b:preview.getBox(id)})).filter(x=>x.b&&x.b.w>0);}
function shiftAll(bs,fn){
  snap();
  let f0=null;
  bs.forEach(x=>{const it=byId(x.id),[dx,dy]=fn(x.b),nx=Math.round(it.x+dx),ny=Math.round(it.y+dy);if(!f0)f0=[nx-it.x,ny-it.y];it.x=nx;it.y=ny;});
  if(f0)shiftFrames(f0[0],f0[1]);
  syncXY();commit();
}
function alignCanvas(a){ // 選択ぜんたいを、画面（キャンバス）の左右・上下に揃える
  const bs=boxesOfMovable();if(!bs.length)return;
  const U=unionOf(bs),W=S.canvas.w,H=S.canvas.h;
  let dx=0,dy=0;
  if(a==='l')dx=-U.l;if(a==='r')dx=W-(U.l+U.w);if(a==='ch')dx=W/2-(U.l+U.w/2);
  if(a==='t')dy=-U.t;if(a==='b')dy=H-(U.t+U.h);if(a==='cv')dy=H/2-(U.t+U.h/2);
  shiftAll(bs,()=>[dx,dy]);
}
function alignAmong(a){ // 選んだ部品どうしを、お互いに揃える
  const bs=boxesOfMovable();if(bs.length<2)return;
  const U=unionOf(bs);
  shiftAll(bs,b=>{
    let dx=0,dy=0;
    if(a==='l')dx=U.l-b.l;if(a==='r')dx=U.l+U.w-(b.l+b.w);if(a==='ch')dx=U.l+U.w/2-(b.l+b.w/2);
    if(a==='t')dy=U.t-b.t;if(a==='b')dy=U.t+U.h-(b.t+b.h);if(a==='cv')dy=U.t+U.h/2-(b.t+b.h/2);
    return[dx,dy];
  });
}
const ALIGN_BTNS=[['左','l'],['左右中央','ch'],['右','r'],['上','t'],['上下中央','cv'],['下','b']];
const alignRow=fn=>el('div',{class:'row'},...ALIGN_BTNS.map(([n,a])=>el('button',{style:'padding:3px 8px',onclick:()=>fn(a)},n)));

/* ======================================================
   手描き
   ====================================================== */
function updDrawUi(){
  $('#dtPen').classList.toggle('on',draw.tool==='pen');
  $('#dtEr').classList.toggle('on',draw.tool==='eraser');
  const cap=pv.querySelector('.drawcap');if(cap)cap.style.cursor=draw.tool==='eraser'?'cell':'crosshair';
}
function setDraw(on){
  draw.on=on;placeHandles();
  $('#drawTools').hidden=!on;$('#btnDraw').classList.toggle('on',on);
  const old=pv.querySelector('.drawcap');if(old)old.remove();
  if(on){
    const cap=el('div',{class:'drawcap'});pv.appendChild(cap);
    cap.addEventListener('pointerdown',drawDown);
    updDrawUi();
  }
}
$('#btnDraw').onclick=()=>setDraw(!draw.on);
$('#dtDone').onclick=()=>setDraw(false);
$('#dtPen').onclick=()=>{draw.tool='pen';updDrawUi();};
$('#dtEr').onclick=()=>{draw.tool='eraser';updDrawUi();};
$('#dcol').oninput=e=>{draw.color=e.target.value;};
$('#dw').oninput=e=>{draw.w=+e.target.value;$('#dwV').textContent=e.target.value;};
$('#da').oninput=e=>{draw.a=+e.target.value;};
function activeDraw(){
  const p=primary();
  if(p&&p.type==='draw')return p;
  return [...S.items].reverse().find(i=>i.type==='draw')||null;
}
$('#dtUndo').onclick=()=>{const d=activeDraw();if(!d||!d.strokes.length)return;snap();d.strokes.pop();commit();renderInspector();};
$('#dtClear').onclick=()=>{
  const d=activeDraw();if(!d||!d.strokes.length)return;
  if(!confirm('この手描きの線を全部消します。よろしいですか？'))return;
  snap();d.strokes=[];commit();renderInspector();
};
function drawTarget(){
  const p=primary();
  if(p&&p.type==='draw'&&!effLocked(S,p)&&!effHidden(S,p)&&!p.rotate)return p;
  snap();
  const it=DTS.newItem('draw',S.canvas);S.items.push(it);
  sel=new Set([it.id]);S.sel=it.id;renderLayers();renderInspector();updBtns();
  return it;
}
function segDist(x,y,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy;
  let t=l2?((x-a[0])*dx+(y-a[1])*dy)/l2:0;t=Math.max(0,Math.min(1,t));
  return Math.hypot(x-(a[0]+t*dx),y-(a[1]+t*dy));
}
function nearStroke(s,x,y,r){
  const P=s.pts;
  if(P.length===1)return Math.hypot(P[0][0]-x,P[0][1]-y)<=r+s.w/2;
  for(let i=0;i<P.length-1;i++)if(segDist(x,y,P[i],P[i+1])<=r+s.w/2)return true;
  return false;
}
function drawDown(e){
  if(e.button!==0)return;
  e.preventDefault();
  const cap=e.currentTarget;
  try{cap.setPointerCapture(e.pointerId);}catch(_){}
  const canvasPt=m=>{const r=preview.canvas.getBoundingClientRect(),k=preview.k||1;return[(m.clientX-r.left)/k,(m.clientY-r.top)/k];};
  const finish=(mv,up)=>{cap.removeEventListener('pointermove',mv);cap.removeEventListener('pointerup',up);cap.removeEventListener('pointercancel',up);};
  if(draw.tool==='eraser'){
    snap();
    const erase=m=>{
      const[x,y]=canvasPt(m);let hit=false;
      S.items.forEach(it=>{
        if(it.type!=='draw'||effLocked(S,it)||effHidden(S,it))return;
        const lx=x-(it.x-S.canvas.w/2),ly=y-(it.y-S.canvas.h/2);
        const n=it.strokes.length;
        it.strokes=it.strokes.filter(s=>!nearStroke(s,lx,ly,8));
        if(it.strokes.length!==n)hit=true;
      });
      if(hit)preview.setSettings(S);
    };
    erase(e);
    const up=()=>{finish(erase,up);commit();renderInspector();};
    cap.addEventListener('pointermove',erase);cap.addEventListener('pointerup',up);cap.addEventListener('pointercancel',up);
    return;
  }
  const it=drawTarget();
  snap();
  const ox=it.x-S.canvas.w/2,oy=it.y-S.canvas.h/2;
  const pt=m=>{const[x,y]=canvasPt(m);return[Math.round((x-ox)*10)/10,Math.round((y-oy)*10)/10];};
  const stroke={c:draw.color,w:draw.w,a:draw.a,pts:[pt(e)]};
  it.strokes.push(stroke);
  preview.setSettings(S);
  const mv=m=>{
    const p=pt(m),l=stroke.pts[stroke.pts.length-1];
    if(Math.hypot(p[0]-l[0],p[1]-l[1])>=1.5){stroke.pts.push(p);preview.setSettings(S);}
  };
  const up=()=>{finish(mv,up);commit();renderInspector();};
  cap.addEventListener('pointermove',mv);cap.addEventListener('pointerup',up);cap.addEventListener('pointercancel',up);
}

/* ======================================================
   テンプレート
   ====================================================== */
const stages=[];
function renderTpls(){
  const box=$('#tpls'),pbox=$('#ptpls');box.textContent='';pbox.textContent='';
  stages.splice(0).forEach(g=>{try{g.stop&&g.stop();}catch(_){}});
  const mine=(S.userTpls||[]);
  const card=(t,isPart)=>{
    const th=el('div',{class:'th'});
    th.style.aspectRatio=`${t.canvas.w} / ${t.canvas.h}`;
    const c=el('div',{class:'tcard'+(t.mine?' mine':''),title:isPart?'クリックで追加 / 好きな層（一覧）やプレビューへドラッグして置けます':''},th,
      el('div',{class:'tn'},(t.mine?'★ ':'')+t.name),
      isPart?el('div',{class:'row'},
        el('button',{class:'pri',onclick:()=>addPartTpl(t)},'追加'),
        el('button',{title:'このテンプレートを削除',onclick:()=>delTpl(t.id)},'🗑'))
      :el('div',{class:'row'},
        el('button',{class:'pri',onclick:()=>applyTpl(t,'replace')},'これにする'),
        el('button',{title:'今の部品を残したまま、このテンプレートを追加します',onclick:()=>applyTpl(t,'add')},'追加'),
        t.mine?el('button',{title:'このテンプレートを削除',onclick:()=>delTpl(t.id)},'🗑'):null));
    if(isPart){
      c.draggable=true;
      c.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/plain','dt-new');e.dataTransfer.effectAllowed='copy';dragNew={tpl:t.id};});
    }
    (isPart?pbox:box).appendChild(c);
    const fonts=t.mine?mergeFonts(DTS.defFonts(),t.fonts):DTS.defFonts();
    const stg=new DT.Stage(window,th,'preview',{});
    stg.setSettings({canvas:{...t.canvas},bg:'#000000',bgAlpha:0,bgRadius:0,fonts,items:t.mine?t.items.map(i=>({...clone(i)})):TPL.build(t,fonts),sel:null});
    stg.start();stages.push(stg);
  };
  [...mine.filter(t=>!t.part),].forEach(t=>card({...t,mine:true},false));
  TPL.list.forEach(t=>card({...t,mine:false},false));
  const parts=mine.filter(t=>t.part);
  parts.forEach(t=>card({...t,mine:true},true));
  if(!parts.length)pbox.appendChild(el('p',{class:'hint',style:'margin:4px 0'},'まだありません。部品（またはフォルダ）を選んで、上の「選択中の部品を部品テンプレートに保存」を押すと、ここに並びます。'));
}
function addPartTpl(t){
  const items=makeNew({tpl:t.id});if(!items.length)return;
  snap();S.items.push(...items);afterInsert(items);
  toast('部品「'+t.name+'」を追加しました');
}
function mergeFonts(base,extra){
  (extra||[]).forEach(f=>{if(!base.some(b=>b.id===f.id))base.push(clone(f));});
  return base;
}
function saveTpl(onlySel){
  const name=$('#utName').value.trim();
  if(!name){toast('テンプレートの名前を入れてください');$('#utName').focus();return;}
  let items;
  if(onlySel){
    const ids=expandSel(sel);
    items=S.items.filter(i=>ids.has(i.id));
    if(!items.length){toast('保存する部品を、先に選んでください');return;}
  }else items=S.items.slice();
  if(!items.length){toast('保存する部品がありません');return;}
  snap();
  const used=new Set(items.map(i=>i.font).filter(Boolean));
  const t={id:'u_'+DTS.uid(),name,canvas:{...S.canvas},items:clone(items),fonts:clone(S.fonts.filter(f=>used.has(f.id)))};
  if(onlySel)t.part=true; // 選んだ部品だけ＝部品テンプレート。全部＝ウィンドウ全体のテンプレート
  // 選択だけ保存のときは、全体の大きさではなく部品を囲む範囲に合わせて中央へ寄せる
  if(onlySel){
    const bs=items.filter(i=>i.type!=='group').map(i=>({i,b:preview.getBox(i.id)})).filter(x=>x.b&&x.b.w>0);
    if(bs.length){
      const U=unionOf(bs.map(x=>({b:x.b}))),dx=Math.round(S.canvas.w/2-(U.l+U.w/2)),dy=Math.round(S.canvas.h/2-(U.t+U.h/2));
      t.items.forEach(i=>{if(i.type!=='group'){i.x+=dx;i.y+=dy;}});
    }
  }
  S.userTpls=[t,...(S.userTpls||[])];
  $('#utName').value='';
  renderTpls();commit();toast((onlySel?'部品テンプレート「':'テンプレート「')+name+'」を保存しました');
}
function delTpl(id){
  const t=(S.userTpls||[]).find(x=>x.id===id);if(!t)return;
  if(!confirm('テンプレート「'+t.name+'」を削除します。よろしいですか？'))return;
  snap();
  S.userTpls=S.userTpls.filter(x=>x.id!==id);
  t.items.forEach(i=>releaseAsset(i.assetId));
  renderTpls();commit();
}
$('#utAll').onclick=()=>saveTpl(false);
$('#utSel').onclick=()=>saveTpl(true);
function buildFromTpl(t){ // 自分のテンプレートから新しい部品を作る（id・フォルダの対応を振り直す）
  const items=clone(t.items),map=new Map();
  items.forEach(i=>{const n=DTS.uid();map.set(i.id,n);i.id=n;});
  items.forEach(i=>{if(i.gid)i.gid=map.get(i.gid)||'';});
  (t.fonts||[]).forEach(f=>{if(!S.fonts.some(x=>x.id===f.id))S.fonts.push(clone(f));});
  return items;
}
function applyTpl(t,mode){
  const make=()=>t.mine?buildFromTpl(t):TPL.build(t,S.fonts);
  if(mode==='replace'){
    if(S.items.length&&!confirm('今の部品をすべて、このテンプレートに置き換えます。よろしいですか？\n（元に戻す ↶ で戻せます）'))return;
    snap();
    const old=S.items;
    S.items=make();
    S.canvas={...t.canvas};
    old.forEach(i=>releaseAsset(i.assetId));
    setCanvasUi();
    setSel(S.items.length?[S.items[S.items.length-1].id]:[]);
  }else{
    snap();
    const items=make();
    const dx=Math.round((S.canvas.w-t.canvas.w)/2),dy=Math.round((S.canvas.h-t.canvas.h)/2);
    items.forEach(i=>{if(i.type!=='group'){i.x+=dx;i.y+=dy;}});
    S.items.push(...items);
    setSel([items[items.length-1].id]);
  }
  renderFonts();commit();
  toast(mode==='replace'?'テンプレートを適用しました':'テンプレートを追加しました');
}

/* ======================================================
   部品の設定（サブタブ＋横並びのグループ）
   ====================================================== */
const fr=(label,ctrl)=>el('div',{class:'f'},el('label',{},label),ctrl);
const F={
  text(it,k,label,after){const i=el('input',{type:'text',id:'f_'+k});i.value=it[k]??'';i.oninput=()=>{it[k]=i.value;commit();after&&after();};return fr(label,i);},
  area(it,k,label,rows=3){const t=el('textarea',{rows,id:'f_'+k});t.value=it[k]??'';t.oninput=()=>{it[k]=t.value;commit();};return fr(label,t);},
  num(it,k,label,min,max,step=1){const i=el('input',{type:'number',id:'f_'+k,min,max,step});i.value=it[k];i.oninput=()=>{const v=parseFloat(i.value);if(!isNaN(v)){it[k]=v;commit();}};return fr(label,i);},
  range(it,k,label,min,max,step){
    const i=el('input',{type:'range',id:'f_'+k,min,max,step}),o=el('span',{class:'hint',style:'margin:0;width:38px'},String(it[k]));
    i.value=it[k];i.oninput=()=>{it[k]=parseFloat(i.value);o.textContent=i.value;commit();};
    return fr(label,el('div',{class:'row'},i,o));
  },
  color(it,k,label){const i=el('input',{type:'color',id:'f_'+k});i.value=it[k];i.oninput=()=>{it[k]=i.value;commit();};return fr(label,i);},
  chk(it,k,label,hint,after){const i=el('input',{type:'checkbox',id:'f_'+k});i.checked=!!it[k];i.onchange=()=>{it[k]=i.checked;commit();after&&after();};return fr(label,el('div',{class:'row'},i,hint?el('span',{class:'hint',style:'margin:0'},hint):null));},
  sel(it,k,label,opts,after){
    const s=el('select',{id:'f_'+k});
    opts.forEach(([v,n])=>s.appendChild(el('option',{value:v},n)));
    s.value=it[k];s.onchange=()=>{it[k]=s.value;commit();after&&after();};
    return fr(label,s);
  },
  font(it,k,label){
    const s=el('select',{id:'f_'+k});
    S.fonts.forEach(f=>s.appendChild(el('option',{value:f.id},`${f.label}  [${KIND_LABEL[f.kind]||f.kind}]`)));
    s.value=(fontById(S,it[k])||{}).id||'';
    s.onchange=()=>{it[k]=s.value;commit();};
    return fr(label,s);
  }
};
const BORDER_OPTS=[['solid','実線'],['dashed','破線'],['dotted','点線'],['double','二重線']];

/* 画像・動画の大きさ（幅×高さ、縦横比ロック、元のサイズ、倍率） */
function mediaSizeUi(it,add,note){
  const nat=()=>preview.getNatural(it.id);
  const wI=el('input',{type:'number',id:'f_width',min:1,max:8000});
  const hI=el('input',{type:'number',id:'f_height',min:1,max:8000});
  const pI=el('input',{type:'number',min:1,max:2000,placeholder:'100',style:'width:80px'});
  const updH=()=>{
    if(it.lock){const n=nat();hI.value=n&&n.w?Math.round(it.width*n.h/n.w):'';}
    else hI.value=it.height||'';
  };
  wI.value=it.width;
  wI.oninput=()=>{const v=parseFloat(wI.value);if(!(v>0))return;it.width=v;commit();updH();};
  hI.oninput=()=>{
    const v=parseFloat(hI.value);if(!(v>0))return;
    if(it.lock){const n=nat();if(n&&n.w){it.width=Math.round(v*n.w/n.h);wI.value=it.width;}}
    else it.height=v;
    commit();
  };
  pI.onchange=()=>{
    const v=parseFloat(pI.value),n=nat();
    if(!(v>0))return;
    if(!n){toast('読み込み中です。少し待ってからもう一度お試しください');return;}
    it.width=Math.round(n.w*v/100);
    if(!it.lock)it.height=Math.round(n.h*v/100);
    pI.value='';commit();renderInspector();
  };
  add(fr('幅 (px)',wI));
  add(fr('高さ (px)',hI));
  add(F.chk(it,'lock','縦横比を固定','外すと幅・高さを別々に指定できます',()=>{
    if(!it.lock&&!(it.height>0)){const n=nat();it.height=n&&n.w?Math.round(it.width*n.h/n.w):Math.round(it.width*0.6);commit();}
    renderInspector();
  }));
  if(!it.lock)add(F.sel(it,'fit','はめ方',[['fill','引き伸ばす'],['contain','全体を収める'],['cover','枠を埋める（はみ出しは切る）']]));
  add(fr('倍率で指定(%)',el('div',{class:'row'},pI,el('button',{onclick:()=>{
    const n=nat();
    if(!n){toast('読み込み中です。少し待ってからもう一度お試しください');return;}
    it.width=n.w;if(!it.lock)it.height=n.h;commit();renderInspector();
  }},'元のサイズ'))));
  note('倍率の欄に数字を入れて Enter：元の大きさのその%にします（100で等倍）。');
  setTimeout(updH,300);updH();
}

/* ----- 各グループの中身 ----- */
function gContent(it,add,note){
  if(it.type==='text')add(F.area(it,'text','表示する文字',3));
  if(it.type==='clock'){
    const ps=el('select',{},el('option',{value:''},'プリセットを選択…'),PRESETS.map((p,i)=>el('option',{value:i},p.n)));
    ps.onchange=()=>{
      if(ps.value==='')return;
      const p=PRESETS[+ps.value];it.format=p.f;it.lineScales=p.s;
      $('#f_format').value=it.format;$('#f_lineScales').value=it.lineScales;ps.value='';commit();
    };
    add(fr('表示形式',ps));
    add(F.area(it,'format','書式',3));
    note('YYYY年 MM月 DD日 / M D / ddd=曜日 dddd=Mon MMM=Jan / HH:mm:ss(24時間) hh h A(12時間)。[ ]で囲むと文字そのまま。改行で複数行。');
    const tz=el('select',{id:'f_tz'});
    const list=TZ_LIST.slice();
    if(!list.some(x=>x[0]===it.tz))list.push([it.tz,it.tz]);
    list.forEach(([v,n])=>tz.appendChild(el('option',{value:v},v==='local'?n:`${n}  (${v})`)));
    tz.value=it.tz;tz.onchange=()=>{it.tz=tz.value;commit();};
    add(fr('タイムゾーン',tz));
    const tzc=el('input',{type:'text',placeholder:'その他 例: Asia/Kolkata'});
    tzc.onchange=()=>{
      const v=tzc.value.trim();if(!v)return;
      if(!DTS.validTz(v)){toast('そのタイムゾーン名は使えません: '+v);return;}
      it.tz=v;tzc.value='';commit();renderInspector();
    };
    add(fr('',tzc));
  }
  add(F.text(it,'lineScales','行ごとの倍率'));
  note('例: 0.45,1 → 1行目を45%、2行目を等倍（空欄なら全て等倍）');
}
function gPos(it,add,note){
  add(F.num(it,'x','X位置(px)',-5000,9000));
  add(F.num(it,'y','Y位置(px)',-5000,9000));
  add(fr('画面に揃える',alignRow(alignCanvas)));
  add(F.range(it,'rotate','回転(度)',-180,180,1));
  add(F.range(it,'opacity','不透明度',0,1,0.05));
  const folders=S.items.filter(g=>g.type==='group');
  if(folders.length){
    const s=el('select',{});
    s.appendChild(el('option',{value:''},'（フォルダに入れない）'));
    folders.forEach(g=>s.appendChild(el('option',{value:g.id},'📁 '+g.name)));
    s.value=it.gid||'';
    s.onchange=()=>{snap();it.gid=s.value;S.items=DTS.normalizeGroups(S.items);renderLayers();commit();};
    add(fr('入れるフォルダ',s));
  }
}
function gFont(it,add){
  add(F.font(it,'font','フォント'));
  add(F.num(it,'size','大きさ(px)',4,2000));
  add(F.color(it,'color','色'));
  add(F.chk(it,'bold','太字'));
  add(F.chk(it,'italic','斜体'));
  add(F.num(it,'spacing','字間(px)',-20,200));
  add(F.num(it,'lineH','行の間隔(倍)',0.6,3,0.05));
}
function gSeconds(it,add,note){
  add(F.chk(it,'fixed','数字の幅をそろえる','時刻がブレない'));
  add(F.range(it,'secScale','秒の大きさ(%)',40,120,5));
  add(F.range(it,'secOpacity','秒の濃さ',0.2,1,0.05));
  add(F.chk(it,'secColorOn','秒だけ色を変える'));
  add(F.color(it,'secColor','秒の色'));
  add(F.chk(it,'blink','コロンを点滅'));
  note('秒を目立たせたくないときは「秒の大きさ」を小さく、「秒の濃さ」を下げると、時と分が読みやすくなります。');
}
function gStroke(it,add){add(F.range(it,'strokeW','太さ(px)',0,30,1));add(F.color(it,'strokeC','色'));}
function gShadow(it,add){
  add(F.range(it,'shadowA','濃さ',0,1,0.05));
  add(F.range(it,'shadowB','ぼかし(px)',0,60,1));
  add(F.range(it,'shadowX','横のずれ',-40,40,1));
  add(F.range(it,'shadowY','縦のずれ',-40,40,1));
  add(F.color(it,'shadowC','色'));
}
function gGlow(it,add){add(F.range(it,'glowB','強さ(px)',0,60,1));add(F.color(it,'glowC','光の色'));}
function gBorder(it,add,note){
  add(F.range(it,'bdW','太さ(px)',0,30,1));
  add(F.color(it,'bdC','色'));
  add(F.sel(it,'bdStyle','種類',BORDER_OPTS));
  note('文字のまわりに額縁ができます。二重線は太さ3px以上で見えます。');
}
function gBox(it,add){
  add(F.color(it,'boxC','色'));
  add(F.range(it,'boxA','濃さ',0,1,0.05));
  add(F.chk(it,'boxGrad','グラデーション'));
  add(F.color(it,'boxC2','2色目'));
  add(F.range(it,'boxAngle','向き(度)',0,360,5));
  add(F.num(it,'pad','余白(px)',0,500));
  add(F.num(it,'radius','角の丸み(px)',0,500));
}
function gBoxGlow(it,add){add(F.range(it,'bxGlowB','強さ(px)',0,80,1));add(F.color(it,'bxGlowC','光の色'));}
function gBoxSize(it,add,note){
  add(F.num(it,'bw','幅(px) 0=自動',0,8000));
  add(F.num(it,'bh','高さ(px) 0=自動',0,8000));
  note('指定すると、文字の量に関わらず枠の大きさが固定され、文字は中央に置かれます。');
}
function gShape(it,add){
  add(F.sel(it,'shape','種類',SHAPES,renderInspector));
  add(F.num(it,'width','幅(px)',1,8000));
  add(F.num(it,'height','高さ(px)',1,8000));
  if(it.shape==='rect')add(F.num(it,'radius','角の丸み(px)',0,2000));
}
function gFill(it,add,note){
  if(it.shape==='line'){note('「線」は塗りがありません。「枠線」の太さと色で線を描きます。');return;}
  add(F.chk(it,'fillOn','塗りつぶす','オフで枠線だけ（額縁）'));
  add(F.color(it,'fill','色'));
  add(F.range(it,'fillA','濃さ',0,1,0.05));
  add(F.chk(it,'grad','グラデーション'));
  add(F.color(it,'fill2','2色目'));
  add(F.range(it,'gradAngle','向き(度)',0,360,5));
}
function gShapeStroke(it,add){
  add(F.range(it,'strokeW','太さ(px)',0,40,1));
  add(F.color(it,'strokeC','色'));
  add(F.range(it,'strokeA','濃さ',0,1,0.05));
  add(F.sel(it,'dash','種類',[['solid','実線'],['dashed','破線'],['dotted','点線']]));
}
function gFile(it,add,note){
  const vid=it.type==='video';
  add(fr('ファイル',el('div',{class:'row'},
    el('button',{class:'pri',onclick:async()=>{
      const r=await api.pickAsset(vid?'video':'image');if(!r)return;
      snap();
      const old=it.assetId;
      it.kind='file';it.assetId=r.assetId;it.fileName=r.name;it.url='';
      if(old!==r.assetId)releaseAsset(old);
      commit();renderInspector();
    }},'ファイルを選ぶ'),
    el('span',{class:'hint',style:'margin:0'},it.kind==='file'&&it.assetId?(it.fileName||it.assetId):'未選択'))));
  const u=el('input',{type:'text',id:'f_url',placeholder:'https://…（URLで指定する場合）'});
  u.value=it.kind==='url'?it.url:'';
  u.oninput=()=>{
    const v=u.value.trim();
    if(v&&!/^https?:\/\//i.test(v)){u.style.borderColor='#ffcf6b';return;}
    u.style.borderColor='';
    const old=it.assetId;
    it.kind='url';it.url=v;it.assetId='';it.fileName='';
    releaseAsset(old);commit();
  };
  add(fr('またはURL',u));
  note(vid?'MP4 / WebM / MOV に対応。OBSで使うときはWebMが安定します。':'GIF・アニメーションWebP・APNG・透過PNGも使えます。飾り用の画像（枠・ロゴ・スタンプなど）もここから好きに追加できます。');
}
function gMediaFrame(it,add){
  add(F.num(it,'radius','角丸(px)',0,2000));
  add(F.range(it,'bdW','枠線の太さ',0,40,1));
  add(F.color(it,'bdC','枠線の色'));
  add(F.sel(it,'bdStyle','枠線の種類',BORDER_OPTS));
  add(F.range(it,'bxGlowB','枠の光(px)',0,80,1));
  add(F.color(it,'bxGlowC','光の色'));
}
function gPlay(it,add,note){
  add(F.chk(it,'loop','ループ再生'));
  add(F.chk(it,'muted','ミュート','音を出すなら外す'));
  add(F.range(it,'volume','音量',0,1,0.05));
  note('設定画面のプレビューでは音は出ません（ウィンドウとOBS側でだけ鳴ります）。');
}
function gDraw(it,add,note){
  note(`いま ${it.strokes.length} 本の線があります。`);
  add(el('div',{class:'row',style:'margin-top:6px'},
    el('button',{class:'pri',onclick:()=>setDraw(true)},'✏️ この部品に描き足す'),
    el('button',{onclick:()=>{if(!it.strokes.length)return;snap();it.strokes.pop();commit();renderInspector();}},'1本消す'),
    el('button',{onclick:()=>{if(!it.strokes.length||!confirm('この手描きの線を全部消します。よろしいですか？'))return;snap();it.strokes=[];commit();renderInspector();}},'全部消す')));
  note('色・太さ・濃さを変えながら、何本でも重ねて描けます。位置や回転、影・光は他のタブで変えられます。');
}
function gGroup(it,add,note){
  const mem=S.items.filter(m=>m.gid===it.id);
  note(`中の部品：${mem.length}個${mem.length?'（'+mem.map(m=>m.name).join('、')+'）':''}`);
  note('フォルダを選んでプレビューでドラッグ（または矢印キー）すると、中の部品が全部いっしょに動き、角の■をドラッグすると全部の大きさもまとめて変わります。鍵・👁もフォルダ単位でかけられます。部品を入れるには、左の一覧でフォルダの行へドラッグします。');
  add(el('div',{class:'row',style:'margin-top:6px'},el('button',{onclick:ungroupSel},'📂 フォルダを解除する')));
}
/* フォルダ専用のキャンバス（画面全体のキャンバスとは別に、この中だけの枠・背景・切り取りを持てる） */
function gFolderCv(it,add,note){
  const c=it.cv;
  const on=el('input',{type:'checkbox'});on.checked=!!c.on;
  on.onchange=()=>{
    snap();c.on=on.checked;
    if(c.on){ // 中身を囲む大きさと位置で、枠を初期設定する
      const bs=S.items.filter(m=>m.gid===it.id).map(m=>({b:preview.getBox(m.id)})).filter(x=>x.b&&x.b.w>0);
      if(bs.length){const U=unionOf(bs);c.w=Math.round(U.w+40);c.h=Math.round(U.h+40);it.x=Math.round(U.l+U.w/2);it.y=Math.round(U.t+U.h/2);}
    }
    commit();renderInspector();
  };
  add(fr('このフォルダ専用のキャンバスを使う',el('div',{class:'row'},on,el('span',{class:'hint',style:'margin:0'},'フォルダの中だけの枠・背景・切り取り'))));
  if(!c.on){note('オンにすると、フォルダの中身を囲む枠（キャンバス）ができます。枠は中身といっしょに動き、角をドラッグして大きさを変えられます。');return;}
  add(F.num(c,'w','幅(px)',20,8000));
  add(F.num(c,'h','高さ(px)',20,8000));
  add(F.num(it,'x','枠のX位置(px)',-5000,9000));
  add(F.num(it,'y','枠のY位置(px)',-5000,9000));
  add(fr('位置',el('div',{class:'row'},el('button',{onclick:()=>{snap();it.x=Math.round(S.canvas.w/2);it.y=Math.round(S.canvas.h/2);commit();renderInspector();}},'画面の中央へ（枠だけ）'))));
  add(F.chk(c,'clip','はみ出しを隠す','枠の外にはみ出した部分を切り取ります'));
  add(F.color(c,'bg','背景の色'));
  add(F.range(c,'bgA','背景の濃さ',0,1,0.05));
  add(F.num(c,'radius','角の丸み(px)',0,2000));
  add(F.range(c,'bdW','枠線の太さ',0,40,1));
  add(F.color(c,'bdC','枠線の色'));
  add(F.sel(c,'bdStyle','枠線の種類',BORDER_OPTS));
  note('「枠のX/Y位置」は枠だけを動かします。中身ごと動かすときは、プレビューでフォルダを選んでドラッグしてください。');
}

const G=(title,fn)=>({title,fn});
function specFor(it){
  const T=it.type;
  if(T==='clock'||T==='text')return[
    ['内容',[G('表示する内容',gContent)]],
    ['配置',[G('位置・向き',gPos)]],
    ['文字',[G('文字の見た目',gFont)].concat(T==='clock'?[G('秒・数字の見やすさ',gSeconds)]:[])],
    ['装飾',[G('縁取り',gStroke),G('影',gShadow),G('光（グロー）',gGlow)]],
    ['枠・背景',[G('枠線',gBorder),G('背景ボックス',gBox),G('ボックスの光',gBoxGlow),G('ボックスの大きさ',gBoxSize)]],
  ];
  if(T==='shape')return[
    ['図形',[G('図形',gShape)]],
    ['配置',[G('位置・向き',gPos)]],
    ['塗り・枠線',[G('塗り',gFill),G('枠線',gShapeStroke)]],
    ['影・光',[G('影',gShadow),G('光（グロー）',gGlow)]],
  ];
  if(T==='image'||T==='video')return[
    ['ファイル・大きさ',[G('ファイル',gFile),G('大きさ',mediaSizeUi)]],
    ['配置',[G('位置・向き',gPos)]],
    ['枠・角丸',[G('枠・角丸',gMediaFrame)]],
  ].concat(T==='video'?[['再生',[G('再生',gPlay)]]]:[]);
  if(T==='draw')return[
    ['手描き',[G('手描き',gDraw)]],
    ['配置',[G('位置・向き',gPos)]],
    ['影・光',[G('影',gShadow),G('光（グロー）',gGlow)]],
  ];
  return[['フォルダ',[G('フォルダ',gGroup)]],['キャンバス',[G('フォルダ専用キャンバス',gFolderCv)]]];
}
const subMemo={};

function renderInspector(){
  const bar=$('#partBar'),tabs=$('#subTabs'),box=$('#props');
  bar.textContent='';tabs.textContent='';box.textContent='';
  const ids=[...sel].filter(i=>byId(i));
  if(!ids.length){
    bar.appendChild(el('p',{class:'hint'},'プレビューか左の一覧で、直したい部品を選んでください（Ctrl+クリックで複数選択、空いたところをドラッグで囲んで選択）。'));
    return;
  }
  if(ids.length>1){renderMulti(ids);return;}
  const it=byId(ids[0]);
  const ni=el('input',{type:'text',style:'width:200px',title:'名前（左の一覧に表示されます。一覧でダブルクリック / F2 でも変えられます）',placeholder:'名前'});
  ni.value=it.name||'';
  ni.oninput=()=>{it.name=ni.value;renderLayers();commit();};
  bar.append(
    el('span',{class:'ttl'},ICON[it.type]+' '+TYPE_NAME[it.type]),ni,
    el('button',{title:'鍵をかける/外す（かけると、プレビューで動かせません）',class:it.locked?'on':'',onclick:()=>toggleSel('locked')},it.locked?'🔒 鍵あり':'🔓 鍵'),
    el('button',{title:'隠す/表示',class:it.hidden?'on':'',onclick:()=>toggleSel('hidden')},it.hidden?'🚫 隠している':'👁 表示中'),
    el('button',{onclick:dupSel},'⧉ 複製'),
    el('button',{onclick:deleteSel},'🗑 削除'));
  const spec=specFor(it);
  let idx=spec.findIndex(s=>s[0]===subMemo[it.type]);if(idx<0)idx=0;
  if(spec.length>1)spec.forEach(([name],i)=>tabs.appendChild(el('button',{class:i===idx?'on':'',onclick:()=>{subMemo[it.type]=name;renderInspector();}},name)));
  spec[idx][1].forEach(gr=>{
    const body=el('div',{});
    box.appendChild(el('div',{class:'grp'},el('h4',{},gr.title),body));
    gr.fn(it,n=>body.appendChild(n),t=>body.appendChild(el('p',{class:'hint'},t)));
  });
}
function renderMulti(ids){
  const bar=$('#partBar'),box=$('#props');
  const items=ids.map(byId);
  bar.append(el('span',{class:'ttl'},`${ids.length}個の部品を選択中`),
    el('span',{class:'hint',style:'margin:0'},'ドラッグ・矢印キーで全部いっしょに動き、プレビューの角の■で大きさもまとめて変えられます。鍵のかかった部品は動きません。'));
  const grp=(title,...kids)=>box.appendChild(el('div',{class:'grp'},el('h4',{},title),...kids));
  grp('画面に揃える（選んだもの全体）',alignRow(alignCanvas));
  grp('お互いにそろえる',alignRow(alignAmong));
  grp('まとめて操作',
    el('div',{class:'row'},
      el('button',{class:'pri',onclick:groupSel},'📁 フォルダにまとめる'),
      el('button',{onclick:()=>toggleSel('locked')},'🔒 鍵をかける/外す'),
      el('button',{onclick:()=>toggleSel('hidden')},'👁 隠す/表示'),
      el('button',{onclick:dupSel},'⧉ 複製'),
      el('button',{onclick:deleteSel},'🗑 削除')));
  const op=el('input',{type:'range',min:0,max:1,step:0.05});
  const first=items.find(i=>i.type!=='group');
  op.value=first?first.opacity:1;
  op.oninput=()=>{items.forEach(i=>{if(i.type!=='group')i.opacity=parseFloat(op.value);});commit();};
  grp('不透明度（まとめて）',fr('不透明度',op));
}


/* ======================================================
   表示モード・表示アニメーション（ウィンドウごと）
   ====================================================== */
const KF_SAMPLE='0%{opacity:0;transform:translateX(-60px) rotate(-8deg)}\n60%{opacity:1;transform:translateX(10px) rotate(2deg)}\n100%{opacity:1;transform:none}';
function renderAnim(){
  const box=$('#animBox');box.textContent='';
  const b=curBoard();if(!b)return;
  if(!b.reveal)b.reveal={mode:'always',anim:'fade',dur:0.4,hold:0.8,animOut:'same',durOut:0.4,autoHide:0};
  if(!b.reveal.animOut)Object.assign(b.reveal,{animOut:'same',durOut:b.reveal.dur||0.4,autoHide:0});
  const rv=b.reveal;
  const g=(title,...kids)=>{const body=el('div',{});kids.forEach(k=>k&&body.appendChild(k));box.appendChild(el('div',{class:'grp'},el('h4',{},title),body));return body;};
  // 1) 表示モード
  const mode=el('select',{},el('option',{value:'always'},'いつも表示する'),el('option',{value:'hover'},'マウスが乗ったときだけ表示する'));
  mode.value=rv.mode;mode.onchange=()=>{rv.mode=mode.value;renderAnim();commit();};
  const bodyM=g('表示のしかた（このウィンドウ）',fr('モード',mode));
  bodyM.appendChild(el('p',{class:'hint'},'「マウスが乗ったときだけ」にすると、普段は見えず、ウィンドウの上にマウスを持っていったときだけ現れます（マウス操作は後ろのアプリに通り抜けたままです）。時計や飾りが作業の邪魔なときに便利です。OBSの配信画面にはマウスがないので、OBSでは常に表示されます。移動モード中は、動かせるよう常に表示されます。'));
  if(rv.mode==='hover'){
    const hold=el('input',{type:'range',min:0,max:5,step:0.1});hold.value=rv.hold;
    const hv=el('span',{class:'hint',style:'margin:0;width:44px'},rv.hold+'秒');
    hold.oninput=()=>{rv.hold=+hold.value;hv.textContent=rv.hold+'秒';commit();};
    bodyM.appendChild(fr('マウスが離れてから消えるまで',el('div',{class:'row'},hold,hv)));
  }
  // 2) アニメーション
  const as=el('select',{});
  DTS.allAnims(S).forEach(a=>as.appendChild(el('option',{value:a.id},(DTS.ANIMS.some(d=>d.id===a.id)?'':'★ ')+a.name)));
  as.value=DTS.allAnims(S).some(a=>a.id===rv.anim)?rv.anim:'fade';
  as.onchange=()=>{rv.anim=as.value;commit();};
  const dur=el('input',{type:'range',min:0.1,max:3,step:0.05});dur.value=rv.dur;
  const dv=el('span',{class:'hint',style:'margin:0;width:44px'},rv.dur+'秒');
  dur.oninput=()=>{rv.dur=+dur.value;dv.textContent=rv.dur+'秒';commit();};
  const outS=el('select',{},el('option',{value:'same'},'出るときの逆再生（同じ動き）'),el('option',{value:'none'},'なし（すぐ消える）'),
    DTS.allAnims(S).filter(a=>a.css).map(a=>el('option',{value:a.id},(DTS.ANIMS.some(d=>d.id===a.id)?'':'★ ')+a.name+'（の逆再生）')));
  outS.value=(rv.animOut==='same'||rv.animOut==='none'||DTS.allAnims(S).some(a=>a.id===rv.animOut))?rv.animOut:'same';
  outS.onchange=()=>{rv.animOut=outS.value;commit();};
  const durO=el('input',{type:'range',min:0.1,max:3,step:0.05});durO.value=rv.durOut;
  const dvo=el('span',{class:'hint',style:'margin:0;width:44px'},rv.durOut+'秒');
  durO.oninput=()=>{rv.durOut=+durO.value;dvo.textContent=rv.durOut+'秒';commit();};
  const bodyA=g('出るときの動き（フェードインなど）',fr('動き',as),fr('かかる時間',el('div',{class:'row'},dur,dv)));
  const bodyO=g('消えるときの動き（フェードアウトなど）',fr('動き',outS),fr('かかる時間',el('div',{class:'row'},durO,dvo)));
  if(rv.mode==='always'){
    const ah=el('input',{type:'number',min:0,max:3600,step:1,style:'width:90px'});ah.value=rv.autoHide;
    ah.oninput=()=>{rv.autoHide=Math.max(0,Math.min(3600,parseFloat(ah.value)||0));commit();};
    bodyO.appendChild(fr('自動で消すまで',el('div',{class:'row'},ah,'秒（0＝自動では消さない）')));
    bodyO.appendChild(el('p',{class:'hint'},'時間を入れると、出てからその秒数で自動的に消えます（フェードアウトなど）。マウスを乗せると、また出ます。'));
  }else bodyO.appendChild(el('p',{class:'hint'},'マウスが離れて、待ち時間がたつと、この動きで消えます。'));
  bodyA.appendChild(el('div',{class:'row',style:'margin-top:6px'},
    el('button',{class:'pri',title:'実際の画面のウィンドウで、消える動き→出る動きを再生します',onclick:async()=>{clearTimeout(sendT);await api.setDoc(DTS.pack(S));api.replayAnim(S.cur);}},'▶ 試す（画面で再生）')));
  bodyA.appendChild(el('p',{class:'hint'},'「いつも表示」のときは、起動したときやOBSを開いたときに、出る動きが1回だけ再生されます。'));
  // 3) 自作アニメーション
  const list=el('div',{});
  (S.anims||[]).forEach(a=>list.appendChild(el('div',{class:'fnt'},el('span',{},'★ '+a.name),
    el('button',{title:'この動きを編集（下の欄に読み込む）',onclick:()=>{nameI.value=a.name;ta.value=a.css.replace(/\}/g,'}\n').trim();editId=a.id;msg.textContent='「'+a.name+'」を編集中。直したら「保存」を押してください。';}},'✎'),
    el('button',{title:'削除',onclick:()=>{
      snap();S.anims=S.anims.filter(x=>x.id!==a.id);
      S.boards.forEach(bb=>{if(bb.reveal&&bb.reveal.anim===a.id)bb.reveal.anim='fade';});
      if(rv.anim===a.id)rv.anim='fade';
      renderAnim();commit();
    }},'✕'))));
  const nameI=el('input',{type:'text',placeholder:'アニメの名前（例：ビヨーン）'});
  const ta=el('textarea',{rows:6,spellcheck:'false',style:'font-family:Consolas,monospace;font-size:12px'});
  ta.value=KF_SAMPLE;
  let editId=null;
  const base=el('select',{},el('option',{value:''},'既存の動きをコピーして作る…'),DTS.allAnims(S).filter(a=>a.css).map(a=>el('option',{value:a.id},a.name)));
  base.onchange=()=>{const a=DTS.allAnims(S).find(x=>x.id===base.value);if(a){ta.value=a.css.replace(/\}/g,'}\n').trim();if(!nameI.value)nameI.value=a.name+' 改';}base.value='';};
  const msg=el('p',{class:'hint'},'');
  const bodyC=g('自作アニメーション',list,
    el('p',{class:'hint'},'動きを「キーフレーム」で書いて追加できます。0%（はじめ）から100%（おわり）の間に、opacity（透明度）・transform（移動・拡大・回転）・filter（ぼかし等）を指定します。'),
    fr('名前',nameI),base,fr('キーフレーム',ta));
  bodyC.appendChild(el('div',{class:'row',style:'margin-top:6px'},
    el('button',{class:'pri',onclick:()=>{
      const name=nameI.value.trim();
      if(!name){msg.textContent='名前を入れてください。';return;}
      const css=DTS.cleanKeyframes(ta.value);
      if(!css){msg.textContent='書き方を確認してください。例： 0%{opacity:0;transform:scale(0.5)} 100%{opacity:1;transform:none} （使えるのは opacity / transform / filter / clip-path / letter-spacing / transform-origin / translate / scale / rotate だけです）';return;}
      snap();
      if(!S.anims)S.anims=[];
      if(editId&&S.anims.some(x=>x.id===editId)){const a=S.anims.find(x=>x.id===editId);a.name=name;a.css=css;}
      else{if(S.anims.length>=40){msg.textContent='自作は40個までです。';return;}const id='a'+DTS.uid();S.anims.push({id,name,css});rv.anim=id;}
      editId=null;nameI.value='';ta.value=KF_SAMPLE;renderAnim();commit();toast('アニメーション「'+name+'」を保存しました');
    }},'保存'),
    el('button',{onclick:()=>{editId=null;nameI.value='';ta.value=KF_SAMPLE;msg.textContent='';}},'クリア')));
  bodyC.appendChild(msg);
  bodyC.appendChild(el('p',{class:'hint'},'ヒント：途中に 50%{…} を足すと、行き過ぎて戻るような動きも作れます。'));
}
/* ======================================================
   フォント管理
   ====================================================== */
function renderFonts(){
  const box=$('#fonts');box.textContent='';
  S.fonts.forEach(f=>box.appendChild(el('div',{class:'fnt'},
    el('span',{style:`font-family:"${String(f.family).replace(/"/g,'')}",sans-serif`},f.label),
    el('small',{},KIND_LABEL[f.kind]||f.kind),
    el('button',{title:'削除',onclick:()=>{
      snap();
      S.fonts=S.fonts.filter(x=>x!==f);
      releaseAsset(f.assetId);
      if(!S.fonts.length)S.fonts=DTS.defFonts();
      renderFonts();renderInspector();commit();
    }},'✕'))));
}
$('#gfAdd').onclick=()=>{
  const n=$('#gfName').value.trim();if(!n)return;
  snap();S.fonts.push({id:'g_'+DTS.uid(),label:n,kind:'google',family:n});
  $('#gfName').value='';renderFonts();renderInspector();commit();
  toast('追加しました（Google Fontsにある名前で、ネット接続が必要です）');
};
$('#sfAdd').onclick=()=>{
  const n=$('#sfName').value.trim();if(!n)return;
  snap();S.fonts.push({id:'s_'+DTS.uid(),label:n,kind:'system',family:n});
  $('#sfName').value='';renderFonts();renderInspector();commit();
};
$('#ffPick').onclick=async()=>{
  const r=await api.pickAsset('font');if(!r)return;
  snap();
  S.fonts.push({id:'f_'+DTS.uid(),label:r.name.replace(/\.[^.]+$/,''),kind:'file',family:'UF_'+r.assetId.replace(/\W/g,''),assetId:r.assetId});
  renderFonts();renderInspector();commit();toast('フォントを追加しました');
};
$('#fontReset').onclick=()=>{
  snap();
  const have=new Set(S.fonts.map(f=>f.id));
  DTS.defFonts().forEach(f=>{if(!have.has(f.id))S.fonts.push(f);});
  renderFonts();renderInspector();commit();
};

/* ======================================================
   ウィンドウ・OBS・バックアップ
   ====================================================== */
function renderPrefs(){
  const box=$('#prefs');box.textContent='';
  const tog=(label,sub,key,map)=>{
    const c=el('input',{type:'checkbox'});
    c.checked=map?map.get(prefs[key]):!!prefs[key];
    c.onchange=async()=>{prefs=await api.setPrefs({[key]:map?map.set(c.checked):c.checked});renderPrefs();};
    box.appendChild(el('label',{class:'tog'},c,el('span',{},label,sub?el('small',{},sub):null)));
  };
  tog('設定画面を配信・画面共有に映さない','OBSの画面キャプチャ等でこの設定画面が映らなくなります（ウィンドウは映ります）','contentProtection');
  tog('ウィンドウを常に最前面に表示','他のアプリやゲーム（ウィンドウ表示/フルスクリーンウィンドウ）の上に表示します','alwaysOnTop');
  tog('ウィンドウを動かせるようにする（移動モード）','オフのときはマウス操作が時計の裏のアプリに通り抜けます。動かすときだけオンにしてドラッグ','clockMode',{get:v=>v==='move',set:c=>c?'move':'through'});
  tog('PC起動時に自動で起動する','','autoStart');
  const sc=el('input',{type:'number',min:20,max:400,step:5,style:'width:80px'});
  sc.value=prefs.clockScale;
  sc.onchange=async()=>{prefs=await api.setPrefs({clockScale:parseInt(sc.value)||100});renderPrefs();};
  box.appendChild(el('div',{class:'f'},el('label',{},'ウィンドウの大きさ'),el('div',{class:'row'},sc,'%')));
  $('#btnVis').textContent=prefs.clockVisible?'ウィンドウを隠す':'ウィンドウを表示';
  $('#btnMove').textContent=prefs.clockMode==='move'?'移動モードを終了':'ウィンドウを動かす';
}
$('#btnVis').onclick=async()=>{prefs=await api.setPrefs({clockVisible:!prefs.clockVisible});renderPrefs();};
$('#btnMove').onclick=async()=>{prefs=await api.setPrefs({clockMode:prefs.clockMode==='move'?'through':'move'});renderPrefs();};
$('#btnQuit').onclick=()=>{if(confirm('日付時計を終了します。画面のウィンドウもすべて消えます。よろしいですか？'))api.quitApp();};
$('#btnFit').onclick=()=>api.fitClock(S.cur);
$('#btnCenter').onclick=()=>api.centerClock(S.cur);
api.onPrefs(p=>{prefs=p;renderPrefs();});
$('#obsCopy').onclick=async()=>{await api.copy($('#obsUrl').value);toast('URLをコピーしました');};
$('#btnExport').onclick=async()=>{
  const r=await api.exportAll();if(!r)return;
  toast('書き出しました: '+r.path+(r.skipped&&r.skipped.length?`（容量が大きいため${r.skipped.length}個のファイルは含まれていません）`:''));
};
$('#btnImport').onclick=async()=>{
  if(!confirm('現在の設定を、読み込む設定に置き換えます。よろしいですか？'))return;
  const r=await api.importAll();if(!r)return;
  if(!r.ok){toast(r.error||'読み込めませんでした');return;}
  snap();S=DTS.flatten(r.doc);undoS.length=0;redoS.length=0;lastSnap='';sel=new Set(S.sel?[S.sel]:[]);rebuildAll();toast('設定を読み込みました');
};

/* ======================================================
   キーボード
   ====================================================== */
let arrowT=null;
document.addEventListener('keydown',e=>{
  const t=e.target;
  if(t&&(t.tagName==='TEXTAREA'||t.tagName==='SELECT'||(t.tagName==='INPUT'&&/^(text|number)$/.test(t.type))))return;
  const mod=e.ctrlKey||e.metaKey,k=e.key;
  if(mod&&k.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();return;}
  if(mod&&k.toLowerCase()==='y'){e.preventDefault();redo();return;}
  if(mod&&k.toLowerCase()==='d'){e.preventDefault();dupSel();return;}
  if(mod&&k.toLowerCase()==='g'){e.preventDefault();e.shiftKey?ungroupSel():groupSel();return;}
  if(mod&&k.toLowerCase()==='a'){e.preventDefault();setSel(S.items.filter(i=>!i.gid).map(i=>i.id));return;}
  if(k==='F2'){if(S.sel&&sel.size===1){e.preventDefault();renameItem(S.sel);}return;}
  if(k==='Escape'){if(draw.on)setDraw(false);else setSel([]);return;}
  if(k==='Delete'||k==='Backspace'){if(sel.size){e.preventDefault();deleteSel();}return;}
  const d=e.shiftKey?10:1;
  const m={ArrowLeft:[-d,0],ArrowRight:[d,0],ArrowUp:[0,-d],ArrowDown:[0,d]}[k];
  if(!m)return;
  const ids=movable();if(!ids.length)return;
  e.preventDefault();
  if(!arrowT)snap();
  clearTimeout(arrowT);arrowT=setTimeout(()=>{arrowT=null;},700);
  ids.forEach(id=>{const it=byId(id);it.x+=m[0];it.y+=m[1];});
  shiftFrames(m[0],m[1]);
  syncXY();commit();
});
// 設定の入力欄をいじる直前に、元に戻せるよう状態を覚える
$('#dock').addEventListener('focusin',()=>snap());

/* ======================================================
   タブ・案内・起動
   ====================================================== */
const TABS=['tpl','part','canvas','anim','win','font'];
function showTab(n){TABS.forEach(t=>{$('#tab-'+t).hidden=t!==n;$('#tb-'+t).classList.toggle('on',t===n);});}
TABS.forEach(t=>{$('#tb-'+t).onclick=()=>showTab(t);});
try{if(localStorage.getItem('dtGuideClosed2'))$('#guide').hidden=true;}catch(e){}
$('#guideClose').onclick=()=>{$('#guide').hidden=true;try{localStorage.setItem('dtGuideClosed2','1');}catch(e){}fitPv();};

function rebuildAll(){
  renderAnim();renderBoards();renderTpls();setCanvasUi();renderLayers();renderInspector();renderFonts();renderPrefs();
  preview.setSettings(S);updBtns();updUndo();
}
rebuildAll();
showTab('tpl');
preview.start();
fitPv();
})();
