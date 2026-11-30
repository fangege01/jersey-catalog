import { deepSeek } from './models';
import type { WorkflowSettings } from './settings';

// Generated RGB PNG swatches. The expected color does not appear in the request text.
const swatches = [
  ['red', 'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAAQ0lEQVR4nO3OQQ0AIAwAsYnAAf4dIQYXHI8mFdA5a39l8oGQkJBQPRASEhKqB0JCQkL1QEhISKgeCAkJCdUDISGhxy7YVquI7t28UAAAAABJRU5ErkJggg=='],
  ['blue', 'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAAQ0lEQVR4nO3OMQ0AIBAAsReBMPxvOMEFx9CkAjprn69MPhASEhKqB0JCQkL1QEhISKgeCAkJCdUDISEhoXogJCT02AW4DW2mMMiIJgAAAABJRU5ErkJggg=='],
  ['green', 'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAAQklEQVR4nO3OQQ0AIAwAsYnAC7KxiAuOR5MK6KyzvzL5QEhISKgeCAkJCdUDISEhoXogJCQkVA+EhISE6oGQkNBjF9ChynlwIGmEAAAAAElFTkSuQmCC'],
  ['yellow', 'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAAQ0lEQVR4nO3OMQ0AIBAAsbeBf1vYYMcFx9CkAjpnr69MPhASEhKqB0JCQkL1QEhISKgeCAkJCdUDISEhoXogJCT02AUBDjsAyWCgLwAAAABJRU5ErkJggg=='],
  ['purple', 'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAAQklEQVR4nO3OQQ0AIAwAsXnBKa5whwuOR5MK6Ox1vjL5QEhISKgeCAkJCdUDISEhoXogJCQkVA+EhISE6oGQkNBjF0mkTrWjSn15AAAAAElFTkSuQmCC'],
  ['orange', 'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAAQklEQVR4nO3OMQ0AIBAAsXeAU9yz44JjaFIBnbPXVyYfCAkJCdUDISEhoXogJCQkVA+EhISE6oGQkJBQPRASEnrsAr6bAsQ1oaEJAAAAAElFTkSuQmCC'],
] as const;

export async function testText(settings: WorkflowSettings, key: string | null) {
  const nonce=crypto.randomUUID();
  const response=await deepSeek(settings,key,'text','Return a JSON object with the exact challenge string as the value of check.',{challenge:nonce});
  if(response.check!==nonce) throw new Error('文字模型未返回正确的验证内容。');
}

export async function testVision(settings: WorkflowSettings, key: string | null) {
  const first=crypto.getRandomValues(new Uint8Array(1))[0]%swatches.length;
  const offset=crypto.getRandomValues(new Uint8Array(1))[0]%(swatches.length-1)+1;
  for(const index of [first,(first+offset)%swatches.length]){
    const [color, png]=swatches[index];
    const bytes=Uint8Array.from(atob(png),character=>character.charCodeAt(0));
    const response=await deepSeek(settings,key,'vision','Inspect the actual image. Return only a JSON object with the key color and one English basic color word.',{task:'What color fills most of this image?'},{type:'image/png',bytes});
    if(typeof response.color!=='string'||response.color.trim().toLowerCase()!==color) {
      throw new Error('视觉模型未正确识别测试图片的颜色。');
    }
  }
}
