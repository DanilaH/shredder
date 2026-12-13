/* Double-buffer storage: the previous good block survives even an interrupted write.
   This is integrity checking against torn saves, not an anti-cheat mechanism. */
((root) => {
  'use strict';
  const SCHEMA = 3;
  const PREFIX = 'rubles.machine.v2.';
  const defaults = {sound:true, haptic:true, reduced:false, contrast:false};
  const safe = value => Number.isSafeInteger(value) && value >= 0;
  function digest(s) {
    let h = 0x811c9dc5;
    for (let n = 0; n < s.length; n++) h = Math.imul(h ^ s.charCodeAt(n), 16777619);
    return (h >>> 0).toString(36);
  }
  function encode(data, sequence) {
    const body = JSON.stringify({version:SCHEMA, sequence, data});
    return JSON.stringify({body, check:digest(body)});
  }
  function decode(raw, validators) {
    if (!raw || typeof raw !== 'string' || raw.length > 2048000) return null;
    try {
      const {body, check} = JSON.parse(raw);
      if (typeof body !== 'string' || digest(body) !== check) return null;
      const block = JSON.parse(body);
      if (!safe(block.sequence) || !block.data || block.version > SCHEMA || block.version < 1 ||
          !Number.isInteger(block.version)) return null;
      const data = block.data;
      if (!validators.economy(data.engine) || !validators.collection(data.album)) return null;
      if (validators.consistent && !validators.consistent(data.engine,data.album)) return null;
      if (data.atlas !== undefined && (!root.CatalogRuntime || !root.CatalogRuntime.valid(data.atlas,data.engine))) return null;
      if(data.tools!==undefined&&(!root.RouteWorkshop||
        !root.RouteWorkshop.valid(data.tools,data.engine.baseWaves+data.engine.wave)))return null;
      if(data.ads!==undefined&&(!root.AdPolicy||!root.AdPolicy.valid(data.ads,data.engine)))return null;
      const settings = {...defaults};
      for (const key in defaults) if (typeof data.settings?.[key] === 'boolean') settings[key]=data.settings[key];
      // v1 used the same economy and album contracts, but had no day book.
      const record = data.record || {};
      const history = {best:safe(record.best) ? record.best : 0,
        date:safe(record.date) ? record.date : 0, count:safe(record.count) ? record.count : 0,
        days:safe(record.days) ? record.days : 0, manual:safe(record.manual) ? record.manual : 0,
        conveyor:safe(record.conveyor) ? record.conveyor : 0, stamp:safe(record.stamp) ? record.stamp : 0};
      return {sequence:block.sequence, data:{engine:data.engine,album:data.album,
        ...(data.atlas?{atlas:data.atlas}:{}),...(data.tools?{tools:data.tools}:{}),...(data.ads?{ads:data.ads}:{}),settings,record:history}};
    } catch { return null; }
  }
  function open(storage, validators) {
    const read = k => storage.getItem(PREFIX+k);
    let sequence = 0, current = null, transient = !storage;
    let damaged = false, conflict = false;
    if (storage) {
      try {
        const raw = [read(0), read(1)];
        const blocks = raw.map(item=>decode(item,validators));
        damaged = raw.some((value,i) => value != null && !blocks[i]);
        for (const b of blocks) if (b && (!current || b.sequence > sequence)) {
          sequence = b.sequence;
          current = b.data;
        }
      } catch { transient=true; }
    }
    function save(data) {
      if (!storage || conflict) return false;
      try {
        // Do not overwrite progress saved by another tab after this tab was loaded.
        const next = sequence + 1;
        const before = decode(read(next % 2),validators);
        if (before && before.sequence > sequence) {
          conflict=true;
          return false;
        }
        const raw = encode(data,next);
        if (!decode(raw,validators)) { transient=true; return false; }
        storage.setItem(PREFIX+(next%2),raw);
        if (raw !== read(next%2)) { transient=true; return false; }
        sequence = next;
        transient = false;
        return true;
      } catch { transient=true; return false; }
    }
    function observe(key,value) {
      if (key && key.startsWith(PREFIX) && (decode(value,validators)?.sequence || 0) > sequence) conflict=true;
      return conflict;
    }
    return {data:current,save,observe,get sequence(){return sequence;},get volatile(){return transient;},
      get conflict(){return conflict;},get recovered(){return damaged && !!current;},get damaged(){return damaged;}};
  }
  const Vault=Object.freeze({open, defaults:Object.freeze(defaults), PREFIX, encode, decode});
  root.Vault=Vault;
  if (typeof module==='object') module.exports=Vault;
})(globalThis);
