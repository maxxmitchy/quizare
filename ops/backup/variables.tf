variable "project_id" {
  description = "Explicit Firestore source project. Production changes require separate owner approval."
  type        = string
  default     = "quizare-prod"
}

variable "database_id" {
  description = "Firestore database to back up."
  type        = string
  default     = "(default)"
}
