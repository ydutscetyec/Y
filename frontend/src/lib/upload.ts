/**
 * Makes a phone photo fit for the web before it is sent: at most 1600 px, upright, and
 * without the location a phone writes into the file. Returns the photo's address.
 */
export async function uploadPhoto(file: File): Promise<string> {
  const body = new FormData();
  body.set("file", await shrinkPhoto(file));
  body.set("thumb", await shrinkPhoto(file, 640)); // for cards and lists
  const r = await fetch("/api/admin/upload", { method: "POST", body }).catch(() => null);
  const j = await r?.json().catch(() => null);
  if (r?.ok && j?.url) return j.url;
  throw new Error(j?.error ?? "The upload didn't go through. Check your connection and try again.");
}

export async function shrinkPhoto(file: File, longest = 1600): Promise<File> {
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(/hei[cf]/i.test(file.type + file.name) ? `This browser can't open ${file.name}. Save it as JPG first, or upload it from your iPhone.` : `${file.name || "That file"} isn't a photo this browser can open. Use a JPG, PNG or WebP.`);
  }
  const k = Math.min(1, longest / Math.max(picture.width, picture.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(picture.width * k)), height: Math.max(1, Math.round(picture.height * k)) });
  const g = canvas.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const encode = (type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.86));
  let blob = await encode("image/webp");
  if (blob?.type !== "image/webp") {
    // Safari can't write WebP; JPG has no transparency, so put white behind it
    g.globalCompositeOperation = "destination-over";
    g.fillStyle = "#fff";
    g.fillRect(0, 0, canvas.width, canvas.height);
    blob = await encode("image/jpeg");
  }
  if (!blob) throw new Error("That photo couldn't be prepared. Try another one.");
  return new File([blob], blob.type === "image/webp" ? "photo.webp" : "photo.jpg", { type: blob.type });
}
