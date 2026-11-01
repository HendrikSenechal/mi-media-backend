ALTER TABLE `commission` ADD `LOCATION_ID` bigint;--> statement-breakpoint
ALTER TABLE `commission` ADD CONSTRAINT `commission_LOCATION_ID_location_ID_fk` FOREIGN KEY (`LOCATION_ID`) REFERENCES `location`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX `idx_commission_location` ON `commission` (`LOCATION_ID`);