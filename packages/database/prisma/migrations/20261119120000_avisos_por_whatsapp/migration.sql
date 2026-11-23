-- Chaves novas dos avisos por WhatsApp (ver AvisosService)
ALTER TABLE "settings" ADD COLUMN "n_w_c_event_reminder" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "settings" ADD COLUMN "n_w_c_event_changed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "settings" ADD COLUMN "n_w_a_handoff" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "settings" ADD COLUMN "n_w_a_event_reminder" BOOLEAN NOT NULL DEFAULT true;
