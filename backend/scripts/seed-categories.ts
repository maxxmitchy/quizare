import "dotenv/config";
import { getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || "quizare-prod";
const databaseId = process.env.FIRESTORE_DATABASE_ID?.trim() || "(default)";
if (projectId !== "quizare-prod" || databaseId !== "(default)") {
  throw new Error('Category seeding is restricted to quizare-prod/(default). Check FIREBASE_PROJECT_ID and FIRESTORE_DATABASE_ID.');
}
const app = getApps()[0] ?? initializeApp({ projectId });
const db = getFirestore(app, databaseId);

const categories = [
  { id: "cat-medical", name: "Medical and Health Sciences", description: "Clinical diagnostics, pharmacology, anatomy, physiology, and public health.", subcategories: ["Pharmacology", "Internal Medicine", "Anatomy", "Epidemiology"], tags: ["clinical", "usmle", "medicine", "health"] },
  { id: "cat-history", name: "History", description: "World civilizations, African political history, modern geopolitics, and archival historiography.", subcategories: ["West African History", "Modern Europe", "Ancient Civilizations"], tags: ["archives", "civilization", "historiography"] },
  { id: "cat-economics", name: "Economics", description: "Macroeconomics, monetary policy, development economics, and econometrics.", subcategories: ["Monetary Policy", "Macroeconomics", "Development", "Public Finance"], tags: ["markets", "central-banking", "fiscal"] },
  { id: "cat-tech", name: "Science and Technology", description: "Distributed systems, physics, molecular biology, semiconductors, and applied computing.", subcategories: ["Systems Architecture", "Physics", "Biotechnology", "AI Foundations"], tags: ["engineering", "computing", "physics"] },
  { id: "cat-business", name: "Business and Entrepreneurship", description: "Unit economics, corporate strategy, accounting standards, and venture operations.", subcategories: ["Strategy", "Financial Accounting", "Operations"], tags: ["strategy", "valuation", "finance"] },
  { id: "cat-law", name: "Law and Politics", description: "Constitutional jurisprudence, contract law, international treaties, and public policy.", subcategories: ["Constitutional Law", "Corporate Law", "International Relations"], tags: ["jurisprudence", "governance", "statutes"] },
  { id: "cat-math", name: "Mathematics", description: "Probability theory, linear algebra, combinatorics, and number theory.", subcategories: ["Probability", "Linear Algebra", "Combinatorics"], tags: ["proofs", "calculus", "statistics"] },
  { id: "cat-geography", name: "Geography", description: "Physical geomorphology, cartography, climate systems, and urban demographics.", subcategories: ["Climatology", "Human Geography", "Cartography"], tags: ["earth", "climate", "borders"] },
  { id: "cat-general", name: "General Knowledge", description: "Cross-disciplinary trivia, contemporary world affairs, and rapid-fire synthesis.", subcategories: ["Current Affairs", "Global Institutions", "Cross-Disciplinary"], tags: ["general", "synthesis", "open"] },
  { id: "cat-literature", name: "Literature and Languages", description: "Comparative world literature, linguistics, classical rhetoric, and literary theory.", subcategories: ["African Literature", "Linguistics", "Classical Rhetoric"], tags: ["novels", "syntax", "criticism"] },
  { id: "cat-arts", name: "Arts and Culture", description: "Architectural movements, visual arts, classical and contemporary musicology.", subcategories: ["Architecture", "Art History", "Musicology"], tags: ["design", "sculpture", "cinema"] },
  { id: "cat-mixed", name: "Mixed Challenges", description: "Multi-domain decathlons combining quantitative, scientific, and humanities rounds.", subcategories: ["Triathlon", "Grand Prix", "Rapid Synthesis"], tags: ["decathlon", "all-round"] },
  { id: "cat-custom", name: "Custom Categories", description: "User-proposed specialized disciplines verified by platform moderators.", subcategories: ["Specialty Certifications", "Regional Studies"], tags: ["custom", "community"] },
];

async function main() {
  const batch = db.batch();
  for (const category of categories) {
    const ref = db.collection("categories").doc(category.id);
    batch.set(ref, {
      ...category, isOfficial: true, moderationStatus: "APPROVED",
      createdBy: "system", updatedAt: FieldValue.serverTimestamp(),
      schemaVersion: 1,
    }, { merge: true });
  }
  await batch.commit();
  process.stdout.write(`Seeded or reconciled ${categories.length} official QUIZARE categories in ${projectId}/${databaseId}.\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`Category seeding failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});