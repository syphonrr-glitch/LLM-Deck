const test=require('node:test')
const assert=require('node:assert/strict')
const {api,checkHost,context,checkChatTarget}=require('../core.cjs')
test('history navigation only accepts conversation paths and nonnegative offsets',()=>{
  for(const p of ['/c/12345678','/g/g-123abc/c/abcd-0123'])assert.doesNotThrow(()=>checkChatTarget('open-chat',p,40))
  for(const p of ['/','/auth/login','/local/123456','/c/12345678?x=1','https://example.org/c/12345678','/c/../12345678','//external','',null])assert.throws(()=>checkChatTarget('open-chat',p))
  for(const offset of [-2,0.7,'2'])assert.throws(()=>checkChatTarget('open-chat','/c/12345678',offset))
})
test('chat sends require a selected target or an explicit new chat',()=>{
  for(const op of ['send','manual-send']){
    assert.throws(()=>checkChatTarget(op,undefined))
    assert.doesNotThrow(()=>checkChatTarget(op,'/'))
    assert.doesNotThrow(()=>checkChatTarget(op,'/c/12345678'))
  }
})
const {classify}=require('../nova/notices.cjs')
test('distinguishes storage, uploads, generation and conversation limits',()=>{
  assert.deepEqual(classify('You’ve reached your file upload limit. Try again after 6:32 PM.'),{kind:'upload',time:'6:32 PM'})
  assert.deepEqual(classify('Image generation limit reached'),{kind:'generation',time:''})
  assert.equal(classify('Storage full. Remove files to resume uploads.').kind,'storage')
  assert.equal(classify('Context window full').kind,'context')
  assert.equal(classify('ChatGPT can make mistakes'),null)
  assert.equal(classify('Upload complete'),null)
})
test('SSH fields disallow flags and shell payloads',()=>{
  const opts={host:'server.home',user:'me',key:'C:/example'}
  assert.doesNotThrow(()=>checkHost(opts))
  for(const host of ['-oProxyCommand=x','foo;cmd','a b',''])assert.throws(()=>checkHost({...opts,host}))
})
test('history is bounded and keeps the most recent turn',()=>{
  const list=Array.from({length:18},(_,i)=>({role:i%2?'assistant':'user',content:'Turn '+i+' '+('x'.repeat(999))}))
  const got=context(list,4500)
  assert.match(got[0].content,/Turn 0/);assert.match(got.at(-1).content,/Turn 17/)
  assert.equal(list.length,18);assert.ok(got.length<list.length)
})
test('no requests for missing keys, unknown hosts, or Ollama cloud models',async()=>{
  await assert.rejects(api({provider:'groq',model:'x'}),/Connect/)
  await assert.rejects(api({provider:'constructor',model:'x'}),/provider/)
  await assert.rejects(api({provider:'ollama',model:'x:cloud'}),/locally/)
})
test('only ChatGPT may receive images, even when a provider has an API key',async t=>{
  const calls=t.mock.method(global,'fetch',async()=>{throw Error('Unexpected network request')})
  for(const provider of ['groq','router','ollama','studio']){
    const base={provider,model:'v',key:'dummy',turns:[]}
    await assert.rejects(api({...base,image:'data:image/png;base64,YWJj'}),/only available through ChatGPT/)
    await assert.rejects(api({...base,op:'vision'}),/only available through ChatGPT/)
    await assert.rejects(api({...base,turns:[{role:'user',content:[{type:'image_url'}]}]}),/only available through ChatGPT/)
  }
  assert.equal(calls.mock.calls.length,0)
})
test('a rate limit pauses the request and does not switch provider',async t=>{
  const calls=t.mock.method(global,'fetch',async()=>Response.json({error:{message:'try later'}},{status:429}))
  await assert.rejects(api({provider:'router',model:'x',key:'dummy',turns:[]}),/limit/)
  assert.equal(calls.mock.calls.length,1)
})
test('a context error gets one bounded retry',async t=>{
  const calls=t.mock.method(global,'fetch',async()=>Response.json({error:{message:'maximum context length'}},{status:400}))
  await assert.rejects(api({provider:'studio',model:'test',turns:Array(4).fill({role:'user',content:'x'.repeat(3800)})}),/context/)
  assert.equal(calls.mock.calls.length,2)
})
