ALTER TABLE "incentive_tools"
ADD COLUMN "geoReportCode" TEXT,
ADD COLUMN "clickReportCode" TEXT;

UPDATE "incentive_tools"
SET
  "geoReportCode" = replace(gen_random_uuid()::text, '-', ''),
  "clickReportCode" = replace(gen_random_uuid()::text, '-', '');

ALTER TABLE "incentive_tools"
ALTER COLUMN "geoReportCode" SET DEFAULT replace(gen_random_uuid()::text, '-', ''),
ALTER COLUMN "clickReportCode" SET DEFAULT replace(gen_random_uuid()::text, '-', ''),
ALTER COLUMN "geoReportCode" SET NOT NULL,
ALTER COLUMN "clickReportCode" SET NOT NULL;

CREATE UNIQUE INDEX "incentive_tools_geoReportCode_key" ON "incentive_tools"("geoReportCode");
CREATE UNIQUE INDEX "incentive_tools_clickReportCode_key" ON "incentive_tools"("clickReportCode");

ALTER TABLE "incentive_tools"
ADD CONSTRAINT "incentive_tools_report_codes_distinct_check"
CHECK ("geoReportCode" <> "clickReportCode");
