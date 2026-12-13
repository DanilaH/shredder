'use strict';
const fs=require('node:fs'),path=require('node:path');
function locate(start){
  let dir=path.resolve(start);
  while(!fs.existsSync(path.join(dir,'web','economy.js'))){
    const parent=path.dirname(dir);
    if(parent===dir)throw Error('Run inside the game repository or set SHREDDER_ROOT to it.');
    dir=parent;
  }
  return dir;
}
const root=locate(process.env.SHREDDER_ROOT||__dirname);
const web=path.join(root,'web');
module.exports={root,web};
