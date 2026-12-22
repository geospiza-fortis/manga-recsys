terraform {
  backend "gcs" {
    bucket = "manga-recsys-tfstate"
    prefix = "manga-recsys"
  }
}

terraform {
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
  }
  // the removed block below needs 1.7
  required_version = ">= 1.7"
}


locals {
  project_id = "manga-recsys"
  region     = "us-central1"
  repo_name  = "manga-recsys"
}

provider "google" {
  project = local.project_id
  region  = local.region
}

data "google_project" "project" {}

resource "google_storage_bucket" "default" {
  name                        = local.repo_name
  location                    = "US"
  uniform_bucket_level_access = true
  cors {
    origin          = ["*"]
    method          = ["GET"]
    response_header = ["*"]
    max_age_seconds = 3600
  }
}

// make a non-public bucket that we use for caching static files; we can remove
// files after a while; we also don't need cors headers
resource "google_storage_bucket" "cache" {
  name                        = "${local.repo_name}-cache"
  location                    = "US"
  uniform_bucket_level_access = true
  // the feed is only ever read back within 5 minutes of being written
  lifecycle_rule {
    condition {
      age = 1
    }
    action {
      type = "Delete"
    }
  }
}

resource "google_storage_bucket_iam_member" "default-public" {
  bucket = google_storage_bucket.default.name
  // read files by name only; objectViewer would also allow listing the bucket
  role   = "roles/storage.legacyObjectReader"
  member = "allUsers"

  // changing the role replaces this, and the site needs public reads throughout
  lifecycle {
    create_before_destroy = true
  }
}


resource "google_project_service" "default" {
  for_each = toset(["run", "cloudbuild", "iam", "artifactregistry"])
  service  = "${each.key}.googleapis.com"
}

// Container Registry is shut down. Stop tracking it, but leave the old bucket
// (artifacts.manga-recsys.appspot.com) alone so it can be deleted by hand.
removed {
  from = google_container_registry.registry
  lifecycle {
    destroy = false
  }
}

// gcr.io/<project> now redirects here; the location and name are fixed by Google
resource "google_artifact_registry_repository" "gcr" {
  location      = "us"
  repository_id = "gcr.io"
  format        = "DOCKER"

  // keep policies win over delete policies
  cleanup_policies {
    id     = "keep-recent"
    action = "KEEP"
    most_recent_versions {
      keep_count = 3
    }
  }
  cleanup_policies {
    id     = "delete-old"
    action = "DELETE"
    condition {
      older_than = "2592000s" // 30 days
    }
  }

  depends_on = [google_project_service.default["artifactregistry"]]
}

resource "google_artifact_registry_repository_iam_member" "cloudbuild" {
  location   = google_artifact_registry_repository.gcr.location
  repository = google_artifact_registry_repository.gcr.name
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${google_service_account.cloudbuild.email}"
}

// the public app only needs to read and write its feed cache
resource "google_service_account" "app" {
  account_id = "app-${local.repo_name}"
}

resource "google_storage_bucket_iam_member" "app-cache" {
  bucket = google_storage_bucket.cache.name
  role   = "roles/storage.objectUser"
  member = "serviceAccount:${google_service_account.app.email}"
}

// the sync job only needs the data bucket; rsync also reads bucket metadata
resource "google_service_account" "sync" {
  account_id = "sync-${local.repo_name}"
}

resource "google_storage_bucket_iam_member" "sync-data" {
  for_each = toset(["roles/storage.objectUser", "roles/storage.legacyBucketReader"])
  bucket   = google_storage_bucket.default.name
  role     = each.key
  member   = "serviceAccount:${google_service_account.sync.email}"
}

resource "google_service_account" "cloudbuild" {
  account_id = "cloudbuild-${local.repo_name}"
}

resource "google_project_iam_member" "cloudbuild" {
  for_each = toset([
    "roles/logging.logWriter",
    "roles/run.admin",
  ])
  project = data.google_project.project.project_id
  role    = each.key
  member  = "serviceAccount:${google_service_account.cloudbuild.email}"
}

// deploying a service requires acting as its runtime account, and only that one
resource "google_service_account_iam_member" "cloudbuild-app" {
  service_account_id = google_service_account.app.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.cloudbuild.email}"
}

resource "google_cloudbuild_trigger" "github" {
  github {
    name  = local.repo_name
    owner = "geospiza-fortis"
    push {
      branch       = "^main$"
      invert_regex = false
    }
  }
  substitutions = {
    _REGION            = local.region
    _VITE_STATIC_HOST  = "https://storage.googleapis.com/${google_storage_bucket.default.name}"
    _VITE_CACHE_BUCKET = google_storage_bucket.cache.name
  }
  filename        = "cloudbuild.yaml"
  service_account = google_service_account.cloudbuild.id
  depends_on = [
    google_project_service.default["cloudbuild"],
    google_service_account_iam_member.cloudbuild-app,
    google_project_iam_member.cloudbuild["roles/logging.logWriter"],
  ]
}


resource "google_cloud_run_v2_service" "default" {
  name     = local.repo_name
  location = local.region

  template {
    service_account = google_service_account.app.email
    scaling {
      max_instance_count = 2
    }
    containers {
      image = "gcr.io/${local.project_id}/${local.repo_name}-app:latest"
      resources {
        limits = {
          cpu    = "1000m"
          memory = "512Mi"
        }
        // must be explicit once resources is set, otherwise CPU is always billed
        cpu_idle          = true
        startup_cpu_boost = true
      }
    }
  }

  traffic {
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
    percent = 100
  }

  // cloud build deploys each commit's image, so leave that to the pipeline
  lifecycle {
    ignore_changes = [client, client_version, template[0].containers[0].image, template[0].revision]
  }

  depends_on = [google_project_service.default["run"]]
}

resource "google_cloud_run_service_iam_member" "all-users" {
  service  = google_cloud_run_v2_service.default.name
  location = google_cloud_run_v2_service.default.location
  role     = "roles/run.invoker"
  member   = "allUsers"
}

output "service_url" {
  value = google_cloud_run_v2_service.default.uri
}

// add a cloud run job
resource "google_cloud_run_v2_job" "sync-tar-to-gz" {
  name     = "sync-tar-to-gz"
  location = local.region

  template {
    parallelism = 1
    task_count  = 1
    template {
      service_account = google_service_account.sync.email
      max_retries     = 0
      timeout         = "3600s"
      containers {
        image = "gcr.io/${local.project_id}/${local.repo_name}-sys:latest"
        command = [
          "bash", "-c",
        ]
        args = [
          // use a here document to write out the script
          <<EOF
            manga-recsys sync download --path data/tar/ &&
            manga-recsys sync untar-gz --cores 4 &&
            manga-recsys sync upload-gz
          EOF
        ]
        resources {
          limits = {
            cpu    = "8000m"
            memory = "16Gi"
          }
        }
      }
    }
  }
}
