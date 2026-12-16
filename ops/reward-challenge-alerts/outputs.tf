output "reconciliation_metric_name" {
  description = "Cloud Logging metric used to count uncertain reward operations."
  value       = google_logging_metric.reward_reconciliation_required.name
}
output "alert_policy_names" {
  description = "Cloud Monitoring alert policy resource names."
  value = [
    google_monitoring_alert_policy.reward_reconciliation_required.name,
    google_monitoring_alert_policy.api_5xx_rate.name,
    google_monitoring_alert_policy.api_p95_latency.name,
  ]
}
