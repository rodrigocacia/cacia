-- Consulta periódica à Judit: intervalo por escritório e data da última consulta do processo
ALTER TABLE "settings" ADD COLUMN "process_refresh_hours" INTEGER NOT NULL DEFAULT 6;

ALTER TABLE "processes" ADD COLUMN "judit_queried_at" TIMESTAMP(3);
