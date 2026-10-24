CREATE TABLE `checklist_item` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`NAME` varchar(255) NOT NULL,
	`CHECKED` tinyint NOT NULL DEFAULT 0,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `checklist_item_ID` PRIMARY KEY(`ID`)
);
