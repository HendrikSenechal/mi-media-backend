ALTER TABLE `user` ADD `CALENDAR_TOKEN` varchar(64);--> statement-breakpoint
ALTER TABLE `user` ADD CONSTRAINT `idx_user_calendar_token_unique` UNIQUE(`CALENDAR_TOKEN`);