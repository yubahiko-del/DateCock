'use strict';
const{app,BrowserWindow,ipcMain,dialog,Tray,Menu,nativeImage,screen,clipboard}=require('electron');
const path=require('path'),fs=require('fs'),http=require('http');
const DTS=require('./renderer/shared.js');

const ROOT=__dirname;
const REND=path.join(ROOT,'renderer');
const FONTS=path.join(ROOT,'fonts');
const PREFERRED_PORT=8123;

let SETTINGS_FILE='',ASSET_DIR='';
const store={doc:null,prefs:null,wins:{}};
const DEF_PREFS={contentProtection:true,alwaysOnTop:true,clockMode:'through',clockVisible:true,autoStart:false,clockScale:100};
let consoleWin=null,tray=null,server=null,port=0,quitting=false;
const clients=new Set();

/* ---------- 設定の保存 ---------- */
function loadStore(){
  let raw={};
  try{raw=JSON.parse(fs.readFileSync(SETTINGS_FILE,'utf8'));}catch(e){}
  store.doc=DTS.normalizeDoc(raw.doc);
  store.prefs={...DEF_PREFS,...(raw.prefs||{})};
  store.wins=raw.wins&&typeof raw.wins==='object'?raw.wins:{};
  if(raw.win&&raw.win.width&&!store.wins.main)store.wins.main=raw.win; // 旧バージョンの保存位置
}
let saveT=null;
function saveNow(){
  clearTimeout(saveT);saveT=null;
  try{
    const tmp=SETTINGS_FILE+'.tmp';
    fs.writeFileSync(tmp,JSON.stringify({doc:store.doc,prefs:store.prefs,wins:store.wins}));
    fs.renameSync(tmp,SETTINGS_FILE);
  }catch(e){console.error('save failed',e);}
}
const saveSoon=()=>{clearTimeout(saveT);saveT=setTimeout(saveNow,300);};

/* ---------- ローカルサーバー（OBSとウィンドウが表示専用ページを読む） ---------- */
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
 '.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.otf':'font/otf',
 '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.apng':'image/apng','.avif':'image/avif','.svg':'image/svg+xml',
 '.mp4':'video/mp4','.m4v':'video/mp4','.webm':'video/webm','.mov':'video/quicktime','.ogv':'video/ogg'};
const ID_RE=/^[A-Za-z0-9]{4,24}\.[a-z0-9]{1,5}$/;
const STATIC_OK=new Set(['shared.js','stage.js','overlay.js']);

let hoverIds=[],replay={id:'',n:0};
function payload(){return JSON.stringify({doc:store.doc,ui:{drag:store.prefs.clockMode==='move',hover:hoverIds,replay}});}
function broadcast(){
  const s='data: '+payload()+'\n\n';
  for(const r of clients){try{r.write(s);}catch(e){clients.delete(r);}}
}

function sendFile(req,res,file,extra){
  fs.stat(file,(err,st)=>{
    if(err||!st.isFile()){res.writeHead(404);res.end();return;}
    const type=MIME[path.extname(file).toLowerCase()]||'application/octet-stream';
    const h={'Content-Type':type,'Accept-Ranges':'bytes','Cache-Control':'no-cache',...(extra||{})};
    const m=req.headers.range&&/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    const pipe=opts=>{
      const s=fs.createReadStream(file,opts);
      s.on('error',()=>res.destroy());
      res.on('close',()=>s.destroy());
      s.pipe(res);
    };
    if(m){
      let a=m[1]===''?NaN:+m[1],b=m[2]===''?NaN:+m[2];
      if(isNaN(a)&&!isNaN(b)){a=Math.max(0,st.size-b);b=st.size-1;}
      else{if(isNaN(a))a=0;if(isNaN(b)||b>=st.size)b=st.size-1;}
      if(a>b||a>=st.size){res.writeHead(416,{'Content-Range':`bytes */${st.size}`});res.end();return;}
      res.writeHead(206,{...h,'Content-Range':`bytes ${a}-${b}/${st.size}`,'Content-Length':b-a+1});
      if(req.method==='HEAD'){res.end();return;}
      pipe({start:a,end:b});
    }else{
      res.writeHead(200,{...h,'Content-Length':st.size});
      if(req.method==='HEAD'){res.end();return;}
      pipe();
    }
  });
}
function within(root,rel){
  const f=path.resolve(root,rel);
  return f.startsWith(path.resolve(root)+path.sep)?f:null;
}
function handler(req,res){
  const host=String(req.headers.host||'').toLowerCase();
  if(host!==`127.0.0.1:${port}`&&host!==`localhost:${port}`){res.writeHead(403);res.end();return;}
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return;}
  let p;
  try{p=decodeURIComponent(new URL(req.url,'http://x').pathname);}catch(e){res.writeHead(400);res.end();return;}
  const CORS={'Access-Control-Allow-Origin':'*'};
  if(p==='/'||p==='/overlay.html')return sendFile(req,res,path.join(REND,'overlay.html'));
  if(p.startsWith('/static/')){
    const n=p.slice(8);
    if(!STATIC_OK.has(n)){res.writeHead(404);res.end();return;}
    return sendFile(req,res,path.join(REND,n),CORS);
  }
  if(p.startsWith('/fonts/')){
    const f=within(FONTS,p.slice(7));
    if(!f){res.writeHead(404);res.end();return;}
    return sendFile(req,res,f,CORS);
  }
  if(p.startsWith('/assets/')){
    const id=p.slice(8);
    if(!ID_RE.test(id)){res.writeHead(404);res.end();return;}
    return sendFile(req,res,path.join(ASSET_DIR,id),CORS);
  }
  if(p==='/events'){
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache',Connection:'keep-alive'});
    res.write('retry: 1000\n\n');
    res.write('data: '+payload()+'\n\n');
    clients.add(res);
    req.on('close',()=>clients.delete(res));
    return;
  }
  res.writeHead(404);res.end();
}
function startServer(p){
  return new Promise(resolve=>{
    const srv=http.createServer(handler);
    srv.once('error',e=>{
      if(e.code==='EADDRINUSE'&&p!==0)startServer(0).then(resolve);else resolve(null);
    });
    srv.listen(p,'127.0.0.1',()=>{port=srv.address().port;resolve(srv);});
  });
}
setInterval(()=>{for(const r of clients){try{r.write(': hb\n\n');}catch(e){clients.delete(r);}}},15000).unref();

/* ---------- ウィンドウ（透過・最前面）。ボード1枚につき1つ ---------- */
const clockWins=new Map(); // ボードid → BrowserWindow
function onSomeDisplay(b){
  return screen.getAllDisplays().some(d=>{
    const a=d.workArea;
    return b.x<a.x+a.width-20&&b.x+b.width>a.x+20&&b.y<a.y+a.height-20&&b.y+b.height>a.y+20;
  });
}
function sizeFor(board,wa){
  const c=board.canvas,s=store.prefs.clockScale/100;
  return{w:Math.max(50,Math.min(Math.round(c.w*s),wa.width)),h:Math.max(30,Math.min(Math.round(c.h*s),wa.height))};
}
function boardIndex(id){return Math.max(0,store.doc.boards.findIndex(b=>b.id===id));}
function clockBounds(board){
  const wa=screen.getPrimaryDisplay().workArea,{w,h}=sizeFor(board,wa);
  const sv=store.wins[board.id];
  const b=sv&&sv.width?{...sv,width:w,height:h}:null;
  if(b&&onSomeDisplay(b))return b;
  const i=boardIndex(board.id); // 位置が未設定なら、少しずつずらして並べる
  return{width:w,height:h,x:Math.round(wa.x+(wa.width-w)/2)+i*40,y:wa.y+40+i*60};
}
function applyOnTop(){
  const on=!!store.prefs.alwaysOnTop;
  for(const w of clockWins.values()){
    w.setAlwaysOnTop(on,on?'screen-saver':'normal');
    try{w.setVisibleOnAllWorkspaces(on,{visibleOnFullScreen:true});}catch(e){}
  }
}
function applyMode(){
  for(const w of clockWins.values())w.setIgnoreMouseEvents(store.prefs.clockMode!=='move');
  broadcast();
}
function applyVisible(){
  for(const[id,w]of clockWins){
    const b=store.doc.boards.find(x=>x.id===id);
    if(store.prefs.clockVisible&&b&&b.show)w.showInactive();else w.hide();
  }
}
function lockNav(win){
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
}
function createClock(board){
  if(clockWins.has(board.id))return;
  const b=clockBounds(board),id=board.id;
  const w=new BrowserWindow({
    ...b,frame:false,transparent:true,hasShadow:false,resizable:false,maximizable:false,minimizable:false,fullscreenable:false,
    skipTaskbar:true,focusable:false,show:false,backgroundColor:'#00000000',title:'ウィンドウ',
    alwaysOnTop:!!store.prefs.alwaysOnTop,
    webPreferences:{sandbox:true,contextIsolation:true,autoplayPolicy:'no-user-gesture-required',backgroundThrottling:false},
  });
  w._cw=board.canvas.w;w._ch=board.canvas.h;
  clockWins.set(id,w);
  w.setMenuBarVisibility(false);
  applyOnTop();applyMode();
  lockNav(w);
  w.loadURL(`http://127.0.0.1:${port}/overlay.html?win&b=${encodeURIComponent(id)}`);
  w.once('ready-to-show',applyVisible);
  let moveT=null;
  w.on('move',()=>{
    clearTimeout(moveT);
    moveT=setTimeout(()=>{if(!w.isDestroyed()){store.wins[id]=w.getBounds();saveSoon();}},400);
  });
  w.on('closed',()=>{if(clockWins.get(id)===w)clockWins.delete(id);});
}
/* 設定が変わったあと：ボードの増減・大きさの変化・表示/非表示をウィンドウに反映 */
function syncWindows(){
  const ids=new Set(store.doc.boards.map(b=>b.id));
  for(const[id,w]of[...clockWins])if(!ids.has(id)){clockWins.delete(id);delete store.wins[id];if(!w.isDestroyed())w.destroy();}
  for(const b of store.doc.boards){
    const w=clockWins.get(b.id);
    if(!w){createClock(b);continue;}
    if(w._cw!==b.canvas.w||w._ch!==b.canvas.h){w._cw=b.canvas.w;w._ch=b.canvas.h;fitClock(b.id);}
  }
  applyVisible();
}
function fitClock(id){
  const list=id?[id]:[...clockWins.keys()];
  for(const i of list){
    const w=clockWins.get(i),b=store.doc.boards.find(x=>x.id===i);
    if(!w||!b||w.isDestroyed())continue;
    const wa=screen.getDisplayMatching(w.getBounds()).workArea,{w:cw,h:ch}=sizeFor(b,wa);
    w.setContentSize(cw,ch);
    store.wins[i]=w.getBounds();
  }
  saveSoon();
}
function centerClock(id){
  const w=clockWins.get(id||store.doc.cur);
  if(!w)return;
  const wa=screen.getDisplayMatching(w.getBounds()).workArea,b=w.getBounds();
  w.setPosition(Math.round(wa.x+(wa.width-b.width)/2),Math.round(wa.y+40));
  store.wins[id||store.doc.cur]=w.getBounds();saveSoon();
}

/* マウスが乗ったときだけ表示するウィンドウ：ウィンドウはマウスを通り抜けるので、カーソル位置を定期的に調べて表示ページに知らせる */
setInterval(()=>{
  if(!store.doc)return;
  let pt;try{pt=screen.getCursorScreenPoint();}catch(e){return;}
  const now=[];
  for(const b of store.doc.boards){
    if(!b.reveal||(b.reveal.mode!=='hover'&&!(b.reveal.autoHide>0)))continue;
    const w=clockWins.get(b.id);
    if(!w||w.isDestroyed()||!w.isVisible())continue;
    const r=w.getBounds();
    if(pt.x>=r.x&&pt.x<r.x+r.width&&pt.y>=r.y&&pt.y<r.y+r.height)now.push(b.id);
  }
  if(now.join()!==hoverIds.join()){hoverIds=now;broadcast();}
},60).unref();

/* ---------- 設定画面（配信に映さない） ---------- */
function openConsole(){
  if(consoleWin){
    if(consoleWin.isMinimized())consoleWin.restore();
    consoleWin.show();consoleWin.focus();return;
  }
  consoleWin=new BrowserWindow({
    width:1280,height:860,minWidth:900,minHeight:600,show:false,title:'日付時計 設定',backgroundColor:'#12141a',
    webPreferences:{preload:path.join(ROOT,'preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false},
  });
  // 表示する前に画面キャプチャ対象から外す（OBSの画面キャプチャ・ウィンドウキャプチャ・画面共有に映らない）
  consoleWin.setContentProtection(!!store.prefs.contentProtection);
  consoleWin.setMenuBarVisibility(false);
  lockNav(consoleWin);
  consoleWin.loadFile(path.join(REND,'console.html'));
  consoleWin.once('ready-to-show',()=>consoleWin&&consoleWin.show());
  consoleWin.on('closed',()=>{consoleWin=null;});
}

/* PC起動時の自動起動。開発版（electron.exe で動かしているとき）は、アプリの場所も一緒に登録しないと、
   ElectronだけがPC起動時に開いてしまう。--autostart 付きで起動したときは、設定画面を開かず時計だけ出す */
function applyAutoStart(){
  try{
    const o={openAtLogin:!!store.prefs.autoStart,args:['--autostart']};
    if(!app.isPackaged){o.path=process.execPath;o.args=[app.getAppPath(),'--autostart'];}
    app.setLoginItemSettings(o);
  }catch(e){}
}

/* ---------- 環境設定の反映 ---------- */
function setPrefs(patch){
  const p=store.prefs;
  for(const k of Object.keys(DEF_PREFS)){
    if(!(k in patch))continue;
    const v=patch[k],t=typeof DEF_PREFS[k];
    if(typeof v!==t)continue;
    p[k]=k==='clockScale'?Math.min(400,Math.max(20,Math.round(v))):k==='clockMode'?(v==='move'?'move':'through'):v;
  }
  if('contentProtection' in patch&&consoleWin)consoleWin.setContentProtection(!!p.contentProtection);
  if('alwaysOnTop' in patch)applyOnTop();
  if('clockMode' in patch)applyMode();
  if('clockVisible' in patch)applyVisible();
  if('clockScale' in patch)fitClock();
  if('autoStart' in patch)applyAutoStart();
  saveSoon();refreshTray();
  if(consoleWin)consoleWin.webContents.send('prefs',p);
  return p;
}

/* ---------- トレイ ---------- */
function buildTray(){
  try{
    const img=nativeImage.createFromPath(path.join(ROOT,'build','icon.png'));
    tray=new Tray(img.isEmpty()?img:img.resize({width:16,height:16}));
    tray.setToolTip('日付時計');
    tray.on('click',openConsole);
    refreshTray();
  }catch(e){tray=null;}
}
function refreshTray(){
  if(!tray)return;
  tray.setContextMenu(Menu.buildFromTemplate([
    {label:'設定を開く',click:openConsole},
    {label:'ウィンドウを表示',type:'checkbox',checked:!!store.prefs.clockVisible,click:m=>setPrefs({clockVisible:m.checked})},
    {label:'ウィンドウを動かす（移動モード）',type:'checkbox',checked:store.prefs.clockMode==='move',click:m=>setPrefs({clockMode:m.checked?'move':'through'})},
    {type:'separator'},
    {label:'終了',click:()=>{quitting=true;app.quit();}},
  ]));
}

/* ---------- IPC ---------- */
const FILTERS={
  image:[{name:'画像 / GIF',extensions:['gif','png','jpg','jpeg','webp','apng','avif','svg']}],
  video:[{name:'動画 (MP4 / WebM)',extensions:['mp4','webm','m4v','mov','ogv']}],
  font:[{name:'フォント',extensions:['ttf','otf','woff','woff2']}],
};
const winOf=e=>BrowserWindow.fromWebContents(e.sender)||undefined;
const newAssetId=ext=>Math.random().toString(36).slice(2,8)+Math.random().toString(36).slice(2,8)+ext;

ipcMain.handle('state:get',()=>{const wa=screen.getPrimaryDisplay().workArea;return{doc:store.doc,prefs:store.prefs,port,obsUrl:`http://127.0.0.1:${port}/overlay.html`,screen:{w:wa.width,h:wa.height}};});

ipcMain.handle('doc:set',(_e,d)=>{
  store.doc=DTS.normalizeDoc(d);
  syncWindows();
  broadcast();saveSoon();
  return true;
});
ipcMain.handle('prefs:set',(_e,patch)=>setPrefs(patch&&typeof patch==='object'?patch:{}));
ipcMain.handle('clock:fit',(_e,id)=>{fitClock(typeof id==='string'?id:undefined);return true;});
ipcMain.handle('clock:center',(_e,id)=>{centerClock(typeof id==='string'?id:undefined);return true;});
ipcMain.handle('app:quit',()=>{quitting=true;setImmediate(()=>app.quit());return true;});
ipcMain.handle('anim:replay',(_e,id)=>{replay={id:typeof id==='string'?id:'',n:replay.n+1};broadcast();return true;});
ipcMain.handle('clipboard:write',(_e,t)=>{clipboard.writeText(String(t));return true;});

ipcMain.handle('asset:pick',async(e,kind)=>{
  if(!FILTERS[kind])return null;
  const r=await dialog.showOpenDialog(winOf(e),{properties:['openFile'],filters:FILTERS[kind]});
  if(r.canceled||!r.filePaths[0])return null;
  const src=r.filePaths[0];
  const ext=path.extname(src).toLowerCase();
  if(!/^\.[a-z0-9]{1,5}$/.test(ext))return null;
  const id=newAssetId(ext);
  await fs.promises.copyFile(src,path.join(ASSET_DIR,id));
  return{assetId:id,name:path.basename(src)};
});
ipcMain.handle('asset:remove',async(_e,id)=>{
  if(!ID_RE.test(String(id)))return false;
  try{await fs.promises.unlink(path.join(ASSET_DIR,id));return true;}catch(e){return false;}
});

const EXPORT_CAP=200*1024*1024;
function eachItem(doc,fn){
  doc.boards.forEach(b=>b.items.forEach(fn));
  (doc.userTpls||[]).forEach(t=>(t.items||[]).forEach(fn));
}
function usedAssets(doc){
  const ids=new Set();
  eachItem(doc,i=>{if(i.assetId)ids.add(i.assetId);});
  doc.fonts.forEach(f=>{if(f.assetId)ids.add(f.assetId);});
  (doc.userTpls||[]).forEach(t=>(t.fonts||[]).forEach(f=>{if(f.assetId)ids.add(f.assetId);}));
  return ids;
}
ipcMain.handle('data:export',async e=>{
  const r=await dialog.showSaveDialog(winOf(e),{defaultPath:'dtclock-settings.dtclock',filters:[{name:'日付時計の設定',extensions:['dtclock']}]});
  if(r.canceled||!r.filePath)return null;
  const assets={},skipped=[];let total=0;
  for(const id of usedAssets(store.doc)){
    if(!ID_RE.test(id))continue;
    try{
      const buf=await fs.promises.readFile(path.join(ASSET_DIR,id));
      if(total+buf.length>EXPORT_CAP){skipped.push(id);continue;}
      total+=buf.length;assets[id]=buf.toString('base64');
    }catch(err){skipped.push(id);}
  }
  await fs.promises.writeFile(r.filePath,JSON.stringify({app:'dtclock',v:1,doc:store.doc,assets}));
  return{ok:true,path:r.filePath,skipped};
});
ipcMain.handle('data:import',async e=>{
  const r=await dialog.showOpenDialog(winOf(e),{properties:['openFile'],filters:[{name:'日付時計の設定',extensions:['dtclock','json']}]});
  if(r.canceled||!r.filePaths[0])return null;
  let j;
  try{j=JSON.parse(await fs.promises.readFile(r.filePaths[0],'utf8'));}catch(err){return{ok:false,error:'ファイルを読み込めませんでした'};}
  if(!j||j.app!=='dtclock'||!j.doc)return{ok:false,error:'日付時計の設定ファイルではありません'};
  const doc=DTS.normalizeDoc(j.doc);
  const have=new Set();
  for(const[id,b64]of Object.entries(j.assets||{})){
    if(!ID_RE.test(id)||typeof b64!=='string')continue;
    await fs.promises.writeFile(path.join(ASSET_DIR,id),Buffer.from(b64,'base64'));
    have.add(id);
  }
  // 設定ファイルに含まれていなかったファイルは、すでにこのPCにあるものだけ残す
  for(const id of usedAssets(doc)){
    if(have.has(id))continue;
    if(!fs.existsSync(path.join(ASSET_DIR,id))){
      eachItem(doc,i=>{if(i.assetId===id){i.assetId='';i.fileName='';}});
    }
  }
  store.doc=doc;
  syncWindows();
  broadcast();saveNow();
  return{ok:true,doc};
});

/* ---------- 起動 ---------- */
if(!app.requestSingleInstanceLock()){
  app.quit();
}else{
  app.on('second-instance',openConsole);
  app.on('window-all-closed',()=>{}); // トレイとウィンドウで動き続ける
  app.on('before-quit',()=>{quitting=true;saveNow();});
  app.whenReady().then(async()=>{
    Menu.setApplicationMenu(null);
    SETTINGS_FILE=path.join(app.getPath('userData'),'settings.json');
    ASSET_DIR=path.join(app.getPath('userData'),'assets');
    fs.mkdirSync(ASSET_DIR,{recursive:true});
    loadStore();
    server=await startServer(PREFERRED_PORT);
    if(!server){dialog.showErrorBox('日付時計','内部サーバーを起動できませんでした。');app.quit();return;}
    buildTray();
    syncWindows();
    const atLogin=process.argv.includes('--autostart');
    applyAutoStart(); // 前のバージョンで登録された古い設定も、正しい形に直す
    if(!atLogin)openConsole();
  });
}
