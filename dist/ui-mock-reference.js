(() => {
  'use strict';
  const maxBytes=600*1024, maxSide=1600;
  function dimensions(bytes,type) {
    if (bytes.length<24) return null;
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if (type==='image/png') {
      if (view.getUint32(0)!==0x89504e47 || view.getUint32(4)!==0x0d0a1a0a || view.getUint32(8)!==13 || view.getUint32(12)!==0x49484452) return null;
      return [view.getUint32(16),view.getUint32(20)];
    }
    if(type!=='image/jpeg' || view.getUint16(0)!==0xffd8)return null;
    let offset=2;
    while(offset+4<=bytes.length && bytes[offset]===0xff) {
      const marker=bytes[offset+1];
      if(marker===0xff){offset++;continue;}
      if(marker===0xda || marker===0xd9)break;
      const length=view.getUint16(offset+2);
      if(length<2 || offset+2+length>bytes.length)return null;
      if([0xc0,0xc1,0xc2].includes(marker)&&length>=8) return [view.getUint16(offset+7),view.getUint16(offset+5)];
      offset+=2+length;
    }
    return null;
  }
  function valid(asset) {
    if (!asset || Object.keys(asset).some(key=>!['dataUrl','digest','width','height'].includes(key)) || typeof asset.dataUrl!=='string' || asset.dataUrl.length>4*Math.ceil(maxBytes/3)+24 || !/^[a-f\d]{64}$/.test(asset.digest||'')) return false;
    const match=/^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/.exec(asset.dataUrl);
    if(!match || match[2].length%4 || !Number.isInteger(asset.width)||!Number.isInteger(asset.height)||Math.min(asset.width,asset.height)<1||Math.max(asset.width,asset.height)>maxSide)return false;
    try {
      const bytes=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));
      const size=dimensions(bytes,match[1]);
      if(!size || size[0]!==asset.width || size[1]!==asset.height || bytes.length>maxBytes)return false;
      if(match[1]==='image/jpeg')return bytes.at(-2)===255 && bytes.at(-1)===217;
      return bytes.length>=45 && new DataView(bytes.buffer).getUint32(bytes.length-8)===0x49454e44;
    }catch{return false;}
  }
  globalThis.OfficeUIMock=Object.freeze({maxBytes,maxSide,dimensions,valid});
})();
