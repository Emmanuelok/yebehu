CREATE TABLE `practice_pools` (
	`id` text PRIMARY KEY NOT NULL,
	`q_yes` real NOT NULL,
	`q_no` real NOT NULL,
	`version` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `practice_positions` (
	`user_id` text NOT NULL,
	`market_id` text NOT NULL,
	`yes_qty` integer DEFAULT 0 NOT NULL,
	`no_qty` integer DEFAULT 0 NOT NULL,
	`yes_cost` integer DEFAULT 0 NOT NULL,
	`no_cost` integer DEFAULT 0 NOT NULL,
	`realized` integer DEFAULT 0 NOT NULL,
	`version` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `practice_position_user_market` ON `practice_positions` (`user_id`,`market_id`);--> statement-breakpoint
CREATE TABLE `practice_trades` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`market_id` text NOT NULL,
	`request_key` text NOT NULL,
	`action` text NOT NULL,
	`side` text NOT NULL,
	`quantity` integer NOT NULL,
	`amount` integer NOT NULL,
	`after_price` real NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `practice_request` ON `practice_trades` (`user_id`,`request_key`);--> statement-breakpoint
CREATE INDEX `practice_trade_market_time` ON `practice_trades` (`market_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `practice_trade_user_time` ON `practice_trades` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `practice_wallets` (
	`user_id` text PRIMARY KEY NOT NULL,
	`balance` integer NOT NULL,
	`version` integer DEFAULT 0 NOT NULL
);
