import { Module } from '@nestjs/common';
import { ChatsModule } from '@/modules/chats/chats.module';
import { FilasModule } from '@/worker/filas/filas.module';
import { AvisosService } from './avisos.service';

/**
 * Avisos por WhatsApp.
 *
 * Carregado pela API (cadastros, webhooks) e pelo worker (lembretes, IA).
 * ChatsModule porque o aviso ao contato entra na conversa antes de sair.
 */
@Module({
  imports: [FilasModule, ChatsModule],
  providers: [AvisosService],
  exports: [AvisosService],
})
export class AvisosModule {}
