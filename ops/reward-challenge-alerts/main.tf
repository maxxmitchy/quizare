terraform {
  required_version = ">= 1.5.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = ">= 6.0, < 8.0"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.api_region
}

resource "google_logging_metric" "reward_reconciliation_required" {
  project = var.project_id
  name    = "quizare_reward_reconciliation_required"
  filter  = <<-EOT
    resource.type="cloud_run_revision"
    jsonPayload.event="QUIZARE_REWARD_OPERATION_RECONCILIATION_REQUIRED"
  EOT

  metric_descriptor {
    metric_kind  = "DELTA"
    value_type   = "INT64"
    unit         = "1"
    display_name = "QUIZARE reward operations requiring reconciliation"
  }

  description = "Counts structured backend events where a Reward Challenge funding, payout or refund operation requires manual reconciliation."
}

resource "google_monitoring_alert_policy" "reward_reconciliation_required" {
  project               = var.project_id
  display_name          = "QUIZARE reward operation requires reconciliation"
  combiner              = "OR"
  enabled               = true
  notification_channels = var.notification_channel_ids

  conditions {
    display_name = "At least one uncertain reward operation"

    condition_threshold {
      filter          = "metric.type=\"logging.googleapis.com/user/quizare_reward_reconciliation_required\" AND resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${var.api_service_name}\" AND resource.labels.location=\"${var.api_region}\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0
      duration        = "0s"

      aggregations {
        alignment_period     = "60s"
        per_series_aligner   = "ALIGN_SUM"
        cross_series_reducer = "REDUCE_SUM"
      }

      trigger {
        count = 1
      }
    }
  }

  documentation {
    mime_type = "text/markdown"
    content   = "A QUIZARE Reward Challenge funding, payout or refund operation has entered an uncertain/reconciliation-required path. Open Administration → Payout Monitoring and Financial Reconciliation. Inspect the exact persisted intent and provider evidence. Do not create a replacement checkout, retry a payout/refund, or manually change settlement state."
  }

  alert_strategy {
    auto_close = "604800s"
  }

  user_labels = {
    service  = "quizare-api"
    severity = "critical"
    domain   = "reward-operations"
  }
}

resource "google_monitoring_alert_policy" "api_5xx_rate" {
  project               = var.project_id
  display_name          = "QUIZARE API sustained 5xx responses"
  combiner              = "OR"
  enabled               = true
  notification_channels = var.notification_channel_ids

  conditions {
    display_name = "5xx response rate exceeds the operational threshold"

    condition_threshold {
      filter          = "metric.type=\"run.googleapis.com/request_count\" AND resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${var.api_service_name}\" AND resource.labels.location=\"${var.api_region}\" AND metric.labels.response_code_class=\"5xx\""
      comparison      = "COMPARISON_GT"
      threshold_value = var.five_xx_rate_threshold_per_second
      duration        = "300s"

      aggregations {
        alignment_period     = "60s"
        per_series_aligner   = "ALIGN_RATE"
        cross_series_reducer = "REDUCE_SUM"
      }

      trigger {
        count = 1
      }
    }
  }

  documentation {
    mime_type = "text/markdown"
    content   = "The QUIZARE API is returning sustained server errors. Check Cloud Run revision logs, /health/ready, runtime identity and Firestore dependency health. Preserve financial intents and do not retry uncertain provider operations."
  }

  alert_strategy {
    auto_close = "604800s"
  }

  user_labels = {
    service  = "quizare-api"
    severity = "critical"
    domain   = "availability"
  }
}

resource "google_monitoring_alert_policy" "api_p95_latency" {
  project               = var.project_id
  display_name          = "QUIZARE API elevated p95 request latency"
  combiner              = "OR"
  enabled               = true
  notification_channels = var.notification_channel_ids

  conditions {
    display_name = "Successful API request p95 latency exceeds threshold"

    condition_threshold {
      filter          = "metric.type=\"run.googleapis.com/request_latencies\" AND resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${var.api_service_name}\" AND resource.labels.location=\"${var.api_region}\" AND metric.labels.response_code_class=\"2xx\""
      comparison      = "COMPARISON_GT"
      threshold_value = var.p95_latency_threshold_ms
      duration        = "600s"

      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_PERCENTILE_95"
      }

      trigger {
        count = 1
      }
    }
  }

  documentation {
    mime_type = "text/markdown"
    content   = "Successful QUIZARE API requests have sustained elevated p95 latency. Inspect Cloud Run revision CPU/memory, Firestore latency and request traces. This metric excludes container startup latency; inspect startup metrics separately when diagnosing cold starts."
  }

  alert_strategy {
    auto_close = "604800s"
  }

  user_labels = {
    service  = "quizare-api"
    severity = "warning"
    domain   = "performance"
  }
}
