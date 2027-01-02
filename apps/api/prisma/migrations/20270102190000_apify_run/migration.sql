-- CreateTable
CREATE TABLE "apify_run" (
    "id" SERIAL NOT NULL,
    "search_key" TEXT NOT NULL,
    "limit" INTEGER NOT NULL,
    "run_id" TEXT,
    "cycle_start" TIMESTAMP(3) NOT NULL,
    "reserved_micro_usd" INTEGER NOT NULL,
    "charged_micro_usd" INTEGER,
    "launched_at" TIMESTAMP(3) NOT NULL,
    "closed_at" TIMESTAMP(3),

    CONSTRAINT "apify_run_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "apify_run_run_id_key" ON "apify_run"("run_id");

-- CreateIndex
CREATE INDEX "apify_run_search_key_closed_at_idx" ON "apify_run"("search_key", "closed_at");

-- CreateIndex
CREATE INDEX "apify_run_cycle_start_idx" ON "apify_run"("cycle_start");
