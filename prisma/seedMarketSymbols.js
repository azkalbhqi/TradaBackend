import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import {
  MARKET_MODULES,
  TICKER_DEFINITIONS,
} from '../src/features/market/market.constants.js';

export async function seedMarketSymbols(prisma) {
  let order = 1;
  const seeded = [];

  for (const mod of Object.values(MARKET_MODULES)) {
    for (const ticker of mod.tickers) {
      const def = TICKER_DEFINITIONS[ticker];
      if (!def) continue;

      const row = await prisma.symbol.upsert({
        where: { ticker: def.ticker },
        update: {
          name: def.name,
          category: mod.key,
          yahoo_symbol: def.yahooSymbol,
          fallback_yahoo_symbols: def.fallbackYahooSymbols || [],
          cnbc_symbol: def.cnbcSymbol || null,
          prefer_cnbc_for_yield: Boolean(def.preferCnbcForYield),
          currency: def.currency || 'USD',
          is_active: true,
          sort_order: order,
        },
        create: {
          ticker: def.ticker,
          name: def.name,
          category: mod.key,
          yahoo_symbol: def.yahooSymbol,
          fallback_yahoo_symbols: def.fallbackYahooSymbols || [],
          cnbc_symbol: def.cnbcSymbol || null,
          prefer_cnbc_for_yield: Boolean(def.preferCnbcForYield),
          currency: def.currency || 'USD',
          is_active: true,
          sort_order: order,
        },
      });
      seeded.push(row);
      order += 1;
    }
  }

  return seeded;
}

const isDirectRun =
  process.argv[1] &&
  process.argv[1].replace(/\\/g, '/').endsWith('seedMarketSymbols.js');

if (isDirectRun) {
  const prisma = new PrismaClient();
  seedMarketSymbols(prisma)
    .then((rows) => {
      console.log(`Seeded ${rows.length} market symbols into Symbol table.`);
    })
    .catch((err) => {
      console.error('Failed to seed market symbols:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
