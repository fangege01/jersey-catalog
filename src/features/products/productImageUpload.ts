import { env } from 'cloudflare:workers';
import type { D1Database } from '@cloudflare/workers-types';
import type { Media } from '../media/db';
import type { StorageProvider } from '../storage/provider';
import { uploadMedia } from '../media/upload';
import { readImageDimensions } from '../media/dimensions';
import { PRODUCT_IMAGE_BYTES, PRODUCT_IMAGE_TYPE, ProductImageInputError, productImageFormat } from './webp';

/** Validate by bytes. Browser WebP is checked again here, and never recompressed. */
export async function strictProductWebp(file: File): Promise<File> {
  const fail = (message: string) => new ProductImageInputError(`${file.name}：${message}`);
  if (!file.size || file.size > PRODUCT_IMAGE_BYTES) throw fail('单张图片不得超过 5 MB。');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const format = productImageFormat(bytes);
  if (!format || (file.type && file.type !== 'application/octet-stream' && file.type !== format)) {
    throw fail('图片内容或格式不正确，请选择有效的 JPEG、PNG 或 WebP。');
  }
  if (format === PRODUCT_IMAGE_TYPE) return file.type === format ? file : new File([file], file.name, { type: format });
  if (!env.IMAGES) throw fail('尚未转换为 WebP，请通过支持 WebP 的浏览器重新上传。');
  try {
    const dimensions = readImageDimensions(bytes)!;
    const width = Math.max(1, Math.round(dimensions.width * Math.min(1, 2400 / Math.max(dimensions.width, dimensions.height))));
    const output = await env.IMAGES.input(file.stream()).transform({ width })
      .output({ format: PRODUCT_IMAGE_TYPE, quality: 86 });
    const response = output.response();
    if (!response.ok) throw new Error('Image transformation failed');
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > PRODUCT_IMAGE_BYTES || productImageFormat(new Uint8Array(buffer)) !== PRODUCT_IMAGE_TYPE) {
      throw new Error('Invalid WebP output');
    }
    return new File([buffer], file.name, { type: PRODUCT_IMAGE_TYPE });
  } catch {
    throw fail('WebP 转换失败，图片未保存。');
  }
}

export async function selectedProductWebp(storage: StorageProvider, media: Media | null, file: File | null) {
  if (file) return strictProductWebp(file);
  if (!media || (media.size_bytes ?? 0) > PRODUCT_IMAGE_BYTES) {
    throw new ProductImageInputError('所选素材不可用，或超过 5 MB。');
  }
  const object = await storage.get(media.image_key);
  if (!object) throw new ProductImageInputError('素材文件已不存在，请重新选择。');
  return strictProductWebp(new File([await new Response(object.body).blob()], media.original_name, { type: object.contentType }));
}

export async function storeProductWebp(db: D1Database, storage: StorageProvider, file: File, label: string, position: number, originalName = file.name) {
  return uploadMedia(db, storage, file, originalName, label, position, { uniqueFilename: true });
}
