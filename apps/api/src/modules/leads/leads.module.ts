import { Module } from '@nestjs/common';
import { AvisosModule } from '../avisos/avisos.module';
import { PipelinesModule } from '../pipelines/pipelines.module';
import { TagsModule } from '../tags/tags.module';
import { LeadsController } from './leads.controller';
import { LeadsService } from './leads.service';

@Module({
  // AvisosModule: a conversão que cria cliente avisa o dono do escritório.
  imports: [PipelinesModule, TagsModule, AvisosModule],
  controllers: [LeadsController],
  providers: [LeadsService],
  exports: [LeadsService],
})
export class LeadsModule {}
