/* テンプレート集。font には 'pkg:フォントのパッケージ名' を書いておき、適用時にそのときのフォント一覧の id に置き換える */
(function(){
'use strict';
const CV={w:640,h:220};
const N=(type,o)=>Object.assign(DTS.newItem(type,CV),o);
const clock=o=>N('clock',Object.assign({shadowA:0.6},o));
const shape=o=>N('shape',o);
const text=o=>N('text',o);

const TEMPLATES=[
  {id:'simple',name:'シンプル',canvas:{w:640,h:220},build:()=>[
    clock({font:'pkg:noto-sans-jp'})
  ]},

  {id:'neon',name:'ネオン枠',canvas:{w:640,h:220},build:()=>[
    shape({name:'ネオン枠',shape:'rect',x:320,y:110,width:600,height:190,radius:30,fill:'#07101c',fillA:0.6,
      strokeW:4,strokeC:'#37d6ff',glowB:16,glowC:'#37d6ff',shadowA:0}),
    clock({font:'pkg:orbitron',x:320,y:110,size:70,color:'#d9f8ff',glowB:14,glowC:'#37d6ff',shadowA:0,
      format:'YYYY.MM.DD dddd\nHH:mm:ss',lineScales:'0.38,1'})
  ]},

  {id:'glass',name:'ガラス風カード',canvas:{w:640,h:220},build:()=>[
    shape({name:'カード',shape:'rect',x:320,y:110,width:580,height:170,radius:32,fill:'#ffffff',fillA:0.16,
      strokeW:2,strokeC:'#ffffff',strokeA:0.55,shadowB:26,shadowY:8,shadowA:0.35}),
    clock({font:'pkg:zen-maru-gothic',x:320,y:110,size:64})
  ]},

  {id:'live',name:'LIVEバッジ',canvas:{w:640,h:120},build:()=>[
    text({name:'LIVE',font:'pkg:m-plus-rounded-1c',text:'LIVE',x:100,y:60,size:34,color:'#ffffff',
      boxC:'#e11d48',boxA:1,pad:10,radius:10,shadowA:0}),
    clock({font:'pkg:m-plus-rounded-1c',x:395,y:60,size:44,format:'M/D(ddd) HH:mm',lineScales:'1',
      boxC:'#000000',boxA:0.55,pad:14,radius:12,bdW:2,bdC:'#ffffff',shadowA:0})
  ]},

  {id:'retro',name:'レトロ（緑の液晶）',canvas:{w:640,h:220},build:()=>[
    clock({font:'pkg:dotgothic16',x:320,y:110,size:62,bold:false,color:'#4dff88',glowB:8,glowC:'#1fdc5a',shadowA:0,
      format:'YYYY/MM/DD ddd\nHH:mm:ss',lineScales:'0.45,1',
      boxC:'#021a0b',boxA:1,pad:22,radius:8,bdW:5,bdC:'#4dff88',bdStyle:'double',bxGlowB:16,bxGlowC:'#1fdc5a'})
  ]},

  {id:'pop',name:'ポップ（星とハート）',canvas:{w:640,h:220},build:()=>[
    shape({name:'星',shape:'star',x:78,y:56,width:70,height:70,rotate:-15,fill:'#ffd23f',strokeW:4,strokeC:'#ff4f9a',shadowA:0}),
    shape({name:'小さな星',shape:'star',x:588,y:58,width:44,height:44,rotate:20,fill:'#6ee7ff',strokeW:4,strokeC:'#ff4f9a',shadowA:0}),
    shape({name:'ハート',shape:'heart',x:566,y:168,width:60,height:56,rotate:12,fill:'#ff4f9a',strokeW:4,strokeC:'#ffffff',shadowA:0}),
    shape({name:'まる',shape:'ellipse',x:84,y:170,width:34,height:34,fill:'#a78bfa',strokeW:4,strokeC:'#ffffff',shadowA:0}),
    clock({font:'pkg:rocknroll-one',x:325,y:112,size:74,color:'#ffffff',strokeW:6,strokeC:'#ff4f9a',lineH:1.4,
      shadowX:4,shadowY:5,shadowB:0,shadowC:'#8a1c52',shadowA:1,format:'M月D日(ddd)\nHH:mm',lineScales:'0.45,1'})
  ]},

  {id:'wa',name:'和風（明朝と金の線）',canvas:{w:640,h:220},build:()=>[
    shape({name:'下地',shape:'rect',x:320,y:110,width:590,height:170,radius:6,fill:'#1a1410',fillA:0.78,strokeW:2,strokeC:'#c9a24a',shadowA:0}),
    shape({name:'金の線（太）',shape:'rect',x:92,y:110,width:6,height:130,radius:2,fill:'#c9a24a',strokeW:0,shadowA:0}),
    shape({name:'金の線（細）',shape:'rect',x:110,y:110,width:2,height:130,radius:1,fill:'#c9a24a',strokeW:0,shadowA:0}),
    clock({font:'pkg:zen-antique',x:378,y:112,size:72,color:'#f5efe0',format:'YYYY年M月D日(ddd)\nHH:mm',lineScales:'0.36,1',bold:false})
  ]},

  {id:'datebar',name:'日付バー',canvas:{w:640,h:170},build:()=>[
    shape({name:'バー',shape:'rect',x:320,y:40,width:560,height:46,radius:23,grad:true,fill:'#37b6ff',fill2:'#7a5cff',gradAngle:0,strokeW:0,shadowB:10,shadowA:0.35}),
    clock({name:'日付',font:'pkg:noto-sans-jp',x:320,y:40,size:26,format:'YYYY/MM/DD (ddd)',lineScales:'1',shadowA:0}),
    clock({name:'時刻',font:'pkg:noto-sans-jp',x:320,y:112,size:76,format:'HH:mm:ss',lineScales:'1',strokeW:3,strokeC:'#2b3a67'})
  ]},

  {id:'underline',name:'ミニマル下線',canvas:{w:640,h:200},build:()=>[
    clock({name:'時刻',font:'pkg:bebas-neue',x:320,y:72,size:124,bold:false,format:'HH:mm:ss',lineScales:'1'}),
    shape({name:'下線',shape:'line',x:320,y:138,width:430,height:16,strokeW:4,strokeC:'#37d6ff',glowB:10,glowC:'#37d6ff',shadowA:0}),
    clock({name:'日付',font:'pkg:noto-sans-jp',x:320,y:170,size:26,bold:false,color:'#a9bdd0',format:'YYYY.MM.DD (ddd)',lineScales:'1',shadowA:0})
  ]},
];

/* フォント一覧に pkg が無ければ内蔵フォントとして足し、その id を返す */
function resolveFont(fonts,pkg){
  let f=fonts.find(x=>x.pkg===pkg);
  if(!f){
    const d=DTS.defFonts().find(x=>x.pkg===pkg);
    f=d?{...d}:null;
    if(f){
      if(fonts.some(x=>x.id===f.id))f.id='b_'+pkg;
      fonts.push(f);
    }
  }
  return f?f.id:(fonts[0]&&fonts[0].id);
}
/* テンプレートからレイヤーを作る（毎回新しい id） */
function build(tpl,fonts){
  const items=tpl.build();
  items.forEach(i=>{
    i.id=DTS.uid();
    if(typeof i.font==='string'&&i.font.startsWith('pkg:'))i.font=resolveFont(fonts,i.font.slice(4));
  });
  return items;
}
window.TPL={list:TEMPLATES,build};
})();
