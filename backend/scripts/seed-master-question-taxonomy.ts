const apiBase = (process.env.QUIZARE_API_URL || "https://quizare.ai.studio").replace(/\/$/, "");
const token = process.env.QUIZARE_ADMIN_ID_TOKEN?.trim();
const apply = process.argv.includes("--apply");
if (!token) throw new Error("Set QUIZARE_ADMIN_ID_TOKEN to a fresh Firebase ID token for an authorized QUIZARE administrator.");

type SeedNode = {
  id: string; name: string; slug: string; level: "SUBJECT" | "TOPIC" | "SUBTOPIC";
  parentId: string | null; description: string; active: boolean; sortOrder: number;
};
const definitions: SeedNode[] = [];
const addSubject = (id: string, name: string, description: string, topics: Array<[string, string, string, Array<[string, string]>]>) => {
  definitions.push({ id, name, slug: id.replaceAll("_", "-"), level: "SUBJECT", parentId: null, description, active: true, sortOrder: definitions.length });
  for (const [topicId, topicName, topicDescription, subtopics] of topics) {
    definitions.push({ id: topicId, name: topicName, slug: topicId.replaceAll("_", "-"), level: "TOPIC", parentId: id, description: topicDescription, active: true, sortOrder: definitions.length });
    for (const [subtopicId, subtopicName] of subtopics) {
      definitions.push({ id: subtopicId, name: subtopicName, slug: subtopicId.replaceAll("_", "-"), level: "SUBTOPIC", parentId: topicId, description: topicDescription, active: true, sortOrder: definitions.length });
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

async function call(path: string, init: RequestInit = {}) {
  const response = await fetch(apiBase + path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) },
  });
  const body = await response.json().catch(() => ({})) as { error?: { code?: string; message?: string } };
  if (!response.ok) throw new Error(`${response.status} ${body?.error?.code || "REQUEST_FAILED"}: ${body?.error?.message || response.statusText}`);
  return body;
}

async function main() {
  const current = await call("/v1/question-taxonomy?includeInactive=true") as { nodes: SeedNode[] };
  const byId = new Map(current.nodes.map((node) => [node.id, node]));
  const missing: SeedNode[] = [];
  for (const node of definitions) {
    const existing = byId.get(node.id);
    if (!existing) { missing.push(node); continue; }
    const same = existing.name === node.name && existing.slug === node.slug &&
      existing.level === node.level && existing.parentId === node.parentId &&
      existing.description === node.description && existing.active === true;
    if (!same) throw new Error(`Existing taxonomy node conflicts with seed definition: ${node.id}. No overwrite was attempted.`);
  }
  process.stdout.write(JSON.stringify({
    apiBase, apply, expectedNodes: definitions.length,
    alreadyPresent: definitions.length - missing.length,
    missing: missing.map((node) => ({ id: node.id, level: node.level, parentId: node.parentId })),
  }, null, 2) + "\n");
  if (!apply) {
    process.stdout.write("Dry run only. Re-run with --apply to create missing taxonomy nodes through the audited administrator API.\n");
    return;
  }
  let created = 0;
  for (const node of missing) {
    await call("/v1/question-taxonomy", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(node),
    });
    created += 1;
  }
  process.stdout.write(`Created ${created} taxonomy nodes; ${definitions.length - created} were already present.\n`);
}
main().catch((error: unknown) => {
  process.stderr.write(`Taxonomy seed failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
