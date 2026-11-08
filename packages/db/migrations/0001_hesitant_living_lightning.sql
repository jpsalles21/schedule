CREATE TABLE `agenda_meta` (
	`id` integer PRIMARY KEY NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `blocks` (
	`id` text PRIMARY KEY NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`type` text
);
--> statement-breakpoint
CREATE INDEX `blocks_starts_idx` ON `blocks` (`starts_at`);--> statement-breakpoint
CREATE INDEX `blocks_ends_idx` ON `blocks` (`ends_at`);