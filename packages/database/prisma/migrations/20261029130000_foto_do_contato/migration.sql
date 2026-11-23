-- Foto de perfil do WhatsApp do contato, mostrada na lista e no topo da conversa
ALTER TABLE "chats" ADD COLUMN "contact_picture_url" TEXT,
ADD COLUMN "contact_picture_at" TIMESTAMP(3);
