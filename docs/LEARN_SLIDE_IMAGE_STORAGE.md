# Learn slide image assets — Cloudflare R2

## Provider decision

Cloudflare R2 is the only Learn image-storage provider. Firebase Storage is not initialized, configured, deployed or used by the application. The browser never receives R2 API credentials.

The implementation uses R2's S3-compatible API directly with Node's built-in cryptography. This avoids adding an AWS SDK dependency to the API.

## Upload lifecycle

1. A verified Learn Studio administrator selects a JPEG, PNG, WebP or GIF image (maximum 10 MB).
2. The browser checks the declared MIME type and the file signature.
3. The authenticated API creates a single-use upload ticket in Firestore and returns a five-minute R2 presigned PUT URL. The URL is scoped to `learn-assets/{firebaseUid}/{assetId}`, the expected content type and `If-None-Match: *`; the object cannot be overwritten through that URL.
4. The browser uploads the file directly to R2. Image bytes do not pass through the QUIZARE API/VPS.
5. The browser asks the API to complete the upload. The API checks ticket ownership, expiry and state, performs a signed R2 HEAD, checks exact size and content type, and fetches only the first 12 bytes to verify the image signature.
6. The API atomically creates `learn_assets/{assetId}`, marks the upload ticket complete and writes an audit event.
7. If upload or registration fails, the browser requests cancellation; the API marks the pending ticket cancelled and deletes the R2 object. Cancellation is safe to retry.

The public image URL is constructed from `R2_PUBLIC_BASE_URL` and the validated object key. It is stored with the slide snapshot so public lesson readers do not need storage credentials or temporary URLs.

## Cloudflare setup (one-time)

1. In Cloudflare Dashboard, open **Storage & databases → R2** and create a bucket, for example `quizare-learn-assets`. Choose a location suitable for the audience and account.
2. Create an R2 API token with **Object Read & Write**, scoped to this bucket only. Copy the Access Key ID and Secret Access Key; the secret is shown only once.
3. Attach a custom domain to the bucket (for example, `assets.example.com`) and enable public read access for this bucket. Use that HTTPS domain as `R2_PUBLIC_BASE_URL`. Do not use the S3 API endpoint as the public image domain.
4. Apply the CORS policy in [r2-cors-policy.example.json](./r2-cors-policy.example.json), replacing the placeholder with the exact origin(s) serving QUIZARE. Keep the allowed origins narrow.
5. Add the following server-only environment variables to the API runtime:

```dotenv
R2_ACCOUNT_ID=your_32_character_cloudflare_account_id
R2_BUCKET=quizare-learn-assets
R2_ACCESS_KEY_ID=your_bucket_scoped_access_key_id
R2_SECRET_ACCESS_KEY=your_bucket_scoped_secret_access_key
R2_PUBLIC_BASE_URL=https://assets.example.com
```

The S3 API endpoint is derived by the server as `https://{bucket}.{accountId}.r2.cloudflarestorage.com`. Region/signing scope is `auto`.

**Never** put R2 credentials, presigned URL signing secrets or API tokens in `VITE_*` variables, browser code, GitHub source files or chat. Configure secrets only in the backend runtime's secret store or ignored server environment file. Do not commit a populated `.env`.

## Security and operational boundaries

- Only verified administrators can request upload tickets; every ticket is tied to the authenticated Firebase UID.
- Upload URLs expire after five minutes and are conditional-create URLs, not general bucket credentials.
- The API verifies the stored object server-side before registering it.
- Asset metadata and its audit event are atomic. A failed verification deletes the object and rejects the ticket.
- Published lesson images are public because the Learn catalogue and lessons are publicly readable. Do not place private, personal or sensitive files in this bucket.
- R2 object keys are immutable asset IDs. Detaching an image from a draft does not delete it because it may be reused by another lesson.
- Cancelled/expired tickets can be retried for cleanup. Registered assets are not deleted by upload cancellation.
- Use a bucket-scoped Object Read & Write token. Do not grant account-wide or unrelated bucket access.
- R2 is the sole provider. There is no Firebase Storage fallback.

## Local checks

The R2 signer and configuration tests run with the backend suite:

```bash
cd backend
npm test
npm run typecheck
npm run r2:smoke
```

Run `r2:smoke` only after setting the server-side credentials. It creates a temporary 12-byte PNG-signature test object under a dedicated smoke-test prefix, verifies the presigned upload and public custom-domain read, then deletes the object.

Tests validate environment completeness, HTTPS public URL configuration, UID-scoped object keys, SigV4 URL structure, five-minute expiry, content-type binding and conditional no-overwrite uploads. Live upload verification requires the configured Cloudflare bucket and is a deployment smoke test.

## Cost and capacity

R2 avoids Firebase Storage's Blaze setup requirement. Cloudflare R2 has its own storage, operation and data-transfer pricing; review the current Cloudflare pricing for the selected storage class and usage before production launch. Keep uploads capped at 10 MB and avoid unnecessary object listing or repeated writes.

## Firebase

QUIZARE no longer requires `VITE_FIREBASE_STORAGE_BUCKET`, initializes the Firebase Storage SDK, configures the Firebase Storage emulator, or deploys Firebase Storage rules. Firebase Auth and Firestore remain in use for identity and application data.
