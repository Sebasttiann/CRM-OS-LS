ALTER TABLE "agent_config" ADD COLUMN "llm_price_in_per_m" numeric(12, 6);--> statement-breakpoint
ALTER TABLE "agent_config" ADD COLUMN "llm_price_out_per_m" numeric(12, 6);