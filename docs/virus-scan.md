# Malware scanning for PDFs, videos and Markdown

MITTE OS v0.4 scans new uploads on submission, including private messages and videos from local MCP. The [local preview](local-test.md#simulated-file-scanning) simulates results. SQLite is for development only.

## Data flow

1. The server validates file format, count and size. It sends the bytes, including embedded metadata, over an encrypted connection to a private S3 bucket in Frankfurt. Each copy gets a random key. The server omits the original filename, message text and user ID. Images go through a separate sanitization process. Existing attachments, backups and local drafts stay untouched.
2. [GuardDuty scans the copy in the same region](https://docs.aws.amazon.com/guardduty/latest/ug/how-malware-protection-for-s3-gdu-works.html). The service waits up to 30 seconds. Only `GuardDutyMalwareScanStatus=NO_THREATS_FOUND` releases the checksum-verified original. A detection, unsupported file or missing result blocks the whole submission before storage in Supabase or notification. A clean scan cannot guarantee safety or grant read access.
3. The app immediately attempts deletion with a separate timeout. Interrupted cleanups fall back to a one-day S3 lifecycle rule. Removal is asynchronous. Keep copies private and out of backups. Each server process allows 60 upload attempts involving these formats per account per ten minutes.

<a id="datenverarbeitung-ohne-opt-out"></a>

## AWS data processing

The template leaves organization policies unchanged. Without an opt-out, [AWS service terms, section 87](https://aws.amazon.com/service-terms/) allow AWS to retain material classified as malicious outside the region to improve security services. As of 27 December 2026, [GuardDuty documentation](https://docs.aws.amazon.com/guardduty/latest/ug/guardduty-opting-out-using-data.html) said AWS did not exercise this option. EU-only processing remains unguaranteed. Before using member files, review the data processing agreement, possible international transfers and member notices. False positives can affect personal files.

## Setup in Frankfurt

- Deploy [the CloudFormation template](virus-scan.yaml) separately for each service in `eu-central-1`. Its scan plan covers new objects under `eingang/`. It enables no other GuardDuty features and creates no service credentials. [Pricing](https://docs.aws.amazon.com/guardduty/latest/ug/pricing-malware-protection-for-s3-guardduty.html) depends on volume and file count. S3 requests, storage, tagging and events can cost extra even within the free scan allowance.
- Block public access. Require encryption in transit and at rest. Disable replication and versioning. Only the scanning role may change tags. Map `Speicher` to `MITTE_PRUEFUNG_SPEICHER` and `Konto` to `MITTE_PRUEFUNG_KONTO`. Assign only the `Dienstrechte` policy to a dedicated service identity. It can create and delete copies and read tags. Deny content reads, listing, backup and email access.
- Store `MITTE_PRUEFUNG_ID` and `MITTE_PRUEFUNG_SCHLUESSEL` as protected service variables and rotate them regularly. Keep secrets out of Git, browsers and logs. Partial configuration prevents startup. Omitting all four values blocks new uploads of these three types. Never substitute simulated responses.
- Allow Markdown in private Supabase storage. If only Markdown is missing on staging, obtain separate approval and verify the backup. Set `MITTE_STAGING_MARKDOWN_STAND` to the bucket's existing modification time in ISO format. With scanning configured, staging can add `text/markdown` once through the Storage API to that unchanged private bucket with a 10 MB limit. Any other change invalidates approval. Remove the setting after verification.

## Verification and rollback

Before processing member data, check the plan, tag and deletion with a harmless fixture in the separate scan bucket. Verify the service identity cannot supply or alter tags. Use only local application writes. Run `node --test tests/virus-scan.test.mjs` and the [local database tests](../CONTRIBUTING.md#local-testing) for unknown results, permission failures, detections and timeouts.

For incidents, inspect [role permissions](https://docs.aws.amazon.com/guardduty/latest/ug/malware-protection-s3-iam-policy-prerequisite.html), the event rule and [tagging](https://docs.aws.amazon.com/guardduty/latest/ug/monitor-enable-s3-object-tagging-malware-protection.html). Never set a scan tag manually. To roll back, first block new uploads of all three types, then revoke access and check for leftover copies before removing infrastructure.
