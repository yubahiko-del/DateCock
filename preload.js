'use strict';
const{contextBridge,ipcRenderer}=require('electron');
const inv=(ch,...a)=>ipcRenderer.invoke(ch,...a);
contextBridge.exposeInMainWorld('api',{
  getState:()=>inv('state:get'),
  setDoc:d=>inv('doc:set',d),
  setPrefs:p=>inv('prefs:set',p),
  fitClock:()=>inv('clock:fit'),
  centerClock:()=>inv('clock:center'),
  pickAsset:kind=>inv('asset:pick',kind),
  removeAsset:id=>inv('asset:remove',id),
  exportAll:()=>inv('data:export'),
  importAll:()=>inv('data:import'),
  quitApp:()=>inv('app:quit'),
  replayAnim:id=>inv('anim:replay',id),
  copy:t=>inv('clipboard:write',t),
  onPrefs:cb=>ipcRenderer.on('prefs',(_e,p)=>cb(p)),
});
