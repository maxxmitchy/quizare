import "dotenv/config";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { QuestionTaxonomyStore } from "../src/repositories/question-taxonomy-store.js";

const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
const apply = process.argv.includes("--apply");
const productionConfirmed = process.argv.includes("--confirm-production");
if (!projectId) throw new Error("Set FIREBASE_PROJECT_ID explicitly.");
if (projectId === "quizare-prod" && apply && !productionConfirmed) {
  throw new Error("Production writes require both --apply and --confirm-production.");
}
const app = getApps()[0] ?? initializeApp({ projectId });
const db = getFirestore(app);
const store = new QuestionTaxonomyStore(db);

type SeedNode = {
  id: string; name: string; slug: string; level: "SUBJECT" | "TOPIC" | "SUBTOPIC";
  parentId: string | null; description: string; sortOrder: number;
};
const definitions: SeedNode[] = [];
const addSubject = (id: string, name: string, description: string, topics: Array<[string, string, string, Array<[string, string]>]>) => {
  definitions.push({ id, name, slug: id.replaceAll("_", "-"), level: "SUBJECT", parentId: null, description, sortOrder: definitions.length });
  for (const [topicId, topicName, topicDescription, subtopics] of topics) {
    definitions.push({ id: topicId, name: topicName, slug: topicId.replaceAll("_", "-"), level: "TOPIC", parentId: id, description: topicDescription, sortOrder: definitions.length });
    for (const [subtopicId, subtopicName] of subtopics) {
      definitions.push({ id: subtopicId, name: subtopicName, slug: subtopicId.replaceAll("_", "-"), level: "SUBTOPIC", parentId: topicId, description: topicDescription, sortOrder: definitions.length });
    }
  }
};

addSubject("science", "Science", "Natural and physical sciences.", [
  ["biology", "Biology", "Living organisms and life processes.", [["cell_biology", "Cell biology"], ["human_biology", "Human biology"]]],
  ["physics", "Physics", "Matter, energy and physical laws.", [["motion_and_forces", "Motion and forces"], ["energy", "Energy"]]],
  ["chemistry", "Chemistry", "Substances, reactions and materials.", [["elements_and_compounds", "Elements and compounds"], ["chemical_reactions", "Chemical reactions"]]],
]);
addSubject("mathematics", "Mathematics", "Numerical, algebraic and spatial reasoning.", [
  ["arithmetic", "Arithmetic", "Numbers and everyday calculations.", [["fractions_and_decimals", "Fractions and decimals"], ["percentages", "Percentages"]]],
  ["algebra", "Algebra", "Expressions, equations and relationships.", [["expressions", "Expressions"], ["linear_equations", "Linear equations"]]],
  ["geometry", "Geometry", "Shapes, measurement and spatial reasoning.", [["plane_shapes", "Plane shapes"], ["measurement", "Measurement"]]],
]);
addSubject("english_language", "English Language", "English grammar, vocabulary and comprehension.", [
  ["grammar", "Grammar", "Sentence structure and grammatical conventions.", [["parts_of_speech", "Parts of speech"], ["sentence_structure", "Sentence structure"]]],
  ["vocabulary", "Vocabulary", "Word meanings and usage.", [["word_meanings", "Word meanings"], ["synonyms_and_antonyms", "Synonyms and antonyms"]]],
  ["comprehension", "Comprehension", "Reading and interpreting written information.", [["main_ideas", "Main ideas"], ["inference", "Inference"]]],
]);
addSubject("nigerian_studies", "Nigerian Studies", "Nigeria's geography, history and civic institutions.", [
  ["nigeria_geography", "Geography of Nigeria", "Physical and human geography of Nigeria.", [["states_and_capitals", "States and capitals"], ["rivers_and_landforms", "Rivers and landforms"]]],
  ["nigeria_history", "Nigerian History", "Key periods and events in Nigerian history.", [["independence", "Independence"], ["historical_periods", "Historical periods"]]],
  ["civic_education", "Civic Education", "Citizenship and public institutions.", [["national_symbols", "National symbols"], ["government", "Government"]]],
]);
addSubject("digital_literacy", "Digital Literacy", "Computing, internet use and digital safety.", [
  ["computer_fundamentals", "Computer Fundamentals", "Core computing concepts and devices.", [["hardware_and_software", "Hardware and software"], ["data_and_storage", "Data and storage"]]],
  ["internet_basics", "Internet Basics", "Networks, web services and online communication.", [["web_and_browsers", "Web and browsers"], ["networks", "Networks"]]],
  ["cyber_safety", "Cyber Safety", "Privacy, security and responsible digital behaviour.", [["password_security", "Password security"], ["phishing_awareness", "Phishing awareness"]]],
]);

async function main() {
  let created = 0, existing = 0;
  process.stdout.write(`QUIZARE taxonomy seed · ${projectId} · ${apply ? "APPLY" : "DRY RUN"}\n`);
  for (const definition of definitions) {
    const current = await store.getNode(definition.id);
    if (current) {
      const same = current.name === definition.name && current.slug === definition.slug &&
        current.level === definition.level && current.parentId === definition.parentId &&
        current.description === definition.description;
      if (!same) throw new Error(`Existing taxonomy node conflicts with seed definition: ${definition.id}. No overwrite was attempted.`);
      existing += 1;
      continue;
    }
    if (apply) {
      await store.createNode({ actorId: "quizare_seed", node: { ...definition, active: true } });
    }
    created += 1;
  }
  process.stdout.write(JSON.stringify({ projectId, apply, total: definitions.length, createdOrPlanned: created, alreadyPresent: existing }, null, 2) + "\n");
  if (!apply) process.stdout.write("No writes made. Re-run with --apply to create missing nodes. Production also requires --confirm-production.\n");
}
main().catch((error: unknown) => {
  process.stderr.write(`Taxonomy seed failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
