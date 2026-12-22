ALTER TABLE "diagram_revisions" ADD COLUMN "style" json DEFAULT '{}'::json NOT NULL;--> statement-breakpoint
ALTER TABLE "diagrams" ADD COLUMN "style" json DEFAULT '{}'::json NOT NULL;