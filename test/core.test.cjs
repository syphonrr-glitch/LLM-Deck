const test=require('node:test')
const assert=require('node:assert/strict')
const {api,checkHost,context}=require('../core.cjs')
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
test('one reviewed image and no conversation sent to reader',async t=>{
  t.mock.method(global,'fetch',async(url,options)=>{
    assert.equal(url,'http://127.0.0.1:11434/v1/chat/completions')
    const payload=JSON.parse(options.body)
    assert.equal(payload.messages.length,1);assert.equal(payload.messages[0].content[1].type,'image_url')
    assert.ok(!options.body.includes('previous detail'))
    return Response.json({choices:[{message:{content:'a test'}}]})
  })
  const got=await api({provider:'ollama',model:'v',turns:[{role:'user',content:'previous detail'}],image:'data:image/png;base64,YWJj'})
  assert.equal(got,'a test')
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
