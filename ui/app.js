import RFB from '../node_modules/@novnc/novnc/core/rfb.js'
import {icon,paintLogo,formatText} from './design.js'
const $=id=>document.getElementById(id),{call}=window.deck
const names={chatgpt:'ChatGPT',groq:'Groq',router:'OpenRouter',ollama:'Ollama',studio:'LM Studio'}
const local=id=>id==='ollama'||id==='studio'
let prefs=await call('init'),threads=prefs.history,current,provider='chatgpt',working=false,busy=false,photo='',connected=false,testing=false,session=false,saved=false,rfb,channel,streamed=false
const remote=(op,text,image,path)=>call('remote',{op,text,image,path})
const button=(text,click)=>{let b=document.createElement('button');b.textContent=text;b.onclick=click;return b}
function say(s='',ok=false){$('notice').textContent=s;$('notice').hidden=!s;$('notice').className=ok?'ok':''}
const warn=e=>say(e.message||String(e))
let lastNotice='',lastSeen=0,manual=false,viewOpen=false,webThread=null,desktopVerified=false
const manualHint='Sign in on this page. Done sends “Reply with OK.” in a new chat and checks the answer.'
async function copy(text){
  if(!text)return $('prompt').focus()
  await call('copy',{text})
  say('Copied to the Windows clipboard.',true)
}
window.deck.notice(n=>{
  if(!connected||provider!=='chatgpt')return
  const key=JSON.stringify(n)
  if(key===lastNotice&&Date.now()-lastSeen<120000)return
  lastNotice=key;lastSeen=Date.now()
  const message={upload:'ChatGPT reported that image and file uploads are limited',storage:'ChatGPT storage is full',generation:'ChatGPT image generation is limited',quota:'ChatGPT usage limit reached',context:'This conversation is full'}[n.kind]
  if(!message)return
  say(message+(n.time?' until '+n.time:'')+'.')
  if(n.kind==='upload'&&photo)$('photoNote').textContent='ChatGPT reported an upload limit. Remove this image or try later.'
  if(n.canSave&&n.kind==='upload')$('notice').append(button('Save warning',async()=>{if(await call('saveNotice'))say('Saved the cropped warning.',true)}))
  $('notice').append(button('Dismiss',()=>say()))
})
window.addEventListener('unhandledrejection',e=>warn(e.reason))
function label(){return localStorage.getItem('account')||'ChatGPT account'}
for(const node of document.querySelectorAll('[data-icon]'))node.prepend(icon(node.dataset.icon))
function scheme(light){
  document.documentElement.classList.toggle('light',light)
  $('theme').replaceChildren(icon(light?'moon':'sun'))
  localStorage.setItem('theme',light?'light':'dark')
}
scheme(localStorage.getItem('theme')==='light')
$('theme').onclick=()=>scheme(!document.documentElement.classList.contains('light'))
function fold(value){
  document.body.classList.toggle('folded',value)
  localStorage.setItem('folded',String(value))
}
fold(localStorage.getItem('folded')==='true')
$('expand').onclick=()=>fold(false)
$('collapse').onclick=()=>fold(true)
$('quickNew').onclick=()=>$('fresh').click()
$('search').oninput=()=>historyList()
let webChats=[],historyLoading=null,historyEpoch=0,historyEnd=false,historyProblem='',opening='',blankReady=false
function resetHistory(){
  historyEpoch++;historyLoading=null;webChats=[];historyEnd=false;historyProblem='';opening='';blankReady=false
  if(current?.provider==='chatgpt')current=null
  webThread=null
}
function historyList(){
  const query=$('search').value.trim().toLowerCase()
  const matches=t=>(t.title||'').toLowerCase().includes(query)
  const entries=[]
  const web=[...webChats]
  if(webThread?.turns?.length&&!web.some(t=>t.path===webThread.path))web.unshift(webThread)
  const add=(heading,items,isWeb)=>{
    const visible=items.filter(matches)
    if(!visible.length)return
    const label=document.createElement('h4');label.textContent=heading;entries.push(label)
    for(const t of visible){
      const selected=isWeb?current?.provider==='chatgpt'&&current.path===t.path:t===current
      const loading=isWeb&&opening===t.path
      const b=button('',()=>{
        if(busy||testing||preparing)return
        if(isWeb)return openChat(t)
        if(photo||$('prompt').value.trim())return say('Finish or clear the draft before opening another chat.')
        current=t;select(t.provider);$('panel').hidden=true
      })
      const title=document.createElement('span')
      title.textContent=t.title||'Untitled chat'
      b.title=title.textContent
      b.append(icon(loading?'sync':t.pinned?'pin':'chat'),title)
      b.className=loading?'opening':selected?'on':''
      if(selected)b.setAttribute('aria-current','true')
      if(isWeb)b.dataset.remote='true'
      entries.push(b)
    }
  }
  $('sync').hidden=!connected
  $('sync').disabled=!!historyLoading||testing||busy
  $('sync').classList.toggle('loading',!!historyLoading)
  const status=opening?'Opening conversation…':historyLoading?(webChats.length?'Updating chats…':'Loading your chats…'):historyProblem
  $('syncStatus').textContent=status
  $('syncStatus').hidden=!connected||!status
  if(connected){
    add('Pinned',web.filter(t=>t.pinned),true)
    add('Recent',web.filter(t=>!t.pinned),true)
  }
  const empty=!entries.length&&!threads.some(matches)
  if(empty&&!historyLoading){
    const note=document.createElement('p')
    note.textContent=query?'No matching chats':connected?'No recent chats found.':'Your conversations will appear here.'
    entries.push(note)
  }
  if(connected&&!historyEnd&&webChats.length){
    const more=button('Load older chats',()=>syncHistory(true))
    more.prepend(icon('down'));more.className='more';more.id='older'
    more.disabled=!!historyLoading||busy||testing
    entries.push(more)
  }
  add('On this PC',threads,false)
  const scroll=$('list').scrollTop
  $('list').replaceChildren(...entries)
  $('list').scrollTop=scroll
}
function syncHistory(more=false){
  if(!connected||historyLoading||busy||opening)return historyLoading
  const epoch=historyEpoch
  historyProblem=''
  historyLoading=call('remote',{op:'chats',more}).then(data=>{
    if(epoch!==historyEpoch)return
    if(!Array.isArray(data.chats))throw Error('Update the LLM Deck helper on your server to load chats.')
    const combined=new Map()
    for(const chat of [...data.chats,...(more?webChats:[])]){
      if(typeof chat.path!=='string'||typeof chat.title!=='string'||combined.has(chat.path))continue
      combined.set(chat.path,{...chat,provider:'chatgpt'})
    }
    webChats=[...combined.values()]
    historyEnd=!!data.end
    const active=webChats.find(t=>t.path===webThread?.path)
    if(active){
      webThread.title=active.title;webThread.pinned=active.pinned
      if(current===webThread&&!viewOpen)$('pageTitle').textContent=active.title
    }
  }).catch(e=>{
    if(epoch===historyEpoch)historyProblem=e.message.includes('Update the')?e.message:'Couldn’t load chats. Use refresh to retry.'
  }).finally(()=>{
    if(epoch===historyEpoch){historyLoading=null;historyList()}
  })
  historyList()
  return historyLoading
}
$('sync').onclick=()=>syncHistory()
async function openChat(t,earlier=false){
  if(!connected||busy||testing||preparing)return
  if(!t.path||t.path==='/')return say('Refresh chat history to find this conversation.')
  if(!earlier&&(photo||$('prompt').value.trim())&&t.path!==current?.path)return say('Finish or clear the draft before switching conversations.')
  const epoch=historyEpoch
  testing=true;opening=t.path;$('panel').hidden=true;hideChrome();show();say()
  try{
    await historyLoading
    if(epoch!==historyEpoch)return
    const offset=earlier?t.turns.length:0
    const result=await call('remote',{op:'open-chat',path:t.path,offset})
    if(epoch!==historyEpoch)return
    if(result.path!==t.path||!Array.isArray(result.turns)||!result.turns.length)throw Error('Couldn’t verify this conversation. Refresh your chats and try again.')
    if(earlier&&result.total!==t.total)throw Error('This conversation changed. Select the title again to refresh it.')
    const root=$('messages'),distance=root.scrollHeight-root.scrollTop
    const turns=result.turns.map(m=>({role:m.role,content:m.content,model:'ChatGPT'}))
    webThread={provider:'chatgpt',path:t.path,title:result.title||t.title,pinned:t.pinned,earlier:result.earlier,total:result.total,turns:earlier?[...turns,...t.turns]:turns}
    current=webThread;provider='chatgpt'
    $('key').value='';$('model').value='';$('models').replaceChildren()
    render()
    if(earlier)root.scrollTop=root.scrollHeight-distance
  }catch(e){warn(e)}
  finally{
    testing=false;opening='';show()
    if(!earlier)$('prompt').focus()
  }
}
function grow(){
  const field=$('prompt')
  field.style.height='0px'
  field.style.height=Math.min(field.scrollHeight,148)+'px'
}
$('prompt').addEventListener('input',grow)
for(const item of document.querySelectorAll('[data-start]'))item.onclick=()=>{
  if(busy||testing)return
  const field=$('prompt')
  field.value=item.dataset.start+field.value
  field.focus();grow()
}
document.addEventListener('keydown',event=>{
  if(document.querySelector('dialog[open]')||document.body.classList.contains('web'))return
  if(event.key==='Escape'){$('panel').hidden=true;$('select').setAttribute('aria-expanded','false');$('prompt').focus()}
  if(event.ctrlKey&&event.key.toLowerCase()==='k'){event.preventDefault();fold(false);$('search').focus();$('search').select()}
  if(event.ctrlKey&&event.key.toLowerCase()==='n'){event.preventDefault();$('fresh').click()}
})
document.addEventListener('pointerdown',event=>{
  if(!event.target.closest('#panel,#select')){$('panel').hidden=true;$('select').setAttribute('aria-expanded','false')}
})
function show(){
  const online=provider==='chatgpt'&&session&&connected
  const web=provider==='chatgpt'&&session&&viewOpen
  document.body.classList.toggle('connected',online)
  $('toggleChrome').hidden=!online
  $('toggleChrome').replaceChildren(icon('chrome'),viewOpen?'Hide Chrome':'Show Chrome')
  $('pageTitle').textContent=web?(connected?'Browser view':'Connect ChatGPT'):current?.title||'New chat'
  $('identityLabel').textContent=connected?label():'Local workspace'
  $('avatar').textContent=connected?label().trim().slice(0,2).toUpperCase():'LD'
  document.body.classList.toggle('hasAccount',connected)
  document.body.classList.toggle('welcome',!web&&(!current||current.provider!==provider||!current.turns.length))
  $('quickNew').disabled=busy||testing
  $('work').disabled=busy||testing
  $('toggleChrome').disabled=busy||testing
  $('copyDraft').hidden=!online
  $('fresh').disabled=busy||testing
  $('select').disabled=busy||testing
  document.body.classList.toggle('web',web)
  document.body.classList.toggle('live',web&&connected)
  $('viewer').hidden=!web;$('messages').hidden=web;$('access').hidden=!web||connected
  $('compose').hidden=web&&!connected
  if(!busy)$('send').disabled=testing
  $('prompt').disabled=busy||testing
  $('state').textContent=connected?(saved?'Connected':'Temporary session'):session&&testing?'Connecting…':'On this PC'
  $('prompt').placeholder=working?'Describe the document you want to create…':online?'Ask anything or paste an image…':'Ask anything…'
  $('attach').disabled=busy||testing
  $('dropPic').disabled=busy||testing
  $('file').accept=(provider==='chatgpt'?'.png,.jpg,.jpeg,.webp,':'')+'.txt,.md,.csv,.json,.log,.js,.ts,.py,.html,.css,.xml,.yml,.yaml'
  const sendLabel=busy?(provider==='chatgpt'?'Sending…':'Stop'):provider==='chatgpt'&&!connected?'Connect ChatGPT':'Send'
  $('send').replaceChildren(sendLabel==='Send'?icon('send'):sendLabel)
  $('send').classList.toggle('round',sendLabel==='Send')
  $('send').setAttribute('aria-label',sendLabel)
  $('send').title=sendLabel
  $('connect').textContent=connected?(saved?'New ChatGPT chat':'Save account'):'Connect ChatGPT'
  $('connect').disabled=busy||testing
  $('end').disabled=busy||testing
  $('end').hidden=!session
  $('end').textContent=saved?'Forget account':'Disconnect'
  $('sessionLabel').textContent=connected?label()+(saved?' · Saved':' · Temporary'):'Private browser session'
  $('select').replaceChildren(icon('layers'),names[provider],icon('down'))
  $('select').setAttribute('aria-expanded',String(!$('panel').hidden))
  $('remoteTools').hidden=provider!=='chatgpt'
  $('apiTools').hidden=provider==='chatgpt'
  $('secrets').hidden=local(provider)
  $('key').placeholder=prefs.keys.includes(provider)?'Key saved on this PC':'API key'
  $('remove').hidden=!prefs.keys.includes(provider)
  $('oauth').hidden=provider!=='router'
  $('providers').replaceChildren(...Object.keys(names).map(id=>{const b=button(names[id],()=>select(id));b.className=id===provider?'on':'';return b}))
  historyList()
  requestAnimationFrame(grow)
}
function render(){
  show()
  const root=$('messages')
  root.replaceChildren()
  if(!current||current.provider!==provider||!current.turns.length){
    const empty=document.createElement('div');empty.className='empty'
    empty.innerHTML=paintLogo()+'<h1>What are we working on?</h1>'
    root.append(empty)
    return
  }
  if(current.provider==='chatgpt'&&current.earlier){
    const prev=button('Load earlier messages',()=>openChat(current,true))
    prev.id='earlier';prev.disabled=busy;root.append(prev)
  }
  for(const m of current.turns){
    const item=document.createElement('div');item.className='message '+(m.role==='user'?'question':'answer')
    if(m.role==='assistant'){const head=document.createElement('b');head.append(icon('layers'),m.model||'LLM Deck');item.append(head)}
    if(m.image&&m.role==='user'&&provider==='chatgpt'){
      const img=document.createElement('img')
      img.className='sentPic';img.alt='Image sent to ChatGPT';img.src=m.image
      if(m.content)img.style.marginBottom='8px'
      item.append(img)
    }
    item.append(m.role==='assistant'?formatText(m.content,copy):document.createTextNode(m.content))
    if(m.role==='assistant'){
      const row=document.createElement('div');row.className='row'
      row.append(button('Copy',()=>copy(m.content)),button('Save as file',async()=>{if(await call('export',{text:m.content}))say('File saved.',true)}))
      row.firstChild.prepend(icon('copy'));row.lastChild.prepend(icon('save'))
      item.append(row)
    }
    root.append(item)
  }
  if(busy&&provider==='chatgpt'){
    const wait=document.createElement('div')
    wait.className='message pending';wait.textContent='Waiting for ChatGPT…';root.append(wait)
  }
  root.scrollTop=root.scrollHeight
}
function select(id){
  if(busy||testing)return
  if(photo&&id!=='chatgpt'){$('panel').hidden=true;return say('Remove the image before switching. Only ChatGPT accepts images.')}
  const previous=provider
  if(previous!==id&&viewOpen)hideChrome()
  provider=id
  if(id==='chatgpt')current=webThread
  $('key').value='';$('models').replaceChildren();$('model').value=localStorage.getItem('model-'+id)||''
  if(current?.provider!==id)current=null
  if(previous!==id)say()
  render()
}
function detach(){
  const old=rfb;rfb=null;streamed=false;channel=null
  old?.disconnect()
  $('canvas').replaceChildren()
  call('hide').catch(()=>{})
}
function hideChrome(){
  viewOpen=false
  if(rfb)detach()
}
function ready(){
  connected=true
  hideChrome();current=webThread;render();syncHistory()
  $('prompt').focus()
}
$('toggleChrome').onclick=()=>{
  if(!connected||busy||testing)return
  $('panel').hidden=true
  if(viewOpen){hideChrome();blankReady=false;render();syncHistory();$('prompt').focus()}
  else{viewOpen=true;show();attach()}
}
$('copyDraft').onclick=()=>copy($('prompt').value)
function attach(){
  detach()
  const target=$('canvas');target.replaceChildren()
  $('loading').hidden=false;$('loading').textContent='Opening the private Google Chrome window…'
  let raw={binaryType:'arraybuffer',readyState:'open',protocol:'',onopen:null,onclose:null,onerror:null,onmessage:null,
    send:data=>window.deck.bytes(new Uint8Array(data)),
    close(){this.readyState='closed';this.onclose?.({wasClean:true})}}
  channel=raw
  window.deck.stream(data=>{
    if(channel===raw&&raw.readyState==='open')raw.onmessage?.({data:new Uint8Array(data).buffer})
  },()=>{if(channel===raw){raw.readyState='closed';raw.onclose?.({wasClean:false})}})
  const client=rfb=new RFB(target,raw,{shared:false})
  client.scaleViewport=true;client.background='#101417';client.showDotCursor=true
  client.addEventListener('connect',()=>{if(rfb===client){streamed=true;$('loading').hidden=true;$('done').disabled=false;client.focus()}})
  client.addEventListener('disconnect',()=>{
    if(rfb!==client)return
    streamed=false;viewOpen=false;connected=false;session=false;resetHistory();render()
    say('The private window closed. Use Connect ChatGPT to reopen it.')
  })
  call('view').catch(warn)
}
async function start(){
  if(!prefs.host.host){openHost();return}
  if(testing)return
  testing=true
  $('panel').hidden=true;say()
  session=true;connected=false;viewOpen=false;provider='chatgpt';show()
  $('confirmReply').hidden=true
  $('done').disabled=true;$('cancel').disabled=true
  $('loading').hidden=false;$('loading').textContent='Starting Google Chrome on '+prefs.host.host+'…'
  try{
    const r=await remote('start')
    saved=r.saved;manual=r.mode==='manual';connected=r.saved&&(r.tested||manual)
    $('hint').textContent=manual?manualHint:'Return to normal Google Chrome for a manual test.'
    $('retryLogin').hidden=manual
    $('phase').textContent='Sign in to ChatGPT'
    if(connected)ready()
    else{viewOpen=true;show();attach()}
  }catch(e){session=false;render();warn(e)}
  finally{testing=false;$('cancel').disabled=false;show();if(connected)$('prompt').focus()}
}
async function finish(){
  if(testing||!streamed)return
  if(!confirm('Reopen the private profile with Playwright and send “Reply with OK.” in a new chat? This can trigger site verification.'))return
  testing=true;$('done').disabled=true;$('auto').disabled=true;$('cancel').disabled=true;say()
  $('phase').textContent='Testing your connection…';$('hint').textContent='Checking sign-in and waiting for a ChatGPT reply.'
  try{
    const r=await remote('test')
    if(!r.tested)throw Error('Sign-in could not be verified.')
    manual=false;saved=r.saved;ready()
    if(!saved)askSave()
    else say('Connected. The test received a response.',true)
  }catch(e){warn(e);$('retryLogin').hidden=false}
  finally{testing=false;show();$('auto').disabled=false;$('done').disabled=false;$('cancel').disabled=false;$('phase').textContent='Sign in to ChatGPT';$('hint').textContent='If blocked, return to normal Google Chrome and check the reply yourself.'}
}
function askSave(){
  $('result').textContent=manual&&!desktopVerified?'Connected · Verified by you':'Connected · Test passed'
  $('account').value=localStorage.getItem('account')||''
  $('saveHint').textContent='Use once requires a fresh sign-in next time.'
  $('choice').showModal()
}
async function store(save){
  $('yes').disabled=$('no').disabled=true
  try{
    const r=await remote(manual?(save?'manual-save':'manual-once'):(save?'save':'once'))
    saved=r.saved
    if(save)localStorage.setItem('account',$('account').value.trim()||'My ChatGPT account')
    else localStorage.removeItem('account')
    $('choice').close();$('panel').hidden=true;show();$('prompt').focus()
    say(save?'Account saved. ChatGPT stays open on your server.':'Using this account until LLM Deck closes.',true)
  }catch(e){$('saveHint').textContent=e.message}
  finally{$('yes').disabled=$('no').disabled=false}
}
async function end(forget){
  if(forget&&!confirm('Close the private browser and remove the saved LLM Deck profile on your server?'))return
  await remote(forget?'forget':'end')
  if(forget)localStorage.removeItem('account')
  detach();session=false;connected=false;saved=false;resetHistory();viewOpen=false;desktopVerified=false
  if(provider==='chatgpt')current=null
  $('panel').hidden=true;render();say()
}
function openHost(){
  for(const k of ['host','user'])$(k).value=prefs.host[k]||''
  $('identity').value=prefs.host.key||''
  $('hostDialog').showModal()
}
$('choice').oncancel=e=>e.preventDefault()
$('settings').onclick=openHost
$('browse').onclick=async()=>{$('identity').value=await call('keyFile')||$('identity').value}
$('closeHost').onclick=()=>$('hostDialog').close()
$('saveHost').onclick=async()=>{
  const h={host:$('host').value.trim(),user:$('user').value.trim(),key:$('identity').value}
  try{await call('host',h);prefs.host=h;$('hostDialog').close();say('Connection settings saved.',true)}catch(e){$('hostHint').textContent=e.message}
}
$('yes').onclick=()=>store(true);$('no').onclick=()=>store(false)
$('auto').onclick=finish;$('cancel').onclick=()=>end(false)
$('done').onclick=async()=>{
  if(testing||!streamed)return
  if(!$('retryLogin').hidden)return say('Choose Normal Chrome before checking the connection.')
  testing=true;say()
  for(const id of ['auto','done','cancel','confirmReply'])$(id).disabled=true
  $('phase').textContent='Checking the ChatGPT reply…'
  try{
    const state=await remote('manual-test')
    if(!state.desktopVerified)throw Error('Check your test reply in Chrome.')
    desktopVerified=true;manual=true;saved=state.saved;ready()
    if(!saved)askSave()
    else say('Connected. ChatGPT replied OK.',true)
  }catch(e){
    $('confirmReply').hidden=false
    $('hint').textContent='Check the page. If you received an answer while signed in, you can confirm it yourself.'
    warn(e)
  }finally{
    testing=false;$('phase').textContent='Sign in to ChatGPT'
    for(const id of ['auto','done','cancel','confirmReply'])$(id).disabled=false
    show()
  }
}
$('confirmReply').onclick=async()=>{
  if(testing||!streamed||!confirm('Are you signed in and did you receive a test reply in Chrome?'))return
  const state=await remote('status')
  if(!state.active||state.mode!=='manual')return say('Choose Normal Chrome first.')
  desktopVerified=false;manual=true;saved=state.saved;ready()
  if(!saved)askSave()
}
$('retryLogin').onclick=async()=>{
  $('retryLogin').disabled=true
  try{await remote('manual');manual=true;$('retryLogin').hidden=true;$('hint').textContent=manualHint;say()}finally{$('retryLogin').disabled=false}
}
$('end').onclick=()=>end(saved)
$('connect').onclick=async()=>{
  if(!connected)return start()
  if(!saved)return askSave()
  return fresh()
}
async function fresh(){
  if(busy||testing)return
  if(($('prompt').value.trim()||photo)&&!confirm('Discard this unsent draft and start a new chat?'))return
  $('search').value=''
  if(provider==='chatgpt'&&connected){
    testing=true;show();say('Opening a new chat…',true)
    try{await historyLoading;await remote(manual?'manual-new':'new');blankReady=true;webThread=null;hideChrome()}
    catch(e){$('panel').hidden=true;return warn(e)}
    finally{testing=false;show()}
  }
  current=null;clearImage();$('prompt').value='';$('panel').hidden=true;render();say();$('prompt').focus()
  if(connected&&provider==='chatgpt')syncHistory()
}
$('fresh').onclick=fresh
$('select').onclick=()=>{$('panel').hidden=!$('panel').hidden;$('select').setAttribute('aria-expanded',String(!$('panel').hidden))}
$('closePanel').onclick=()=>{$('panel').hidden=true;$('select').setAttribute('aria-expanded','false')}
$('work').onclick=()=>{working=!working;$('work').setAttribute('aria-pressed',String(working));show();$('prompt').focus();say()}
$('store').onclick=async()=>{
  if(!$('key').value.trim())return say('Enter an API key first.')
  prefs.keys=await call('key',{id:provider,value:$('key').value})
  $('key').value='';show();say('Key saved with Windows encryption.',true)
}
$('remove').onclick=async()=>{prefs.keys=await call('key',{id:provider,value:''});show();say('Key removed from this PC.',true)}
$('oauth').onclick=async()=>{
  say('Approve OpenRouter in your browser.',true)
  await call('router');prefs.keys=(await call('init')).keys;show();say('OpenRouter connected.',true)
}
$('fetchModels').onclick=async()=>{
  const id=provider
  say('Checking available models…',true)
  const ids=await call('api',{op:'models',provider:id})
  if(id!==provider)return
  $('models').replaceChildren(...ids.map(id=>new Option(id,id)))
  if(!$('model').value&&ids.length===1)$('model').value=ids[0]
  $('model').focus()
  try{$('model').showPicker()}catch{}
  say(ids.length?ids.length+' models available. Select a model from the list.':'No installed models found.',true)
}
$('model').onchange=()=>localStorage.setItem('model-'+provider,$('model').value.trim())
let preparing=false
function clearImage(){
  photo=''
  $('attachment').hidden=true
  $('thumbnail').removeAttribute('src')
  $('picture').textContent=''
}
$('dropPic').onclick=()=>{clearImage();say();$('prompt').focus()}
async function addImage(f,pasted=false){
  $('panel').hidden=true
  if(provider!=='chatgpt')return say('Images are only available with ChatGPT. Choose ChatGPT to attach or paste an image.')
  if(busy||testing||preparing)return say('Wait for the current request before adding an image.')
  if(photo)return say('One image per message. Remove the current image before adding another.')
  if(!['image/jpeg','image/png','image/webp'].includes(f.type)||!f.size||f.size>11*1024*1024)return say('Choose a PNG, JPEG or WebP image under 11 MB.')
  preparing=true
  let bitmap
  try{
    bitmap=await createImageBitmap(f)
    if(bitmap.width*bitmap.height>24000000)throw Error('Choose a smaller image up to 24 megapixels.')
    const canvas=document.createElement('canvas')
    canvas.width=bitmap.width;canvas.height=bitmap.height
    canvas.getContext('2d').drawImage(bitmap,0,0)
    const image=canvas.toDataURL('image/png')
    if(!image.startsWith('data:image/png;base64,')||image.length>15379136)throw Error('The PNG is larger than 11 MB. Choose a smaller image.')
    if(provider!=='chatgpt'||busy||testing)return
    photo=image
    $('picture').textContent=pasted?'Pasted image':f.name
    $('photoNote').textContent='Only sent to ChatGPT when you press Send.'
    $('thumbnail').src=photo
    $('attachment').hidden=false
    $('prompt').focus();say()
  }catch(e){say(e.name==='InvalidStateError'?'This image could not be opened.':e.message)}
  finally{bitmap?.close();preparing=false}
}
document.addEventListener('paste',e=>{
  if($('compose').hidden||document.querySelector('dialog[open]')||e.target.closest('input,select,[contenteditable],#canvas'))return
  const files=[...(e.clipboardData?.files||[])].filter(f=>f.type.startsWith('image/'))
  if(!files.length)return
  e.preventDefault()
  if(files.length!==1)return say('Paste one image at a time.')
  addImage(files[0],true)
},true)
$('attach').onclick=()=>$('file').click()
$('file').onchange=async()=>{
  const f=$('file').files[0];$('file').value=''
  if(!f)return
  $('panel').hidden=true
  if(f.type.startsWith('image/'))return addImage(f)
  if(/\.(txt|md|csv|json|log|js|ts|py|html|css|xml|ya?ml)$/i.test(f.name)&&f.size<=50000){
    $('prompt').value+='\n\nFile: '+f.name+'\n'+await f.text();grow()
    say('File text added to your draft. Review it before sending.',true)
  }else say(provider==='chatgpt'?'Choose a text file under 50 KB, PNG, JPEG or WebP.':'Choose a text file under 50 KB. Only ChatGPT accepts images.')
}
async function sendMessage(){
  if(testing)return
  if(busy)return call('abort')
  if(provider==='chatgpt'&&!connected)return start()
  const text=$('prompt').value.trim(),model=$('model').value.trim()
  if(preparing)return say('Wait for the image preview.')
  if(photo&&provider!=='chatgpt')return say('Only ChatGPT accepts images.')
  if(!text&&!photo)return $('prompt').focus()
  if(provider==='chatgpt'&&text.length>59000)return say('Please shorten the message to 59,000 characters or fewer.')
  if(text.length>20000&&provider!=='chatgpt')return say('Please shorten this message to 20,000 characters or fewer.')
  if(provider!=='chatgpt'&&!model){$('panel').hidden=false;return say('Choose a model first.')}
  $('panel').hidden=true
  busy=true;show();$('prompt').disabled=true
  try{
    if(provider==='chatgpt'){
      $('send').disabled=true
      hideChrome();say()
      await historyLoading
      if(!webThread&&!blankReady){await remote(manual?'manual-new':'new');blankReady=true}
      webThread??={provider:'chatgpt',path:'/',turns:[],title:text.slice(0,64)||'Image'}
      current=webThread
      const prior=current.turns
      current.turns=[...prior,{role:'user',content:text,image:photo}];render()
      try{
        const r=await remote(manual?'manual-send':'send',(working?'Draft a complete Markdown document for this request.\n':'')+text,photo||undefined,current.path)
        if(typeof r.reply!=='string'||!r.reply)throw Error('Open Chrome to check the answer before retrying.')
        if(r.path&&r.path!=='/')current.path=r.path
        current.turns.push({role:'assistant',model:'ChatGPT',content:r.reply})
        current.total=(current.total||0)+2
        blankReady=false
        clearImage()
      }catch(e){current.turns=prior;if(!prior.length)webThread=current=null;throw e}
    }else{
      const id=provider
      localStorage.setItem('model-'+id,model)
      const turns=[...(current?.turns||[]),{role:'user',content:text}]
      say('Waiting for '+model+'…',true)
      const result=await call('api',{op:'chat',provider:id,model,turns,work:working})
      if(!current){current={title:text.slice(0,42),provider:id,turns:[]};threads.unshift(current)}
      current.turns=[...turns,{role:'assistant',model,content:result}]
      await call('history',threads);say()
    }
    $('prompt').value=''
  }catch(e){warn(e)}
  finally{busy=false;$('prompt').disabled=false;$('send').disabled=false;render();$('prompt').focus();if(connected&&provider==='chatgpt')syncHistory()}
}
$('send').onclick=sendMessage
$('prompt').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();sendMessage()}}
select(provider)
if(prefs.auto)start()
else if(prefs.host.host)remote('status').then(r=>{if(r.saved&&!session&&provider==='chatgpt'&&!$('prompt').value)start()}).catch(()=>{})
