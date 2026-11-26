import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';

export const FOREX_SYMBOLS = [
  'EUR/USD',
  'GBP/USD',
  'USD/JPY',
  'USD/CHF',
  'AUD/USD',
  'XAU/USD',
  'USD/CAD',
];

type TwelveDataBatch = Record<string, { price?: string }>;
type KrakenTicker = { result?: Record<string, { c?: string[] }> };

@Injectable()
export class MarketDataService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MarketDataService.name);
  private prices: Record<string, number> = {};
  private updatedAt: string | null = null;
  private timer: NodeJS.Timeout | null = null;
  private lastForexFetch = 0;
    private cryptoTimer: NodeJS.Timeout | null = null;
  private readonly cryptoIntervalMs = Math.max(
    Number(process.env.CRYPTO_REFRESH_MS) || 10000,
    5000,
  );

  // Default 15 min keeps 7 symbols x ~96 fetches/day under the free 800/day cap.
  // Never go below 60s (the free plan allows 8 credits per minute).
  private readonly forexIntervalMs = Math.max(
    Number(process.env.FOREX_REFRESH_MS) || 900000,
    60000,
  );

  onModuleInit() {
    void this.refreshForex();
    this.timer = setInterval(
      () => void this.refreshForex(),
      this.forexIntervalMs,
    );
        void this.refreshCrypto();
    this.cryptoTimer = setInterval(
      () => void this.refreshCrypto(),
      this.cryptoIntervalMs,
    );
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.cryptoTimer) clearInterval(this.cryptoTimer);
  }

  getPrices() {
    return { updatedAt: this.updatedAt, prices: this.prices };
  }

  private async refreshForex(): Promise<void> {
    const apiKey = process.env.TWELVEDATA_API_KEY;
    if (!apiKey) {
      this.logger.warn('TWELVEDATA_API_KEY is not set - skipping forex refresh');
      return;
    }
    if (Date.now() - this.lastForexFetch < 60000) return;
    this.lastForexFetch = Date.now();

    try {
      const url =
        'https://api.twelvedata.com/price?symbol=' +
        FOREX_SYMBOLS.join(',') +
        '&apikey=' +
        apiKey;
      const res = await fetch(url);
      const data = (await res.json()) as TwelveDataBatch;
            const apiError = data as unknown as {
        status?: string;
        code?: number;
        message?: string;
      };
      if (apiError.status === 'error') {
        this.logger.warn(
          `Twelve Data error ${apiError.code}: ${apiError.message}`,
        );
      }

      let updated = 0;
      for (const sym of FOREX_SYMBOLS) {
        const value = parseFloat(data?.[sym]?.price ?? '');
        if (Number.isFinite(value)) {
          this.prices[sym] = value;
          updated++;
        } else {
          this.logger.warn(`No valid price returned for ${sym}`);
        }
      }
      if (updated > 0) this.updatedAt = new Date().toISOString();
    } catch (err) {
      this.logger.error(
        'Forex refresh failed: ' +
          (err instanceof Error ? err.message : String(err)),
      );
    }
  }
    private async refreshCrypto(): Promise<void> {
    try {
      const res = await fetch(
        'https://api.kraken.com/0/public/Ticker?pair=XBTUSD,ETHUSD',
      );
      const data = (await res.json()) as KrakenTicker;
      const result = data?.result ?? {};

      let updated = 0;
      for (const [key, ticker] of Object.entries(result)) {
        const value = parseFloat(ticker?.c?.[0] ?? '');
        if (!Number.isFinite(value)) continue;
        if (key.includes('XBT')) {
          this.prices['BTC/USD'] = value;
          updated++;
        } else if (key.includes('ETH')) {
          this.prices['ETH/USD'] = value;
          updated++;
        }
      }
      if (updated === 0) this.logger.warn('No valid crypto prices returned');
    } catch (err) {
      this.logger.error(
        'Crypto refresh failed: ' +
          (err instanceof Error ? err.message : String(err)),
      );
    }
  }
}