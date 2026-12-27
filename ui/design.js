const paths={
  sync:'M4 11a8 8 0 0 1 13-5l3 3m0-5v5h-5M20 13a8 8 0 0 1-13 5l-3-3m0 5v-5h5',
  pin:'M15 3l6 6-3 1-4 5v4l-9-9h4l5-4ZM9.5 14.5 3 21',
  plus:'M12 5v14M5 12h14',
  pane:'M5 3.5h14A2.5 2.5 0 0 1 21.5 6v12a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 18V6A2.5 2.5 0 0 1 5 3.5ZM9 4v16',
  search:'M17 10.5a6.8 6.8 0 1 1-13.6 0 6.8 6.8 0 1 1 13.6 0ZM15.3 15.3l5.4 5.4',
  settings:'M10 3h4l.7 2.4 2.1 1.2 2.5-.6 2 3.6-1.8 1.7v2.3l1.8 1.6-2 3.5-2.5-.4-2.1 1.2-.7 2h-4l-.7-2-2.1-1.2-2.5.4-2-3.5 1.8-1.6v-2.3L2.7 9.6l2-3.6 2.5.6 2.1-1.2ZM15.2 12.3a3.2 3.2 0 1 1-6.4 0 3.2 3.2 0 1 1 6.4 0Z',
  sun:'M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0ZM12 1.7v2.1M12 20.2v2.1M1.7 12h2M20.3 12h2M4.7 4.7l1.5 1.5M17.8 17.8l1.5 1.5M4.7 19.3l1.5-1.5M17.8 6.2l1.5-1.5',
  moon:'M20.8 14A9.1 9.1 0 0 1 10 3.2 9.1 9.1 0 1 0 20.8 14Z',
  chrome:'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM3 9h18M6.5 6.5h.1M9.5 6.5h.1',
  chat:'M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H9l-5.5 3 .8-4.2A3 3 0 0 1 3 15V7a3 3 0 0 1 3-3Z',
  clip:'m20.4 11.9-8.6 8.5a6 6 0 1 1-8.5-8.5L13 2.8a4 4 0 0 1 5.6 5.6l-9.3 9.2a2 2 0 1 1-2.8-2.8l8.4-8.3',
  work:'M5 7h14q2 0 2 2v9q0 2-2 2H5q-2 0-2-2V9q0-2 2-2ZM8.5 7V5q0-2 2-2h3q2 0 2 2v2M3 12q9 4 18 0M12 13v2.5',
  copy:'M10 8.5h9A1.5 1.5 0 0 1 20.5 10v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 8.5 19v-9A1.5 1.5 0 0 1 10 8.5ZM5 15H4q-1 0-1-1V5q0-2 2-2h9q1 0 1 1v1',
  down:'m6.5 9 5.5 5.5L17.5 9',
  send:'M12 20V4M5.5 10.5 12 4l6.5 6.5',
  x:'M6 6l12 12M6 18 18 6',
  pen:'m4 16 12-12q1.5-1.5 3.2 0l.8.8q1.5 1.7 0 3.2L8 20l-5 1ZM14 6l4 4M4 16l4 4',
  code:'M7 7 2 12l5 5M17 7l5 5-5 5M14 4l-4 16',
  bulb:'M9 17c0-4-3.5-4-3.5-8.5A6.5 6.5 0 0 1 12 2a6.5 6.5 0 0 1 6.5 6.5C18.5 13 15 13 15 17ZM10 20.5h4',
  list:'m2.5 6 1.8 1.7L7 4.4M11 6h10M11 12h10M11 18h10M3 12h3M3 18h3',
  save:'M12 3v12m-5-5 5 5 5-5M4 16v3q0 1.5 1.5 1.5h13Q20 20.5 20 19v-3',
  edit:'M11 4H6q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-5M17 3a2.8 2.8 0 0 1 4 4l-9 9-5 1 1-5Z',
  layers:'m2 7 10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  sparkle:'M10 4q1 9 8 9-7 0-8 8-1-8-8-8 7 0 8-9ZM19 2v6m-3-3h6'
}
export function icon(id){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true')
  const path=document.createElementNS(svg.namespaceURI,'path')
  path.setAttribute('d',paths[id]);svg.append(path)
  return svg
}
export function paintLogo(){
  const w=760,h=156
  let lines=''
  for(let i=0;i<23;i++){
    const y=47+i*2.8
    lines+='<path opacity="'+(0.12+0.32*Math.sin(i/22*Math.PI))+'" d="M0 '+(y+47)+' C135 '+(90-i*1.5)+' 167 '+(y-69)+' 282 '+(y+6)+' S423 '+(y+31)+' 498 '+(y-2)+' S623 '+(89-i*2.6)+' 760 '+(y+31)+'"/>'
  }
  return `<svg class="illustration" viewBox="0 0 ${w} ${h}" aria-hidden="true">
    <defs>
      <linearGradient id="waves"><stop stop-color="#51b7cd" stop-opacity="0"/><stop offset=".25" stop-color="#43d9ca"/><stop offset=".57" stop-color="#8ff7db"/><stop offset=".79" stop-color="#4da8d1"/><stop offset="1" stop-color="#5983ff" stop-opacity="0"/></linearGradient>
      <linearGradient id="top" x1=".15" y1="0" x2=".78" y2=".92"><stop stop-color="#c5ffed"/><stop offset=".46" stop-color="#6ff4d2"/><stop offset="1" stop-color="#26b99a"/></linearGradient>
      <linearGradient id="under"><stop stop-color="#166b67"/><stop offset=".49" stop-color="#53e4c4"/><stop offset=".53" stop-color="#25957f"/><stop offset="1" stop-color="#104e54"/></linearGradient>
      <linearGradient id="lower"><stop stop-color="#1a4449"/><stop offset=".52" stop-color="#26756d"/><stop offset="1" stop-color="#10272f"/></linearGradient>
      <path id="slab" d="M333 65Q328 62 334 59L375 39Q380 36 385 39L426 59Q432 62 427 65L385 86Q380 88 375 86Z"/>
      <path id="edge" d="M331.4 62.2Q331 64 335 66L375 86Q380 88 385 86L425 66Q429 64 428.6 62.2V68Q429 70 426 71L385 91Q380 94 375 91L334 71Q331 69 331.4 68Z"/>
    </defs>
    <g fill="none" stroke="url(#waves)" stroke-width=".9">${lines}</g>
    <g transform="translate(0 33)"><use href="#edge" fill="url(#under)"/><use href="#slab" fill="url(#lower)" stroke="#45a69b"/></g>
    <g transform="translate(0 16)"><use href="#edge" fill="url(#under)"/><use href="#slab" fill="url(#lower)" stroke="#64e2c8"/></g>
    <use href="#edge" fill="url(#under)"/><use href="#slab" fill="url(#top)" stroke="#baffec"/>
    <g fill="#8eead4"><path d="M446 30q1 9 8 10-7 1-8 10-1-9-8-10 7-1 8-10"/><path d="M315 98q.5 6 6 7-5.5.5-6 7-1-6.5-6-7 5-.5 6-7"/><circle cx="327" cy="34" r="2"/><circle cx="465" cy="87" r="1.6"/><circle cx="298" cy="55" r="1.2"/></g>
  </svg>`
}
export function formatText(text,copy){
  const frag=document.createDocumentFragment()
  const parts=text.split(/\x60\x60\x60([^\n\x60]*)\n([\s\S]*?)\x60\x60\x60/g)
  for(let i=0;i<parts.length;i+=3){
    const body=document.createElement('div');body.className='response'
    for(const token of parts[i].split(/(\*\*[^*\n]+\*\*|\x60[^\x60\n]+\x60|^#{1,4} .+$)/gm)){
      if(!token)continue
      const kind=token.startsWith('**')&&token.endsWith('**')?'strong':token.startsWith(String.fromCharCode(96))&&token.endsWith(String.fromCharCode(96))?'code':/^#{1,4} /.test(token)?'b':''
      if(!kind){body.append(document.createTextNode(token));continue}
      const el=document.createElement(kind)
      el.textContent=kind==='b'?token.replace(/^#+ /,''):kind==='code'?token.slice(1,-1):token.slice(2,-2)
      body.append(el)
    }
    frag.append(body)
    if(i+2<parts.length){
      const pre=document.createElement('pre'),bar=document.createElement('div'),btn=document.createElement('button')
      btn.textContent='Copy code';btn.onclick=()=>copy(parts[i+2])
      bar.append(parts[i+1].trim().slice(0,48)||'Code',btn)
      const code=document.createElement('code');code.textContent=parts[i+2].trimEnd()
      pre.append(bar,code);frag.append(pre)
    }
  }
  return frag
}
