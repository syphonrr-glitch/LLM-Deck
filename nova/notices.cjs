'use strict'
// Only classify visible service notices. Never use the contents of chat turns.
function classify(message){
  const t=message.replace(/\s+/g,' ').trim()
  if(!t||t.length>640)return null
  if(/context window full|chat memory full|maximum length for this conversation|conversation is too long/i.test(t))return {kind:'context'}
  if(/storage (is )?full|storage limit/i.test(t))return {kind:'storage'}
  if(!/(reached|exceeded|limit|out of|try again|not support|unavailable|no more|can't upload)/i.test(t))return null
  const time=t.match(/(?:after|until|at|again)\s+((?:(?:today|tomorrow)(?: at)?\s+)?\d{1,2}:\d{2}(?:\s?[ap]m)?)/i)?.[1]||''
  if(/upload|attach(?:ment)?|file limit/i.test(t))return {kind:'upload',time}
  if(/image generation|creat(?:e|ing) images|generat(?:e|ing) images/i.test(t))return {kind:'generation',time}
  if(/message limit|usage limit|plan limit/i.test(t))return {kind:'quota',time}
  return null
}
module.exports={classify}
