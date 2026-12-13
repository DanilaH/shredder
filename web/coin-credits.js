/* Local attribution panel; asking to play the game never opens a source URL. */
((root)=>{
'use strict';
const licenseUrl='https://creativecommons.org/licenses/by/4.0/';
function source(raw){
  try{
    const u=new URL(raw);
    return u.protocol==='https:'&&u.hostname==='commons.wikimedia.org'&&u.pathname.startsWith('/wiki/File:')?u.href:null;
  }catch{return null;}
}
function open({body,show,back}){
  const records=(root.CoinPhotos?.credits?.()||[]).filter(r=>source(r.source)&&r.licenseUrl===licenseUrl);
  if(!records.length)return false;
  const doc=body.ownerDocument;
  function elem(tag,cls,label){
    const n=doc.createElement(tag);
    if(cls)n.className=cls;
    if(label)n.textContent=label;
    return n;
  }
  function cite(url,text){
    if(root.ShredNative?.isAndroid)return elem('p','coin-credit-url note',url);
    const a=elem('a','sourceLink coin-credit-url',text);a.href=url;
    a.target='_blank';a.rel='noopener noreferrer';return a;
  }
  show('Фотографии монет',()=>{
    body.append(elem('p','copy','Фото для игрового поля: '+[...new Set(records.map(r=>r.author))].join(', ')+'. Лицензия Creative Commons Attribution 4.0. Изображения кадрированы и уменьшены для игры; оформление и надписи монет не менялись.'));
    body.append(cite(licenseUrl,'Условия CC BY 4.0'));
    for(const record of records) {
      if(root.ShredNative?.isAndroid)
        body.append(elem('h3','sectionTitle',record.title),cite(source(record.source),record.title));
      else body.append(cite(source(record.source),record.title));
    }
    const button=elem('button','secondary','К настройкам');button.type='button';button.addEventListener('click',back);
    body.append(button);
  });
  return true;
}
root.CoinCreditPanel=Object.freeze({open});
})(globalThis);
