'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {createHash} = require('node:crypto');
const foley = fs.readFileSync(require.resolve('../web/foley.js'), 'utf8');
const mixer = fs.readFileSync(require.resolve('../web/sound.js'), 'utf8');
const manifest = {
  coin: [10320, '146062397c00c56f623f3d21f777c82c51f425c22abe86b42a16a5439e4f95d5'],
  paper: [8160, '89d3d0384f62501592d39a48bcad7384cb4db2655e11b222de420690e7be4717'],
  cut: [9960, '4566c1452c567cd57556df3ce635440ab2921ee694d470b9620dc2126b5517e5'],
  rare: [9792, 'd4c234d089ea92e0a26e36705f8210ee809f3c11147409500ef5ab2e11841742']
};
function system(){
  const devices=[];
  const node=()=>({connect(x){this.target=x;},disconnect(){this.target=null;}});
  class Audio {
    constructor(){
      this.state='suspended';this.currentTime=0;this.starts=[];
      this.destination=node();devices.push(this);
    }
    resume(){this.state='running';return Promise.resolve();}
    suspend(){this.state='suspended';return Promise.resolve();}
    close(){this.state='closed';return Promise.resolve();}
    createGain(){return {...node(),gain:{value:1}};}
    createWaveShaper(){return node();}
    createBuffer(channels,length,sampleRate){
      assert.equal(channels,1);
      const pcm=new Float32Array(length);
      return {length,sampleRate,getChannelData:()=>pcm};
    }
    createBufferSource(){
      const list=this.starts;
      return {...node(),playbackRate:{value:1},start(){list.push(this);},stop(){this.stopped=true;}};
    }
  }
  const root={AudioContext:Audio,atob};
  vm.runInNewContext(foley,root);
  vm.runInNewContext(mixer,root);
  return {root,devices};
}
function hash(buffer){
  const audio=Buffer.alloc(buffer.length*2);
  buffer.getChannelData(0).forEach((s,i)=>audio.writeInt16LE(Math.round(s*32768),i*2));
  return createHash('sha256').update(audio).digest('hex');
}
test('embedded recordings match credited local PCM; no context until user unlocks', async()=>{
  const {root,devices}=system();
  assert.equal(devices.length,0);
  assert.equal(root.Sound.play('coin'),false);
  assert.equal(root.ShredFoley.has('grip'),false);
  assert.equal(root.ShredFoley.has('__proto__'),false);
  assert.ok(await root.Sound.unlock());
  const audio=devices[0];
  for(const [name,[length,sha256]] of Object.entries(manifest)){
    assert.ok(root.Sound.play(name),name);
    const voice=audio.starts.at(-1), clip=voice.buffer;
    assert.equal(clip.length,length);
    assert.equal(clip.sampleRate,24000);
    assert.equal(hash(clip),sha256);
    const samples=clip.getChannelData(0);
    assert.ok(samples.every(v=>Number.isFinite(v)&&Math.abs(v)<.95));
    assert.ok(Math.abs(samples[0])<.001&&Math.abs(samples.at(-1))<.001);
    voice.onended();
    audio.currentTime+=1;
    assert.ok(root.Sound.play(name));
    assert.equal(audio.starts.at(-1).buffer,clip,'same clip cached');
    audio.starts.at(-1).onended();
  }
});
test('rapid feed caps real cutter to one voice while coin clicks and milestone remain audible',async()=>{
  const {root:{Sound},devices}=system();
  assert.ok(await Sound.unlock());
  const ac=devices[0];
  assert.ok(Sound.play('cut'));
  const first=ac.starts.at(-1);
  for(let t=0;t<4;t++){
    ac.currentTime+=.08;
    assert.equal(Sound.play('cut'),false);
    assert.equal(Sound.play('coin'),t<3);
  }
  assert.ok(Sound.play('rare'));
  first.onended();
  ac.currentTime+=.21;
  assert.ok(Sound.play('cut'));
  Sound.setEnabled(false);
  assert.equal(Sound.play('cut'),false);
  assert.ok(ac.starts.slice(1).every(v=>v.stopped&&!v.target));
  assert.ok(await Sound.setEnabled(true));
  assert.ok(Sound.play('coin'));
  Sound.pause();
  assert.equal(Sound.play('rare'),false);
  assert.ok(await Sound.resume());
  assert.ok(Sound.play('paper'));
  Sound.dispose();
  assert.equal(ac.state,'closed');
});
