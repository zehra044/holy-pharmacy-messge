-- Let customers record their supplier invoice as an attributed credit entry.
ALTER TABLE "CustomerOrder"
  ADD COLUMN "invoiceNumber" TEXT;

ALTER TABLE "CreditEntry"
  ALTER COLUMN "createdById" DROP NOT NULL,
  ADD COLUMN "createdByCustomerAccountId" UUID;

CREATE UNIQUE INDEX "CustomerOrder_businessId_invoiceNumber_key"
  ON "CustomerOrder"("businessId", "invoiceNumber");
CREATE INDEX "CreditEntry_createdByCustomerAccountId_idx"
  ON "CreditEntry"("createdByCustomerAccountId");

ALTER TABLE "CreditEntry"
  ADD CONSTRAINT "CreditEntry_createdByCustomerAccountId_fkey"
  FOREIGN KEY ("createdByCustomerAccountId") REFERENCES "CustomerAccount"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "CreditEntry_createdBy_actor_check"
  CHECK (("createdById" IS NOT NULL) <> ("createdByCustomerAccountId" IS NOT NULL));
