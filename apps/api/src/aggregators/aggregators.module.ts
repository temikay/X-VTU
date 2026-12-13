import { Module } from '@nestjs/common';
import { AGGREGATOR, MELE_DATA_AGGREGATOR } from './aggregator.types';
import { VtuNgHttpClient } from './vtu-ng.http-client';
import { VtuNgProvider } from './vtu-ng.provider';
import { MeleDataProvider } from './mele-data.provider';

@Module({
  providers: [VtuNgHttpClient, VtuNgProvider, MeleDataProvider, { provide: AGGREGATOR, useExisting: VtuNgProvider }, { provide: MELE_DATA_AGGREGATOR, useExisting: MeleDataProvider }],
  exports: [AGGREGATOR, MELE_DATA_AGGREGATOR],
})
export class AggregatorsModule {}
