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

resource "google_firestore_backup_schedule" "daily" {
  project   = var.project_id
  database  = var.database_id
  retention = "1209600s"

  daily_recurrence {}
}
