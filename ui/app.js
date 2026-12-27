import RFB from '../node_modules/@novnc/novnc/core/rfb.js'
const $=id=>document.getElementById(id),{call}=window.deck
const names={chatgpt:'ChatGPT',groq:'Groq',router:'OpenRouter',ollama:'Ollama',studio:'LM Studio'}
const local=id=>id==='ollama'||id==='studio'
let prefs=await call('init'),threads=prefs.history,current,provider='chatgpt',working=false,busy=false,photo='',connected=false,testing=false,session=false,saved=false,rfb,channel,streamed=false
const remote=(op,text)=>call('remote',{op,text})
const button=(text,click)=>{let b=document.createElement('button');b.textContent=text;b.onclick=click;return b}
function say(s='',ok=false){$('notice').textContent=s;$('notice').hidden=!s;$('notice').className=ok?'ok':''}
const warn=e=>say(e.message||String(e))
let lastNotice='',lastSeen=0,manual=false
const manualHint='Send a test directly on the page. When you see a reply in your signed-in chat, click Done.'
window.deck.notice(n=>{
  if(!connected||provider!=='chatgpt')return
  const key=JSON.stringify(n)
  if(key===lastNotice&&Date.now()-lastSeen<120000)return
  lastNotice=key;lastSeen=Date.now()
  const message={upload:'ChatGPT reported that image and file uploads are limited',storage:'ChatGPT storage is full',generation:'ChatGPT image generation is limited',quota:'ChatGPT usage limit reached',context:'This conversation is full'}[n.kind]
  if(!message)return
  say(message+(n.time?' until '+n.time:'')+'.')
  if(n.kind==='upload')$('notice').append(button('Read image instead',()=>$('attach').click()))
  if(n.canSave&&n.kind==='upload')$('notice').append(button('Save warning',async()=>{if(await call('saveNotice'))say('Saved the cropped warning.',true)}))
  $('notice').append(button('Dismiss',()=>say()))
})
window.addEventListener('unhandledrejection',e=>warn(e.reason))
function label(){return localStorage.getItem('account')||'ChatGPT account'}
function show(){
  const web=provider==='chatgpt'&&session
  document.body.classList.toggle('web',web)
  document.body.classList.toggle('live',web&&connected)
  $('viewer').hidden=!web;$('messages').hidden=web;$('access').hidden=!web||connected
  $('compose').hidden=web&&!connected
  $('state').textContent=web?(connected?(manual?'Google Chrome · ':'Connected · ')+label():'Google Chrome · '+prefs.host.host):'On this PC'
  $('prompt').placeholder=web&&manual?'Chat directly above, or prepare a draft here':'Message LLM Deck'
  $('send').textContent=busy?(provider==='chatgpt'?'Sending…':'Stop'):provider==='chatgpt'&&!connected?'Connect ChatGPT':'Send ↑'
  $('connect').textContent=connected?(saved?'New ChatGPT chat':'Save account'):'Connect ChatGPT'
  if(web&&manual&&connected){
    $('send').textContent='Copy draft'
    if(saved)$('connect').textContent='Return to chat'
  }
  $('end').hidden=!session
  $('end').textContent=saved?'Forget account':'Disconnect'
  $('sessionLabel').textContent=connected?label()+(saved?' · Saved':' · Temporary'):'Private browser session'
  $('select').textContent=names[provider]+'　⌄'
  $('remoteTools').hidden=provider!=='chatgpt'
  $('apiTools').hidden=provider==='chatgpt'
  $('secrets').hidden=local(provider)
  $('key').placeholder=prefs.keys.includes(provider)?'Key saved on this PC':'API key'
  $('remove').hidden=!prefs.keys.includes(provider)
  $('oauth').hidden=provider!=='router'
  $('providers').replaceChildren(...Object.keys(names).map(id=>{const b=button(names[id],()=>select(id));b.className=id===provider?'on':'';return b}))
  $('list').replaceChildren(...threads.map(t=>{const b=button(t.title,()=>{if(busy)return;current=t;select(t.provider);$('panel').hidden=true;render()});b.className=t===current&&provider===t.provider?'on':'';return b}))
}
function render(){
  show()
  const root=$('messages')
  root.replaceChildren()
  if(!current||current.provider!==provider||!current.turns.length){
    const empty=document.createElement('div');empty.className='empty'
    empty.innerHTML='<img src="icon.png" alt=""><h1>What are we working on?</h1><p></p>'
    empty.querySelector('p').textContent=provider==='chatgpt'?'Sign in to ChatGPT on your own server, or choose another model below.':'Attach a file, ask a question or use Work to draft a document.'
    root.append(empty)
    return
  }
  for(const m of current.turns){
    const item=document.createElement('div');item.className='message '+(m.role==='user'?'question':'answer')
    if(m.role==='assistant'){const head=document.createElement('b');head.textContent=m.model||'LLM Deck';item.append(head)}
    item.append(document.createTextNode(m.content))
    if(m.role==='assistant'){
      const row=document.createElement('div');row.className='row'
      row.append(button('Copy',async()=>{await navigator.clipboard.writeText(m.content);say('Copied.',true)}),button('Save as file',async()=>{if(await call('export',{text:m.content}))say('File saved.',true)}))
      item.append(row)
    }
    root.append(item)
  }
  root.scrollTop=root.scrollHeight
}
function select(id){
  if(busy)return
  const previous=provider
  provider=id
  $('key').value='';$('models').replaceChildren();$('model').value=localStorage.getItem('model-'+id)||''
  if(current?.provider!==id)current=null
  if(previous!==id)say()
  render()
}
function detach(){
  const old=rfb;rfb=null;streamed=false
  old?.disconnect()
  call('hide').catch(()=>{})
}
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
    streamed=false;connected=false;session=false;render()
    say('The private window closed. Use Connect ChatGPT to reopen it.')
  })
  call('view').catch(warn)
}
async function start(){
  if(!prefs.host.host){openHost();return}
  if(testing)return
  testing=true
  $('panel').hidden=true;say()
  session=true;connected=false;provider='chatgpt';show()
  $('done').disabled=true;$('cancel').disabled=true
  $('loading').hidden=false;$('loading').textContent='Starting Google Chrome on '+prefs.host.host+'…'
  try{
    const r=await remote('start')
    saved=r.saved;manual=r.mode==='manual';connected=r.saved&&(r.tested||manual)
    $('hint').textContent=manual?manualHint:'Return to normal Google Chrome for a manual test.'
    $('retryLogin').hidden=manual
    $('phase').textContent='Sign in to ChatGPT'
    show();attach()
  }catch(e){session=false;render();warn(e)}
  finally{testing=false;$('cancel').disabled=false}
}
async function finish(){
  if(testing||!streamed)return
  if(!confirm('Reopen the private profile with Playwright and send “Reply with OK.” in a new chat? This can trigger site verification.'))return
  testing=true;$('done').disabled=true;$('auto').disabled=true;$('cancel').disabled=true;say()
  $('phase').textContent='Testing your connection…';$('hint').textContent='Checking sign-in and waiting for a ChatGPT reply.'
  try{
    const r=await remote('test')
    if(!r.tested)throw Error('Sign-in could not be verified.')
    manual=false;connected=true;saved=r.saved;show()
    if(!saved)askSave()
    else say('Connected. The test received a response.',true)
  }catch(e){warn(e);$('retryLogin').hidden=false}
  finally{testing=false;$('auto').disabled=false;$('done').disabled=false;$('cancel').disabled=false;$('phase').textContent='Sign in to ChatGPT';$('hint').textContent='If blocked, return to normal Google Chrome and check the reply yourself.'}
}
function askSave(){
  $('result').textContent=manual?'Connected · Verified by you':'Connected · Test passed'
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
    $('choice').close();$('panel').hidden=true;show()
    say(save?'Account saved. ChatGPT stays open on your server.':'Using this account until LLM Deck closes.',true)
  }catch(e){$('saveHint').textContent=e.message}
  finally{$('yes').disabled=$('no').disabled=false}
}
async function end(forget){
  if(forget&&!confirm('Close the private browser and remove the saved LLM Deck profile on your server?'))return
  await remote(forget?'forget':'end')
  if(forget)localStorage.removeItem('account')
  detach();session=false;connected=false;saved=false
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
  if(!confirm('Are you signed in and did your test chat receive a reply? Only confirm if you checked it in Google Chrome.'))return
  const state=await remote('status')
  if(!state.active||state.mode!=='manual'){
    $('retryLogin').hidden=false
    return say('Select Normal Chrome first, then verify the reply manually.')
  }
  manual=true;connected=true;saved=state.saved;show()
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
  if(manual){$('panel').hidden=true;rfb?.focus();return}
  await remote('new');$('panel').hidden=true
}
$('fresh').onclick=()=>{if(!busy){current=null;$('prompt').value='';$('panel').hidden=true;render();say()}}
$('select').onclick=()=>{$('panel').hidden=!$('panel').hidden}
$('closePanel').onclick=()=>$('panel').hidden=true
$('work').onclick=()=>{working=!working;$('work').setAttribute('aria-pressed',String(working));say(working?'Work drafts a complete Markdown document. Review before saving.':'',true)}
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
async function models(image=false){
  const id=image?$('reader').value:provider
  const field=image?'visionModel':'model', list=image?'visions':'models'
  say('Checking available models…',true)
  const ids=await call('api',{op:'models',provider:id})
  if(id!==(image?$('reader').value:provider))return
  $(list).replaceChildren(...ids.map(id=>new Option(id,id)))
  if(!$(field).value&&ids.length===1)$(field).value=ids[0]
  $(field).focus()
  try{$(field).showPicker()}catch{}
  say(ids.length?ids.length+' models available. '+(image?'Choose a model with image input.':'Select a model from the list.'):'No installed models found.',true)
}
$('fetchModels').onclick=()=>models()
$('fetchVisions').onclick=()=>models(true)
$('model').onchange=()=>localStorage.setItem('model-'+provider,$('model').value.trim())
function privacy(){
  const id=$('reader').value
  $('privacy').textContent=local(id)?'Use a locally loaded vision model. Check the description before you send it.':'Read image sends only this picture to '+names[id]+'. Charges may apply. Review the description before sending.'
  $('visionModel').value=localStorage.getItem('vision-'+id)||localStorage.getItem('model-'+id)||''
  $('visions').replaceChildren()
}
$('reader').onchange=privacy
$('attach').onclick=()=>$('file').click()
$('file').onchange=async()=>{
  const f=$('file').files[0];$('file').value=''
  if(!f)return
  $('panel').hidden=true
  if(['image/jpeg','image/png','image/webp'].includes(f.type)){
    if(f.size>11*1024*1024)return say('Choose an image under 11 MB.')
    const reader=new FileReader()
    reader.onload=()=>{photo=reader.result;$('vision').hidden=false;$('picture').textContent=f.name;privacy()}
    reader.readAsDataURL(f)
  }else if(/\.(txt|md|csv|json|log|js|ts|py|html|css|xml|ya?ml)$/i.test(f.name)&&f.size<=50000){
    $('prompt').value+='\n\nFile: '+f.name+'\n'+await f.text()
    say('File text added to your draft. Review it before sending.',true)
  }else say('Choose a text file under 50 KB, PNG, JPG or WebP.')
}
$('dropPic').onclick=()=>{photo='';$('vision').hidden=true}
$('decode').onclick=async()=>{
  const id=$('reader').value,model=$('visionModel').value.trim(),image=photo
  if(!model)return say('Choose a vision model first.')
  if(!local(id)&&!confirm('Send this image to '+names[id]+' for a description?'))return
  localStorage.setItem('vision-'+id,model);$('decode').disabled=true;say('Reading image…',true)
  try{
    const result=await call('api',{op:'vision',provider:id,model,image})
    if(photo!==image)return
    $('prompt').value+='\n\nImage description ('+model+'):\n'+result
    $('dropPic').click();say('Description added. Review the text before sending.',true)
  }finally{$('decode').disabled=false}
}
async function sendMessage(){
  if(busy)return call('abort')
  if(provider==='chatgpt'&&!connected)return start()
  const text=$('prompt').value.trim(),model=$('model').value.trim()
  if(photo)return say('Read or remove the image first.')
  if(!text)return $('prompt').focus()
  if(provider==='chatgpt'&&manual){
    await navigator.clipboard.writeText(text)
    return say('Draft copied to this PC. Chat directly in the Google Chrome window. Clipboard sync is off.',true)
  }
  if(text.length>20000&&provider!=='chatgpt')return say('Please shorten this message to 20,000 characters or fewer.')
  if(provider!=='chatgpt'&&!model){$('panel').hidden=false;return say('Choose a model first.')}
  $('panel').hidden=true
  busy=true;show();$('prompt').disabled=true
  try{
    if(provider==='chatgpt'){
      $('send').disabled=true
      await remote('send',(working?'Draft a complete Markdown document for this request.\n':'')+text)
      say()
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
  finally{busy=false;$('prompt').disabled=false;$('send').disabled=false;render();$('prompt').focus()}
}
$('send').onclick=sendMessage
$('prompt').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();sendMessage()}}
select(provider)
if(prefs.auto)start()
else if(prefs.host.host)remote('status').then(r=>{if(r.saved&&!session&&provider==='chatgpt'&&!$('prompt').value)start()}).catch(()=>{})
