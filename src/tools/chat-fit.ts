/**
 * Films for a chat: what to export for one, and whether a GIF is likely to move there.
 *
 * Chat apps show a large or long GIF as a still picture. The file is right, the person who gets it sees nothing move, and an
 * export only said that it was written. No app says where it draws the line, and a small GIF can stay still as well, so a GIF
 * within these limits is called likelier to move and never sure to. A short MP4 is what chat apps play by themselves.
 */

export interface ExportPreset {
  /** Only where the caller named none. */
  format: 'gif' | 'mp4';
  /** The longest side of the file at most; a page that is smaller keeps its size. */
  maxSide: number;
  fps: number;
  /** Seconds at most. A shorter scene keeps its length. */
  duration?: number;
  maxBytes?: number;
  audioCodec?: 'aac';
}

/** `chat`: a GIF for a chat window. `whatsapp` and `social`: an MP4 with the sound those apps play. */
export const EXPORT_PRESETS = {
  chat: { format: 'gif', maxSide: 480, fps: 12.5, duration: 4, maxBytes: 1_000_000 },
  whatsapp: { format: 'mp4', maxSide: 1280, fps: 30, audioCodec: 'aac' },
  social: { format: 'mp4', maxSide: 1920, fps: 30, audioCodec: 'aac' },
} as const satisfies Record<string, ExportPreset>;
export type ExportPresetName = keyof typeof EXPORT_PRESETS;
export const EXPORT_PRESET_NAMES = ['chat', 'whatsapp', 'social'] as const;

/** The arguments of an export with what its preset adds. What the caller gave is kept, and a setting its format cannot take is left out. */
export function withPreset(args: Record<string, unknown>): Record<string, unknown> {
  const preset: ExportPreset | undefined = typeof args.preset === 'string' ? (EXPORT_PRESETS as Record<string, ExportPreset>)[args.preset] : undefined;
  if (!preset) return args;
  const given = (k: string) => args[k] !== undefined;
  const format = given('format') && args.format !== 'auto' ? args.format : preset.format;
  const gif = format === 'gif', film = gif || format === 'mp4' || format === 'webm';
  const chat: ExportPreset = EXPORT_PRESETS.chat;
  // A GIF asked for by name is held to a GIF's limits, whichever app it goes to.
  const limits = gif ? chat : preset;
  return {
    ...args, format,
    ...(film && !given('fps') ? { fps: limits.fps } : {}),
    ...(gif && !given('duration') && !given('frames') ? { duration: chat.duration } : {}),
    ...(gif && !given('maxBytes') ? { maxBytes: chat.maxBytes } : {}),
    ...(format === 'mp4' && !given('audioCodec') && preset.audioCodec ? { audioCodec: preset.audioCodec } : {}),
  };
}

/** The longest side a preset allows for this format, or null without one, or where the caller set the size. */
export function presetMaxSide(input: { preset?: string; format?: string; scale?: number; resolution?: string }): number | null {
  const preset = input.preset ? (EXPORT_PRESETS as Record<string, ExportPreset>)[input.preset] : undefined;
  if (!preset || input.scale !== undefined || input.resolution !== undefined) return null;
  return input.format === 'gif' ? EXPORT_PRESETS.chat.maxSide : preset.maxSide;
}

export interface PlatformReport {
  bytes: number;
  width: number;
  height: number;
  durationS: number;
  frames: number;
  limits: { maxSide: number; durationS: number; maxBytes: number };
  /** Which of the limits the file is over. Empty when it is within all of them. */
  over: Array<'size' | 'duration' | 'bytes'>;
  previewRisk: 'high' | 'some';
}

/** Whether a finished GIF is likely to show as a still picture in a chat, from the file's own numbers. */
export function chatReport(gif: { width: number; height: number; frames: number; durationMs: number }, bytes: number): PlatformReport {
  const { maxSide, duration, maxBytes } = EXPORT_PRESETS.chat, durationS = Math.round(gif.durationMs) / 1000;
  const over: PlatformReport['over'] = [
    ...(Math.max(gif.width, gif.height) > maxSide ? ['size' as const] : []),
    // Delays are whole hundredths of a second, so a GIF of four seconds can come out a little over.
    ...(durationS > duration + 0.1 ? ['duration' as const] : []),
    ...(bytes > maxBytes ? ['bytes' as const] : []),
  ];
  return { bytes, width: gif.width, height: gif.height, durationS, frames: gif.frames, limits: { maxSide, durationS: duration, maxBytes }, over, previewRisk: over.length ? 'high' : 'some' };
}

const mb = (n: number) => `${(n / 1_000_000).toFixed(n < 100_000 ? 2 : 1)} MB`;

/** The report as a line of a reply. */
export function chatLine(r: PlatformReport | null): string {
  if (!r) return '';
  const file = `this GIF is ${r.width}x${r.height}, ${Math.round(r.durationS * 10) / 10} s and ${mb(r.bytes)}`;
  const mp4 = 'preset "whatsapp" makes an MP4, which chat apps play by themselves';
  return r.over.length
    ? `CHAT: ${file}: a chat may show it as a still picture. preset "chat" keeps to ${r.limits.maxSide} px, ${r.limits.durationS} s and ${mb(r.limits.maxBytes)}; ${mp4}.\n`
    : `CHAT: ${file}, small enough for most chats. Some still show a GIF as a picture that does not move; there, ${mp4}.\n`;
}
