import { supabase } from "@/integrations/supabase/client";
import { photoValue } from "@/lib/avatars";

/**
 * Uploading a profile photo.
 *
 * The picture is cut to shape from its middle and scaled down in the browser
 * before it leaves (a 512 px square for a profile photo, 1584 x 396 for a
 * cover), so every upload is small, the right shape, and has no camera
 * metadata (location included) left in it. It goes to the public
 * `avatars` bucket under the person's own user id folder, which is the only
 * folder its storage policies let them write to.
 */

/** Larger files are refused before decoding; the bucket itself takes 5 MB after the resize. */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export class PhotoError extends Error {}

async function decode(file: File): Promise<CanvasImageSource & { width: number; height: number }> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // Fall through to an <img>, which some browsers decode more formats with.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return Object.assign(img, { width: img.naturalWidth, height: img.naturalHeight });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * The photo cut to `w` x `h` from its middle (scaled down, never up): webp
 * where the browser can write it, else jpeg.
 */
async function framePhoto(file: File, w: number, h: number): Promise<Blob> {
  if (!PHOTO_TYPES.includes(file.type)) throw new PhotoError("Choose a JPG, PNG, WebP or GIF image.");
  if (file.size > MAX_PHOTO_BYTES) throw new PhotoError("That image is over 10 MB. Choose a smaller one.");
  let img: Awaited<ReturnType<typeof decode>>;
  try {
    img = await decode(file);
  } catch {
    throw new PhotoError("That image could not be opened. Try another one.");
  }
  if (!img.width || !img.height) throw new PhotoError("That image could not be opened. Try another one.");
  // The largest w:h window that fits the image, centred.
  const scale = Math.min(img.width / w, img.height / h);
  const sw = w * scale;
  const sh = h * scale;
  const k = Math.min(1, scale);
  const ow = Math.max(1, Math.round(w * k));
  const oh = Math.max(1, Math.round(h * k));
  const canvas = document.createElement("canvas");
  canvas.width = ow;
  canvas.height = oh;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PhotoError("Your browser could not prepare the image.");
  ctx.imageSmoothingQuality = "high";
  // A transparent PNG gets a white ground rather than black in jpeg.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, ow, oh);
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, ow, oh);
  if ("close" in img && typeof img.close === "function") img.close();
  const webp = await toBlob(canvas, "image/webp", 0.88);
  if (webp && webp.type === "image/webp") return webp;
  const jpeg = await toBlob(canvas, "image/jpeg", 0.9);
  if (!jpeg) throw new PhotoError("Your browser could not prepare the image.");
  return jpeg;
}

function asDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

async function put(userId: string, name: string, blob: Blob): Promise<string> {
  // The sandbox has no storage: it keeps the picture in the browser instead.
  if (import.meta.env.VITE_SANDBOX === "1") return photoValue(await asDataUrl(blob));
  const ext = blob.type === "image/webp" ? "webp" : "jpg";
  const path = `${userId}/${name}-${Date.now().toString(36)}.${ext}`;
  const { error } = await supabase.storage
    .from("avatars")
    .upload(path, blob, { contentType: blob.type, cacheControl: "31536000", upsert: false });
  if (error) throw new PhotoError(`The picture could not be uploaded: ${error.message}`);
  const { data } = supabase.storage.from("avatars").getPublicUrl(path);
  if (!data?.publicUrl) throw new PhotoError("The picture was uploaded but its address could not be read.");
  return photoValue(data.publicUrl);
}

/**
 * Upload a profile photo (a 512 px square) for `userId` and return the value
 * to store in `profiles.avatar_url`. Nothing is saved to the profile here.
 */
export async function uploadProfilePhoto(userId: string, file: File): Promise<string> {
  return put(userId, "photo", await framePhoto(file, 512, 512));
}

/** Upload a cover photo (1584 x 396, LinkedIn's banner size) and return the value to store. */
export async function uploadBannerPhoto(userId: string, file: File): Promise<string> {
  return put(userId, "banner", await framePhoto(file, 1584, 396));
}
