-- Allow customer-entered cash payments while preserving creator attribution.
ALTER TABLE "Payment"
  ALTER COLUMN "createdById" DROP NOT NULL,
  ADD COLUMN "createdByCustomerAccountId" UUID;

CREATE INDEX "Payment_createdByCustomerAccountId_idx"
  ON "Payment"("createdByCustomerAccountId");

ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_createdByCustomerAccountId_fkey"
  FOREIGN KEY ("createdByCustomerAccountId") REFERENCES "CustomerAccount"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Payment_createdBy_actor_check"
  CHECK (("createdById" IS NOT NULL) <> ("createdByCustomerAccountId" IS NOT NULL));
