-- Hold reason from strict re-qualification and last delivery event. Additive; also applied at runtime.
ALTER TABLE "leaguepour_lp"."AcquisitionProspect" ADD COLUMN IF NOT EXISTS "holdReason" TEXT;
ALTER TABLE "leaguepour_lp"."AcquisitionProspect" ADD COLUMN IF NOT EXISTS "deliveryStatus" TEXT;
