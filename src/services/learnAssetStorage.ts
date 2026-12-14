import { auth, storage } from "./firebase";
import { registerLearnAsset, type StudioSlide } from "./learnStudioApi";
import { getDownloadURL, ref as storageRef, uploadBytes, deleteObject } from "firebase/storage";

export type UploadedLearnImage = StudioSlide["images"][number];

export interface LearnAssetStorageProvider {
  upload(file: File): Promise<UploadedLearnImage>;
}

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

const firebaseProvider: LearnAssetStorageProvider = {
  async upload(file) {
    if (!ALLOWED_IMAGE_TYPES.has(file.type) || file.size < 1 || file.size > MAX_IMAGE_BYTES) {
      throw new Error("Choose a JPEG, PNG, WebP or GIF image no larger than 10 MB.");
    }
    if (!(await hasExpectedImageSignature(file))) {
      throw new Error("The selected file does not match its declared image format.");
    }
    const user = auth.currentUser;
    if (!user) throw new Error("Sign in again before uploading an image.");
    const id = crypto.randomUUID();
    const storagePath = `learn-assets/${user.uid}/${id}`;
    const objectRef = storageRef(storage, storagePath);
    await uploadBytes(objectRef, file, { contentType: file.type, customMetadata: { assetId: id, uploadedBy: user.uid } });
    try {
      const downloadUrl = await getDownloadURL(objectRef);
      const registered = await registerLearnAsset({ id, storagePath, downloadUrl, contentType: file.type, sizeBytes: file.size, fileName: file.name });
      return { assetId: registered.asset.id, storagePath: registered.asset.storagePath, provider: registered.asset.provider, url: registered.asset.downloadUrl, alt: "", caption: "" };
    } catch (error) {
      try { await deleteObject(objectRef); } catch { /* Best-effort rollback of an unregistered object. */ }
      throw error;
    }
  },
};

// The editor depends on this provider contract, not Firebase Storage APIs.
// A Cloudflare R2 implementation can replace the provider without changing slide editing.
let activeProvider: LearnAssetStorageProvider = firebaseProvider;
export function uploadLearnSlideImage(file: File): Promise<UploadedLearnImage> {
  return activeProvider.upload(file);
}
