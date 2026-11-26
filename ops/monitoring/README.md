# QUIZARE production monitoring

This Terraform module defines two external uptime checks and two alert policies:

- HTTPS homepage availability check (HTTP success and valid TLS).
- API/Firestore readiness check at \`/health/ready\`.
- Alert when either check is below 90% success for two minutes.
- Both alerts notify the explicitly supplied Cloud Monitoring channels.

## Safety and prerequisites

- This is configuration, not evidence that monitoring is deployed.
- Confirm the selected monitoring project is \`quizare-prod\` and the hostname is the owner-verified \`quizare.ai.studio\`.
- Create an operator-owned notification channel in Cloud Monitoring and verify its destination first.
- Review Monitoring pricing, billing status and project permissions before applying.
- Do not put credentials in Terraform variables or source control.
- A successful Terraform apply is not an alert-delivery test. Confirm that a real test notification reaches the operator and record the evidence.

## Apply

From this directory:

\`\`\`bash
terraform init
terraform fmt -check
terraform validate
terraform plan -out=quizare-monitoring.tfplan \\
  -var='project_id=quizare-prod' \\
  -var='hostname=quizare.ai.studio' \\
  -var='notification_channel_ids=["projects/quizare-prod/notificationChannels/CHANNEL_ID"]'
\`\`\`

Review the plan with the owner. Only then:

\`\`\`bash
terraform apply quizare-monitoring.tfplan
\`\`\`

After apply, verify both uptime checks and both alert policies in Cloud Monitoring, then trigger a notification-channel test from the console. Do not intentionally break the production service to test the alerts.

## Still separate

This module does not configure Cloud Billing budgets, log-based application error metrics, Firebase Auth event monitoring, backup-job alerts, or an on-call rotation. Those need a named owner, approved thresholds and verified notification destinations. Source documentation describes the AI Studio full-stack server as the default and a standalone Cloud Run API as a prepared alternative. The actual serving runtime and runtime service identity still require live owner verification; keep these external URL checks independent of that unresolved selection.
