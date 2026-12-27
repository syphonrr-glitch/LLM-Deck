'use strict'
const {app, BrowserWindow, ipcMain, dialog, safeStorage, shell, clipboard}=require('electron')
const fs=require('node:fs'), path=require('node:path'), http=require('node:http'), crypto=require('node:crypto')
const {spawn}=require('node:child_process')
const {api,checkHost,endpoints,checkChatTarget}=require('./core.cjs')
const dir=(!app.isPackaged&&process.env.LLM_DECK_TEST_HOME)||path.join(app.getPath('appData'),'LLM Deck')
fs.mkdirSync(dir,{recursive:true})
app.setPath('userData',dir)
app.setName('LLM Deck')
if(!app.requestSingleInstanceLock()){app.quit();return}
let win,viewer,pulse,closing=false,session=false,controller
const file=name=>path.join(dir,name)
function read(name,defaultValue){try{return JSON.parse(fs.readFileSync(file(name),'utf8'))}catch{return defaultValue}}
function write(name,v){fs.writeFileSync(file(name+'.new'),JSON.stringify(v),{mode:0o600});fs.renameSync(file(name+'.new'),file(name))}
const host=()=>read('host.json',{host:'',user:'',key:''})
const vault=()=>read('providers.json',{})
function setKey(id,key){
  if(!Object.hasOwn(endpoints,id))throw Error('Unknown provider')
  const keys=vault()
  if(key){if(!safeStorage.isEncryptionAvailable())throw Error('Windows key protection unavailable')
    keys[id]=safeStorage.encryptString(key.trim().replace(/^Bearer\s+/i,'')).toString('base64')
  }else delete keys[id]
  write('providers.json',keys)
}
function ssh(mode){
  const h=host()
  checkHost(h)
  const executable=path.join(process.env.WINDIR,'System32','OpenSSH','ssh.exe')
  const p=spawn(executable,['-T','-a','-x','-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','StrictHostKeyChecking=yes','-o','ClearAllForwardings=yes','-o','ConnectTimeout=8','-o','ServerAliveInterval=15','-o','ServerAliveCountMax=3','-i',h.key,h.user+'@'+h.host,'node .local/share/llm-deck/agent.cjs '+mode],{windowsHide:true})
  p.stdin.on('error',()=>{})
  return p
}
function rpc(q){
  return new Promise((resolve,reject)=>{
    const p=ssh('rpc')
    let out='',err=''
    const abort=setTimeout(()=>p.kill(),190000)
    p.on('error',()=>reject(Error('Could not start Windows OpenSSH.')))
    p.stdout.setEncoding('utf8')
    p.stdout.on('data',d=>out+=d)
    p.stderr.on('data',d=>err+=d)
    p.on('close',()=>{
      clearTimeout(abort)
      let r
      try{r=JSON.parse(out)}catch{return reject(Error(err.trim().slice(0,280)||'SSH connection failed. Check the saved host and key.'))}
      if(r.error)return reject(Error(r.error))
      resolve(r)
    })
    p.stdin.end(JSON.stringify(q))
  })
}
function closeView(){
  const old=viewer
  viewer=null
  if(old){old.stdin.end();old.kill()}
}
function send(event,args){if(win&&!win.isDestroyed())win.webContents.send(event,args)}
function openView(){
  closeView()
  const child=viewer=ssh('view')
  child.on('error',()=>{if(viewer===child)send('rfb-end')})
  child.stdout.on('data',d=>{if(viewer===child)send('rfb-data',new Uint8Array(d))})
  child.on('close',()=>{if(viewer===child){viewer=null;send('rfb-end')}})
}
function watch(){
  session=true
  if(!pulse)pulse=setInterval(()=>rpc({op:'pulse'}).then(r=>{
    if(r.warning)send('service-notice',{...r.warning,canSave:r.canSave})
  }).catch(()=>{}),13000)
}
function detach(){session=false;clearInterval(pulse);pulse=null;closeView()}
async function connectRouter(){
  const state=crypto.randomBytes(24).toString('hex'),verifier=crypto.randomBytes(48).toString('base64url')
  const challenge=crypto.createHash('sha256').update(verifier).digest('base64url')
  return new Promise((resolve,reject)=>{
    let taken=false
    const finish=(err)=>{clearTimeout(limit);server.close();err?reject(err):resolve(true)}
    const server=http.createServer(async(req,res)=>{
      const url=new URL(req.url,'http://127.0.0.1')
      if(taken||req.method!=='GET'||req.headers.host!=='127.0.0.1:'+server.address().port||url.pathname!=='/callback'||url.searchParams.get('state')!==state||!url.searchParams.get('code')){res.writeHead(400);res.end('Invalid return.');return}
      taken=true
      res.setHeader('Content-Type','text/plain')
      try{
        const data=await (await fetch('https://openrouter.ai/api/v1/auth/keys',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:url.searchParams.get('code'),code_verifier:verifier,code_challenge_method:'S256'}),signal:AbortSignal.timeout(20000)})).json()
        if(!data.key)throw Error('OpenRouter did not return a key.')
        setKey('router',data.key);res.end('Connected. Return to LLM Deck.');finish()
      }catch(e){res.end('Could not connect. Return to LLM Deck.');finish(e)}
    })
    const limit=setTimeout(()=>finish(Error('Sign-in timed out.')),180000)
    server.on('error',finish)
    server.listen(0,'127.0.0.1',()=>{
      const url=new URL('https://openrouter.ai/auth')
      url.search=new URLSearchParams({callback_url:'http://127.0.0.1:'+server.address().port+'/callback',state,code_challenge:challenge,code_challenge_method:'S256',key_label:'LLM Deck'})
      shell.openExternal(url.href).catch(finish)
    })
  })
}
async function command(action,d={}){
  switch(action){
    case 'init':return {host:host(),keys:Object.keys(vault()),auto:process.argv.includes('--connect'),history:read('conversations.json',[])}
    case 'host':if(session)throw Error('Disconnect the current session first.');checkHost(d);write('host.json',{host:d.host,user:d.user,key:d.key});return true
    case 'keyFile':return (await dialog.showOpenDialog(win,{title:'Choose your SSH identity file',properties:['openFile']})).filePaths[0]||''
    case 'router':return connectRouter()
    case 'key':setKey(d.id,d.value);return Object.keys(vault())
    case 'history':write('conversations.json',d.filter(t=>t.provider!=='chatgpt'));return true
    case 'copy':
      if(typeof d.text!=='string'||!d.text||d.text.length>1e6)throw Error('Select a shorter passage to copy.')
      clipboard.writeText(d.text)
      return true
    case 'view':if(session)openView();return session
    case 'hide':closeView();return true
    case 'saveNotice':{
      const r=await rpc({op:'notice'})
      if(!r.png)throw Error('This upload notice has expired.')
      const {filePath}=await dialog.showSaveDialog(win,{title:'Save the upload warning only',defaultPath:'LLM Deck upload warning.png',filters:[{name:'Image',extensions:['png']}]})
      if(!filePath)return false
      if(!filePath.toLowerCase().endsWith('.png'))throw Error('Choose a PNG file.')
      fs.writeFileSync(filePath,Buffer.from(r.png,'base64'))
      return true
    }
    case 'remote':{
      if(!['start','status','test','save','once','send','end','new','forget','login','manual','manual-save','manual-once','manual-test','manual-send','manual-new','chats','open-chat'].includes(d.op))throw Error('Unknown browser operation.')
      if(d.image&&(!['manual-send','send'].includes(d.op)||typeof d.image!=='string'||d.image.length>16000000||!d.image.startsWith('data:image/png;base64,iVBORw0KGgo')))throw Error('Choose a PNG, JPEG or WebP image under 11 MB.')
      checkChatTarget(d.op,d.path,d.offset)
      const r=await rpc({op:d.op,text:d.text,image:d.image,path:d.path,more:d.more===true,offset:d.offset||0})
      if(d.op==='start')watch()
      if(['forget','end'].includes(d.op))detach()
      return r
    }
    case 'abort':controller?.abort();return true
    case 'api':{
      const encoded=vault()[d.provider]
      const key=encoded?safeStorage.decryptString(Buffer.from(encoded,'base64')):''
      controller=new AbortController()
      try{return await api({...d,key,signal:AbortSignal.any([controller.signal,AbortSignal.timeout(140000)])})}
      catch(e){throw Error(e.message==='fetch failed'?'Cannot reach the model server. Check the service and network.':e.message)}
    }
    case 'export':{
      const {filePath}=await dialog.showSaveDialog(win,{title:'Save response as Markdown',defaultPath:'LLM Deck response.md',filters:[{name:'Markdown',extensions:['md','txt']}]})
      if(filePath){if(!/\.(md|txt)$/i.test(filePath))throw Error('Choose a .md or .txt file.');fs.writeFileSync(filePath,d.text,'utf8');return true}
      return false
    }
    default:throw Error('Unknown request.')
  }
}
ipcMain.handle('action',async(e,action,d)=>{
  if(e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)return
  try{return {value:await command(action,d)}}catch(err){return {error:err.message}}
})
ipcMain.on('rfb-input',(e,d)=>{if(e.sender===win?.webContents&&viewer&&d instanceof Uint8Array&&d.length<1e6)viewer.stdin.write(Buffer.from(d))})
app.on('second-instance',()=>{win?.restore();win?.focus()})
app.whenReady().then(()=>{
  win=new BrowserWindow({width:1190,height:890,minWidth:840,minHeight:640,backgroundColor:'#101417',title:'LLM Deck',icon:path.join(__dirname,'ui/icon.ico'),autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
  win.removeMenu()
  win.webContents.session.setPermissionRequestHandler((_wc,_p,cb)=>cb(false))
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',e=>e.preventDefault())
  win.on('close',e=>{
    if(!closing&&session){
      e.preventDefault();closing=true;detach()
      Promise.race([rpc({op:'end'}).catch(()=>{}),new Promise(r=>setTimeout(r,5500))]).finally(()=>win.destroy())
    }
  })
  win.loadFile(path.join(__dirname,'ui/index.html'))
})
app.on('window-all-closed',()=>app.quit())
