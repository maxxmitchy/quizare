# QUIZARE Reward Challenge monitoring alerts

This is an additive Terraform root module for Cloud Monitoring alerts. It does not deploy Cloud Run, enable billing, create notification channels, enable Reward Challenges, or change any financial state.

## Signals

1. **Reward reconciliation required** — an immediate alert when the backend emits a structured `QUIZARE_REWARD_OPERATION_RECONCILIATION_REQUIRED` event for funding, payout or refund uncertainty.
2. **Sustained API 5xx rate** — alerts when the deployed Cloud Run service exceeds the configured server-error rate for five minutes.
3. **Successful API p95 latency** — alerts when successful request p95 latency remains above the configured threshold for ten minutes.

The existing homepage and `/health/ready` uptime checks remain in the existing monitoring configuration; this module does not duplicate them.

## Preconditions

Do not plan/apply this module until all of the following are true:

- The owner has separately approved Google Cloud billing and monitoring costs.
- The `quizare-api` Cloud Run service is deployed in `europe-west3` and the service name is confirmed.
- An operator-owned Cloud Monitoring notification channel exists.
- The channel has been verified with a test notification and its resource name is supplied in `notification_channel_ids`.
- The backend version that emits structured reconciliation events is deployed.

Cloud Run metrics are sampled periodically and may appear with a delay. The log-based reconciliation metric will not produce a time series until the first matching event is written.

## Review and deployment

From this directory:

```bash
terraform init
terraform fmt -check -recursive
terraform validate
terraform plan -var-file=terraform.tfvars
```

Review the plan, project, service, region, notification recipients and estimated monitoring costs with the owner before any apply. Only after explicit approval:

```bash
terraform apply -var-file=terraform.tfvars
```

Do not commit `terraform.tfvars`, state files, credentials or notification secrets. Use a protected remote Terraform state backend before team/production use.

## Alert response

### Reward reconciliation required

1. Open Administration → Payout Monitoring and Financial Reconciliation.
2. Identify the challenge and subsystem (funding, payout or refund).
3. Inspect the persisted intent and exact provider record in the merchant dashboard.
4. Match merchant/client reference, provider reference, amount and currency.
5. Preserve the existing intent. Never create a replacement checkout or blindly retry an uncertain payout/refund.
6. Record the evidence and use only the existing separately authorized reconciliation workflow.

### API 5xx or latency

1. Check `/health/live` and `/health/ready`.
2. Inspect the active Cloud Run revision and structured logs.
3. Check Firestore reachability and runtime IAM.
4. Preserve attempt, result and financial records during mitigation.
5. Roll back only through the approved deployment procedure.

## Explicit limits

- These are alert declarations, not proof of deployed alert delivery.
- No Cloud Scheduler job is created here. Expiry remains administrator-triggered until a separate scheduler identity and authenticated invocation design are approved.
- No alert automatically retries, settles, refunds, releases funds, changes challenge eligibility or mutates Firestore.
- The alert policy is not a payment-provider webhook and is not a substitute for merchant evidence.
