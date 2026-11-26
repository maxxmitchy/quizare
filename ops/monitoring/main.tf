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
}

resource "google_monitoring_uptime_check_config" "frontend" {
  display_name       = "QUIZARE production homepage"
  timeout            = "10s"
  period             = "60s"
  log_check_failures = true

  monitored_resource {
    type   = "uptime_url"
    labels = { project_id = var.project_id, host = var.hostname }
  }

  http_check {
    path         = "/"
    port         = "443"
    use_ssl      = true
    validate_ssl = true
  }
}

resource "google_monitoring_uptime_check_config" "api_readiness" {
  display_name     = "QUIZARE production API and Firestore readiness"
  timeout          = "10s"
  period           = "60s"
  selected_regions = ["EUROPE"]

  monitored_resource {
    type   = "uptime_url"
    labels = { project_id = var.project_id, host = var.hostname }
  }

  http_check {
    path         = "/health/ready"
    port         = 443
    use_ssl      = true
    validate_ssl = true
  }

  content_matchers {
    content = "\"status\":\"ready\""
    matcher = "CONTAINS_STRING"
  }
}

resource "google_monitoring_alert_policy" "frontend_uptime" {
  display_name          = "QUIZARE homepage availability"
  combiner              = "OR"
  enabled               = true
  notification_channels = var.notification_channel_ids

  conditions {
    display_name = "Homepage uptime below 90 percent"

    condition_threshold {
      filter          = "metric.type=\"monitoring.googleapis.com/uptime_check/check_passed\" AND metric.label.check_id=\"${google_monitoring_uptime_check_config.frontend.uptime_check_id}\""
      comparison      = "COMPARISON_LT"
      threshold_value = 0.9
      duration        = "120s"

      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_FRACTION_TRUE"
      }

      trigger {
        count = 1
      }
    }
  }

  documentation {
    mime_type = "text/markdown"
    content   = "QUIZARE homepage uptime has fallen below the configured threshold. Check DNS, hosting release, TLS and the selected runtime. Do not modify competition records during initial triage."
  }
}

resource "google_monitoring_alert_policy" "api_readiness" {
  display_name          = "QUIZARE API and Firestore readiness"
  combiner              = "OR"
  enabled               = true
  notification_channels = var.notification_channel_ids

  conditions {
    display_name = "API readiness uptime below 90 percent"

    condition_threshold {
      filter          = "metric.type=\"monitoring.googleapis.com/uptime_check/check_passed\" AND metric.label.check_id=\"${google_monitoring_uptime_check_config.api_readiness.uptime_check_id}\""
      comparison      = "COMPARISON_LT"
      threshold_value = 0.9
      duration        = "120s"

      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_FRACTION_TRUE"
      }

      trigger {
        count = 1
      }
    }
  }

  documentation {
    mime_type = "text/markdown"
    content   = "QUIZARE API or Firestore readiness is failing. Check the /health/ready response, runtime identity, Firestore IAM and dependency status. Preserve attempt and result records."
  }
}
