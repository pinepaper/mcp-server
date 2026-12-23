/** A PDF of one page that holds one JPEG, at its true size on paper: a drawing's 96 units are one inch. */
export function pdfOfPicture(jpeg: Buffer, width: number, height: number): Buffer {
  const size = jpegSize(jpeg);
  if (!size) throw new Error('the page could not be read as a JPEG');
  const pt = (v: number): string => String(Math.round(v * 75) / 100), w = pt(width), h = pt(height);
  const content = `q ${w} 0 0 ${h} 0 0 cm /P Do Q`;
  const parts: Buffer[] = [], at: number[] = [];
  let length = 0;
  const put = (b: Buffer | string): void => { const x = typeof b === 'string' ? Buffer.from(b, 'latin1') : b; parts.push(x); length += x.length; };
  const object = (n: number, head: string, stream?: Buffer | string): void => {
    at[n] = length; put(`${n} 0 obj\n${head}\n`);
    if (stream !== undefined) { put('stream\n'); put(stream); put('\nendstream\n'); }
    put('endobj\n');
  };
  put('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents 4 0 R /Resources << /XObject << /P 5 0 R >> >> >>`);
  object(4, `<< /Length ${content.length} >>`, content);
  object(5, `<< /Type /XObject /Subtype /Image /Width ${size.width} /Height ${size.height} /ColorSpace /${size.channels === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  const start = length;
  put(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((n) => `${String(at[n]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return Buffer.concat(parts);
}

/** The size a JPEG says it has, from its frame header. */
export function jpegSize(b: Buffer): { width: number; height: number; channels: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length && b[i] === 0xff;) {
    const kind = b[i + 1]!;
    if (kind >= 0xc0 && kind <= 0xcf && kind !== 0xc4 && kind !== 0xc8 && kind !== 0xcc) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7), channels: b[i + 9]! };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}
