-- Add separate customer portal authentication and order workflows.
CREATE TYPE "OrderType" AS ENUM ('REQUEST', 'ALREADY_TAKEN');
CREATE TYPE "OrderStatus" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'FULFILLED', 'CONFIRMED', 'REJECTED', 'CANCELLED');
CREATE TYPE "AuditActorType" AS ENUM ('EMPLOYEE', 'CUSTOMER');

ALTER TABLE "AuditLog"
  ADD COLUMN "actorType" "AuditActorType" NOT NULL DEFAULT 'EMPLOYEE',
  ADD COLUMN "customerAccountId" UUID;

CREATE TABLE "CustomerAccount" (
  "id" UUID NOT NULL,
  "businessId" UUID NOT NULL,
  "customerId" UUID NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CustomerAccount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CustomerOrder" (
  "id" UUID NOT NULL,
  "businessId" UUID NOT NULL,
  "customerId" UUID NOT NULL,
  "idempotencyKey" UUID NOT NULL,
  "type" "OrderType" NOT NULL,
  "status" "OrderStatus" NOT NULL DEFAULT 'SUBMITTED',
  "notes" TEXT,
  "rejectionReason" TEXT,
  "collectionDate" TIMESTAMP(3),
  "reviewedById" UUID,
  "reviewedAt" TIMESTAMP(3),
  "fulfilledAt" TIMESTAMP(3),
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CustomerOrder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CustomerOrderItem" (
  "id" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "productName" TEXT NOT NULL,
  "quantity" DECIMAL(12,3) NOT NULL,
  "expectedUnitPrice" DECIMAL(12,2),
  "confirmedUnitPrice" DECIMAL(12,2),
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CustomerOrderItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OrderFinancialLink" (
  "id" UUID NOT NULL,
  "businessId" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "creditEntryId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OrderFinancialLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomerAccount_customerId_key" ON "CustomerAccount"("customerId");
CREATE UNIQUE INDEX "CustomerAccount_businessId_customerId_key" ON "CustomerAccount"("businessId", "customerId");
CREATE INDEX "CustomerAccount_businessId_idx" ON "CustomerAccount"("businessId");
CREATE UNIQUE INDEX "Customer_businessId_id_key" ON "Customer"("businessId", "id");

CREATE UNIQUE INDEX "CustomerOrder_businessId_id_key" ON "CustomerOrder"("businessId", "id");
CREATE UNIQUE INDEX "CustomerOrder_businessId_idempotencyKey_key" ON "CustomerOrder"("businessId", "idempotencyKey");
CREATE INDEX "CustomerOrder_businessId_status_createdAt_idx" ON "CustomerOrder"("businessId", "status", "createdAt");
CREATE INDEX "CustomerOrder_customerId_createdAt_idx" ON "CustomerOrder"("customerId", "createdAt");
CREATE INDEX "CustomerOrderItem_orderId_idx" ON "CustomerOrderItem"("orderId");

CREATE UNIQUE INDEX "OrderFinancialLink_orderId_key" ON "OrderFinancialLink"("orderId");
CREATE UNIQUE INDEX "OrderFinancialLink_creditEntryId_key" ON "OrderFinancialLink"("creditEntryId");
CREATE UNIQUE INDEX "OrderFinancialLink_businessId_orderId_key" ON "OrderFinancialLink"("businessId", "orderId");
CREATE UNIQUE INDEX "OrderFinancialLink_businessId_creditEntryId_key" ON "OrderFinancialLink"("businessId", "creditEntryId");
CREATE INDEX "OrderFinancialLink_businessId_idx" ON "OrderFinancialLink"("businessId");
CREATE UNIQUE INDEX "CreditEntry_businessId_id_key" ON "CreditEntry"("businessId", "id");
CREATE INDEX "AuditLog_customerAccountId_idx" ON "AuditLog"("customerAccountId");

ALTER TABLE "CustomerAccount"
  ADD CONSTRAINT "CustomerAccount_businessId_fkey"
  FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "CustomerAccount_businessId_customerId_fkey"
  FOREIGN KEY ("businessId", "customerId") REFERENCES "Customer"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AuditLog"
  ADD CONSTRAINT "AuditLog_customerAccountId_fkey"
  FOREIGN KEY ("customerAccountId") REFERENCES "CustomerAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CustomerOrder"
  ADD CONSTRAINT "CustomerOrder_businessId_fkey"
  FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "CustomerOrder_businessId_customerId_fkey"
  FOREIGN KEY ("businessId", "customerId") REFERENCES "Customer"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "CustomerOrder_reviewedById_fkey"
  FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CustomerOrderItem"
  ADD CONSTRAINT "CustomerOrderItem_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "CustomerOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrderFinancialLink"
  ADD CONSTRAINT "OrderFinancialLink_businessId_fkey"
  FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "OrderFinancialLink_businessId_orderId_fkey"
  FOREIGN KEY ("businessId", "orderId") REFERENCES "CustomerOrder"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "OrderFinancialLink_businessId_creditEntryId_fkey"
  FOREIGN KEY ("businessId", "creditEntryId") REFERENCES "CreditEntry"("businessId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
