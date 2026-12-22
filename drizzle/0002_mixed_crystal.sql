CREATE TABLE `family_invitations` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`digest` text NOT NULL,
	`expires` integer NOT NULL,
	`guest` text,
	`label` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `family_invitations_digest_unique` ON `family_invitations` (`digest`);--> statement-breakpoint
CREATE UNIQUE INDEX `family_invitations_guest_unique` ON `family_invitations` (`guest`);--> statement-breakpoint
CREATE INDEX `family_invitation_owner` ON `family_invitations` (`owner`);