import { Module } from '@nestjs/common';
import { AvisosModule } from '../avisos/avisos.module';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';

@Module({
  // AvisosModule: cliente novo avisa o dono do escritório por WhatsApp.
  imports: [AvisosModule],
  controllers: [CustomersController],
  providers: [CustomersService],
  exports: [CustomersService],
})
export class CustomersModule {}
