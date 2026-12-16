const fs=require("fs");
const path=require("path");
const pkg=require("./package.json");
const migrations=fs.readdirSync("migrations").filter((file)=>/^\d{4}_[a-z0-9_-]+\.sql$/i.test(file)).sort();
const next=migrations[migrations.length-1];
if(next!=="0008_quiz_registrations.sql") {
  throw new Error(`Expected current relational governance/registration migration 0008, got ${String(next)}`);
}
const integration=pkg.scripts.test.includes("postgres-result-publication.integration.test.ts")
  && pkg.scripts.test.includes("postgres-result-governance.integration.test.ts")
  && pkg.scripts.test.includes("postgres-disputes.integration.test.ts")
  && pkg.scripts.test.includes("postgres-result-dispute.integration.test.ts");
const contract=pkg.scripts.test.includes("result-publication.service.test.ts")
  && pkg.scripts.test.includes("result-governance.service.test.ts");
if(!integration||!contract) throw new Error("Result publication/governance contract and integration suites are missing from npm test.");
const root=path.resolve("src");
for(const file of [
  "repositories/result-publication.repository.ts",
  "repositories/postgres-result-publication.repository.ts",
  "services/result-publication.service.ts",
  "services/result-publication.service.test.ts",
  "repositories/postgres-result-publication.integration.test.ts",
  "repositories/result-governance.repository.ts",
  "repositories/postgres-result-governance.repository.ts",
  "services/result-governance.service.ts",
  "services/result-governance.service.test.ts",
  "repositories/postgres-result-governance.integration.test.ts",
  "repositories/result-dispute.repository.ts",
  "repositories/postgres-result-dispute.repository.ts",
  "repositories/postgres-result-dispute.integration.test.ts",
  "services/result-dispute.service.ts",
  "services/result-dispute.service.test.ts",
  "domain/reward-governance.test.ts",
  "repositories/postgres-disputes.integration.test.ts",
]) {
 if(!fs.existsSync(path.join(root,file))) throw new Error(`Missing result publication file: ${file}`);
}
console.log("Result publication slice inventory passed.");
