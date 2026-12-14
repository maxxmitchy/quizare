import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  deleteObject,
  getBytes,
  ref,
  uploadBytes,
  type FirebaseStorage,
} from "firebase/storage";

const projectId = "demo-quizare";
let env: RulesTestEnvironment;

const storageFor = (uid: string, claims: Record<string, unknown> = {}) =>
  env.authenticatedContext(uid, { email_verified: true, ...claims }).storage() as unknown as FirebaseStorage;

const imageBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const upload = (storage: FirebaseStorage, uid: string, assetId: string, metadata = { assetId, uploadedBy: uid }, contentType = "image/png") =>
  uploadBytes(ref(storage, `learn-assets/${uid}/${assetId}`), imageBytes, { contentType, customMetadata: metadata });

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    storage: {
      host: "127.0.0.1",
      port: 9199,
      rules: await readFile("storage.rules", "utf8"),
    },
  });
});

beforeEach(async () => {
  await env.clearStorage();
});

after(async () => {
  await env?.cleanup();
});

test("only verified administrators can upload valid Learn images into their own namespace", async () => {
  const assetId = "11111111-1111-4111-8111-111111111111";
  const adminStorage = storageFor("learn_admin", { admin: true });
  await assertSucceeds(upload(adminStorage, "learn_admin", assetId));

  const unverifiedAdmin = env.authenticatedContext("unverified_admin", {
    email_verified: false,
    admin: true,
  }).storage() as unknown as FirebaseStorage;
  await assertFails(upload(unverifiedAdmin, "unverified_admin", "22222222-2222-4222-8222-222222222222"));

  const memberStorage = storageFor("ordinary_member");
  await assertFails(upload(memberStorage, "ordinary_member", "33333333-3333-4333-8333-333333333333"));
});

test("Learn uploads reject cross-user paths, mismatched metadata and unsupported content types", async () => {
  const adminStorage = storageFor("learn_admin", { roles: ["ADMIN"] });
  const assetId = "44444444-4444-4444-8444-444444444444";
  await assertFails(upload(adminStorage, "another_user", assetId));
  await assertFails(upload(adminStorage, "learn_admin", assetId, { assetId, uploadedBy: "another_user" }));
  await assertFails(upload(adminStorage, "learn_admin", "55555555-5555-4555-8555-555555555555", undefined, "text/plain"));
});

test("Learn assets are readable only by signed-in users and cannot be overwritten", async () => {
  const assetId = "66666666-6666-4666-8666-666666666666";
  const adminStorage = storageFor("learn_admin", { admin: true });
  const path = ref(adminStorage, `learn-assets/learn_admin/${assetId}`);
  await assertSucceeds(upload(adminStorage, "learn_admin", assetId));

  const memberStorage = storageFor("learner");
  await assertSucceeds(getBytes(ref(memberStorage, path.fullPath)));
  await assertFails(upload(adminStorage, "learn_admin", assetId));

  const anonymousStorage = env.unauthenticatedContext().storage() as unknown as FirebaseStorage;
  await assertFails(getBytes(ref(anonymousStorage, path.fullPath)));
  await assertSucceeds(deleteObject(path));
});
