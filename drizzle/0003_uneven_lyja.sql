CREATE TABLE `action_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`request_key` text NOT NULL,
	`fingerprint` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `action_receipt_user_key` ON `action_receipts` (`user_id`,`request_key`);--> statement-breakpoint
CREATE TABLE `request_buckets` (
	`user_id` text NOT NULL,
	`scope` text NOT NULL,
	`started_at` integer NOT NULL,
	`requests` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `request_bucket_user_scope` ON `request_buckets` (`user_id`,`scope`);