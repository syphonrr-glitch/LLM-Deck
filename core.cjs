'use strict'
const endpoints={groq:'https://api.groq.com/openai/v1',router:'https://openrouter.ai/api/v1',ollama:'http://127.0.0.1:11434/v1',studio:'http://127.0.0.1:1234/v1'}
function checkHost({host,user,key}){
  if(!/^[a-z0-9][\w.-]{0,250}$/i.test(host||'')||!/^[a-z_][\w.-]{0,62}$/i.test(user||'')||typeof key!=='string'||!key.trim()||/[\r\n\0]/.test(key))throw Error('Set your own SSH host, user and key file in Connection settings.')
}
function context(turns,budget=20000){
  const tail=[]
  let room=budget
  for(const m of [...turns].reverse()){
    if(!['user','assistant'].includes(m.role)||typeof m.content!=='string')continue
    if(room<m.content.length&&tail.length)break
    tail.unshift({role:m.role,content:m.content.slice(-room)})
    room-=m.content.length
    if(room<=0)break
  }
  if(tail.length<turns.length&&turns[0].role==='user')tail.unshift({role:'user',content:'Original request for context only: '+turns[0].content.slice(0,1200)})
  return tail
}
async function api({provider,model,key,turns=[],image,op,work,signal}){
  if(image||op==='vision'||turns.some(t=>typeof t?.content!=='string'))throw Error('Images are only available through ChatGPT.')
  if(!Object.hasOwn(endpoints,provider))throw Error('Select a provider first.')
  if(!key&&['groq','router'].includes(provider))throw Error('Connect this provider in the chat box first.')
  if(op!=='models'&&!model)throw Error('Choose a model in the chat box.')
  if(provider==='ollama'&&/(:cloud|-cloud)(:|$)/i.test(model||''))throw Error('Choose a locally installed model.')
  const headers={'Content-Type':'application/json'}
  if(key)headers.Authorization='Bearer '+key
  const call=async budget=>{
    let messages=context(turns,budget)
    if(work)messages.unshift({role:'system',content:'Produce a useful finished deliverable in Markdown. Identify assumptions and verification steps. You have no direct access to the computer. Never claim you ran a command or saved a file.'})
    // Only text can be passed to these provider endpoints.
    const url=endpoints[provider]+(op==='models'?'/models':'/chat/completions')
    const response=await fetch(url,{method:op==='models'?'GET':'POST',headers,body:op==='models'?undefined:JSON.stringify({model,messages,stream:false}),signal,redirect:'error'})
    const data=await response.json().catch(()=>({}))
    if(!response.ok){
      const msg=String(data.error?.message||data.message||'Request failed').slice(0,320)
      if(response.status===400&&budget>5000&&/context (length|window)|too many tokens/i.test(msg)&&turns.length>2&&turns.at(-1).content.length<=5000)return call(5000)
      if(response.status===429)throw Error('Usage limit reached. '+msg)
      throw Error('Provider returned '+response.status+'. '+msg)
    }
    if(op==='models')return (data.data||[]).map(m=>m.id).filter(id=>typeof id==='string'&&!(provider==='ollama'&&/(:cloud|-cloud)(:|$)/i.test(id))).sort()
    const result=data.choices?.[0]?.message?.content
    if(!result||typeof result!=='string')throw Error('The provider returned no text. Check the model and try again.')
    return result
  }
  return call(20000)
}
function checkChatTarget(op,path,offset=0){
  if(!['send','manual-send','open-chat'].includes(op))return
  if(!Number.isSafeInteger(offset)||offset<0)throw Error('Invalid message offset.')
  if(op!=='open-chat'&&path==='/')return
  if(typeof path!=='string'||!/^\/(?:g\/[\w-]+\/)?c\/[\w-]{6,120}$/.test(path))throw Error('Select a ChatGPT conversation first.')
}
module.exports={api,context,checkHost,endpoints,checkChatTarget}
