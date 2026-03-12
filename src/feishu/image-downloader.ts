/**
 * 飞书图片下载器
 * 通过 Lark SDK 下载用户发送的图片，转为 base64 data URL 供 opencode 使用
 */
import type * as Lark from "@larksuiteoapi/node-sdk";

export interface DownloadedImage {
  /** MIME 类型，如 image/jpeg, image/png */
  mime: string;
  /** base64 data URL，如 data:image/jpeg;base64,... */
  dataUrl: string;
  /** 文件名 */
  filename: string;
}

/**
 * 从 Readable 流收集所有数据到 Buffer
 */
function streamToBuffer(stream: NodeJS.ReadableStream): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });
}

/**
 * 从响应头中推断 MIME 类型
 */
function parseMime(headers: Record<string, string | string[] | undefined>): string {
  const ct = headers['content-type'] || headers['Content-Type'];
  if (typeof ct === 'string') {
    // 取分号前的部分，如 'image/jpeg; charset=utf-8' -> 'image/jpeg'
    return ct.split(';')[0].trim();
  }
  return 'image/jpeg'; // 默认假定 jpeg
}

/**
 * 根据 MIME 类型生成文件名
 */
function mimeToFilename(mime: string, index: number): string {
  const ext = mime.split('/')[1] || 'jpg';
  return `feishu_image_${index}.${ext}`;
}

/**
 * 下载用户发送的图片
 * 使用 im.messageResource.get 接口（而非 im.image.get，后者只能下载机器人自己上传的图片）
 */
export async function downloadImage(
  larkClient: InstanceType<typeof Lark.Client>,
  messageId: string,
  imageKey: string,
  index = 0,
): Promise<DownloadedImage> {
  const resp = await (larkClient as any).im.messageResource.get({
    params: { type: 'image' },
    path: { message_id: messageId, file_key: imageKey },
  });

  const stream = resp.getReadableStream();
  const buffer = await streamToBuffer(stream);
  const mime = parseMime(resp.headers ?? {});
  const base64 = buffer.toString('base64');
  const dataUrl = `data:${mime};base64,${base64}`;
  const filename = mimeToFilename(mime, index);

  return { mime, dataUrl, filename };
}