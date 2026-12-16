variable "project_id" {
  description = "Google Cloud project containing the QUIZARE production API."
  type        = string
}
variable "api_region" {
  description = "Cloud Run region for the QUIZARE API."
  type        = string
  default     = "europe-west3"
}
variable "api_service_name" {
  description = "Cloud Run service name. Must match the deployed API service."
  type        = string
  default     = "quizare-api"
}
variable "notification_channel_ids" {
  description = "Existing Cloud Monitoring notification channel resource names. At least one verified operator-owned channel is required."
  type        = list(string)
  validation {
    condition     = length(var.notification_channel_ids) > 0 && alltrue([for id in var.notification_channel_ids : can(regex("^projects/[^/]+/notificationChannels/[^/]+$", id))])
    error_message = "Provide at least one valid projects/PROJECT_ID/notificationChannels/CHANNEL_ID resource name."
  }
}
variable "five_xx_rate_threshold_per_second" {
  description = "Sustained 5xx request rate threshold in requests per second."
  type        = number
  default     = 0.05
  validation {
    condition     = var.five_xx_rate_threshold_per_second > 0
    error_message = "The 5xx rate threshold must be greater than zero."
  }
}
variable "p95_latency_threshold_ms" {
  description = "Successful API request p95 latency threshold in milliseconds."
  type        = number
  default     = 2500
  validation {
    condition     = var.p95_latency_threshold_ms > 0
    error_message = "The p95 latency threshold must be greater than zero."
  }
}
