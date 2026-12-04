import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import {
  MARKET_MODULES,
  TICKER_DEFINITIONS,
} from '../src/features/market/market.constants.js';

const SYMBOL_ICONS = {
  'SPX:IND': 'https://flagcdn.com/w80/us.png',
  'GC1:COM': 'https://cdn-icons-png.flaticon.com/128/1490/1490849.png',
  'JCI:IND': 'https://flagcdn.com/w80/id.png',
  'AAPL:US': 'https://assets.parqet.com/logos/symbol/AAPL?format=png',
  'NVDA:US': 'https://assets.parqet.com/logos/symbol/NVDA?format=png',
  'TSLA:US': 'https://assets.parqet.com/logos/symbol/TSLA?format=png',
  'BBCA:IJ': 'https://www.google.com/s2/favicons?domain=bca.co.id&sz=128',
  'BMRI:IJ': 'https://www.google.com/s2/favicons?domain=bankmandiri.co.id&sz=128',
  'TLKM:IJ': 'https://www.google.com/s2/favicons?domain=telkomsel.com&sz=128',
  'USGG10YR:GOV': 'https://flagcdn.com/w80/us.png',
  'USGG2YR:GOV': 'https://flagcdn.com/w80/us.png',
  'GIDN10YR:GOV': 'https://flagcdn.com/w80/id.png',
  'XBTUSD:CUR': 'https://s2.coinmarketcap.com/static/img/coins/64x64/1.png',
  'XETUSD:CUR': 'https://s2.coinmarketcap.com/static/img/coins/64x64/1027.png',
};

export async function seedMarketSymbols(prisma) {
  let order = 1;
  const seeded = [];

  for (const mod of Object.values(MARKET_MODULES)) {
    for (const ticker of mod.tickers) {
      const def = TICKER_DEFINITIONS[ticker];
      if (!def) continue;
      const icon = SYMBOL_ICONS[def.ticker] || null;

      const row = await prisma.symbol.upsert({
        where: { ticker: def.ticker },
        update: {
          name: def.name,
          category: mod.key,
          icon,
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
          icon,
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
      console.log(`Seeded ${rows.length} market symbols with icons into Symbol table.`);
    })
    .catch((err) => {
      console.error('Failed to seed market symbols:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
