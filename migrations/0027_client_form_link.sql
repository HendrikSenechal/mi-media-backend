ALTER TABLE `client` ADD `FORM_TOKEN` varchar(32);--> statement-breakpoint
ALTER TABLE `client` ADD CONSTRAINT `idx_client_form_token` UNIQUE(`FORM_TOKEN`);