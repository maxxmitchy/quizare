-- Result publication contract and PostgreSQL adapter smoke suite.
-- Use the disposable database configured by QUIZARE_TEST_DATABASE_URL only.

const fs=require("fs");
const path=require("path");
const pkg=require("./package.json");
const migrations=fs.readdirSync("migrations").filter((file)=>/^\d{4}_[a-z0-9_-]+\.sql$/i.test(file)).sort();
const next=migrations[migrations.length-1];
if(next!=="0005_results_publication.sql") {
  throw new Error(`Expected result publication migration 0005, got ${String(next)}`);
}
const integration=pkg.scripts.test.includes("postgres-result-publication.integration.test.ts");
const contract=pkg.scripts.test.includes("result-publication.service.test.ts");
if(!integration||!contract) throw new Error("Result publication contract/integration suites are missing from npm test.");
const root=path.resolve("src");
for(const file of [
  "repositories/result-publication.repository.ts",
  "repositories/postgres-result-publication.repository.ts",
  "services/result-publication.service.ts",
  "services/result-publication.service.test.ts",
  "repositories/postgres-result-publication.integration.test.ts",
]) {
 if(!fs.existsSync(path.join(root,file))) throw new Error(`Missing result publication file: ${file}`);
}
console.log("Result publication slice inventory passed.");
