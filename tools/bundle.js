/** Build a byte-identical standalone playtest file. The Android host serves the same
    web/ directory directly; no remote assets, module loader, or file:// requests. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),out=path.join(root,'out');
const read=file=>fs.readFileSync(path.join(root,'web',file),'utf8');
function bundle(){
  const used=new Set();
  let contents=read('index.html')
    .replace(/<link rel="stylesheet" href="([a-z-]+\.css)">/g,(_,file)=>{
      const css=read(file);
      if(/<\/style|@import\b|url\(\s*["']?(?!["']?data:)[a-zA-Z0-9./]/i.test(css))throw Error('Unexpected external CSS source');
      return '<style>\n'+css+'\n</style>';
    })
    .replace(/<script src="([a-z-]+\.js)"><\/script>/g,(_,file)=>{
      if(used.has(file))throw Error('Duplicate game script: '+file);
      used.add(file);const script=read(file);
      if(/<\/script/i.test(script))throw Error('Raw script close in '+file);
      return '<script>\n'+script+'\n</script>';
    });
  if(!used.has('game.js')||/src\s*=\s*["'](?!data:)/i.test(contents))throw Error('Portable entry point is not self-contained');
  fs.mkdirSync(out,{recursive:true});
  const destination=path.join(out,'shredder.html');
  fs.writeFileSync(destination,contents);
  const digest=crypto.createHash('sha256').update(contents).digest('hex');
  console.log('Portable HTML: '+Buffer.byteLength(contents)+' bytes; sha256 '+digest);
  return destination;
}
if(require.main===module)bundle();
module.exports=bundle;
