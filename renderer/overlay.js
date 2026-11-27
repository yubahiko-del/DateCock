/* 表示専用ページ：アプリ本体からリアルタイムで設定を受け取って描画するだけ。
   ウィンドウとOBSのブラウザソースの両方がこのページを使う。設定画面の機能は一切含まない。 */
(function(){
'use strict';
const q=new URLSearchParams(location.search),isWin=q.has('win'),boardId=q.get('b')||'';
const host=document.getElementById('host');
const stage=new DT.Stage(window,host,'live');
let started=false,curId='',reveal={mode:'always',anim:'fade',dur:0.4,hold:0.8},kfKey='',shown=null,hideT=null,lastReplay=0,animName='',doc=null;
const kfStyle=document.createElement('style');document.head.appendChild(kfStyle);

function animFor(dir){
  const id=dir==='normal'?reveal.anim:(reveal.animOut==='same'?reveal.anim:reveal.animOut);
  return{a:id==='none'?null:DTS.allAnims(doc).find(x=>x.id===id),dur:dir==='normal'?reveal.dur:reveal.durOut};
}
function play(dir){ // dir: 'normal'（出る）/ 'reverse'（消える：その動きの逆再生）
  const{a,dur}=animFor(dir);
  host.style.animation='none';void host.offsetWidth;
  if(!a||!a.css){host.style.visibility=dir==='normal'?'visible':'hidden';return;}
  host.style.visibility='visible';
  host.style.animation=`dtk_${a.id} ${dur}s ease both ${dir}`;
  if(dir==='reverse'){clearTimeout(hideT);hideT=setTimeout(()=>{if(shown===false)host.style.visibility='hidden';},dur*1000+50);}
}
function setShown(v,force){
  if(shown===v&&!force)return;
  const first=shown===null;
  shown=v;clearTimeout(hideT);
  if(first&&!v){host.style.animation='none';host.style.visibility='hidden';return;}
  if(v)pinUntil=Date.now()+reveal.autoHide*1000;
  play(v?'normal':'reverse');
}
let leaveT=null,pinT=null,pinUntil=0,wasHover=false;
function decide(hovering,drag){
  // OBS（?win なし）にはマウスがないので、常に表示。ウィンドウでも移動モード中は出しておく
  let want;
  if(!isWin||drag)want=true;
  else if(reveal.mode==='hover')want=hovering;
  else if(reveal.autoHide>0)want=hovering||shown===null||Date.now()<pinUntil;
  else want=true;
  const leaving=wasHover&&!hovering;wasHover=hovering;
  clearTimeout(pinT);pinT=null;
  if(want){
    clearTimeout(leaveT);leaveT=null;
    if(shown!==true)setShown(true);
    else if(!hovering&&reveal.mode==='always'&&reveal.autoHide>0)pinT=setTimeout(()=>decide(false,false),Math.max(50,pinUntil-Date.now()+30));
    if(shown===true&&reveal.mode==='always'&&reveal.autoHide>0&&!hovering&&!pinT)pinT=setTimeout(()=>decide(false,false),Math.max(50,pinUntil-Date.now()+30));
  }
  else if(shown===null)setShown(false);
  else if(shown!==false&&!leaveT){
    const wait=(reveal.mode==='hover'||leaving)?Math.round(reveal.hold*1000):0; // 手を離したときだけ少し待つ。自動で消えるときは待たない
    leaveT=setTimeout(()=>{leaveT=null;setShown(false);},wait);
  }
}
const es=new EventSource('/events');
es.onmessage=ev=>{
  let p;try{p=JSON.parse(ev.data);}catch(e){return;}
  doc=DTS.normalizeDoc(p.doc);
  const id=boardId||doc.boards[0].id,b=doc.boards.find(x=>x.id===id)||doc.boards[0];
  curId=b.id;
  if(b.reveal.autoHide!==reveal.autoHide||b.reveal.mode!==reveal.mode)pinUntil=Date.now()+b.reveal.autoHide*1000; // 設定を変えたら数え直す
  reveal=b.reveal;
  const kf=DTS.keyframesCss(doc);if(kf!==kfKey){kfKey=kf;kfStyle.textContent=kf;}
  stage.setSettings(DTS.boardDoc(doc,id));
  if(!started){stage.start();started=true;}
  const ui=p.ui||{};
  if(isWin)document.body.classList.toggle('drag',!!ui.drag);
  decide(!!(ui.hover&&ui.hover.includes(curId)),!!ui.drag);
  // 設定画面の「▶ 試す」：いちど消してから、もう一度出す
  if(ui.replay&&ui.replay.n!==lastReplay){
    const first=lastReplay===0;lastReplay=ui.replay.n;
    if(!first&&(!ui.replay.id||ui.replay.id===curId)){
      clearTimeout(leaveT);leaveT=null;
      setShown(false,true);
      setTimeout(()=>{setShown(true,true);if(reveal.mode==='hover'&&!ui.drag)setTimeout(()=>decide(false,false),1500);else decide(false,!!ui.drag);},reveal.durOut*1000+250);
    }
  }
};
})();
