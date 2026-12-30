DROP INDEX IF EXISTS "CustomerWorkspaceAccount_businessNameKey_phone_idx";

ALTER TABLE "CustomerWorkspaceAccount"
  DROP COLUMN "businessName",
  DROP COLUMN "businessNameKey";

CREATE TABLE "CustomerWorkspaceProduct" (
  "id" UUID NOT NULL,
  "accountId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "nameKey" TEXT NOT NULL,
  "lastUnitPrice" DECIMAL(12,2),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CustomerWorkspaceProduct_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomerWorkspaceProduct_accountId_nameKey_key"
  ON "CustomerWorkspaceProduct"("accountId", "nameKey");

CREATE INDEX "CustomerWorkspaceProduct_accountId_updatedAt_idx"
  ON "CustomerWorkspaceProduct"("accountId", "updatedAt");

ALTER TABLE "CustomerWorkspaceProduct"
  ADD CONSTRAINT "CustomerWorkspaceProduct_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "CustomerWorkspaceAccount"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
