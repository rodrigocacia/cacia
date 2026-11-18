-- Campos da capa do processo no PJe que a Judit não fornece, e a lista de
-- campos corrigidos à mão (que o webhook da Judit não sobrescreve)
ALTER TABLE "processes" ADD COLUMN "judicial_class" TEXT,
ADD COLUMN "main_subject" TEXT,
ADD COLUMN "jurisdiction" TEXT,
ADD COLUMN "judging_body" TEXT,
ADD COLUMN "filed_at" DATE,
ADD COLUMN "tax_amount" DECIMAL(16,2),
ADD COLUMN "digital_court" BOOLEAN,
ADD COLUMN "injunction" BOOLEAN,
ADD COLUMN "priority" TEXT,
ADD COLUMN "judicial_position" TEXT,
ADD COLUMN "competence" TEXT,
ADD COLUMN "manual_fields" TEXT[] DEFAULT ARRAY[]::TEXT[];
