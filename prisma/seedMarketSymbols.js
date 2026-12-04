import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const MARKET_SYMBOL_SEED = [
  // Index & Commodity
  { ticker: 'SPX:IND', name: 'S&P 500 Index', category: 'index-commodity', yahoo_symbol: '^GSPC', fallback_yahoo_symbols: ['ES=F'], cnbc_symbol: '.SPX', currency: 'USD', icon: 'https://flagcdn.com/w80/us.png' },
  { ticker: 'GC1:COM', name: 'Gold Futures', category: 'index-commodity', yahoo_symbol: 'GC=F', fallback_yahoo_symbols: ['XAUUSD=X'], cnbc_symbol: '@GC.1', currency: 'USD', icon: 'https://img.icons8.com/fluency/96/gold-bars.png' },
  { ticker: 'JCI:IND', name: 'Jakarta Composite Index (IHSG)', category: 'index-commodity', yahoo_symbol: '^JKSE', fallback_yahoo_symbols: [], cnbc_symbol: '.JKSE', currency: 'IDR', icon: 'https://flagcdn.com/w80/id.png' },

  // Top 15 US Stocks
  { ticker: 'AAPL:US', name: 'Apple Inc.', category: 'us-stocks', yahoo_symbol: 'AAPL', cnbc_symbol: 'AAPL', currency: 'USD', icon: 'https://assets.parqet.com/logos/symbol/AAPL?format=png' },
  { ticker: 'NVDA:US', name: 'NVIDIA Corporation', category: 'us-stocks', yahoo_symbol: 'NVDA', cnbc_symbol: 'NVDA', currency: 'USD', icon: 'https://assets.parqet.com/logos/symbol/NVDA?format=png' },
  { ticker: 'TSLA:US', name: 'Tesla, Inc.', category: 'us-stocks', yahoo_symbol: 'TSLA', cnbc_symbol: 'TSLA', currency: 'USD', icon: 'https://assets.parqet.com/logos/symbol/TSLA?format=png' },
  { ticker: 'MSFT:US', name: 'Microsoft Corporation', category: 'us-stocks', yahoo_symbol: 'MSFT', cnbc_symbol: 'MSFT', currency: 'USD', icon: 'https://assets.parqet.com/logos/symbol/MSFT?format=png' },
  { ticker: 'AMZN:US', name: 'Amazon.com, Inc.', category: 'us-stocks', yahoo_symbol: 'AMZN', cnbc_symbol: 'AMZN', currency: 'USD', icon: 'https://assets.parqet.com/logos/symbol/AMZN?format=png' },
  { ticker: 'GOOGL:US', name: 'Alphabet Inc.', category: 'us-stocks', yahoo_symbol: 'GOOGL', cnbc_symbol: 'GOOGL', currency: 'USD', icon: 'https://assets.parqet.com/logos/symbol/GOOGL?format=png' },
  { ticker: 'META:US', name: 'Meta Platforms, Inc.', category: 'us-stocks', yahoo_symbol: 'META', cnbc_symbol: 'META', currency: 'USD', icon: 'https://assets.parqet.com/logos/symbol/META?format=png' },
  { ticker: 'AMD:US', name: 'Advanced Micro Devices, Inc.', category: 'us-stocks', yahoo_symbol: 'AMD', cnbc_symbol: 'AMD', currency: 'USD', icon: 'https://assets.parqet.com/logos/symbol/AMD?format=png' },
  { ticker: 'AVGO:US', name: 'Broadcom Inc.', category: 'us-stocks', yahoo_symbol: 'AVGO', cnbc_symbol: 'AVGO', currency: 'USD', icon: 'https://assets.parqet.com/logos/symbol/AVGO?format=png' },
  { ticker: 'NFLX:US', name: 'Netflix, Inc.', category: 'us-stocks', yahoo_symbol: 'NFLX', cnbc_symbol: 'NFLX', currency: 'USD', icon: 'https://assets.parqet.com/logos/symbol/NFLX?format=png' },
  { ticker: 'JPM:US', name: 'JPMorgan Chase & Co.', category: 'us-stocks', yahoo_symbol: 'JPM', cnbc_symbol: 'JPM', currency: 'USD', icon: 'https://assets.parqet.com/logos/symbol/JPM?format=png' },
  { ticker: 'V:US', name: 'Visa Inc.', category: 'us-stocks', yahoo_symbol: 'V', cnbc_symbol: 'V', currency: 'USD', icon: 'https://assets.parqet.com/logos/symbol/V?format=png' },
  { ticker: 'MA:US', name: 'Mastercard Incorporated', category: 'us-stocks', yahoo_symbol: 'MA', cnbc_symbol: 'MA', currency: 'USD', icon: 'https://assets.parqet.com/logos/symbol/MA?format=png' },
  { ticker: 'COST:US', name: 'Costco Wholesale Corporation', category: 'us-stocks', yahoo_symbol: 'COST', cnbc_symbol: 'COST', currency: 'USD', icon: 'https://assets.parqet.com/logos/symbol/COST?format=png' },
  { ticker: 'BRK-B:US', name: 'Berkshire Hathaway Inc.', category: 'us-stocks', yahoo_symbol: 'BRK-B', cnbc_symbol: 'BRK.B', currency: 'USD', icon: 'https://assets.parqet.com/logos/symbol/BRK-B?format=png' },

  // Top 15 Indonesian Stocks (IDX)
  { ticker: 'BBCA:IJ', name: 'Bank Central Asia Tbk', category: 'indo-stocks', yahoo_symbol: 'BBCA.JK', cnbc_symbol: 'BBCA-ID', currency: 'IDR', icon: 'https://www.google.com/s2/favicons?domain=bca.co.id&sz=128' },
  { ticker: 'BMRI:IJ', name: 'Bank Mandiri (Persero) Tbk', category: 'indo-stocks', yahoo_symbol: 'BMRI.JK', cnbc_symbol: 'BMRI-ID', currency: 'IDR', icon: 'https://www.google.com/s2/favicons?domain=bankmandiri.co.id&sz=128' },
  { ticker: 'TLKM:IJ', name: 'Telkom Indonesia (Persero) Tbk', category: 'indo-stocks', yahoo_symbol: 'TLKM.JK', cnbc_symbol: 'TLKM-ID', currency: 'IDR', icon: 'https://www.google.com/s2/favicons?domain=telkomsel.com&sz=128' },
  { ticker: 'BBRI:IJ', name: 'Bank Rakyat Indonesia (Persero) Tbk', category: 'indo-stocks', yahoo_symbol: 'BBRI.JK', cnbc_symbol: 'BBRI-ID', currency: 'IDR', icon: 'https://www.google.com/s2/favicons?domain=bri.co.id&sz=128' },
  { ticker: 'BBNI:IJ', name: 'Bank Negara Indonesia (Persero) Tbk', category: 'indo-stocks', yahoo_symbol: 'BBNI.JK', cnbc_symbol: 'BBNI-ID', currency: 'IDR', icon: 'https://www.google.com/s2/favicons?domain=bni.co.id&sz=128' },
  { ticker: 'ASII:IJ', name: 'Astra International Tbk', category: 'indo-stocks', yahoo_symbol: 'ASII.JK', cnbc_symbol: 'ASII-ID', currency: 'IDR', icon: 'https://www.google.com/s2/favicons?domain=astra.co.id&sz=128' },
  { ticker: 'GOTO:IJ', name: 'GoTo Gojek Tokopedia Tbk', category: 'indo-stocks', yahoo_symbol: 'GOTO.JK', cnbc_symbol: 'GOTO-ID', currency: 'IDR', icon: 'https://www.google.com/s2/favicons?domain=gotocompany.com&sz=128' },
  { ticker: 'AMMN:IJ', name: 'Amman Mineral Internasional Tbk', category: 'indo-stocks', yahoo_symbol: 'AMMN.JK', cnbc_symbol: 'AMMN-ID', currency: 'IDR', icon: 'https://www.google.com/s2/favicons?domain=amman.co.id&sz=128' },
  { ticker: 'BREN:IJ', name: 'Barito Renewables Energy Tbk', category: 'indo-stocks', yahoo_symbol: 'BREN.JK', cnbc_symbol: 'BREN-ID', currency: 'IDR', icon: 'https://www.google.com/s2/favicons?domain=baritorenewables.co.id&sz=128' },
  { ticker: 'TPIA:IJ', name: 'Chandra Asri Pacific Tbk', category: 'indo-stocks', yahoo_symbol: 'TPIA.JK', cnbc_symbol: 'TPIA-ID', currency: 'IDR', icon: 'https://www.google.com/s2/favicons?domain=chandra-asri.com&sz=128' },
  { ticker: 'ICBP:IJ', name: 'Indofood CBP Sukses Makmur Tbk', category: 'indo-stocks', yahoo_symbol: 'ICBP.JK', cnbc_symbol: 'ICBP-ID', currency: 'IDR', icon: 'https://www.google.com/s2/favicons?domain=indofoodcbp.com&sz=128' },
  { ticker: 'UNVR:IJ', name: 'Unilever Indonesia Tbk', category: 'indo-stocks', yahoo_symbol: 'UNVR.JK', cnbc_symbol: 'UNVR-ID', currency: 'IDR', icon: 'https://www.google.com/s2/favicons?domain=unilever.co.id&sz=128' },
  { ticker: 'ADRO:IJ', name: 'Alamtri Resources Indonesia Tbk', category: 'indo-stocks', yahoo_symbol: 'ADRO.JK', cnbc_symbol: 'ADRO-ID', currency: 'IDR', icon: 'https://www.google.com/s2/favicons?domain=adaro.com&sz=128' },
  { ticker: 'ANTM:IJ', name: 'Aneka Tambang Tbk', category: 'indo-stocks', yahoo_symbol: 'ANTM.JK', cnbc_symbol: 'ANTM-ID', currency: 'IDR', icon: 'https://www.google.com/s2/favicons?domain=antam.com&sz=128' },
  { ticker: 'PTBA:IJ', name: 'Bukit Asam Tbk', category: 'indo-stocks', yahoo_symbol: 'PTBA.JK', cnbc_symbol: 'PTBA-ID', currency: 'IDR', icon: 'https://www.google.com/s2/favicons?domain=ptba.co.id&sz=128' },

  // US Treasury & Sovereign Bonds
  { ticker: 'USGG10YR:GOV', name: 'US 10-Year Treasury Yield', category: 'us-treasury', yahoo_symbol: '^TNX', fallback_yahoo_symbols: ['ZN=F'], cnbc_symbol: 'US10Y', currency: 'USD', icon: 'https://flagcdn.com/w80/us.png' },
  { ticker: 'USGG2YR:GOV', name: 'US 2-Year Treasury Yield', category: 'us-treasury', yahoo_symbol: '2YY=F', fallback_yahoo_symbols: ['ZT=F', '^IRX'], cnbc_symbol: 'US2Y', currency: 'USD', icon: 'https://flagcdn.com/w80/us.png' },
  { ticker: 'GIDN10YR:GOV', name: 'Indonesia 10-Year Government Bond Yield', category: 'us-treasury', yahoo_symbol: 'ID10Y=X', fallback_yahoo_symbols: ['^TYX'], cnbc_symbol: 'ID10Y', prefer_cnbc_for_yield: true, currency: 'IDR', icon: 'https://flagcdn.com/w80/id.png' },

  // Crypto Benchmarks
  { ticker: 'XBTUSD:CUR', name: 'Bitcoin / USD', category: 'crypto', yahoo_symbol: 'BTC-USD', cnbc_symbol: 'BTC.CM=', currency: 'USD', icon: 'https://s2.coinmarketcap.com/static/img/coins/64x64/1.png' },
  { ticker: 'XETUSD:CUR', name: 'Ethereum / USD', category: 'crypto', yahoo_symbol: 'ETH-USD', cnbc_symbol: 'ETH.CM=', currency: 'USD', icon: 'https://s2.coinmarketcap.com/static/img/coins/64x64/1027.png' },
];

export async function seedMarketSymbols(prisma) {
  let order = 1;
  const seeded = [];

  for (const def of MARKET_SYMBOL_SEED) {
    const row = await prisma.symbol.upsert({
      where: { ticker: def.ticker },
      update: {
        name: def.name,
        category: def.category,
        icon: def.icon || null,
        yahoo_symbol: def.yahoo_symbol,
        fallback_yahoo_symbols: def.fallback_yahoo_symbols || [],
        cnbc_symbol: def.cnbc_symbol || null,
        prefer_cnbc_for_yield: Boolean(def.prefer_cnbc_for_yield),
        currency: def.currency || 'USD',
        is_active: true,
        sort_order: order,
      },
      create: {
        ticker: def.ticker,
        name: def.name,
        category: def.category,
        icon: def.icon || null,
        yahoo_symbol: def.yahoo_symbol,
        fallback_yahoo_symbols: def.fallback_yahoo_symbols || [],
        cnbc_symbol: def.cnbc_symbol || null,
        prefer_cnbc_for_yield: Boolean(def.prefer_cnbc_for_yield),
        currency: def.currency || 'USD',
        is_active: true,
        sort_order: order,
      },
    });
    seeded.push(row);
    order += 1;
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
