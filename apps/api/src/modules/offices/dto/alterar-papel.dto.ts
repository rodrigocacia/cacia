import { IsEnum } from 'class-validator';
import { Role } from '@cacia/database';

export class AlterarPapelDto {
  @IsEnum(Role, { message: 'Papel inválido' })
  role!: Role;
}
