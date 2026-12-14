# Learn slide image assets

## Current provider: Firebase Storage

Learn Studio accepts image files selected from the creator's device. It does not ask creators to paste image URLs.

- Supported types: JPEG, PNG, WebP and GIF.
- Maximum upload size: 10 MB.
- The browser checks the file signature as well as the declared MIME type before upload.
- Objects are stored at `learn-assets/{uid}/{assetId}`.
- Only verified administrators can create objects in their own UID namespace. Storage rules validate the owner path, asset ID, custom metadata, MIME type and size.
- Objects are immutable through the client SDK: overwrites/updates are denied. Only the verified administrator who owns the namespace can delete an uploaded object.
- Authenticated Storage SDK reads are allowed. Published lesson image URLs are bearer download URLs returned with public lesson content, so published images are intentionally public. Do not store private or sensitive files in this bucket.
- The trusted Learn API writes metadata to `learn_assets/{assetId}`; browser clients do not write this collection directly.
- Asset metadata and its audit event are written atomically. If registration fails, the browser attempts to delete the uploaded object.
- Lesson slide snapshots retain the asset ID, provider, storage path and resolved delivery URL. Existing URL-only slide images remain readable for backward compatibility.
- Detaching an image from a draft slide does not delete the underlying asset, because it may be reused by another lesson.

Metadata fields: `id`, `provider`, `storagePath`, `downloadUrl`, `contentType`, `sizeBytes`, `fileName`, `createdBy`, `createdAtMs`.

## Security and deployment

Deploy Storage rules alongside the existing Firestore rules:

```bash
firebase deploy --only storage --project quizare-prod
```

The bucket is selected by the existing `VITE_FIREBASE_STORAGE_BUCKET` frontend configuration. Do not put service-account credentials in frontend configuration.

For local development, the Storage emulator listens on port 9199. Run the focused rules suite with:

```bash
npm run test:storage-rules
```

The Learn API authorization and content lifecycle suite is run with `npm run test:authz` (Auth and Firestore emulators).

## R2 provision (future provider)

The asset metadata and slide schema include a provider discriminator (`FIREBASE` or `R2`) and a stable asset ID. The editor depends on the `LearnAssetStorageProvider` contract in `src/services/learnAssetStorage.ts`, not Firebase URL construction. The Firebase adapter is active; an R2 adapter can implement the same `upload(file)` contract.

Future R2 adapter responsibilities:

1. Create an authenticated, short-lived presigned upload URL for an authorized Learn Studio administrator.
2. Restrict the upload to an asset ID and approved image content type/size.
3. Verify the uploaded object server-side before registering Firestore metadata.
4. Deliver images through a configured public/custom domain or signed read URL.
5. Delete/retain assets through an explicit reference-aware lifecycle, not when a slide is merely edited.

Future server-only configuration (not yet active): `LEARN_ASSET_PROVIDER=R2`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_PUBLIC_BASE_URL`. Store credentials only in the backend secret manager. Never expose R2 credentials or presigning secrets through `VITE_*` variables.

## Not yet enabled

R2 credentials, bucket creation, CORS policy, custom domain, lifecycle rules, signed upload/download endpoints, migration tooling and Firebase-to-R2 copy verification require explicit infrastructure setup. Firebase Storage remains the active provider until those checks are completed.
