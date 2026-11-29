# Per-project spend caps (29/11/2026). Renato: "I'd rather lose a service
# than have to pay €500."
#
# Its own root, applied LOCALLY by an owner, never by CI: it reaches across
# all four projects (NoisySource and KidClub), which no CI identity can see
# (the first try lived in the KidClub root and broke its CI apply), and CI
# can't create budgets anyway (budget.tf, 2026-11-10). CI only applies the
# .tf files at the top of infra/gcp/terraform and infra/gcp/terraform/
# noisysource, so nothing here runs on a merge.
#
#   cd infra/gcp/terraform/billing-caps
#   terraform init
#   terraform apply
#
# What it does: one budget per project, "cap:<project id>", €20 a month,
# publishing to the same topic as the combined €50 budget (budget.tf). The
# billingCutoff function (functions/src/billingCutoffLogic.ts) unlinks that
# project from billing at 100%, or every project when the combined budget
# hits 100%. For that the cutoff's service account gets Project Billing
# Manager on each project (unlinking needs resourcemanager.projects.
# deleteBillingAssignment, nothing on the billing account).

terraform {
  required_providers {
    google = { source = "hashicorp/google" }
  }
  backend "gcs" {
    bucket = "kidclub-terraform-state"
    prefix = "billing-caps"
  }
}

provider "google" {
  project               = "kidclub-dev"
  user_project_override = true
  billing_project       = "kidclub-dev"
}

variable "billing_account_id" {
  type    = string
  default = "01B2DE-83C5F5-B12BC9" # NoisySource Central Billing
}

variable "project_budget_amount" {
  type        = number
  description = "Monthly EUR cap per project; at 100% that project is cut off from billing."
  default     = 20
}

locals {
  # Keep in step with CUTOFF_PROJECTS in functions/src/billingCutoffLogic.ts.
  capped_projects = toset(["noisysource-dev", "noisysource-prod", "rainbow-prod-2454b", "kidclub-dev"])
  # Made by billing-cutoff.tf in the KidClub root (kidclub-dev).
  cutoff_topic = "projects/kidclub-dev/topics/billing-budget-cutoff-trigger"
  cutoff_agent = "serviceAccount:billing-cutoff-agent@kidclub-dev.iam.gserviceaccount.com"
}

data "google_project" "capped" {
  for_each   = local.capped_projects
  project_id = each.key
}

resource "google_billing_budget" "project_caps" {
  for_each        = local.capped_projects
  billing_account = var.billing_account_id
  display_name    = "cap:${each.key}"

  budget_filter {
    projects = ["projects/${data.google_project.capped[each.key].number}"]
  }

  amount {
    specified_amount {
      currency_code = "EUR"
      units         = tostring(var.project_budget_amount)
    }
  }

  # Google's own emails at €10 and €20; the cutoff acts at 100%.
  threshold_rules { threshold_percent = 0.5 }
  threshold_rules { threshold_percent = 1.0 }

  all_updates_rule {
    disable_default_iam_recipients = false
    pubsub_topic                   = local.cutoff_topic
  }
}

resource "google_project_iam_member" "cutoff_can_unlink" {
  for_each = local.capped_projects
  project  = each.key
  role     = "roles/billing.projectManager"
  member   = local.cutoff_agent
}
