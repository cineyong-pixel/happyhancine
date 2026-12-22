CREATE TABLE `porch_lights` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`target_id` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`closed_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `porch_lights_open_target` ON `porch_lights` (`owner_id`,`target_id`) WHERE "porch_lights"."closed_at" IS NULL;--> statement-breakpoint
CREATE INDEX `porch_lights_owner_created` ON `porch_lights` (`owner_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `porch_lights_public_active` ON `porch_lights` (`closed_at`,`expires_at`);--> statement-breakpoint
CREATE TABLE `porch_postcards` (
	`id` text PRIMARY KEY NOT NULL,
	`light_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`target_id` text NOT NULL,
	`visitor_hash` text NOT NULL,
	`message_id` text NOT NULL,
	`created_at` text NOT NULL,
	`seen_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `porch_postcards_once_per_visitor_light` ON `porch_postcards` (`light_id`,`visitor_hash`);--> statement-breakpoint
CREATE INDEX `porch_postcards_visitor_day` ON `porch_postcards` (`visitor_hash`,`created_at`);--> statement-breakpoint
CREATE INDEX `porch_postcards_owner_created` ON `porch_postcards` (`owner_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `porch_visitors` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL
);
