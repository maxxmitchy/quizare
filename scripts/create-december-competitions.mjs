#!/usr/bin/env node
import { createHash } from "node:crypto";

const API = "https://quizare.ai.studio";
const TOKEN = process.env.ADMIN_TOKEN;
const REVIEWER = "8MaDnJ32rsdUaZ1OQWvMDIKWKKp2";
const MODERATOR = "nZNCerMFoIhYzfLt2ZPG0fx5AQi1";
const W1_ID = "quiz_df9bedbaf64340fbb060966439220a3c";

const weeks = [
  {
    label: "Week 2",
    batch: "mqi_253fb438364b4ebfaa17db7fe58806cf",
    title: "QUIZARE Pharmacist Championship 2026 – Week 2: The Therapeutics Challenge",
    start: "2026-12-12T21:00:00.000Z",
  },
  {
    label: "Week 3",
    batch: "mqi_3671c319813241caa5dd541cce98342f",
    title: "QUIZARE Pharmacist Championship 2026 – Week 3: The Pharmacy Practice Challenge",
    start: "2026-12-19T21:00:00.000Z",
  },
  {
    label: "Week 4",
    batch: "mqi_c94656cbbd424b9882ae076d02776efd",
    title: "QUIZARE Pharmacist Championship 2026 – Week 4: The Grand Finale",
    start: "2026-12-26T21:00:00.000Z",
  },
];

if (!TOKEN) {
  console.error("ADMIN_TOKEN is not set in this shell. Sign in and export the admin ID token first.");
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(path, options = {}, attempt = 0) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  let body;
  try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text }; }
  if (response.status === 429 && attempt < 7) {
    const delay = Math.min(15000, 1000 * (2 ** attempt));
    console.log(`Rate limited on ${path}; retrying in ${delay}ms...`);
    await sleep(delay);
    return request(path, options, attempt + 1);
  }
  if (!response.ok) {
    const message = body?.error?.message || JSON.stringify(body);
    throw new Error(`${response.status} ${path}: ${message}`);
  }
  return body;
}

const hash = (value) => createHash("sha256").update(value).digest("hex").slice(0, 32);

async function main() {
  console.log("Checking existing competitions...");
  const mine = await request("/v1/quizzes/mine");
  const existing = Array.isArray(mine.quizzes) ? mine.quizzes : [];
  const template = await request(`/v1/quizzes/${W1_ID}`);
  const base = template.quiz;
  if (!base?.categoryId) throw new Error("Week 1 template did not return a categoryId; refusing to guess the category.");

  const pending = weeks.filter((week) => !existing.some((quiz) => quiz.title === week.title));
  if (pending.length === 0) {
    console.log("Weeks 2–4 already exist. No duplicates created.");
    for (const week of weeks) {
      const quiz = existing.find((item) => item.title === week.title);
      if (quiz) console.log(`${week.label}: ${quiz.id} [${quiz.status}]`);
    }
    return;
  }

  console.log(`Using approved Week 1 category: ${base.categoryName} (${base.categoryId})`);
  console.log(`Creating ${pending.length} competition(s); each contains 50 published canonical questions.`);

  for (const week of pending) {
    console.log(`\nPreparing ${week.label}...`);
    const questions = [];
    for (let row = 2; row <= 51; row += 1) {
      const id = `mq_imp_${hash(`${week.batch}:${row}`)}`;
      const detail = await request(`/v1/master-questions/${id}/admin-detail`);
      const q = detail.question;
      if (!q || q.publicationState !== "PUBLISHED" || q.reviewState !== "APPROVED" || !Number.isSafeInteger(q.publishedVersion)) {
        throw new Error(`${week.label} row ${row}: canonical question ${id} is not currently published and approved.`);
      }
      questions.push({
        id: `q_${hash(`${week.batch}:${row}`)}`,
        sourceMasterQuestionId: id,
        sourceMasterQuestionVersion: q.publishedVersion,
        prompt: "Canonical published question",
        options: ["Option A", "Option B"],
        difficulty: "INTERMEDIATE",
        correctOptionIndex: 0,
        explanation: "Canonical published explanation.",
        sourceReference: "Approved QUIZARE master question",
        categoryTag: "Pharmacy",
        includeInPool: true,
      });
      if (questions.length % 10 === 0) console.log(`  Verified ${questions.length}/50 canonical questions`);
      await sleep(180);
    }

    const startTimeMs = Date.parse(week.start);
    if (!Number.isFinite(startTimeMs) || startTimeMs <= Date.now() + 86_400_000) {
      throw new Error(`${week.label} start time is not more than 24 hours in the future.`);
    }

    const payload = {
      title: week.title,
      description: `A 50-question national pharmacist competition in the QUIZARE Pharmacist Championship 2026. ${week.label} features independently reviewed questions from the approved QUIZARE pharmacy question library. Free entry.`,
      categoryId: base.categoryId,
      categoryName: base.categoryName,
      difficulty: "INTERMEDIATE",
      visibility: "PUBLIC",
      startTimeMs,
      questionTimerSeconds: 10,
      entryFeeMinor: 0,
      currency: "NGN",
      prizeSplit: { firstPercent: 50, secondPercent: 30, thirdPercent: 20 },
      scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
      tags: ["pharmacy", "pharmacists", "championship", "2026", "Nigeria"],
      reviewerId: REVIEWER,
      reviewerName: "Independent Reviewer",
      moderatorId: MODERATOR,
      moderatorName: "Competition Moderator",
      questions,
      submitImmediately: true,
    };

    const result = await request("/v1/quizzes", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    console.log(`CREATED ${week.label}: ${result.quiz.id} [${result.quiz.status}] — ${result.quiz.questionCount} questions`);
    await sleep(500);
  }

  console.log("\nCreation run completed. These competitions are submitted for independent review; they are not public/open for registration until reviewer and moderator approval.");
}

main().catch((error) => {
  console.error("\nCREATION STOPPED:", error.message);
  process.exitCode = 1;
});
