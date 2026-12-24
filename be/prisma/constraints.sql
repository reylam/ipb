-- PostgreSQL CHECK constraints complementary to Prisma schema (docs/design.md v1.2)
ALTER TABLE upsell_rules
  ADD CONSTRAINT chk_upsell_quota_bounds
  CHECK (used_quota >= 0 AND used_quota <= max_quota);

ALTER TABLE ingredient_batches
  ADD CONSTRAINT chk_batch_remaining_non_negative
  CHECK (remaining_qty >= 0);

ALTER TABLE promo_rules
  ADD CONSTRAINT chk_promo_hours_valid
  CHECK (active_start_hour >= 0 AND active_end_hour <= 24 AND active_start_hour < active_end_hour);

ALTER TABLE upsell_rules
  ADD CONSTRAINT chk_upsell_hours_valid
  CHECK (active_start_hour >= 0 AND active_end_hour <= 24 AND active_start_hour < active_end_hour);
