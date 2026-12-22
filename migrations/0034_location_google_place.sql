ALTER TABLE `location` ADD `GOOGLE_PLACE_ID` varchar(255);--> statement-breakpoint
ALTER TABLE `location` ADD CONSTRAINT `idx_location_google_place` UNIQUE(`GOOGLE_PLACE_ID`);