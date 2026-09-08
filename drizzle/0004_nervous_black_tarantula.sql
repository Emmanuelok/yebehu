CREATE TABLE `agent_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`agent` text NOT NULL,
	`market_id` text,
	`title` text NOT NULL,
	`input_fingerprint` text NOT NULL,
	`input` text NOT NULL,
	`report` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_run_user_time` ON `agent_runs` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `market_alerts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`market_id` text NOT NULL,
	`kind` text NOT NULL,
	`threshold` real NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`checked_at` text,
	`triggered_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `alert_user_status` ON `market_alerts` (`user_id`,`status`);--> statement-breakpoint
CREATE TABLE `research_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`market_id` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`source` text NOT NULL,
	`stance` text NOT NULL,
	`observed_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `note_user_market` ON `research_notes` (`user_id`,`market_id`);--> statement-breakpoint
CREATE TABLE `saved_scenarios` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`assumptions` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `scenario_user` ON `saved_scenarios` (`user_id`);--> statement-breakpoint
CREATE TABLE `workspace_notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`alert_id` text NOT NULL,
	`cycle` integer NOT NULL,
	`market_id` text NOT NULL,
	`message` text NOT NULL,
	`read_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notification_alert_cycle` ON `workspace_notifications` (`alert_id`,`cycle`);--> statement-breakpoint
CREATE INDEX `notification_user_time` ON `workspace_notifications` (`user_id`,`created_at`);