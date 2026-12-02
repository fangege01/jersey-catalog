import { describe, expect, it } from 'vitest';
import { readProductPackage } from './productPackage';
import { packageContents, zipProductPackage } from '../../../test/integration/product-package-fixture.mjs';

const file=(contents:Map<string,string>)=>new File([new Uint8Array(zipProductPackage(contents))],'fxf.zip');
describe('FXFSource product package',()=>{
  it.each([
    [['$16+','$14+','$12+','$10+'],[1600,1400,1200,1000]],
    [['$16','$14','$12','$10'],[1600,1400,1200,1000]],
    [['$20+','$18+','$16+','$14+'],[2000,1800,1600,1400]],
    [['$16+','$14+',null,'$10+'],[1600,1400,null,1000]],
  ])('keeps source amounts unchanged',async (prices,amounts)=>{
    const data=await readProductPackage(file(packageContents({prices})));
    expect(data.amounts).toEqual(amounts);
    expect(data.alts).toHaveLength(10);
  });
  it('requires a mapping decision for an unmatched range',async ()=>{
    const data=await readProductPackage(file(packageContents({ranges:[[1,4],[10,49],[50,199],[200,null]]})));
    expect(data.mappingRequired).toBe(true);
    expect(data.amounts[0]).toBeNull();
    expect(data.tiers[0]).toMatchObject({min:1,max:4,original:'$16+'});
  });
  it('preserves the suggestion when its destination is not yet known',async ()=>{
    const data=await readProductPackage(file(packageContents({linkUrl:''})));
    expect(data.links).toEqual([{href:'',category:'Football Jerseys',anchor:'football jerseys',type:'catalog'}]);
  });
  it.each(['https://example.com/products/','//example.com/products/'])('rejects the off-site suggested URL %s',async linkUrl=>{
    await expect(readProductPackage(file(packageContents({linkUrl})))).rejects.toThrow(/站内相对路径/);
  });
  it('rejects path traversal and altered content',async ()=>{
    const bad=packageContents();
    bad.delete('product.json');bad.set('../product.json','{}');
    await expect(readProductPackage(file(bad))).rejects.toThrow(/ZIP/);
    const changed=packageContents();changed.set('product-description.md','Altered');
    await expect(readProductPackage(file(changed))).rejects.toThrow(/SHA-256/);
  });
});
