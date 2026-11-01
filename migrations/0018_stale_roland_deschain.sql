-- A commission without a place takes its assignments' place
UPDATE `commission` c SET c.`LOCATION_ID` = (SELECT MIN(COALESCE(a.`LOCATION_ID`, p.`LOCATION_ID`)) FROM `assignment` a LEFT JOIN `assignment_period` p ON p.`ASSIGNMENT_ID` = a.`ID` WHERE a.`COMMISSION_ID` = c.`ID`) WHERE c.`LOCATION_ID` IS NULL;--> statement-breakpoint
ALTER TABLE `assignment` DROP FOREIGN KEY `assignment_LOCATION_ID_location_ID_fk`;
--> statement-breakpoint
ALTER TABLE `assignment_period` DROP FOREIGN KEY `assignment_period_LOCATION_ID_location_ID_fk`;
--> statement-breakpoint
ALTER TABLE `assignment` DROP COLUMN `LOCATION_ID`;--> statement-breakpoint
ALTER TABLE `assignment` DROP COLUMN `IS_ACTIVE`;--> statement-breakpoint
ALTER TABLE `assignment_period` DROP COLUMN `LABEL`;--> statement-breakpoint
ALTER TABLE `assignment_period` DROP COLUMN `LOCATION_ID`;