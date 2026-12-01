export const packageFiles = [
  'manifest.json', 'product.json', 'product-description.md', 'seo-metadata.json', 'pricing.json',
  'image-alt.csv', 'keyword-research.csv', 'competitor-analysis.md', 'internal-links.json', 'seo-quality-report.json',
] as const;
export const maxPackageBytes = 512 * 1024;
const maxEntry = 128 * 1024;
const decoder = new TextDecoder('utf-8', {fatal:true});
const crcTable=Uint32Array.from({length:256},(_,byte)=>{
  let crc=byte;
  for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  return crc;
});

export async function sha256(data: Uint8Array<ArrayBuffer>) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)), b=>b.toString(16).padStart(2,'0')).join('');
}

export async function unpackProductZip(bytes: Uint8Array<ArrayBuffer>) {
  const bad=()=>new Error('ZIP 无效、文件不在允许清单内，或超出安全大小限制。');
  if(bytes.length<22||bytes.length>maxPackageBytes)throw bad();
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16=(i:number)=>view.getUint16(i,true);
  const u32=(i:number)=>view.getUint32(i,true);
  // The package profile uses a single disk and an unencrypted, non-ZIP64 archive.
  let end=bytes.length-22;
  const min=Math.max(0,end-65535);
  while(end>=min&&(u32(end)!==0x06054b50||end+22+u16(end+20)!==bytes.length))end--;
  if(end<min||u16(end+4)||u16(end+6)||u16(end+8)!==packageFiles.length||u16(end+10)!==packageFiles.length)throw bad();
  const start=u32(end+16);
  if(start+u32(end+12)!==end)throw bad();
  let pos=start, total=0;
  const parts=new Map<string,Uint8Array<ArrayBuffer>>();
  const spans:{start:number;end:number}[]=[];
  for(let i=0;i<packageFiles.length;i++){
    if(pos+46>end||u32(pos)!==0x02014b50)throw bad();
    const flags=u16(pos+8), method=u16(pos+10), crc=u32(pos+16), packed=u32(pos+20), size=u32(pos+24);
    const nameLength=u16(pos+28), next=pos+46+nameLength+u16(pos+30)+u16(pos+32);
    const local=u32(pos+42);
    const fileType=(u32(pos+38)>>>16)&0xf000;
    if(next>end||u16(pos+34)||(flags&~0x080e)||![0,8].includes(method)||!size||size>maxEntry||
      (total+=size)>maxPackageBytes||local+30>start||(fileType!==0&&fileType!==0x8000))throw bad();
    const name=decoder.decode(bytes.subarray(pos+46,pos+46+nameLength));
    if(!packageFiles.some(entry=>entry===name)||parts.has(name)||u32(local)!==0x04034b50||
       u16(local+6)!==flags||u16(local+8)!==method||u16(local+26)!==nameLength)throw bad();
    if(!(flags&8)&&(u32(local+14)!==crc||u32(local+18)!==packed||u32(local+22)!==size))throw bad();
    const data=local+30+nameLength+u16(local+28);
    if(data+packed>start||decoder.decode(bytes.subarray(local+30,local+30+nameLength))!==name||
      spans.some(span=>local<span.end&&data+packed>span.start))throw bad();
    spans.push({start:local,end:data+packed});
    let plain:Uint8Array<ArrayBuffer>;
    if(method===0){
      if(packed!==size)throw bad();
      plain=bytes.slice(data,data+packed);
    }else{
      const reader=new Blob([bytes.subarray(data,data+packed)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      plain=new Uint8Array(size);
      let offset=0;
      try{
        for(;;){
          const result=await reader.read();
          if(result.done)break;
          if(offset+result.value.length>size)throw bad();
          plain.set(result.value,offset);offset+=result.value.length;
        }
        if(offset!==size)throw bad();
      } finally {await reader.cancel().catch(()=>{});}
    }
    let verify=0xffffffff;
    for(const byte of plain)verify=(verify>>>8)^crcTable[(verify^byte)&255];
    if(((verify^0xffffffff)>>>0)!==crc)throw bad();
    parts.set(name,plain);pos=next;
  }
  if(pos!==end)throw bad();
  return parts;
}
