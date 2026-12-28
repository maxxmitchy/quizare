import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import { FieldPath } from "firebase-admin/firestore";
import { adminDb } from "../firebase.js";
import {
  isAdminInstantCompetition,
  resolveEffectiveInstantQuizStatus,
  toPublicInstantWinner,
} from "../domain/admin-instant-competition.js";

export const discoveryRouter = Router();

type AsyncRouteHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;
const asyncRoute = (handler: AsyncRouteHandler): RequestHandler => (req, res, next) => { void handler(req, res, next).catch(next); };

const PUBLIC_STATUSES = ["REGISTRATION_OPEN", "REGISTRATION_CLOSED", "LIVE", "COMPLETED", "RESULTS_FINALIZED"] as const;
const DEFAULT_PAGE_SIZE = 24;
const MAX_PAGE_SIZE = 48;
type DiscoveryCursor = { createdAtMs: number; id: string };

const encodeCursor = (cursor: DiscoveryCursor): string =>
  Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");

const decodeCursor = (value: unknown): DiscoveryCursor | null => {
  if (typeof value !== "string" || value.length > 512) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Partial<DiscoveryCursor>;
    if (!Number.isSafeInteger(parsed.createdAtMs) || typeof parsed.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(parsed.id)) return null;
    return { createdAtMs: Number(parsed.createdAtMs), id: parsed.id };
  } catch {
    return null;
  }
};

const serializePublicQuiz = (id: string, data: FirebaseFirestore.DocumentData, nowMs: number = Date.now()): FirebaseFirestore.DocumentData => {
  const { inviteCode: _privateInviteCode, ...publicData } = data;
  const isInstant = isAdminInstantCompetition(data);
  const effectiveStatus = isInstant ? resolveEffectiveInstantQuizStatus(data, nowMs) : data.status;
  const sanitizedInstantConfig = isInstant && data.instantCompetition && typeof data.instantCompetition === "object"
    ? {
        closingTimeMs: Number(data.instantCompetition.closingTimeMs ?? data.endTimeMs ?? 0),
        zeroModeratorReviewAcknowledged: data.instantCompetition.zeroModeratorReviewAcknowledged === true,
        publishedAtMs: Number(data.instantCompetition.publishedAtMs ?? data.createdAtMs ?? 0),
        publishedBy: String(data.instantCompetition.publishedBy ?? ""),
        endedWithoutWinnerAtMs: data.instantCompetition.endedWithoutWinnerAtMs ?? null,
        cancelledAtMs: data.instantCompetition.cancelledAtMs ?? null,
        cancelReason: typeof data.instantCompetition.cancelReason === "string" ? data.instantCompetition.cancelReason : null,
        winner: toPublicInstantWinner(data.instantCompetition.winner),
      }
    : data.instantCompetition ?? null;
  const isSafeHttps = (value: string): boolean => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  };
  const sponsors = Array.isArray(data.sponsors)
    ? data.sponsors.filter((sponsor: unknown) => sponsor && typeof sponsor === "object" && !Array.isArray(sponsor))
      .map((sponsor: Record<string, unknown>) => ({
        id: String(sponsor.id ?? "").trim(),
        name: String(sponsor.name ?? "").trim().slice(0, 80),
        websiteUrl: String(sponsor.websiteUrl ?? "").trim(),
        logoUrl: String(sponsor.logoUrl ?? "").trim(),
        logoAssetId: String(sponsor.logoAssetId ?? "").trim(),
        logoStoragePath: String(sponsor.logoStoragePath ?? "").trim(),
        logoProvider: sponsor.logoProvider === "R2" ? "R2" : "",
      }))
      .filter((sponsor: { id: string; name: string; websiteUrl: string; logoUrl: string; logoProvider: string }) =>
        Boolean(sponsor.id && sponsor.name.length >= 2 && isSafeHttps(sponsor.websiteUrl) && isSafeHttps(sponsor.logoUrl) && sponsor.logoProvider === "R2"))
      .slice(0, 10)
    : [];
  return {
    ...publicData,
    sponsors,
    status: effectiveStatus,
    ...(isInstant ? { instantCompetition: sanitizedInstantConfig } : {}),
    id,
    createdAtMs: Number.isFinite(Number(data.createdAtMs)) ? Number(data.createdAtMs) : data.createdAt?.toMillis?.() ?? 0,
    updatedAtMs: Number.isFinite(Number(data.updatedAtMs)) ? Number(data.updatedAtMs) : data.updatedAt?.toMillis?.() ?? 0,
  };
};

const toPublicQuiz = (snapshot: FirebaseFirestore.QueryDocumentSnapshot): FirebaseFirestore.DocumentData =>
  serializePublicQuiz(snapshot.id, snapshot.data());

const matchesSearch = (quiz: FirebaseFirestore.DocumentData, needle: string): boolean => {
  if (!needle) return true;
  const searchable = [
    quiz.title, quiz.description, quiz.categoryName, quiz.creatorName,
    ...(Array.isArray(quiz.tags) ? quiz.tags : []),
  ].filter((value) => typeof value === "string").join(" ").toLocaleLowerCase();
  return searchable.includes(needle);
};

discoveryRouter.get("/challenges", asyncRoute(async (req, res) => {
  const rawLimit = req.query.limit === undefined ? DEFAULT_PAGE_SIZE : Number(req.query.limit);
  if (!Number.isSafeInteger(rawLimit) || rawLimit < 1 || rawLimit > MAX_PAGE_SIZE) {
    return res.status(400).json({ error: { code: "INVALID_PAGE_SIZE", message: `Choose a page size between 1 and ${MAX_PAGE_SIZE}.` } });
  }

  const status = typeof req.query.status === "string" ? req.query.status : "";
  if (status && !(PUBLIC_STATUSES as readonly string[]).includes(status)) {
    return res.status(400).json({ error: { code: "INVALID_DISCOVERY_STATUS", message: "Choose a valid public challenge status." } });
  }
  const categoryId = typeof req.query.categoryId === "string" ? req.query.categoryId : "";
  const difficulty = typeof req.query.difficulty === "string" ? req.query.difficulty : "";
  if (categoryId && !/^[A-Za-z0-9_-]{1,128}$/.test(categoryId)) {
    return res.status(400).json({ error: { code: "INVALID_CATEGORY_FILTER", message: "The selected category is invalid." } });
  }
  if (difficulty && !["FOUNDATIONAL", "INTERMEDIATE", "ADVANCED", "EXPERT"].includes(difficulty)) {
    return res.status(400).json({ error: { code: "INVALID_DIFFICULTY_FILTER", message: "Choose a valid challenge difficulty." } });
  }
  const needle = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80).toLocaleLowerCase() : "";
  const cursorValue = req.query.cursor;
  const cursor = cursorValue === undefined ? null : decodeCursor(cursorValue);
  if (cursorValue !== undefined && !cursor) {
    return res.status(400).json({ error: { code: "INVALID_DISCOVERY_CURSOR", message: "The challenge page cursor is invalid. Refresh the catalogue." } });
  }

  const requestedStatuses = status === "RESULTS_FINALIZED"
    ? ["COMPLETED", "RESULTS_FINALIZED"]
    : status ? [status] : [...PUBLIC_STATUSES];
  let baseQuery: FirebaseFirestore.Query = adminDb.collection("quizzes")
    .where("visibility", "==", "PUBLIC")
    .where("status", "in", requestedStatuses);
  if (categoryId) baseQuery = baseQuery.where("categoryId", "==", categoryId);
  if (difficulty) baseQuery = baseQuery.where("difficulty", "==", difficulty);
  baseQuery = baseQuery.orderBy("createdAtMs", "desc").orderBy(FieldPath.documentId(), "desc");

  const items: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  let scanCursor = cursor;
  let hasMore = false;
  // Filter tombstones after retrieval because older records do not have deletedAtMs.
  const scanSize = 96;
  const maxScans = 6;

  for (let scan = 0; scan < maxScans && items.length < rawLimit; scan += 1) {
    let pageQuery = baseQuery.limit(scanSize);
    if (scanCursor) pageQuery = pageQuery.startAfter(scanCursor.createdAtMs, scanCursor.id);
    const page = await pageQuery.get();
    for (let index = 0; index < page.docs.length; index += 1) {
      const document = page.docs[index]!;
      const data = document.data();
      scanCursor = {
        createdAtMs: Number(data.createdAtMs ?? data.createdAt?.toMillis?.() ?? 0),
        id: document.id,
      };
      if (data.deletedAtMs) continue;
      const quiz = toPublicQuiz(document);
      if (matchesSearch(quiz, needle)) items.push(document);
      if (items.length === rawLimit) {
        hasMore = index < page.docs.length - 1 || page.docs.length === scanSize;
        break;
      }
    }
    if (items.length === rawLimit) break;
    if (page.docs.length < scanSize) {
      hasMore = false;
      break;
    }
    hasMore = true;
  }

  const selected = items.slice(0, rawLimit);
  const lastSelected = selected[selected.length - 1];
  const cursorPosition = items.length === rawLimit && lastSelected
    ? { createdAtMs: Number(toPublicQuiz(lastSelected).createdAtMs), id: lastSelected.id }
    : scanCursor;
  const nextCursor = hasMore && cursorPosition ? encodeCursor(cursorPosition) : null;

  const featuredSnapshot = cursor ? null : await adminDb.collection("quizzes")
    .where("visibility", "==", "PUBLIC")
    .where("featuredOnHome", "==", true)
    .where("status", "in", [...PUBLIC_STATUSES])
    .orderBy("createdAtMs", "desc")
    .limit(100)
    .get();
  const featuredDoc = featuredSnapshot?.docs.find((doc) => !doc.data().deletedAtMs) ?? null;
  const featured = featuredDoc ? toPublicQuiz(featuredDoc) : null;

  return res.json({
    items: selected.map(toPublicQuiz),
    featured,
    nextCursor,
  });
}));

discoveryRouter.get("/challenges/:quizId", asyncRoute(async (req, res) => {
  const quizId = String(req.params.quizId ?? "");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(quizId)) {
    return res.status(404).json({ error: { code: "CHALLENGE_NOT_FOUND", message: "Challenge not found." } });
  }
  const snapshot = await adminDb.collection("quizzes").doc(quizId).get();
  if (!snapshot.exists) return res.status(404).json({ error: { code: "CHALLENGE_NOT_FOUND", message: "Challenge not found." } });
  const quiz = snapshot.data()!;
  if (quiz.deletedAtMs) return res.status(404).json({ error: { code: "CHALLENGE_NOT_FOUND", message: "Challenge not found." } });
  const allowCancelledInstantLink = isAdminInstantCompetition(quiz) && quiz.status === "CANCELLED";
  if (quiz.visibility !== "PUBLIC" || (!(PUBLIC_STATUSES as readonly string[]).includes(String(quiz.status)) && !allowCancelledInstantLink)) {
    return res.status(404).json({ error: { code: "CHALLENGE_NOT_FOUND", message: "Challenge not found." } });
  }
  return res.json({
    quiz: serializePublicQuiz(snapshot.id, quiz),
  });
}));
