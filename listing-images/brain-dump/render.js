// node render.js  ->  brain-dump.png (2000x2000)
const {chromium}=require('playwright'),p=require('path');
(async()=>{const b=await chromium.launch(),g=await b.newPage({viewport:{width:2000,height:2000}});
await g.goto('file://'+p.join(__dirname,'index.html'));await g.evaluate(()=>document.fonts.ready);
await g.screenshot({path:p.join(__dirname,'brain-dump.png')});await b.close()})();
