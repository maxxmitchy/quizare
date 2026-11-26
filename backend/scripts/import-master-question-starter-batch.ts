import { readFile } from "node:fs/promises";

const apiBase = (process.env.QUIZARE_API_URL || "https://quizare.ai.studio").replace(/\/$/, "");
const token = process.env.QUIZARE_ADMIN_ID_TOKEN?.trim();
const stage = process.argv.includes("--stage");
const csvPath = process.argv.find((arg) => arg.endsWith(".csv")) || "data/master-question-starter-batch.csv";
if (!token) throw new Error("Set QUIZARE_ADMIN_ID_TOKEN to a fresh Firebase ID token for an authorized QUIZARE administrator.");
const csv = await readFile(new URL("../" + csvPath.replace(/^\//, ""), import.meta.url), "utf8");

async function call(path: string, init: RequestInit = {}) {
  const response = await fetch(apiBase + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${response.status} ${body?.error?.code || "REQUEST_FAILED"}: ${body?.error?.message || response.statusText}`);
  return body;
}
const preview = await call("/v1/master-questions/imports/preview?sourceName=QUIZARE%20Original%20Starter%20Batch", {
  method: "POST",
  headers: { "Content-Type": "text/csv" },
  body: csv,
});
console.log("Import preview:", JSON.stringify(preview.counts, null, 2));
console.log("Exact duplicate rows:", preview.rows.filter((row) => row.status === "DUPLICATE").map((row) => row.rowNumber));
console.log("Invalid rows:", preview.rows.filter((row) => row.status === "INVALID").map((row) => ({ rowNumber: row.rowNumber, issues: row.issues })));
console.log("Possible duplicate warnings:", preview.rows.flatMap((row) => (row.libraryMatches?.possible || []).map((match) => ({ rowNumber: row.rowNumber, match }))));
if (preview.counts.invalid || preview.counts.duplicate || preview.counts.ready !== preview.counts.total) {
  throw new Error("Preview is not clean. Batch was saved for review but no questions were staged.");
}
console.log("Preview batch:", preview.batchId);
if (!stage) {
  console.log("Preview only. Re-run with --stage to create unpublished DRAFT questions after inspecting this batch.");
} else {
  const result = await call(`/v1/master-questions/imports/${encodeURIComponent(preview.batchId)}/stage`, { method: "POST" });
  console.log("Staging result:", JSON.stringify(result.stagingSummary, null, 2));
  if (result.stagingSummary.failed || result.stagingSummary.remaining) {
    throw new Error("Some rows were not staged. Inspect the persisted batch in the administrator workspace.");
  }
  console.log("All staged questions remain DRAFT and UNPUBLISHED; this script never submits, reviews or publishes.");
}
