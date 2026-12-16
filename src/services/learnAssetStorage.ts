import { auth } from "./firebase";
import {
  beginLearnAssetUpload,
  cancelLearnAssetUpload,
  completeLearnAssetUpload,
  type StudioSlide,
} from "./learnStudioApi";

export type UploadedLearnImage = StudioSlide["images"][number];

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

async function hasExpectedImageSignature(file: File): Promise<boolean> {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const matchesAt = (offset: number, ...signature: number[]) => signature.every((byte, index) => bytes[offset + index] === byte);
  switch (file.type) {
    case "image/jpeg": return matchesAt(0, 0xff, 0xd8, 0xff);
    case "image/png": return matchesAt(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "image/gif": return matchesAt(0, 0x47, 0x49, 0x46, 0x38, 0x37, 0x61) || matchesAt(0, 0x47, 0x49, 0x46, 0x38, 0x39, 0x61);
    case "image/webp": return bytes.length >= 12 && matchesAt(0, 0x52, 0x49, 0x46, 0x46) && matchesAt(8, 0x57, 0x45, 0x42, 0x50);
    default: return false;
  }
}

export interface LearnAssetStorageProvider {
  upload(file: File): Promise<UploadedLearnImage>;
}

const r2Provider: LearnAssetStorageProvider = {
  async upload(file) {
    if (!ALLOWED_IMAGE_TYPES.has(file.type) || file.size < 1 || file.size > MAX_IMAGE_BYTES) {
      throw new Error("Choose a JPEG, PNG, WebP or GIF image no larger than 10 MB.");
    }
    if (!(await hasExpectedImageSignature(file))) {
      throw new Error("The selected file does not match its declared image format.");
    }
    if (!auth.currentUser) throw new Error("Sign in again before uploading an image.");

    const { upload } = await beginLearnAssetUpload({
      contentType: file.type,
      sizeBytes: file.size,
      fileName: file.name,
    });
    try {
      const response = await fetch(upload.uploadUrl, {
        method: "PUT",
        headers: upload.headers,
        body: file,
      });
      if (!response.ok) {
        throw new Error(response.status === 412
          ? "This upload URL has already been used. Choose the image again."
          : "Cloudflare R2 rejected the image upload (" + response.status + ").");
      }
      const registered = await completeLearnAssetUpload(upload.assetId);
      return {
        assetId: registered.asset.id,
        storagePath: registered.asset.storagePath,
        provider: "R2",
        url: registered.asset.downloadUrl,
        alt: "",
        caption: "",
      };
    } catch (error) {
      await cancelLearnAssetUpload(upload.assetId).catch(() => {});
      throw error;
    }
  },
};

// R2 is the only active Learn image provider. Credentials remain server-side;
// the browser receives a single-object, short-lived presigned PUT URL.
const activeProvider: LearnAssetStorageProvider = r2Provider;

export function uploadLearnSlideImage(file: File): Promise<UploadedLearnImage> {
  return activeProvider.upload(file);
}
