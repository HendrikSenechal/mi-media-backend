CREATE TABLE `context_item` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`SOURCE` varchar(20) NOT NULL,
	`TITLE` varchar(255) NOT NULL,
	`SUMMARY` text,
	`URL` varchar(1000),
	`SOURCE_NAME` varchar(255),
	`EVENT_DATE` date,
	`RELEVANT_UNTIL` date,
	`RELEVANCE` tinyint NOT NULL DEFAULT 50,
	`REASON` text,
	`PLATFORMS` json NOT NULL,
	`NICHES` json NOT NULL,
	`YEARLY` tinyint NOT NULL DEFAULT 0,
	`PINNED` tinyint NOT NULL DEFAULT 0,
	`DISMISSED` tinyint NOT NULL DEFAULT 0,
	`FINGERPRINT` varchar(64) NOT NULL,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	`UPDATED_AT` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `context_item_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_context_item_fingerprint` UNIQUE(`FINGERPRINT`)
);
--> statement-breakpoint
CREATE TABLE `context_run` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`SOURCE` varchar(20) NOT NULL,
	`STARTED_AT` timestamp NOT NULL DEFAULT (now()),
	`FINISHED_AT` timestamp,
	`STATUS` varchar(10) NOT NULL DEFAULT 'running',
	`MODEL` varchar(255),
	`FOUND` int NOT NULL DEFAULT 0,
	`ADDED` int NOT NULL DEFAULT 0,
	`MESSAGE` text,
	CONSTRAINT `context_run_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE INDEX `idx_context_item_source` ON `context_item` (`SOURCE`,`RELEVANCE`);--> statement-breakpoint
CREATE INDEX `idx_context_run_source` ON `context_run` (`SOURCE`,`STARTED_AT`);