-- Treinamento da IA: instruções livres no agente e base de conhecimento do escritório
ALTER TABLE "agents" ADD COLUMN "instructions" TEXT;

ALTER TABLE "documents" ADD COLUMN "knowledge_base" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "documents_office_id_knowledge_base_idx" ON "documents"("office_id", "knowledge_base");
