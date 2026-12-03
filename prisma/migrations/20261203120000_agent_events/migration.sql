-- CreateEnum
CREATE TYPE "AgentEventType" AS ENUM ('search', 'quote', 'checkout', 'paid', 'fulfilled');

-- CreateTable
CREATE TABLE "AgentEvent" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "type" "AgentEventType" NOT NULL,
    "productId" TEXT,
    "quoteId" TEXT,
    "orderId" TEXT,
    "agentName" VARCHAR(200) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgentEvent_merchantId_createdAt_idx" ON "AgentEvent"("merchantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AgentEvent_orderId_type_key" ON "AgentEvent"("orderId", "type");

-- AddForeignKey
ALTER TABLE "AgentEvent" ADD CONSTRAINT "AgentEvent_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Keep the new table away from Supabase's Data API, like every other table
-- (see 20261021171405_enable_rls_revoke_api_roles). RLS with no policies denies
-- all rows to other roles; the REVOKE also covers TRUNCATE.
ALTER TABLE "AgentEvent" ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public."AgentEvent" FROM %I', api_role);
    END IF;
  END LOOP;
END
$$;
