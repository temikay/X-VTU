import { Module } from '@nestjs/common';
import { AGGREGATOR } from './aggregator.types';
import { VtuNgHttpClient } from './vtu-ng.http-client';
import { VtuNgProvider } from './vtu-ng.provider';

@Module({
  providers: [VtuNgHttpClient, VtuNgProvider, { provide: AGGREGATOR, useExisting: VtuNgProvider }],
  exports: [AGGREGATOR],
})
export class AggregatorsModule {}
