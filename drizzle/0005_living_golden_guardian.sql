DROP INDEX `agent_run_user_time`;--> statement-breakpoint
CREATE INDEX `agent_run_user` ON `agent_runs` (`user_id`);--> statement-breakpoint
DROP INDEX `notification_user_time`;--> statement-breakpoint
CREATE INDEX `notification_user` ON `workspace_notifications` (`user_id`);--> statement-breakpoint
ALTER TABLE `custom_markets` ADD `version` integer DEFAULT 1 NOT NULL;