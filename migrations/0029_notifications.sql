CREATE TABLE `notification` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`TYPE` varchar(20) NOT NULL,
	`ACTOR_ID` bigint,
	`ASSIGNMENT_ID` bigint,
	`COMMISSION_ID` bigint,
	`DATA` json NOT NULL,
	`READ_AT` datetime,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `notification_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `push_subscription` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`ENDPOINT` varchar(700) NOT NULL,
	`P256DH` varchar(255) NOT NULL,
	`AUTH` varchar(255) NOT NULL,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `push_subscription_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_push_subscription_endpoint` UNIQUE(`ENDPOINT`)
);
--> statement-breakpoint
ALTER TABLE `assignment` ADD `RESPONSE` varchar(10);--> statement-breakpoint
ALTER TABLE `assignment` ADD `RESPONDED_AT` datetime;--> statement-breakpoint
ALTER TABLE `assignment` ADD `ASSIGNED_BY` bigint;--> statement-breakpoint
ALTER TABLE `notification` ADD CONSTRAINT `notification_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE `notification` ADD CONSTRAINT `notification_ACTOR_ID_user_ID_fk` FOREIGN KEY (`ACTOR_ID`) REFERENCES `user`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE `notification` ADD CONSTRAINT `notification_ASSIGNMENT_ID_assignment_ID_fk` FOREIGN KEY (`ASSIGNMENT_ID`) REFERENCES `assignment`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE `notification` ADD CONSTRAINT `notification_COMMISSION_ID_commission_ID_fk` FOREIGN KEY (`COMMISSION_ID`) REFERENCES `commission`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE `push_subscription` ADD CONSTRAINT `push_subscription_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX `idx_notification_user` ON `notification` (`USER_ID`,`CREATED_AT`);--> statement-breakpoint
CREATE INDEX `idx_push_subscription_user` ON `push_subscription` (`USER_ID`);--> statement-breakpoint
ALTER TABLE `assignment` ADD CONSTRAINT `assignment_ASSIGNED_BY_user_ID_fk` FOREIGN KEY (`ASSIGNED_BY`) REFERENCES `user`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
-- Jobs staffed before confirming existed were already arranged
UPDATE `assignment` SET `RESPONSE` = 'accepted' WHERE `EMPLOYEE_ID` IS NOT NULL;
