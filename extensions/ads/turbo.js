/** Early physical trial, reversible. The unmodified item arrays, amounts, stage
 * gates, rare item, album, offline and refill stay on the original ledger. */
'use strict';
const E=require(require('node:path').join(require('./project').web,'economy.js'));
const faster=Object.freeze({...E.TIMINGS,beltMs:650,directMs:180,biteMs:55});
function hardware(s,gripMultiplier=2){
  return {...s,grip:Math.min(26,s.grip*gripMultiplier),feederCount:Math.min(26,s.feederCount*2)};
}
module.exports={faster,hardware};
