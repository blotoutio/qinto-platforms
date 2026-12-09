CREATE TABLE `onboarding` (
	`shop` text PRIMARY KEY NOT NULL,
	`team_id` text,
	`domain_id` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pixel_state` (
	`shop` text PRIMARY KEY NOT NULL,
	`tracking_enabled` integer DEFAULT true NOT NULL,
	`pushed_enabled` integer,
	`pushed_at` integer,
	`last_push_error` text
);
--> statement-breakpoint
CREATE TABLE `qinto_connections` (
	`shop` text PRIMARY KEY NOT NULL,
	`qinto_user_id` text,
	`qinto_user_email` text,
	`access_token_enc` text NOT NULL,
	`access_token_expires_at` integer NOT NULL,
	`refresh_token_enc` text,
	`scope` text NOT NULL,
	`connected_at` integer NOT NULL,
	`revoked_at` integer
);
--> statement-breakpoint
CREATE TABLE `qinto_oauth_states` (
	`state` text PRIMARY KEY NOT NULL,
	`shop` text NOT NULL,
	`code_verifier` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `qinto_oauth_states_created_at` ON `qinto_oauth_states` (`created_at`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`shop` text NOT NULL,
	`state` text NOT NULL,
	`isOnline` integer DEFAULT false NOT NULL,
	`scope` text,
	`expires` text,
	`accessToken` text NOT NULL,
	`userId` blob,
	`firstName` text,
	`lastName` text,
	`email` text,
	`accountOwner` integer,
	`locale` text,
	`collaborator` integer,
	`emailVerified` integer,
	`refreshToken` text,
	`refreshTokenExpires` text
);
--> statement-breakpoint
CREATE TABLE `site_selections` (
	`shop` text PRIMARY KEY NOT NULL,
	`team_id` text NOT NULL,
	`team_name` text,
	`domain_id` text NOT NULL,
	`site_name` text,
	`root_domain` text NOT NULL,
	`delivery_host` text NOT NULL,
	`using_development_url` integer NOT NULL,
	`selected_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `stores` (
	`shop` text PRIMARY KEY NOT NULL,
	`installed_at` integer NOT NULL
);
