import { Module } from '@nestjs/common';
import { MarketDataController } from './market-data/market-data.controller'
import { MarketDataService } from './market-data/market-data.service';

@Module({
  controllers: [MarketDataController],
  providers: [MarketDataService],
})
export class MarketDataModule {}