import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsOptional, IsString, ValidateNested } from 'class-validator';
import { LineupEntryDto } from './lineup-entry.dto';

export class SaveLineupDto {
  @IsOptional()
  @IsString()
  teamId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => LineupEntryDto)
  entries!: LineupEntryDto[];
}
