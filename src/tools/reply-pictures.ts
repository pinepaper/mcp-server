/**
 * A picture goes back as a picture. A tool whose page code answers with a picture as a data URL sent it as letters: up to
 * a million of them, which the assistant cannot see and mostly cannot even receive. Here the picture is written to a file
 * in the export folder, sent as an image part of the reply when it is small enough, and its letters leave the text.
 */

import type { CallToolResult, ImageContent, TextContent } from '../mcp/index.js';

/** The fields a tool answers a whole picture in. Pictures deeper down belong to a scene and stay where they are. */
const PICTURE_FIELDS = ['data', 'dataUrl', 'dataURL', 'screenshot'] as const;
const PICTURE = /^data:image\/(png|jpeg|webp|svg\+xml)[;,]/;
const EXT: Readonly<Record<string, string>> = { png: 'png', jpeg: 'jpg', webp: 'webp', 'svg+xml': 'svg' };
/** About what a client takes as one image. A bigger picture is named by its file alone. */
const MAX_IMAGE_LETTERS = 2_000_000;

export type SavePicture = (dataUrl: string, extension: string) => Promise<{ filePath: string; fileSize: number }>;

/** The reply with its pictures as files and image parts. The same reply when it has none, or is not JSON. */
export async function withPicturesOut(reply: CallToolResult, save: SavePicture): Promise<CallToolResult> {
  const first = reply.content?.[0];
  if (reply.isError || !first || first.type !== 'text' || !first.text.includes('data:image/')) return reply;
  let whole: Record<string, unknown>;
  try { whole = JSON.parse(first.text) as Record<string, unknown>; } catch { return reply; }
  const holder = (whole.result && typeof whole.result === 'object' ? whole.result : whole) as Record<string, unknown>;
  const images: ImageContent[] = [];
  for (const field of PICTURE_FIELDS) {
    const url = holder[field];
    const kind = typeof url === 'string' ? PICTURE.exec(url)?.[1] : undefined;
    if (!kind || typeof url !== 'string') continue;
    delete holder[field];
    try {
      const { filePath, fileSize } = await save(url, EXT[kind]!);
      holder.filePath = filePath;
      holder.bytes = fileSize;
    } catch (e) { holder.pictureNotSaved = e instanceof Error ? e.message : String(e); }
    const at = url.indexOf(';base64,');
    if (at > 0 && kind !== 'svg+xml' && url.length <= MAX_IMAGE_LETTERS) images.push({ type: 'image', data: url.slice(at + 8), mimeType: `image/${kind}` });
    else if (holder.filePath) holder.pictureNote = 'The picture is in the file; it is too large to show here.';
  }
  if (!images.length && holder.filePath === undefined && holder.pictureNotSaved === undefined) return reply;
  const text: TextContent = { ...(first as TextContent), text: JSON.stringify(whole, null, 2) };
  return { ...reply, content: [text, ...(reply.content ?? []).slice(1), ...images] };
}
