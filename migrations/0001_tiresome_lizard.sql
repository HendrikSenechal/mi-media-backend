CREATE TABLE `user` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`ACTIVE` tinyint NOT NULL DEFAULT 1,
	`EMAIL` varchar(255) NOT NULL,
	`NAME` varchar(255) NOT NULL,
	`LASTNAME` varchar(255) NOT NULL,
	`PASSWORD` varchar(255) NOT NULL,
	`ROLE` varchar(20) NOT NULL,
	CONSTRAINT `user_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_user_email_unique` UNIQUE(`EMAIL`)
);
