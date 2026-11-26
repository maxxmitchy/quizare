# QUIZARE Firestore scheduled backup

This module declares one daily scheduled backup for the selected Firestore database with 14-day retention.

**It is not applied.** Creating scheduled backups requires billing to be enabled and incurs backup storage and restore charges. The repository's current deployment notes say billing has not been authorized. Do not run `terraform apply` until the owner explicitly approves the cost and target project.

## Read-only inspection

```bash
gcloud config get-value project
gcloud firestore backups schedules list --project=quizare-prod --database='(default)'
gcloud firestore backups list --project=quizare-prod --location=europe-west3 --format='table(name,database,state,snapshotTime,expireTime)'
```

Confirm the active project and source database before proceeding.

## Plan only

```bash
terraform init
terraform fmt -check
terraform validate
terraform plan -out=quizare-backup.tfplan \
  -var='project_id=quizare-prod' \
  -var='database_id=(default)'
```

Review the plan with the owner. Apply only after explicit billing/cost approval:

```bash
terraform apply quizare-backup.tfplan
```

## Restore rehearsal

Firestore scheduled-backup restore creates a new database in the same project and source location. It does not overwrite the source database. Use a unique destination database ID and never use `(default)`.

```bash
gcloud firestore backups list --project=quizare-prod --location=europe-west3
gcloud firestore databases restore \
  --project=quizare-prod \
  --source-backup='projects/quizare-prod/locations/europe-west3/backups/BACKUP_ID' \
  --destination-database='quizare-recovery-YYYYMMDD'
```

Wait for the long-running restore operation to complete. Keep the restored database isolated from production traffic. Run a separate API instance with `FIRESTORE_DATABASE_ID=quizare-recovery-YYYYMMDD` and a dedicated test runtime identity.

A Firestore backup contains documents and index configuration, but does not contain Firebase Security Rules or TTL policies. Verify/reapply rules, IAM and TTL configuration on the restored database before using it. Firebase Authentication users and custom claims are separate and need their own recovery plan.

See [the official Firestore backup and restore documentation](https://docs.cloud.google.com/firestore/native/docs/backups) for current requirements and limitations.
