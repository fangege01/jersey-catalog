import { PRODUCT_IMAGE_BATCH_BYTES, PRODUCT_IMAGE_BYTES, PRODUCT_IMAGE_LONG_EDGE, PRODUCT_IMAGE_TYPE, productImageFormat } from './webp';

export async function browserProductWebp(file: File): Promise<File> {
  const fail = (reason: string) => new Error(`${file.name}：${reason}`);
  if (!file.size || file.size > PRODUCT_IMAGE_BYTES) throw fail('单张图片不得超过 5 MB。');
  const format = productImageFormat(new Uint8Array(await file.arrayBuffer()));
  if (!format || (file.type && file.type !== 'application/octet-stream' && file.type !== format)) {
    throw fail('请选择有效的 JPEG、PNG 或 WebP 图片。');
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw fail('图片无法解码，请重新选择原图。');
  }
  try {
    const name = file.name.replace(/(?:\.(?:jpe?g|png|webp))+$/i, '') + '.webp';
    const scale = Math.min(1, PRODUCT_IMAGE_LONG_EDGE / Math.max(bitmap.width, bitmap.height));
    if (format === PRODUCT_IMAGE_TYPE && scale === 1) return new File([file], name, { type: format });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) throw fail('浏览器无法处理图片，请重试。');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const converted = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, PRODUCT_IMAGE_TYPE, 0.86));
    if (!converted || converted.type !== PRODUCT_IMAGE_TYPE || converted.size > PRODUCT_IMAGE_BYTES ||
        productImageFormat(new Uint8Array(await converted.arrayBuffer())) !== PRODUCT_IMAGE_TYPE) {
      throw fail('WebP 转换失败或超过 5 MB，请缩小原图后重试。');
    }
    return new File([converted], name, { type: PRODUCT_IMAGE_TYPE });
  } finally {
    bitmap.close();
  }
}

export async function libraryProductWebp(imageKey: string, name: string) {
  if (!imageKey || imageKey.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new Error('素材图片地址无效，请重新选择。');
  }
  const response = await fetch('/images/' + imageKey.split('/').map(encodeURIComponent).join('/'));
  if (!response.ok) throw new Error('素材图片无法读取，请重新选择。');
  const blob = await response.blob();
  return browserProductWebp(new File([blob], name, { type: blob.type }));
}

export async function convertFormImages(data: FormData) {
  const keys = [...new Set(data.keys())].filter((key) => key === 'image' || key === 'images' || key.startsWith('gallery_file_'));
  let total = 0;
  for (const key of keys) {
    const files = data.getAll(key);
    data.delete(key);
    for (const file of files) {
      if (!(file instanceof File) || !file.size) continue;
      const converted = await browserProductWebp(file);
      total += converted.size;
      if (total > PRODUCT_IMAGE_BATCH_BYTES) throw new Error('本次商品图片合计不能超过 60 MB。');
      data.append(key, converted);
    }
  }
}
