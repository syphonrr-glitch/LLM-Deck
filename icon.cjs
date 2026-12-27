const {PNG}=require('pngjs'),fs=require('node:fs')
;(async()=>{
const size=256,bitmap=new PNG({width:size,height:size})
for(let i=0;i<size;i++)for(let j=0;j<size;j++){
  const x=Math.abs(i-128),y=j
  const edge=Math.hypot(Math.max(0,x-70),Math.max(0,Math.abs(y-128)-70))
  const band=[80,124,168].some(c=>x<91&&Math.abs(y-c-x*.46)<11)
  const top= Math.abs(y-80)+x*.46<=50
  const col=band||top?[Math.round(82+j/4),228,191]:[14,29,32]
  bitmap.data.set([...col,Math.round(255*Math.min(1,Math.max(0,55-edge)))],4*(i+j*size))
}
fs.writeFileSync('ui/icon.png',PNG.sync.write(bitmap))
const {default:toIco}=await import('png-to-ico')
fs.writeFileSync('ui/icon.ico',await toIco('ui/icon.png'))
})()
