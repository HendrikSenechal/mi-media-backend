ALTER TABLE `assignment` ADD `TYPE` varchar(10) DEFAULT 'photo' NOT NULL;--> statement-breakpoint
ALTER TABLE `assignment` ADD `EMPLOYEE_ID` bigint;--> statement-breakpoint
ALTER TABLE `assignment` ADD CONSTRAINT `assignment_EMPLOYEE_ID_user_ID_fk` FOREIGN KEY (`EMPLOYEE_ID`) REFERENCES `user`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX `idx_assignment_employee` ON `assignment` (`EMPLOYEE_ID`);--> statement-breakpoint
UPDATE `assignment` a SET a.`EMPLOYEE_ID` = (SELECT MIN(pc.`USER_ID`) FROM `period_crew` pc JOIN `assignment_period` p ON p.`ID` = pc.`PERIOD_ID` WHERE p.`ASSIGNMENT_ID` = a.`ID`);--> statement-breakpoint
UPDATE `assignment` a SET a.`TYPE` = 'video' WHERE EXISTS (SELECT 1 FROM `period_crew` pc JOIN `assignment_period` p ON p.`ID` = pc.`PERIOD_ID` WHERE p.`ASSIGNMENT_ID` = a.`ID` AND pc.`ROLE` = 'videographer');--> statement-breakpoint
DROP TABLE `period_crew`;--> statement-breakpoint
ALTER TABLE `commission` DROP COLUMN `TYPE`;--> statement-breakpoint
ALTER TABLE `commission` DROP COLUMN `RATE_AMOUNT`;--> statement-breakpoint
ALTER TABLE `commission` DROP COLUMN `STARTS_ON`;--> statement-breakpoint
ALTER TABLE `commission` DROP COLUMN `ENDS_ON`;
