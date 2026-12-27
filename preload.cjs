const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('deck',{
  call:async (action,args)=>{const r=await ipcRenderer.invoke('action',action,args);if(r.error)throw Error(r.error);return r.value},
  bytes:data=>ipcRenderer.send('rfb-input',data),
  notice:fn=>ipcRenderer.on('service-notice',(_,data)=>fn(data)),
  stream:(fn,end)=>{
    ipcRenderer.removeAllListeners('rfb-data')
    ipcRenderer.removeAllListeners('rfb-end')
    ipcRenderer.on('rfb-data',(_,d)=>fn(d))
    ipcRenderer.on('rfb-end',end)
  }
})
