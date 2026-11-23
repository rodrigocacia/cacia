import { Module } from '@nestjs/common';
import { AvisosModule } from '../avisos/avisos.module';
import { CalendarsModule } from '../calendars/calendars.module';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';

@Module({
  // CalendarsModule pela disponibilidade: marcar compromisso sem olhar a
  // agenda foi o que permitiu dois no mesmo horário.
  // AvisosModule: compromisso novo, remarcado ou cancelado avisa por WhatsApp.
  imports: [CalendarsModule, AvisosModule],
  controllers: [EventsController],
  providers: [EventsService],
  exports: [EventsService],
})
export class EventsModule {}
