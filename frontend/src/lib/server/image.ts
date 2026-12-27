import "server-only";

/** Trust the bytes, not the file name or the declared type. */
export function sniffImage(b: Uint8Array): [ext: string, mime: string] | null {
  const ascii = (o: number, n: number) => String.fromCharCode(...b.slice(o, o + n));
  if (b[0] === 0x89 && ascii(1, 3) === "PNG") return ["png", "image/png"];
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ["jpg", "image/jpeg"];
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return ["webp", "image/webp"];
  if (ascii(4, 8) === "ftypavif") return ["avif", "image/avif"];
  return null;
}
