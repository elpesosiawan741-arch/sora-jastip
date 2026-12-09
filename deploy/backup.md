# Firestore backup and restore

Backups use Firestore's managed export to a Cloud Storage bucket (Blaze plan required).

## One-time setup

```bash
PROJECT=your-firebase-project-id
BUCKET=gs://$PROJECT-backups
gcloud config set project $PROJECT
gcloud storage buckets create $BUCKET --location=asia-southeast2
# keep 30 days of backups
cat > /tmp/lifecycle.json <<'JSON'
{"rule":[{"action":{"type":"Delete"},"condition":{"age":30}}]}
JSON
gcloud storage buckets update $BUCKET --lifecycle-file=/tmp/lifecycle.json
```

## Daily scheduled backup (recommended)

Firestore has built-in scheduled backups:

```bash
gcloud firestore backups schedules create --database='(default)' --recurrence=daily --retention=14w
gcloud firestore backups schedules list --database='(default)'
```

## Manual export (before risky changes)

```bash
gcloud firestore export $BUCKET/manual-$(date +%Y%m%d-%H%M)
```

## Restore

- From a scheduled backup: `gcloud firestore databases restore --source-backup=<backup-name> --destination-database=restore-test`
  then verify the data in the new database before switching or copying back.
- From an export: `gcloud firestore import $BUCKET/<export-folder>`

Test a restore into a separate database at least once before launch, and after any schema change.

Firebase Storage files (photos, payment proofs) are not included in Firestore backups. Enable
Object Versioning on the Storage bucket so deleted or overwritten files can be recovered:

```bash
gcloud storage buckets update gs://<storage-bucket> --versioning
```
