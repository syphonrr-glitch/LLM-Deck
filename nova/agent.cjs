'use strict';
// Runs under the owner's Linux account. Only a private Unix socket is used.
const fs=require('node:fs'), path=require('node:path'), net=require('node:net')
const {spawn,execFileSync,spawnSync}=require('node:child_process')
// Playwright calls its CDP driver "chromium" for all Chrome channels.
const {chromium:chromeDriver}=require('playwright-core')
const {classify}=require('./notices.cjs')
const chromeBin='/usr/bin/google-chrome-stable'
process.umask(0o077)
const run=process.env.XDG_RUNTIME_DIR||'/run/user/'+process.getuid()
const sock=path.join(run,'llm-deck-control.sock'), vnc=path.join(run,'llm-deck-rfb.sock')
const home=path.join(process.env.HOME,'.local/share/llm-deck/google-chrome')
const profile=path.join(home,'session-v1'), saved=path.join(home,'saved-v1')
const auth=path.join(home,'Xauthority'), display=':94'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const active=()=>fs.existsSync(saved)
const hostStatus=()=>({active:false,saved:active(),tested:false})
const clean=()=>{if(!active() && profile===path.join(home,'session-v1') && !fs.lstatSync(profile,{throwIfNoEntry:false})?.isSymbolicLink())fs.rmSync(profile,{force:true,recursive:true})}
async function serve(resuming=false){
  fs.accessSync(chromeBin,fs.constants.X_OK)
  fs.mkdirSync(home,{recursive:true,mode:0o700})
  if(fs.existsSync('/tmp/.X11-unix/X94'))throw Error('Private display is already in use.')
  if(!resuming)clean()
  for(const file of [vnc,sock])fs.rmSync(file,{force:true})
  fs.writeFileSync(auth,'',{mode:0o600})
  execFileSync('xauth',['-f',auth,'add',display,'.',execFileSync('mcookie',{encoding:'utf8'}).trim()])
  const xv=spawn(path.join(__dirname,'tools/usr/bin/Xtigervnc'),[display,'-geometry','1120x800','-depth','24','-auth',auth,'-nolisten','tcp','-rfbport','-1','-rfbunixpath',vnc,'-rfbunixmode','384','-SecurityTypes','None','-AcceptCutText=0','-SendCutText=0','-SendPrimary=0','-SetPrimary=0','-localhost'],{stdio:'ignore',env:{...process.env,LD_LIBRARY_PATH:path.join(__dirname,'tools/usr/lib/x86_64-linux-gnu')}})
  let ctx,closing=false,tested=false,busy=false,last=Date.now(),page,manual,switching=false
  async function closeManual(){
    const old=manual
    manual=null
    if(!old||old.exitCode!==null||old.signalCode)return
    const exited=new Promise(r=>old.once('exit',r))
    old.kill('SIGTERM')
    await Promise.race([exited,wait(5500)])
    if(old.exitCode===null&&!old.signalCode)throw Error('Google Chrome is still closing. Try again shortly.')
  }
  async function stop(){
    if(closing)return
    closing=true
    await closeManual().catch(()=>{})
    await ctx?.close().catch(()=>{})
    xv.kill()
    fs.rmSync(sock,{force:true});fs.rmSync(vnc,{force:true})
    clean()
    process.exit()
  }
  process.on('SIGTERM',stop);process.on('SIGINT',stop)
  xv.on('exit',stop)
  for(let i=0;i<70&&!fs.existsSync(vnc);i++)await wait(100)
  if(!fs.existsSync(vnc))throw Error('Private display did not start.')
  const env={...process.env,DISPLAY:display,XAUTHORITY:auth}
  const args=['--kiosk','--window-size=1120,800','--window-position=0,0','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check']
  const login='https://chatgpt.com/auth/login',chat='https://chatgpt.com/'
  function launchManual(url=login){
    // Google Chrome owns all authentication. No debugger, scripted form or cookie export.
    const child=manual=spawn(chromeBin,['--user-data-dir='+profile,'--app='+url,...args],{env,stdio:'ignore'})
    child.on('exit',()=>{if(manual===child&&!switching)stop()})
  }
  async function beginTest(){
    if(ctx&&page&&!page.isClosed())return
    switching=true
    try{
      await closeManual()
      await wait(450)
      const next=await chromeDriver.launchPersistentContext(profile,{
        executablePath:chromeBin,chromiumSandbox:true,headless:false,viewport:null,env,
        args:['--app='+chat,...args],acceptDownloads:false,timeout:24000
      })
      ctx=next
      ctx.on('close',()=>{if(!switching&&ctx===next)stop()})
      page=ctx.pages()[0]
      if(!page)throw Error('No Google Chrome window.')
      await page.waitForLoadState('domcontentloaded',{timeout:12000}).catch(()=>{})
      for(let n=0;n<38;n++){
        if(await signedIn()&&await visible(page.locator('#prompt-textarea')))break
        if(await visible(page.locator('[data-testid="login-button"],input[type=email]')))break
        await wait(350)
      }
    }catch{
      if(!ctx)launchManual(chat)
      throw Error('Could not start the Google Chrome connection test. Check the page and try again.')
    }finally{switching=false}
  }
  async function manualLogin(url=login){
    switching=true;tested=false
    try{
      if(ctx)await ctx.close()
      ctx=null;page=null
      await closeManual()
      await wait(350)
      launchManual(url)
    }finally{switching=false}
  }
  launchManual(active()||resuming?chat:login)
  const visible=async loc=>loc.filter({visible:true}).first().isVisible().catch(()=>false)
  async function controls(){
    if(!page||page.isClosed()||new URL(page.url()).origin!=='https://chatgpt.com')return {site:false}
    return page.evaluate(()=>{
      const show=s=>[...document.querySelectorAll(s)].some(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden')
      const buttons=[...document.querySelectorAll('button,[role=button]')].filter(el=>el.getClientRects().length)
      const label=re=>buttons.some(el=>re.test(el.getAttribute('aria-label')||''))
      const ids=buttons.map(b=>b.getAttribute('data-testid')).filter(k=>k&&/^[a-z-]{2,55}$/i.test(k)&&/account|profile|login|sign-up|user-menu|composer|sidebar|send-button|settings/i.test(k))
      return {site:true,
        profile:show('[data-testid="profile-button"],[data-testid="accounts-profile-button"],[data-testid="user-menu-button"],[data-testid="accounts-profile-button-small"],[data-testid="profile-menu-button"],button[data-testid*="profile" i]')
          ||label(/profile menu|account menu|my account|open profile|user menu/i),
        history:show('a[href^="/c/"],a[href^="/g/"][href*="/c/"]'),
        loggedOut:show('[data-testid="login-button"],[data-testid="signup-button"],input[type=email],a[href*="/auth/login"]')
          ||buttons.some(el=>/^(log in|sign up|sign in|sign up for free)$/i.test(el.innerText.trim())),
        prompt:show('#prompt-textarea'), dialog:show('[role="dialog"]'),
        challenge:show('iframe[src*="challenges.cloudflare.com"]')||/just a moment|verify you are human/i.test(document.title),
        ids:[...new Set(ids)]}
    }).catch(()=>({site:false}))
  }
  async function signedIn(){
    const state=await controls()
    return !!(state.site&&!state.challenge&&!state.loggedOut&&(state.profile||state.history))
  }
  const status=()=>({active:true,saved:active(),tested,browser:'Google Chrome',mode:manual?'manual':'chat'})
  let warning=null,box=null,lastContinuation=0,polling=false,until=0
  setInterval(async()=>{
    if(!tested||busy||polling||!page||closing||Date.now()-last>70000)return
    polling=true
    try{
      if(!await signedIn())return
      const alerts=page.locator('[role="alert"],[role="alertdialog"],[data-testid="toast"],[data-sonner-toast],[role="dialog"]')
      for(const candidate of (await alerts.all()).slice(0,6)){
        const msg=await candidate.evaluate(el=>{
          if(!el.getClientRects().length||el.closest('[data-message-author-role]')||el.querySelector('input,textarea,[contenteditable=true],[data-message-author-role]'))return ''
          return el.innerText.slice(0,650)
        }).catch(()=>'')
        const found=classify(msg)
        if(!found)continue
        warning=found;until=Date.now()+90000
        if(found.kind==='context'&&Date.now()>lastContinuation+90000){
          const next=candidate.getByRole('button',{name:/^(start (a )?|go to (a )?)?new chat$/i}).first()
          if(await visible(next)){
            lastContinuation=Date.now()
            await next.click({timeout:1500})
            warning=null
          }
        }else if(found.kind==='upload'){
          const size=await candidate.boundingBox()
          if(size&&size.height<310&&size.width<850)box=await candidate.screenshot({type:'png',timeout:1800})
        }
        break
      }
      if(Date.now()>until){warning=null;box=null}
    }catch{}finally{polling=false}
  },2500)
  async function handle(q){
    last=Date.now()
    if(q.op==='status'||q.op==='start'||q.op==='pulse')return {...status(),warning,canSave:!!box}
    if(q.op==='controls')return controls()
    if(q.op==='notice'&&tested&&box)return {png:box.toString('base64')}
    if(q.op==='forget'||q.op==='end'){
      if(q.op==='forget')fs.rmSync(saved,{force:true})
      if(!active())setTimeout(stop,80)
      return {saved:active(),active:active()}
    }
    if(busy)throw Error('Wait for the current request.')
    busy=true
    try{
      if(q.op==='save'||q.op==='once'){
        if(!tested||!await signedIn())throw Error('Confirm your sign-in with Done first.')
        if(q.op==='save')fs.writeFileSync(saved,'saved',{mode:0o600})
        return status()
      }
      if(q.op==='login'||q.op==='manual'){
        await manualLogin(q.op==='manual'?chat:login)
        return status()
      }
      if(q.op==='new'){
        if(!tested)throw Error('Check the connection first.')
        await page.goto('https://chatgpt.com/',{waitUntil:'domcontentloaded',timeout:20000})
        return status()
      }
      if(!['test','send','chats','open-chat'].includes(q.op))throw Error('Unsupported operation')
      if(q.op==='test')await beginTest()
      if(!await signedIn()){
        tested=false
        if((await controls()).challenge)throw Error('A site verification page blocked the automatic test. Return to normal Google Chrome to continue manually.')
        if(q.op==='test'&&await visible(page.locator('[data-testid="login-button"],input[type=email]')))await manualLogin()
        throw Error('Sign-in is not confirmed. Finish signing in on ChatGPT, then press Done. If signed in, expand the ChatGPT sidebar and retry.')
      }
      if(q.op!=='test'&&!tested)throw Error('Check the connection first.')
      const checkPath=()=>{
        if(q.path!==undefined&&new URL(page.url()).pathname!==q.path)throw Error('The active ChatGPT conversation changed. Select the chat again before sending.')
      }
      if(q.op==='chats'||q.op==='open-chat'){
        const rows=()=>page.locator('nav a[href*="/c/"]').evaluateAll(links=>{
          const entries=new Map()
          for(const a of links){
            const url=new URL(a.href)
            if(url.origin!=='https://chatgpt.com'||!/^\/(?:g\/[\w-]+\/)?c\/[\w-]{6,120}$/.test(url.pathname))continue
            const parent=a.closest('ul,ol')
            const pinned=/pinned/i.test(parent?.getAttribute('aria-label')||parent?.previousElementSibling?.textContent||'')
            const title=(a.innerText||a.getAttribute('aria-label')||'Untitled chat').trim().slice(0,250)
            entries.set(url.pathname,{path:url.pathname,title,pinned})
          }
          return [...entries.values()]
        })
        let chats=await rows()
        if(q.op==='chats'){
          let end=false
          if(q.more&&chats.length){
            await page.locator('nav a[href*="/c/"]').last().scrollIntoViewIfNeeded({timeout:3000})
            await wait(1700)
            const old=chats.length
            chats=await rows();end=chats.length<=old
          }
          return {chats,activePath:new URL(page.url()).pathname,end}
        }
        const target=chats.find(t=>t.path===q.path)
        if(!target)throw Error('Refresh the sidebar and select this conversation again.')
        if(new URL(page.url()).pathname!==q.path){
          if(q.offset||await visible(page.locator('[data-testid="stop-button"]'))||!await page.locator('#prompt-textarea').first().evaluate(el=>!(el.value||el.textContent||'').trim()))throw Error('Finish the current message before switching chats.')
          await page.locator('nav a[href="'+target.path+'"]').first().click({timeout:5000})
          await page.waitForURL(url=>url.origin==='https://chatgpt.com'&&url.pathname===target.path,{timeout:15000})
          await wait(600)
        }
        const messages=page.locator('main [data-message-author-role="user"],main [data-message-author-role="assistant"]')
        await messages.first().waitFor({state:'visible',timeout:15000})
        checkPath()
        const total=await messages.count(),end=total-(q.offset||0)
        if(end<1||end>total)throw Error('Refresh the current conversation.')
        const turns=await messages.evaluateAll((items,end)=>items.slice(Math.max(0,end-40),end).map(el=>({role:el.dataset.messageAuthorRole,content:el.innerText.trim()||'[Attachment or non-text message]'})),end)
        checkPath()
        return {...target,turns,total,earlier:end-turns.length}
      }
      if(q.op==='send')checkPath()
      // Only return a newly completed response to the current user request.
      const box=page.locator('#prompt-textarea[contenteditable=true],textarea#prompt-textarea').first()
      if(!await visible(box)||!await box.isEditable())throw Error('Open a ChatGPT chat with a ready message box.')
      if(await visible(page.locator('[data-testid="stop-button"]')))throw Error('Wait for the current answer.')
      if(!await box.evaluate(el=>!(el.value||el.textContent||'').trim()))throw Error('Finish or clear the existing ChatGPT draft first.')
      if(q.op==='test'&&await visible(page.locator('[data-message-author-role="user"]')))throw Error('Open a blank new chat for the connection test.')
      const prompt=q.op==='test'?'Reply with OK.':q.text
      if(typeof prompt!=='string'||(!prompt.trim()&&!q.image)||prompt.length>60000)throw Error('Enter a shorter message.')
      const replies=page.locator('[data-message-author-role="assistant"]')
      const before=await replies.count()
      const preview=page.getByRole('button',{name:/^remove (?:image\.|attachment|file)/i})
      if(await visible(preview))throw Error('Finish the existing attachment in Chrome first.')
      if(q.image){
        if(q.op!=='send'||typeof q.image!=='string'||!q.image.startsWith('data:image/png;base64,iVBORw0KGgo'))throw Error('Choose a valid PNG.')
        const buffer=Buffer.from(q.image.slice(22),'base64')
        if(buffer.length>11*1024*1024)throw Error('Choose a smaller image.')
        const input=page.locator('input[type=file]').first()
        try{
          await input.setInputFiles({buffer,name:'image.png',mimeType:'image/png'},{timeout:5000})
          await preview.first().waitFor({state:'visible',timeout:18000})
        }catch{throw Error('ChatGPT did not accept the image. Check the upload limit in Chrome.')}
      }
      if(prompt)await box.fill(prompt,{timeout:3500})
      const btn=page.locator('button[data-testid="send-button"],button#composer-submit-button').first()
      if(q.image){
        for(let i=0;i<80&&!await btn.isEnabled({timeout:600}).catch(()=>false);i++)await wait(300)
        if(!await visible(preview)||!await btn.isEnabled().catch(()=>false))throw Error('Check your image in Chrome. The message was not submitted.')
      }
      if(q.op==='send')checkPath()
      try{await btn.click({timeout:4500})}catch{throw Error('ChatGPT could not send. Check the message box and connection.')}
      const assistant=replies.nth(before)
      try{
        await assistant.waitFor({state:'visible',timeout:35000})
        await page.locator('[data-testid="stop-button"]').first().waitFor({state:'hidden',timeout:30000})
        await wait(600)
        if(!await visible(assistant)||await visible(page.locator('[data-testid="conversation-turn-error"],[data-testid="error-message"]'))||!await signedIn())throw Error()
        if(q.op==='send'){
          const reply=(await assistant.innerText({timeout:3000})).trim()
          if(!reply)throw Error()
          return {...status(),reply,path:new URL(page.url()).pathname}
        }
        tested=true
      }catch{throw Error('Message submitted. Open Chrome to check the answer before retrying.')}
      // The user sees the reply and confirms that it is a real answer before saving.
      return status()
    }finally{busy=false}
  }
  const server=net.createServer(c=>{
    let data=''
    c.setEncoding('utf8');c.on('error',()=>{})
    c.on('data',async d=>{
      data+=d
      if(data.length>16500000)return c.destroy()
      if(!data.includes('\n'))return
      c.removeAllListeners('data')
      try{c.end(JSON.stringify(await handle(JSON.parse(data))))}
      catch(e){c.end(JSON.stringify({error:e.message.length<230?e.message:'The browser request failed. Check the visible page.'}))}
    })
  })
  server.listen(sock,()=>fs.chmodSync(sock,0o600))
  setInterval(()=>{if(!active()&&!busy&&Date.now()-last>95000)stop()},10000)
}
function request(body){
  return new Promise((resolve,reject)=>{
    const c=net.createConnection(sock),buf=[]
    c.setTimeout(165000,()=>c.destroy(Error('Timeout')))
    c.on('connect',()=>c.write(JSON.stringify(body)+'\n'))
    c.on('data',d=>buf.push(d));c.on('error',reject);c.on('end',()=>{try{resolve(JSON.parse(Buffer.concat(buf)))}catch{reject(Error('No server reply'))}})
  })
}
async function main(){
  const op=process.argv[2]
  if(op==='serve')return serve(process.argv[3]==='resume')
  if(op==='view'){
    const c=net.connect(vnc)
    c.on('error',()=>process.exit(1));c.on('close',()=>process.exit())
    process.stdin.pipe(c).pipe(process.stdout)
    return
  }
  const q=op==='rpc'?JSON.parse(fs.readFileSync(0,'utf8')):{op}
  // Use the private display only for an explicit user action. Keep the live browser open.
  if(['manual-test','manual-send','manual-new','chats','open-chat'].includes(q.op)){
    const state=await request({op:'status'})
    if(!state.active)throw Error('Reopen your Google Chrome session.')
    if(state.mode!=='manual'){
      if(!state.tested||!['chats','open-chat'].includes(q.op))throw Error('Check your Chrome session first.')
      process.stdout.write(JSON.stringify(await request(q))+'\n')
      return
    }
    const desktop=(op,text,image)=>{
      const r=spawnSync('/usr/bin/python3',[path.join(__dirname,'desktop.py')],{
        input:JSON.stringify({op,text,image,path:q.path,more:q.more,offset:q.offset}),encoding:'utf8',timeout:165000,maxBuffer:2000000})
      if(r.status!==0)throw Error('Open Chrome to check the chat. Check the Linux desktop helper before retrying.')
      const result=JSON.parse(r.stdout)
      if(result.error)throw Error(result.error)
      return result
    }
    if(q.op==='manual-test'){
      const current=desktop('check')
      if(!current.new)desktop('new')
      const answer=desktop('send','Reply with OK.')
      if(!/^OK[.!]?$/i.test(answer.reply.trim()))throw Error('Check the test reply in Chrome.')
      process.stdout.write(JSON.stringify({...state,desktopVerified:true})+'\n')
    }else{
      const operation={'manual-send':'send','manual-new':'new','chats':'chats','open-chat':'open'}[q.op]
      const result=desktop(operation,q.text,q.op==='manual-send'?q.image:undefined)
      process.stdout.write(JSON.stringify({...state,...result})+'\n')
    }
    return
  }
  // A confirmed regular Chrome session never reports a Playwright test result.
  if(q.op==='manual-save'||q.op==='manual-once'){
    const current=await request({op:'status'})
    if(current.mode!=='manual'||!current.active)throw Error('Return to normal Google Chrome before confirming a manual test.')
    if(q.op==='manual-save')fs.writeFileSync(saved,'saved',{mode:0o600})
    process.stdout.write(JSON.stringify({...current,saved:active(),manual:true,tested:false})+'\n')
    return
  }
  let out
  try{out=await request(q)}catch(e){
    if(!['ENOENT','ECONNREFUSED'].includes(e.code))throw e
    if(q.op==='start'){
      const name='llm-deck-browser'
      try{execFileSync('systemd-run',['--user','--collect','--unit='+name,'--property=MemoryMax=1152M','--property=CPUQuota=95%','--property=UMask=0077','--property=TimeoutStopSec=15',process.execPath,__filename,'serve'],{stdio:'ignore'})}catch{}
      for(let i=0;i<130;i++){await wait(200);try{out=await request(q);break}catch{}}
      if(!out)throw Error('Browser startup failed. Check the user service on your Linux host.')
    }else if(['status','end','forget'].includes(q.op)){
      if(q.op==='forget'){fs.rmSync(saved,{force:true});clean()}
      out=hostStatus()
    }else throw Error('The browser session has ended. Connect again.')
  }
  process.stdout.write(JSON.stringify(out)+'\n')
}
main().catch(e=>{console.error(e.message.length>220?'Private Google Chrome could not start.':e.message);process.exitCode=1;setTimeout(()=>process.exit(1),40)})
