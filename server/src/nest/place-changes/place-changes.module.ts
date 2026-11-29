import { PlaceChangeLog } from '../../db/entities/PlaceChangeLog.entity';
import { PlaceChangesService } from './place-changes.service';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';

/**
 * PLC-14: the history of the details of trip places and saved places. Below
 * the places, the collections and the maps, which record through it, and the
 * places library, which reads it; it imports no domain itself.
 */
@Module({
  imports: [MikroOrmModule.forFeature([PlaceChangeLog])],
  providers: [PlaceChangesService],
  exports: [PlaceChangesService],
})
export class PlaceChangesModule {}
