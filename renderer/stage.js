/* 描画エンジン：時計・文字・図形・画像・動画を表示する
   （設定画面のプレビュー / テンプレートの見本 / 時計ウィンドウ / OBS で共通） */
(function(){
'use strict';
const DT=window.DT={base:''};
DT.setBase=b=>{DT.base=b||'';};
const{getParts,fmtSegs,fontById}=DTS;

const num=(v,d=0)=>{v=+v;return isFinite(v)?v:d;};
const hex=c=>/^#[0-9a-fA-F]{6}$/.test(c)?c:'#000000';
const rgba=(c,a)=>{const n=parseInt(hex(c).slice(1),16);return `rgba(${(n>>16)&255},${(n>>8)&255},${n&255},${num(a,1)})`;};
const famCss=f=>f?'"'+String(f.family).replace(/["\\]/g,'')+'",sans-serif':'sans-serif';
const isTxt=i=>i.type==='clock'||i.type==='text';
const isMedia=i=>i.type==='image'||i.type==='video';

/* ---------- フォント読み込み（同じページ内の複数ステージで共有・追加のみ） ---------- */
function applyFonts(doc,S){
  const used=new Set(S.items.filter(isTxt).map(i=>i.font));
  if(S.items.some(i=>isTxt(i)&&!S.fonts.some(f=>f.id===i.font)&&S.fonts[0]))used.add(S.fonts[0].id);
  const loaded=doc.__fx||(doc.__fx=new Set());
  S.fonts.filter(f=>used.has(f.id)).forEach(f=>{
    const key=[DT.base,f.kind,f.family,f.pkg||'',f.assetId||''].join('|');
    if(loaded.has(key))return;
    loaded.add(key);
    const ready=doc.__fxP||(doc.__fxP=[]);
    if(f.kind==='bundled'||f.kind==='google'){
      const l=doc.createElement('link');
      // 読み込みの完了を待てるようにする（数字の幅を測る前にフォントが使える状態にするため）
      ready.push(new Promise(res=>{l.onload=res;l.onerror=res;setTimeout(res,8000);}));
      l.rel='stylesheet';
      l.href=f.kind==='bundled'
        ?DT.base+'/fonts/'+encodeURIComponent(f.pkg)+'/font.css'
        :'https://fonts.googleapis.com/css2?family='+encodeURIComponent(f.family).replace(/%20/g,'+')+'&display=swap';
      doc.head.appendChild(l);
    }else if(f.kind==='file'&&f.assetId){
      const st=doc.createElement('style');
      st.textContent=`@font-face{font-family:"${String(f.family).replace(/["\\]/g,'')}";src:url("${DT.base}/assets/${encodeURIComponent(f.assetId)}");font-display:swap}`;
      doc.head.appendChild(st);
    }
  });
}

/* ---------- 数字の幅（ガタつき防止用）を測る ---------- */
const dwCache=new Map(),dwLoading=new Map(),dwLoaded=new Set();
function digitW(doc,fam,bold,italic,cb){
  const font=`${italic?'italic ':''}${bold?700:400} 100px ${fam}`;
  const done=dwLoaded.has(font);
  if(!done){
    // 同じフォントを使うステージ全部に、読み込み完了を知らせる
    let cbs=dwLoading.get(font);
    if(!cbs){
      cbs=new Set();dwLoading.set(font,cbs);
      const fin=()=>{dwLoaded.add(font);dwCache.delete(font);dwLoading.delete(font);cbs.forEach(f=>{try{f();}catch(e){}});};
      try{Promise.all(doc.__fxP||[]).then(()=>doc.fonts.load(font,'0123456789')).then(fin,fin);}catch(e){fin();}
    }
    if(cb)cbs.add(cb);
  }
  if(done&&dwCache.has(font))return dwCache.get(font);
  const cv=doc.__dwc||(doc.__dwc=doc.createElement('canvas').getContext('2d'));
  cv.font=font;
  let w=0;
  for(let i=0;i<10;i++)w=Math.max(w,cv.measureText(String(i)).width);
  const em=Math.round(w)/100;
  if(done)dwCache.set(font,em);
  return em;
}

/* ---------- 表示内容を行ごとの断片にする ---------- */
function linesOf(it,now){
  const segs=it.type==='clock'?fmtSegs(getParts(now,it.tz),it.format||''):[{t:it.text||'',k:'x'}];
  const lines=[[]];
  for(const s of segs){
    s.t.split('\n').forEach((pt,i)=>{
      if(i>0)lines.push([]);
      if(pt!=='')lines[lines.length-1].push({t:pt,k:s.k,fx:s.fx});
    });
  }
  return lines;
}

/* ---------- 図形（SVG） ---------- */
function shapeSvg(it){
  const w=Math.max(1,num(it.width,100)),h=Math.max(it.shape==='line'?4:1,num(it.height,100));
  const sw=Math.max(0,num(it.strokeW)),fa=num(it.fillA,1);
  const gid='dg'+String(it.id).replace(/\W/g,'');
  // 枠線の太さの分だけ内側に収めて、指定した幅・高さちょうどに見えるようにする
  const x0=sw/2,y0=sw/2,iw=Math.max(0.5,w-sw),ih=Math.max(0.5,h-sw);
  let defs='',fill='none';
  if(it.fillOn!==false&&it.shape!=='line'){
    if(it.grad){
      defs=`<defs><linearGradient id="${gid}" gradientTransform="rotate(${num(it.gradAngle)} .5 .5)"><stop offset="0" stop-color="${hex(it.fill)}"/><stop offset="1" stop-color="${hex(it.fill2)}"/></linearGradient></defs>`;
      fill=`url(#${gid})`;
    }else fill=hex(it.fill);
  }
  const dash=it.dash==='dashed'?`stroke-dasharray="${sw*3} ${sw*2}"`:it.dash==='dotted'?`stroke-dasharray="0 ${sw*2}" stroke-linecap="round"`:'';
  const st=`fill="${fill}" fill-opacity="${fa}" stroke="${sw>0?hex(it.strokeC):'none'}" stroke-width="${sw}" stroke-opacity="${num(it.strokeA,1)}" stroke-linejoin="round" ${dash}`;
  const poly=pts=>`<polygon points="${pts.map(p=>p[0].toFixed(2)+','+p[1].toFixed(2)).join(' ')}" ${st}/>`;
  const cx=x0+iw/2,cy=y0+ih/2;
  let body='';
  switch(it.shape){
    case'ellipse':body=`<ellipse cx="${cx}" cy="${cy}" rx="${iw/2}" ry="${ih/2}" ${st}/>`;break;
    case'triangle':body=poly([[cx,y0],[x0+iw,y0+ih],[x0,y0+ih]]);break;
    case'diamond':body=poly([[cx,y0],[x0+iw,cy],[cx,y0+ih],[x0,cy]]);break;
    case'hexagon':body=poly([[x0+iw*.25,y0],[x0+iw*.75,y0],[x0+iw,cy],[x0+iw*.75,y0+ih],[x0+iw*.25,y0+ih],[x0,cy]]);break;
    case'star':{
      const pts=[];
      for(let i=0;i<10;i++){
        const a=-Math.PI/2+i*Math.PI/5,r=i%2?0.42:1;
        pts.push([cx+Math.cos(a)*iw/2*r,cy+Math.sin(a)*ih/2*r]);
      }
      // 星の外接の高さは円より小さいので、上下いっぱいに広げ直す
      const ys=pts.map(p=>p[1]),mn=Math.min(...ys),mx=Math.max(...ys);
      body=poly(pts.map(p=>[p[0],y0+(p[1]-mn)/(mx-mn)*ih]));
      break;
    }
    case'heart':{
      const pts=[];
      for(let i=0;i<72;i++){
        const t=i/72*Math.PI*2;
        pts.push([16*Math.pow(Math.sin(t),3),-(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))]);
      }
      const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
      const ax=Math.min(...xs),bx=Math.max(...xs),ay=Math.min(...ys),by=Math.max(...ys);
      body=poly(pts.map(p=>[x0+(p[0]-ax)/(bx-ax)*iw,y0+(p[1]-ay)/(by-ay)*ih]));
      break;
    }
    case'line':
      body=`<line x1="${x0}" y1="${h/2}" x2="${w-x0}" y2="${h/2}" stroke="${hex(it.strokeC)}" stroke-width="${Math.max(sw,1)}" stroke-opacity="${num(it.strokeA,1)}" stroke-linecap="round" ${dash.replace(/stroke-linecap="round"/,'')}/>`;
      break;
    default:{
      const r=Math.max(0,Math.min(num(it.radius),iw/2,ih/2));
      body=`<rect x="${x0}" y="${y0}" width="${iw}" height="${ih}" rx="${r}" ry="${r}" ${st}/>`;
    }
  }
  return`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block;overflow:visible">${defs}${body}</svg>`;
}

/* ---------- 手描き（SVGの線） ---------- */
function strokePath(pts){
  const P=(pts||[]).map(p=>[num(p[0]),num(p[1])]);
  if(!P.length)return'';
  const f=n=>Math.round(n*100)/100;
  if(P.length===1)return`M${f(P[0][0])} ${f(P[0][1])}L${f(P[0][0])} ${f(P[0][1])}`;
  if(P.length===2)return`M${f(P[0][0])} ${f(P[0][1])}L${f(P[1][0])} ${f(P[1][1])}`;
  let d=`M${f(P[0][0])} ${f(P[0][1])}`;
  for(let i=1;i<P.length-1;i++){
    const mx=(P[i][0]+P[i+1][0])/2,my=(P[i][1]+P[i+1][1])/2;
    d+=`Q${f(P[i][0])} ${f(P[i][1])} ${f(mx)} ${f(my)}`;
  }
  const L=P[P.length-1];
  return d+`L${f(L[0])} ${f(L[1])}`;
}
function drawSvg(it,cv){
  const paths=(it.strokes||[]).map(s=>
    `<path d="${strokePath(s.pts)}" fill="none" stroke="${hex(s.c)}" stroke-width="${Math.max(0.5,num(s.w,4))}" stroke-opacity="${num(s.a,1)}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  return`<svg xmlns="http://www.w3.org/2000/svg" width="${cv.w}" height="${cv.h}" viewBox="0 0 ${cv.w} ${cv.h}" style="display:block;overflow:visible">${paths}</svg>`;
}

const BASE=`
.dt-draw{pointer-events:none}
.dt-edit .dt-l.dt-draw{pointer-events:none}
.dt-edit .dt-l.dt-draw path{pointer-events:stroke;cursor:move}
.dt-edit .dt-l.dt-draw.lk path{pointer-events:none;cursor:default}
.dt-edit .dt-l.lk{pointer-events:none;cursor:default}
.dt-edit .dt-l.dt-draw.sel{outline:none}
.dt-canvas{position:absolute;left:0;top:0;transform-origin:0 0;overflow:hidden}
.dt-l{position:absolute;transform:translate(-50%,-50%);line-height:1.15;white-space:pre;text-align:center;font-variant-numeric:tabular-nums;user-select:none;-webkit-user-select:none;pointer-events:none}
img.dt-l,video.dt-l{max-width:none;display:block}
.dt-d{display:inline-block;text-align:center;letter-spacing:0}
.dt-fr{position:absolute;pointer-events:none;box-sizing:border-box}
.dt-edit .dt-fr{pointer-events:auto;cursor:move;touch-action:none}
.dt-edit .dt-fr.lk{pointer-events:none}
.dt-edit .dt-fr.sel{outline:2px dashed #46c2ff;outline-offset:2px}
.dt-edit .dt-l{pointer-events:auto;cursor:move;touch-action:none}
.dt-edit .dt-l.sel{outline:1px dashed #46c2ff;outline-offset:3px}
.chk{background:repeating-conic-gradient(#2a2f3a 0 25%,#1d212a 0 50%) 0 0/16px 16px}
`;
function injectBase(doc){
  if(doc.getElementById('dt-base'))return;
  const s=doc.createElement('style');s.id='dt-base';s.textContent=BASE;doc.head.appendChild(s);
}
const PLACEHOLDER='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect width="200" height="120" fill="#444" stroke="#999" stroke-dasharray="6"/><text x="100" y="66" fill="#ccc" font-size="16" text-anchor="middle">画像</text></svg>');
const BORDERS=['solid','dashed','dotted','double'];

class Stage{
  constructor(win,host,mode,cb){
    this.win=win;this.doc=win.document;this.host=host;this.mode=mode;this.cb=cb||{};
    injectBase(this.doc);
    this.canvas=this.doc.createElement('div');
    this.canvas.className='dt-canvas';
    host.appendChild(this.canvas);
    this.els=new Map();this.frames=new Map();this.k=1;this.fv=0;this.timer=null;this.S=null;
    this._fvCb=()=>{this.fv++;if(this.S)this.sync();};
    this.ro=new win.ResizeObserver(()=>this.fit());
    this.ro.observe(host);
  }
  setSettings(S){this.S=S;this.sync();}
  start(){this.tick();this.timer=this.win.setInterval(()=>this.tick(),200);}
  stop(){if(this.timer)this.win.clearInterval(this.timer);this.timer=null;try{this.ro.disconnect();}catch(e){}}
  fit(){
    if(!this.S)return;
    const w=this.host.clientWidth,h=this.host.clientHeight;
    if(!w||!h)return;
    const{w:W,h:H}=this.S.canvas;
    const k=Math.min(w/W,h/H);this.k=k;
    this.canvas.style.transform=`translate(${(w-W*k)/2}px,${(h-H*k)/2}px) scale(${k})`;
  }
  /* 設定画面から使う：画像・動画の元サイズ / 表示上の位置と大きさ（キャンバス座標） */
  getNatural(id){
    const o=this.els.get(id);if(!o)return null;
    const e=o.el;
    if(e.tagName==='IMG')return e.naturalWidth?{w:e.naturalWidth,h:e.naturalHeight}:null;
    if(e.tagName==='VIDEO')return e.videoWidth?{w:e.videoWidth,h:e.videoHeight}:null;
    return null;
  }
  getRect(id){const o=this.els.get(id)||this.frames.get(id);return o?o.el.getBoundingClientRect():null;}
  getBox(id){
    const o=this.els.get(id);if(!o)return null;
    const r=o.el.getBoundingClientRect(),c=this.canvas.getBoundingClientRect(),k=this.k||1;
    return{l:(r.left-c.left)/k,t:(r.top-c.top)/k,w:r.width/k,h:r.height/k};
  }
  mk(it){
    const e=this.doc.createElement(it.type==='image'?'img':it.type==='video'?'video':'div');
    e.className='dt-l';
    if(it.type==='draw')e.classList.add('dt-draw');
    if(e.tagName==='IMG')e.draggable=false;
    if(e.tagName==='VIDEO'){
      e.autoplay=true;e.playsInline=true;e.controls=false;e.disablePictureInPicture=true;e.preload='auto';
      e.setAttribute('disableRemotePlayback','');
    }
    e.addEventListener('pointerdown',ev=>this.bindDrag(ev,e,it.id));
    return e;
  }
  bindDrag(ev,e,pid){
      if(!this.cb.onPick||ev.button!==0)return;
      ev.preventDefault();ev.stopPropagation();
      // onPick は「このドラッグで一緒に動かす部品のid一覧」を返す（複数選択・フォルダ・鍵を考慮済み）
      const ids=this.cb.onPick(pid,ev)||[];
      if(!ids.length)return;
      const starts=ids.map(i=>{const c=this.S.items.find(x=>x.id===i);return c?{id:i,x:c.x,y:c.y}:null;}).filter(Boolean);
      const sx=ev.clientX,sy=ev.clientY;let moved=false;
      try{e.setPointerCapture(ev.pointerId);}catch(_){}
      const mv=m=>{
        const dx=Math.round((m.clientX-sx)/this.k),dy=Math.round((m.clientY-sy)/this.k);
        if(!moved&&(dx||dy)){moved=true;if(this.cb.onDragStart)this.cb.onDragStart();}
        if(moved)this.cb.onMove(starts.map(s=>({id:s.id,x:s.x+dx,y:s.y+dy})));
      };
      const up=()=>{e.removeEventListener('pointermove',mv);e.removeEventListener('pointerup',up);e.removeEventListener('pointercancel',up);};
      e.addEventListener('pointermove',mv);e.addEventListener('pointerup',up);e.addEventListener('pointercancel',up);
    
  }
  apply(o,it){
    const s=o.el.style,S=this.S,edit=!!this.cb.onPick;
    s.display='';
    const g=DTS.groupOf(S,it),fc=g&&g.cv&&g.cv.on&&g.cv.clip?g:null;
    const ox=fc?fc.x-fc.cv.w/2:0,oy=fc?fc.y-fc.cv.h/2:0;
    s.left=(it.x-ox)+'px';s.top=(it.y-oy)+'px';s.opacity=it.opacity;
    s.transform=`translate(-50%,-50%) rotate(${num(it.rotate)}deg)`;
    o.el.classList.toggle('sel',!!edit&&(this.cb.isSel?this.cb.isSel(it.id):it.id===S.sel));
    o.el.classList.toggle('lk',!!edit&&DTS.effLocked(S,it));
    if(isMedia(it))this.applyMedia(o,it,edit);
    else if(it.type==='shape')this.applyShape(o,it);
    else if(it.type==='draw')this.applyDraw(o,it);
    else this.applyText(o,it);
    if(DTS.effHidden(S,it))s.display='none';
  }
  applyFrame(f,g){
    const c=g.cv,s=f.el.style,edit=!!this.cb.onPick;
    s.display=DTS.effHidden(this.S,g)?'none':'';
    s.left=(g.x-c.w/2)+'px';s.top=(g.y-c.h/2)+'px';s.width=c.w+'px';s.height=c.h+'px';
    s.background=c.bgA>0?rgba(c.bg,c.bgA):'transparent';
    s.borderRadius=c.radius+'px';
    s.border=c.bdW>0?`${c.bdW}px ${BORDERS.includes(c.bdStyle)?c.bdStyle:'solid'} ${hex(c.bdC)}`:'none';
    s.overflow=c.clip?'hidden':'visible';
    s.opacity=g.opacity==null?1:g.opacity;
    f.el.classList.toggle('sel',!!edit&&(this.cb.isSel?this.cb.isSel(g.id):false));
    f.el.classList.toggle('lk',!!edit&&DTS.effLocked(this.S,g));
  }
  applyDraw(o,it){
    const s=o.el.style,cv=this.S.canvas;
    s.width=cv.w+'px';s.height=cv.h+'px';s.lineHeight='0';
    const f=[];
    if(it.shadowA>0&&(it.shadowB>0||it.shadowX||it.shadowY))f.push(`drop-shadow(${num(it.shadowX)}px ${num(it.shadowY)}px ${num(it.shadowB)}px ${rgba(it.shadowC,it.shadowA)})`);
    if(it.glowB>0)f.push(`drop-shadow(0 0 ${it.glowB/2}px ${hex(it.glowC)})`,`drop-shadow(0 0 ${it.glowB}px ${hex(it.glowC)})`);
    s.filter=f.length?f.join(' '):'none';
    const html=drawSvg(it,cv);
    if(o.shapeHtml!==html){o.shapeHtml=html;o.el.innerHTML=html;}
  }
  applyBorder(s,it){
    s.border=it.bdW>0?`${it.bdW}px ${BORDERS.includes(it.bdStyle)?it.bdStyle:'solid'} ${hex(it.bdC)}`:'none';
  }
  applyMedia(o,it,edit){
    const s=o.el.style,vid=it.type==='video';
    s.boxSizing='border-box';
    s.width=num(it.width,100)+'px';
    s.height=(!it.lock&&it.height>0)?it.height+'px':'auto';
    s.objectFit=it.lock?'fill':(it.fit||'fill');
    s.borderRadius=it.radius+'px';
    this.applyBorder(s,it);
    s.boxShadow=it.bxGlowB>0?`0 0 ${it.bxGlowB}px ${hex(it.bxGlowC)}`:'none';
    let src=it.kind==='file'?(it.assetId?DT.base+'/assets/'+encodeURIComponent(it.assetId):''):(it.url||'');
    if(vid){
      o.el.loop=it.loop!==false;
      // 設定画面のプレビューでは音を出さない（時計ウィンドウ/OBS側でだけ鳴らす）
      o.el.muted=this.mode==='preview'||it.muted!==false;
      o.el.volume=Math.min(1,Math.max(0,it.volume==null?1:it.volume));
      if(edit)o.el.poster=PLACEHOLDER;
      s.display=src||edit?'block':'none';
      if(o.src!==src){
        o.src=src;
        if(src){o.el.src=src;const p=o.el.play();if(p&&p.catch)p.catch(()=>{});}
        else{o.el.removeAttribute('src');o.el.load();}
      }
      return;
    }
    if(!src){src=edit?PLACEHOLDER:'';s.display=edit?'block':'none';}else s.display='block';
    if(o.src!==src){o.src=src;if(src)o.el.src=src;else o.el.removeAttribute('src');}
  }
  applyShape(o,it){
    const s=o.el.style;
    s.width=num(it.width,100)+'px';
    s.height=Math.max(it.shape==='line'?4:1,num(it.height,100))+'px';
    s.lineHeight='0';
    s.transform=`translate(-50%,-50%) rotate(${num(it.rotate)}deg)`;
    const f=[];
    if(it.shadowA>0&&(it.shadowB>0||it.shadowX||it.shadowY))f.push(`drop-shadow(${num(it.shadowX)}px ${num(it.shadowY)}px ${num(it.shadowB)}px ${rgba(it.shadowC,it.shadowA)})`);
    if(it.glowB>0)f.push(`drop-shadow(0 0 ${it.glowB/2}px ${hex(it.glowC)})`,`drop-shadow(0 0 ${it.glowB}px ${hex(it.glowC)})`);
    s.filter=f.length?f.join(' '):'none';
    const html=shapeSvg(it);
    if(o.shapeHtml!==html){o.shapeHtml=html;o.el.innerHTML=html;}
  }
  applyText(o,it){
    const s=o.el.style,S=this.S;
    const fam=famCss(fontById(S,it.font));
    s.fontFamily=fam;s.fontSize=it.size+'px';s.color=hex(it.color);
    s.lineHeight=String(num(it.lineH,1.15)||1.15);
    s.fontWeight=it.bold?'700':'400';s.fontStyle=it.italic?'italic':'normal';
    s.letterSpacing=it.spacing+'px';
    // 縁取り（文字の外側に太らせる）
    s.webkitTextStroke=it.strokeW>0?`${it.strokeW*2}px ${hex(it.strokeC)}`:'0';
    s.paintOrder='stroke fill';
    // 影 + グロー
    const sh=[];
    if(it.shadowA>0&&(it.shadowB>0||it.shadowX||it.shadowY))sh.push(`${it.shadowX}px ${it.shadowY}px ${it.shadowB}px ${rgba(it.shadowC,it.shadowA)}`);
    if(it.glowB>0){sh.push(`0 0 ${it.glowB}px ${hex(it.glowC)}`,`0 0 ${it.glowB*2}px ${hex(it.glowC)}`);}
    s.textShadow=sh.length?sh.join(','):'none';
    // 背景ボックス・枠
    if(it.boxA>0)s.background=it.boxGrad
      ?`linear-gradient(${num(it.boxAngle)}deg,${rgba(it.boxC,it.boxA)},${rgba(it.boxC2,it.boxA)})`
      :rgba(it.boxC,it.boxA);
    else s.background='transparent';
    this.applyBorder(s,it);
    s.boxShadow=it.bxGlowB>0?`0 0 ${it.bxGlowB}px ${hex(it.bxGlowC)}, inset 0 0 ${Math.round(it.bxGlowB/2)}px ${hex(it.bxGlowC)}`:'none';
    s.padding=it.pad+'px';s.borderRadius=it.radius+'px';
    const fixedBox=it.bw>0||it.bh>0;
    s.boxSizing=fixedBox?'border-box':'content-box';
    s.width=it.bw>0?it.bw+'px':'';s.height=it.bh>0?it.bh+'px':'';
    if(fixedBox){s.display='flex';s.flexDirection='column';s.justifyContent='center';s.alignItems='center';}
    o.dw=it.type==='clock'&&it.fixed?digitW(this.doc,fam,it.bold,it.italic,this._fvCb):0;
  }
  sync(){
    const S=this.S;if(!S)return;
    applyFonts(this.doc,S);
    const cv=this.canvas;
    cv.style.width=S.canvas.w+'px';cv.style.height=S.canvas.h+'px';
    cv.style.background=S.bgAlpha>0?rgba(S.bg,S.bgAlpha):'transparent';
    cv.style.borderRadius=(S.bgRadius||0)+'px';
    this.host.classList.toggle('dt-edit',!!this.cb.onPick);
    this.host.classList.toggle('chk',this.mode==='preview');
    const seen=new Set(),seenF=new Set(),want=[],inFrame=new Map();
    const frameEl=g=>{
      let f=this.frames.get(g.id);
      if(!f){
        const el=this.doc.createElement('div');el.className='dt-fr';
        el.addEventListener('pointerdown',ev=>this.bindDrag(ev,el,g.id));
        f={el};this.frames.set(g.id,f);
      }
      this.applyFrame(f,g);seenF.add(g.id);return f.el;
    };
    S.items.forEach(it=>{
      if(it.type==='group'){
        if(it.cv&&it.cv.on&&!seenF.has(it.id)){want.push(frameEl(it));} // 中身が空のフォルダでも枠は出す
        return;
      }
      seen.add(it.id);
      let o=this.els.get(it.id);
      if(!o||o.type!==it.type){
        if(o)o.el.remove();
        o={type:it.type,el:this.mk(it),txt:null,src:null,dw:0,shapeHtml:null};
        this.els.set(it.id,o);
      }
      this.apply(o,it);
      const g=DTS.groupOf(S,it);
      if(g&&g.cv&&g.cv.on){
        if(!seenF.has(g.id)){want.push(frameEl(g));}
        if(g.cv.clip){
          if(!inFrame.has(g.id))inFrame.set(g.id,[]);
          inFrame.get(g.id).push(o.el);return;
        }
      }
      want.push(o.el);
    });
    inFrame.forEach((els,gid)=>{
      const f=this.frames.get(gid).el;
      els.forEach((el,i)=>{if(f.children[i]!==el)f.insertBefore(el,f.children[i]||null);});
      while(f.children.length>els.length)cv.appendChild(f.children[els.length]); // 外へ出たものは下の並べ替えで正しい位置に戻る
    });
    want.forEach((el,i)=>{const cur=cv.children[i];if(cur!==el)cv.insertBefore(el,cur||null);});
    for(const[id,o]of[...this.els])if(!seen.has(id)){o.el.remove();this.els.delete(id);}
    for(const[id,f]of[...this.frames])if(!seenF.has(id)){f.el.remove();this.frames.delete(id);}
    this.tick();this.fit();
  }
  tick(){
    if(!this.S)return;
    const now=new Date(),par=now.getSeconds()%2;
    for(const it of this.S.items){
      if(!isTxt(it))continue;
      const o=this.els.get(it.id);if(!o)continue;
      const lines=linesOf(it,now);
      const key=lines.map(l=>l.map(s=>s.k+s.t).join('\u0001')).join('\u0002')+'|'+
        [it.lineScales,it.fixed,it.secScale,it.secOpacity,it.secColorOn&&it.secColor,it.blink&&par,it.spacing,o.dw,this.fv].join(',');
      if(o.txt===key)continue;
      o.txt=key;
      this.build(o,it,lines,par);
    }
  }
  build(o,it,lines,par){
    const doc=this.doc,el=o.el;
    const sc=(it.lineScales||'').split(',').map(parseFloat);
    const fixed=it.type==='clock'&&it.fixed&&o.dw>0;
    el.textContent='';
    lines.forEach((ln,i)=>{
      const d=doc.createElement('div');
      if(sc[i]>0&&sc[i]!==1)d.style.fontSize=sc[i]+'em';
      if(!ln.length)d.textContent=' ';
      for(const s of ln){
        let host=d;
        if(s.k==='s'){
          host=doc.createElement('span');
          host.style.fontSize=(it.secScale/100)+'em';
          host.style.opacity=it.secOpacity;
          if(it.secColorOn)host.style.color=hex(it.secColor);
          d.appendChild(host);
        }
        let buf='';
        const flush=()=>{if(buf){host.appendChild(doc.createTextNode(buf));buf='';}};
        for(const ch of s.t){
          if(fixed&&s.fx&&ch>='0'&&ch<='9'){
            flush();
            const c=doc.createElement('span');c.className='dt-d';c.style.width=o.dw+'em';
            if(it.spacing)c.style.marginRight=it.spacing+'px';
            c.textContent=ch;host.appendChild(c);
          }else if(it.type==='clock'&&it.blink&&ch===':'){
            flush();
            const c=doc.createElement('span');c.textContent=':';
            if(par)c.style.opacity='0.2';
            host.appendChild(c);
          }else buf+=ch;
        }
        flush();
      }
      el.appendChild(d);
    });
  }
}
DT.Stage=Stage;
})();
