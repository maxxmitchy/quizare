variable "project_id" {
  description = "Google Cloud Monitoring project. Keep this explicit and verify it before applying."
  type        = string
  default     = "quizare-prod"
}
variable "hostname" {
  description = "Verified production hostname without scheme or path."
  type        = string
  default     = "quizare.ai.studio"
}
variable "notification_channel_ids" {
  description = "Existing Cloud Monitoring notification channel resource names. Create and verify an operator-owned email channel before applying."
  type        = list(string)
  validation {
    condition     = length(var.notification_channel_ids) > 0
    error_message = "At least one verified notification channel is required; do not deploy silent alert policies."
  }
}
