CREATE TABLE `assignment_step` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`ASSIGNMENT_ID` bigint NOT NULL,
	`STEP` varchar(10) NOT NULL,
	`REACHED_AT` datetime NOT NULL,
	`SET_BY` bigint,
	CONSTRAINT `assignment_step_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
ALTER TABLE `commission` MODIFY COLUMN `STATUS` varchar(10) NOT NULL DEFAULT 'offer';--> statement-breakpoint
ALTER TABLE `commission` ADD `PAID_AT` datetime;--> statement-breakpoint
ALTER TABLE `assignment_step` ADD CONSTRAINT `assignment_step_ASSIGNMENT_ID_assignment_ID_fk` FOREIGN KEY (`ASSIGNMENT_ID`) REFERENCES `assignment`(`ID`) ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE `assignment_step` ADD CONSTRAINT `assignment_step_SET_BY_user_ID_fk` FOREIGN KEY (`SET_BY`) REFERENCES `user`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX `idx_step_assignment` ON `assignment_step` (`ASSIGNMENT_ID`);--> statement-breakpoint
UPDATE `commission` SET `STATUS` = 'offer' WHERE `STATUS` = 'draft';--> statement-breakpoint
UPDATE `assignment` SET `STATUS` = 'planned' WHERE `STATUS` = 'confirmed';--> statement-breakpoint
UPDATE `assignment` SET `STATUS` = 'delivered' WHERE `STATUS` = 'done';--> statement-breakpoint
INSERT INTO `assignment_step` (`ASSIGNMENT_ID`, `STEP`, `REACHED_AT`) SELECT `ID`, `STATUS`, `UPDATED_AT` FROM `assignment`;
