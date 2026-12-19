ALTER TABLE `social_post` ADD `ORIGIN` varchar(10) DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE `social_post` ADD `COMMISSION_ID` bigint;--> statement-breakpoint
ALTER TABLE `social_post` ADD `PHOTOS` json;--> statement-breakpoint
ALTER TABLE `social_post` ADD `CONTEXT_ITEM_IDS` json;--> statement-breakpoint
ALTER TABLE `social_post` ADD `REASON` text;--> statement-breakpoint
ALTER TABLE `social_post` ADD `MODEL_VERSION` varchar(255);--> statement-breakpoint
ALTER TABLE `social_post` ADD CONSTRAINT `social_post_COMMISSION_ID_commission_ID_fk` FOREIGN KEY (`COMMISSION_ID`) REFERENCES `commission`(`ID`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_social_post_origin` ON `social_post` (`ORIGIN`,`STATUS`);