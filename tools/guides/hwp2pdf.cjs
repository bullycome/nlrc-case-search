// node hwp2pdf.cjs <in.hwp> <out.pdf>
const {chromium}=require('playwright'),fs=require('fs'),http=require('http'),path=require('path');
(async()=>{
 const R=path.join(__dirname,'node_modules/@rhwp/core');
 const srv=http.createServer((q,s)=>{const u=q.url;if(u==='/'){s.setHeader('content-type','text/html');return s.end('<!doctype html><meta charset=utf-8><body></body>')}
  if(u.startsWith('/in')){return s.end(fs.readFileSync(decodeURIComponent(u.slice(4))))}
  s.setHeader('content-type',u.endsWith('.js')?'text/javascript':'application/wasm');s.end(fs.readFileSync(R+u))}).listen(0);
 const P=srv.address().port,b=await chromium.launch(),p=await b.newPage();p.on('pageerror',e=>console.log('ERR',e.message));
 for(let a=2;a<process.argv.length;a+=2){const [i,o]=[process.argv[a],process.argv[a+1]];
 await p.goto(`http://localhost:${P}/`);
 try{const n=await p.evaluate(async f=>{let c=document.createElement('canvas').getContext('2d'),l='';globalThis.measureTextWidth=(a,t)=>{if(a!==l){c.font=a;l=a}return c.measureText(t).width};
  const m=await import('/rhwp.js');await m.default({module_or_path:'/rhwp_bg.wasm'});const d=new m.HwpDocument(new Uint8Array(await(await fetch('/in/'+encodeURIComponent(f))).arrayBuffer()));const n=d.pageCount();let h='';let sz=new Set();
  for(let k=0;k<n;k++){const s=d.renderPageSvg(k);const w=/width="([\d.]+)[^"]*"\s+height="([\d.]+)/.exec(s)||[0,794,1123];sz.add(w[1]+'x'+w[2]);h+=`<div style="page:p${Math.round(w[1])}x${Math.round(w[2])};width:${w[1]}px;height:${w[2]}px;overflow:hidden;break-after:page">${s.replace(/<\?xml[^>]*>/,'')}</div>`}
  const st=[...sz].map(z=>{const[a,b]=z.split('x');return`@page p${Math.round(a)}x${Math.round(b)}{size:${a}px ${b}px;margin:0}`}).join('');
  document.body.innerHTML='<style>body{margin:0}svg{display:block}'+st+'</style>'+h;await document.fonts.ready;return[n,[...sz]]},i);
 await p.pdf({path:o,preferCSSPageSize:true,printBackground:true});console.log(path.basename(i),JSON.stringify(n),(fs.statSync(o).size/1e6).toFixed(1))}catch(e){console.log(path.basename(i),'FAIL',String(e.message).slice(0,200))}}
 await b.close();srv.close()})()
