import axios from 'axios';
import prisma from '../../config/prisma.js';
import {
  MARKET_MODULES,
  TICKER_DEFINITIONS,
  resolveModuleKey
} from './market.constants.js';
import { sharedCache } from '../../utils/cache.js';

const YAHOO_HOSTS = [
  'https://query1.finance.yahoo.com',
  'https://query2.finance.yahoo.com'
];

const CMC_PUBLIC_V3_URL = 'https://pro-api.coinmarketcap.com/public-api/v3';
const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

const CACHE_TTL_MS = 60 * 1000; // 60 seconds

const getCached = (key, refresh) => {
  if (refresh === 'true' || refresh === true) return null;
  const cached = sharedCache.get(`market:${key}`);
  return cached !== undefined ? cached : null;
};

const setCached = (key, value) => {
  sharedCache.set(`market:${key}`, value, CACHE_TTL_MS);
};

/**
 * Fetch single symbol chart metadata from Yahoo Finance v8 API
 */
const fetchYahooChartQuote = async (yahooSymbol) => {
  let lastError = null;

  for (const host of YAHOO_HOSTS) {
    try {
      const url = `${host}/v8/finance/chart/${encodeURIComponent(yahooSymbol)}`;
      const response = await axios.get(url, {
        params: { interval: '1d', range: '1d' },
        headers: {
          'User-Agent': DEFAULT_USER_AGENT,
          'Accept': 'application/json'
        },
        timeout: 8000
      });

      const result = response.data?.chart?.result?.[0];
      if (!result || !result.meta) continue;

      const meta = result.meta;
      const quoteIndicator = result.indicators?.quote?.[0] || {};
      const lastIdx = Array.isArray(quoteIndicator.close) && quoteIndicator.close.length > 0
        ? quoteIndicator.close.length - 1
        : 0;

      const price = meta.regularMarketPrice ?? quoteIndicator.close?.[lastIdx] ?? null;
      if (price === null || price === undefined) continue;

      const prevClose = meta.previousClose ?? meta.chartPreviousClose ?? price;
      const change = prevClose != null ? Number((price - prevClose).toFixed(4)) : 0;
      const percentChange =
        prevClose && prevClose !== 0
          ? Number((((price - prevClose) / prevClose) * 100).toFixed(2))
          : 0;

      const open = meta.regularMarketOpen ?? quoteIndicator.open?.[lastIdx] ?? null;
      const high = meta.regularMarketDayHigh ?? quoteIndicator.high?.[lastIdx] ?? null;
      const low = meta.regularMarketDayLow ?? quoteIndicator.low?.[lastIdx] ?? null;
      const volume = meta.regularMarketVolume ?? quoteIndicator.volume?.[lastIdx] ?? null;

      const updatedAt = meta.regularMarketTime
        ? new Date(meta.regularMarketTime * 1000).toISOString()
        : new Date().toISOString();

      return {
        yahoo_symbol: meta.symbol || yahooSymbol,
        name: meta.longName || meta.shortName || null,
        price: Number(price),
        previous_close: prevClose != null ? Number(prevClose) : null,
        change,
        percent_change: percentChange,
        open: open != null ? Number(open) : null,
        high: high != null ? Number(high) : null,
        low: low != null ? Number(low) : null,
        volume: volume != null ? Number(volume) : null,
        currency: meta.currency || null,
        exchange: meta.exchangeName || null,
        updated_at: updatedAt,
        source: 'yahoo_finance'
      };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error(`Failed to fetch Yahoo Finance quote for ${yahooSymbol}`);
};

/**
 * Fallback helper via CNBC public quote service for bond yields not indexed on Yahoo Finance (e.g., Indonesia 10Y Bond Yield ID10Y)
 */
const fetchCnbcYieldFallback = async (cnbcSymbol) => {
  const response = await axios.get(
    'https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol',
    {
      params: {
        symbols: cnbcSymbol,
        requestMethod: 'itv',
        noform: 1,
        partnerId: 2,
        fund: 1,
        exthrs: 1,
        output: 'json',
        events: 1
      },
      headers: {
        'User-Agent': DEFAULT_USER_AGENT,
        'Accept': 'application/json'
      },
      timeout: 8000
    }
  );

  const rawQuote = response.data?.FormattedQuoteResult?.FormattedQuote?.[0];
  if (!rawQuote || rawQuote.last === undefined) {
    throw new Error(`No quote returned for ${cnbcSymbol}`);
  }

  const parseNum = (val) => {
    if (val === undefined || val === null) return null;
    const cleaned = String(val).replace(/[,+%]/g, '').trim();
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  };

  const price = parseNum(rawQuote.last);
  const change = parseNum(rawQuote.change) ?? 0;
  const percentChange = parseNum(rawQuote.change_pct) ?? 0;

  return {
    yahoo_symbol: cnbcSymbol,
    name: rawQuote.name || rawQuote.shortName || null,
    price,
    previous_close: parseNum(rawQuote.previous_day_closing),
    change,
    percent_change: percentChange,
    open: parseNum(rawQuote.open),
    high: parseNum(rawQuote.high),
    low: parseNum(rawQuote.low),
    volume: parseNum(rawQuote.volume),
    currency: rawQuote.currency || null,
    exchange: rawQuote.exchange || null,
    updated_at: rawQuote.last_time || new Date().toISOString(),
    source: 'cnbc_quote'
  };
};

/**
 * Fetch quote for a single canonical ticker definition (with cache + fallback)
 */
const fetchSingleTickerPrice = async (tickerOrDef, { refresh, definitions } = {}) => {
  const def =
    typeof tickerOrDef === 'string'
      ? (definitions?.[tickerOrDef] || TICKER_DEFINITIONS[tickerOrDef])
      : tickerOrDef;
  if (!def) {
    throw new Error(`Unknown ticker definition: ${tickerOrDef}`);
  }

  const cacheKey = `ticker:${def.ticker}`;
  const cached = getCached(cacheKey, refresh);
  if (cached) return cached;

  let quoteData = null;

  // If bond yield prefers CNBC (e.g., GIDN10YR:GOV / ID10Y which isn't directly on Yahoo chart), try Yahoo first unless preferCnbcForYield is set
  const symbolsToTry = [def.yahooSymbol, ...(def.fallbackYahooSymbols || [])].filter(Boolean);

  if (!def.preferCnbcForYield) {
    for (const sym of symbolsToTry) {
      try {
        quoteData = await fetchYahooChartQuote(sym);
        if (quoteData && quoteData.price !== null) break;
      } catch {
        // continue to fallback symbol
      }
    }
  }

  if (!quoteData && def.cnbcSymbol) {
    try {
      quoteData = await fetchCnbcYieldFallback(def.cnbcSymbol);
    } catch {
      // fallback to Yahoo backup symbols if preferCnbcForYield failed
    }
  }

  if (!quoteData) {
    for (const sym of symbolsToTry) {
      try {
        quoteData = await fetchYahooChartQuote(sym);
        if (quoteData && quoteData.price !== null) break;
      } catch {
        // ignore
      }
    }
  }

  const normalized = {
    ticker: def.ticker,
    yahoo_symbol: quoteData?.yahoo_symbol || def.yahooSymbol,
    name: quoteData?.name || def.name,
    icon: def.icon || null,
    price: quoteData?.price ?? null,
    previous_close: quoteData?.previous_close ?? null,
    change: quoteData?.change ?? null,
    percent_change: quoteData?.percent_change ?? null,
    open: quoteData?.open ?? null,
    high: quoteData?.high ?? null,
    low: quoteData?.low ?? null,
    volume: quoteData?.volume ?? null,
    currency: quoteData?.currency || def.currency,
    updated_at: quoteData?.updated_at || new Date().toISOString()
  };

  if (normalized.price !== null) {
    setCached(cacheKey, normalized);
  }
  return normalized;
};

/**
 * Fetch batch of canonical tickers in parallel
 */
export const fetchTickerPrices = async (tickerIds, { refresh, definitions } = {}) => {
  return Promise.all(
    tickerIds.map((id) => fetchSingleTickerPrice(id, { refresh, definitions }))
  );
};

/**
 * Helper to call CoinMarketCap v3 endpoint (tries keyed BASE_URL first, then keyless /public-api/v3)
 */
const requestCmcV3 = async (path, params = {}) => {
  const baseUrl = (process.env.BASE_URL || 'https://pro-api.coinmarketcap.com/v3').replace(/\/+$/, '');
  const apiKey = process.env.API_KEY;

  if (apiKey) {
    try {
      const res = await axios.get(`${baseUrl}${path}`, {
        params,
        headers: {
          'X-CMC_PRO_API_KEY': apiKey,
          'Accept': 'application/json'
        },
        timeout: 10000
      });
      if (res.data) return res.data;
    } catch {
      // Fallback to public-api/v3 below
    }
  }

  const res = await axios.get(`${CMC_PUBLIC_V3_URL}${path}`, {
    params,
    headers: { 'Accept': 'application/json' },
    timeout: 10000
  });
  return res.data;
};

/**
 * Fetch latest crypto market listings from CoinMarketCap v3
 */
export const fetchCmcListings = async ({
  start = 1,
  limit = 10,
  convert = 'USD',
  refresh
} = {}) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 100);
  const safeStart = Math.max(Number(start) || 1, 1);
  const safeConvert = String(convert || 'USD').toUpperCase();

  const cacheKey = `cmc:listings:${safeStart}:${safeLimit}:${safeConvert}`;
  const cached = getCached(cacheKey, refresh);
  if (cached) return cached;

  try {
    const payload = await requestCmcV3('/cryptocurrency/listings/latest', {
      start: safeStart,
      limit: safeLimit,
      convert: safeConvert
    });

    const rawList = Array.isArray(payload?.data)
      ? payload.data
      : payload?.data?.cryptoCurrencyList || [];

    const listings = rawList.map((coin) => {
      let quoteObj = {};
      if (Array.isArray(coin.quote)) {
        quoteObj =
          coin.quote.find((q) => q.symbol === safeConvert) || coin.quote[0] || {};
      } else if (Array.isArray(coin.quotes)) {
        quoteObj =
          coin.quotes.find((q) => q.name === safeConvert) || coin.quotes[0] || {};
      } else if (coin.quote && typeof coin.quote === 'object') {
        quoteObj = coin.quote[safeConvert] || {};
      }

      return {
        id: coin.id,
        cmc_rank: coin.cmc_rank ?? coin.cmcRank ?? null,
        name: coin.name,
        symbol: coin.symbol,
        slug: coin.slug,
        icon: coin.id
          ? `https://s2.coinmarketcap.com/static/img/coins/64x64/${coin.id}.png`
          : null,
        circulating_supply: coin.circulating_supply ?? coin.circulatingSupply ?? null,
        total_supply: coin.total_supply ?? coin.totalSupply ?? null,
        max_supply: coin.max_supply ?? coin.maxSupply ?? null,
        price: quoteObj.price ?? null,
        volume_24h: quoteObj.volume_24h ?? quoteObj.volume24h ?? null,
        volume_change_24h: quoteObj.volume_change_24h ?? null,
        percent_change_1h: quoteObj.percent_change_1h ?? quoteObj.percentChange1h ?? null,
        percent_change_24h: quoteObj.percent_change_24h ?? quoteObj.percentChange24h ?? null,
        percent_change_7d: quoteObj.percent_change_7d ?? quoteObj.percentChange7d ?? null,
        percent_change_30d: quoteObj.percent_change_30d ?? quoteObj.percentChange30d ?? null,
        market_cap: quoteObj.market_cap ?? quoteObj.marketCap ?? null,
        market_cap_dominance:
          quoteObj.market_cap_dominance ?? quoteObj.marketCapDominance ?? null,
        fully_diluted_market_cap:
          quoteObj.fully_diluted_market_cap ?? quoteObj.fullyDilutedMarketCap ?? null,
        convert: quoteObj.symbol || safeConvert,
        last_updated: quoteObj.last_updated || coin.last_updated || null
      };
    });

    setCached(cacheKey, listings);
    return listings;
  } catch (error) {
    const err = new Error(
      error.response?.data?.status?.error_message ||
        error.message ||
        'Failed to fetch CoinMarketCap listings'
    );
    err.statusCode = error.response?.status || 502;
    throw err;
  }
};

/**
 * Fetch Crypto Fear & Greed Index from CoinMarketCap v3
 */
export const fetchCmcFearAndGreed = async ({ refresh } = {}) => {
  const cacheKey = 'cmc:fear_and_greed';
  const cached = getCached(cacheKey, refresh);
  if (cached) return cached;

  try {
    const payload = await requestCmcV3('/fear-and-greed/latest');
    const data = payload?.data || {};

    const result = {
      value: data.value ?? null,
      value_classification: data.value_classification ?? null,
      update_time: data.update_time || data.timestamp || null
    };

    setCached(cacheKey, result);
    return result;
  } catch (error) {
    const err = new Error(
      error.response?.data?.status?.error_message ||
        error.message ||
        'Failed to fetch CoinMarketCap Fear and Greed Index'
    );
    err.statusCode = error.response?.status || 502;
    throw err;
  }
};

/**
 * Load market modules & symbol definitions from PostgreSQL `Symbol` table
 * (with fallback to static constants if DB is empty/unavailable).
 */
export const loadMarketRegistry = async ({ refresh } = {}) => {
  const cached = getCached('registry:db', refresh);
  if (cached) return cached;

  try {
    const rows = await prisma.symbol.findMany({
      where: {
        is_active: true,
        yahoo_symbol: { not: null }
      },
      orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
    });

    if (rows.length > 0) {
      const definitions = {};
      const modules = {};

      // Preserve canonical module order & metadata
      for (const [k, baseMod] of Object.entries(MARKET_MODULES)) {
        modules[k] = {
          key: baseMod.key,
          label: baseMod.label,
          tickers: [],
          includeCryptoMarket: baseMod.includeCryptoMarket
        };
      }

      for (const row of rows) {
        const modKey = resolveModuleKey(row.category) || row.category || 'other';
        if (!modules[modKey]) {
          modules[modKey] = {
            key: modKey,
            label: modKey,
            tickers: [],
            includeCryptoMarket: modKey === 'crypto'
          };
        }

        definitions[row.ticker] = {
          ticker: row.ticker,
          yahooSymbol: row.yahoo_symbol,
          fallbackYahooSymbols: row.fallback_yahoo_symbols || [],
          cnbcSymbol: row.cnbc_symbol || null,
          preferCnbcForYield: Boolean(row.prefer_cnbc_for_yield),
          name: row.name || row.ticker,
          icon: row.icon || null,
          currency: row.currency || 'USD'
        };

        if (!modules[modKey].tickers.includes(row.ticker)) {
          modules[modKey].tickers.push(row.ticker);
        }
      }

      // Drop empty modules only if no symbols exist in them
      for (const k of Object.keys(modules)) {
        if (modules[k].tickers.length === 0 && !modules[k].includeCryptoMarket) {
          delete modules[k];
        }
      }

      const registry = { definitions, modules };
      setCached('registry:db', registry);
      return registry;
    }
  } catch (err) {
    console.warn('[Market] Falling back to static constants:', err.message);
  }

  return {
    definitions: TICKER_DEFINITIONS,
    modules: MARKET_MODULES
  };
};

/**
 * List all available market modules that the user/frontend can choose from
 */
export const getAvailableModules = async ({ refresh } = {}) => {
  const { definitions, modules } = await loadMarketRegistry({ refresh });
  return Object.values(modules).map((mod) => ({
    key: mod.key,
    label: mod.label,
    tickers: mod.tickers.map((t) => ({
      ticker: t,
      yahoo_symbol: definitions[t]?.yahooSymbol,
      name: definitions[t]?.name,
      icon: definitions[t]?.icon || null,
      currency: definitions[t]?.currency
    })),
    include_crypto_market: mod.includeCryptoMarket
  }));
};

/**
 * Fetch market data for a specific module (e.g. 'index-commodity', 'us-stocks', 'indo-stocks', 'us-treasury', 'crypto')
 */
export const getMarketByModule = async (
  moduleInput,
  { start = 1, limit = 10, convert = 'USD', refresh } = {}
) => {
  const { definitions, modules } = await loadMarketRegistry({ refresh });
  const key = resolveModuleKey(moduleInput) || (modules[moduleInput] ? moduleInput : null);
  if (!key || !modules[key]) return null;

  const mod = modules[key];

  if (!mod.includeCryptoMarket) {
    const prices = await fetchTickerPrices(mod.tickers, { refresh, definitions });
    return {
      module: mod.key,
      label: mod.label,
      prices
    };
  }

  // Crypto module includes both Yahoo Finance prices + CMC market data
  const [prices, listings, fearAndGreed] = await Promise.all([
    fetchTickerPrices(mod.tickers, { refresh, definitions }),
    fetchCmcListings({ start, limit, convert, refresh }),
    fetchCmcFearAndGreed({ refresh })
  ]);

  return {
    module: mod.key,
    label: mod.label,
    prices,
    market: {
      fear_and_greed: fearAndGreed,
      listings
    }
  };
};

/**
 * Fetch market data across all modules (or a filtered subset passed via ?module= or ?modules=)
 */
export const getMarketsOverview = async ({
  modulesQuery,
  start = 1,
  limit = 10,
  convert = 'USD',
  refresh
} = {}) => {
  const { definitions, modules } = await loadMarketRegistry({ refresh });
  let targetKeys = Object.keys(modules);

  if (modulesQuery) {
    const rawItems = Array.isArray(modulesQuery)
      ? modulesQuery.flatMap((m) => String(m).split(','))
      : String(modulesQuery).split(',');

    const resolved = [];
    const invalid = [];

    for (const item of rawItems) {
      const trimmed = item.trim();
      if (!trimmed) continue;
      const key = resolveModuleKey(trimmed) || (modules[trimmed] ? trimmed : null);
      if (!key || !modules[key]) {
        invalid.push(trimmed);
      } else if (!resolved.includes(key)) {
        resolved.push(key);
      }
    }

    if (invalid.length > 0) {
      const err = new Error(
        `Invalid market module(s): ${invalid.join(', ')}. Available modules: ${Object.keys(modules).join(', ')}`
      );
      err.statusCode = 400;
      throw err;
    }

    if (resolved.length > 0) {
      targetKeys = resolved;
    }
  }

  const allNeededTickers = [
    ...new Set(targetKeys.flatMap((k) => modules[k].tickers))
  ];
  const needsCryptoMarket = targetKeys.some(
    (k) => modules[k].includeCryptoMarket
  );

  const [allPrices, cmcListings, cmcFearAndGreed] = await Promise.all([
    fetchTickerPrices(allNeededTickers, { refresh, definitions }),
    needsCryptoMarket
      ? fetchCmcListings({ start, limit, convert, refresh })
      : Promise.resolve(null),
    needsCryptoMarket
      ? fetchCmcFearAndGreed({ refresh })
      : Promise.resolve(null)
  ]);

  const priceByTicker = new Map(allPrices.map((p) => [p.ticker, p]));

  return targetKeys.map((key) => {
    const mod = modules[key];
    const modulePrices = mod.tickers.map((t) => priceByTicker.get(t));

    if (!mod.includeCryptoMarket) {
      return {
        module: mod.key,
        label: mod.label,
        prices: modulePrices
      };
    }

    return {
      module: mod.key,
      label: mod.label,
      prices: modulePrices,
      market: {
        fear_and_greed: cmcFearAndGreed,
        listings: cmcListings
      }
    };
  });
};

export const listMarketSymbols = async () => {
  return prisma.symbol.findMany({
    orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
  });
};

export const createMarketSymbol = async (payload) => {
  const created = await prisma.symbol.create({
    data: {
      ticker: String(payload.ticker).trim().toUpperCase(),
      name: payload.name || null,
      category: payload.category || null,
      icon: payload.icon || null,
      yahoo_symbol: payload.yahoo_symbol || null,
      fallback_yahoo_symbols: Array.isArray(payload.fallback_yahoo_symbols)
        ? payload.fallback_yahoo_symbols
        : [],
      cnbc_symbol: payload.cnbc_symbol || null,
      prefer_cnbc_for_yield: Boolean(payload.prefer_cnbc_for_yield),
      currency: payload.currency || 'USD',
      is_active: payload.is_active !== false,
      sort_order: Number(payload.sort_order) || 0
    }
  });
  sharedCache.invalidatePrefix('market:');
  return created;
};

export const updateMarketSymbol = async (id, payload) => {
  const updated = await prisma.symbol.update({
    where: { id: Number(id) },
    data: {
      ...(payload.ticker !== undefined && {
        ticker: String(payload.ticker).trim().toUpperCase()
      }),
      ...(payload.name !== undefined && { name: payload.name }),
      ...(payload.category !== undefined && { category: payload.category }),
      ...(payload.icon !== undefined && { icon: payload.icon }),
      ...(payload.yahoo_symbol !== undefined && {
        yahoo_symbol: payload.yahoo_symbol
      }),
      ...(payload.fallback_yahoo_symbols !== undefined && {
        fallback_yahoo_symbols: payload.fallback_yahoo_symbols
      }),
      ...(payload.cnbc_symbol !== undefined && {
        cnbc_symbol: payload.cnbc_symbol
      }),
      ...(payload.prefer_cnbc_for_yield !== undefined && {
        prefer_cnbc_for_yield: Boolean(payload.prefer_cnbc_for_yield)
      }),
      ...(payload.currency !== undefined && { currency: payload.currency }),
      ...(payload.is_active !== undefined && {
        is_active: Boolean(payload.is_active)
      }),
      ...(payload.sort_order !== undefined && {
        sort_order: Number(payload.sort_order) || 0
      })
    }
  });
  sharedCache.invalidatePrefix('market:');
  return updated;
};

export const deleteMarketSymbol = async (id) => {
  await prisma.symbol.delete({ where: { id: Number(id) } });
  sharedCache.invalidatePrefix('market:');
};

const US_EXCHANGES = new Set(['NMS', 'NYQ', 'NGM', 'NCM', 'ASE', 'PCX', 'BTS', 'NAS']);

/**
 * Search any stock/crypto/index/commodity via DB + Yahoo Finance autocomplete
 */
export const searchMarketSymbols = async ({ q, category, limit = 15 } = {}) => {
  const query = String(q || '').trim();
  if (!query) return [];

  const safeLimit = Math.min(Math.max(Number(limit) || 15, 1), 25);
  const cacheKey = `search:${query.toLowerCase()}:${category || 'all'}:${safeLimit}`;
  const cached = getCached(cacheKey, false);
  if (cached) return cached;

  const results = [];
  const seenYahoo = new Set();

  // 1. Local DB matches first
  try {
    const dbRows = await prisma.symbol.findMany({
      where: {
        is_active: true,
        yahoo_symbol: { not: null },
        ...(category ? { category } : {}),
        OR: [
          { ticker: { contains: query, mode: 'insensitive' } },
          { name: { contains: query, mode: 'insensitive' } },
          { yahoo_symbol: { contains: query, mode: 'insensitive' } }
        ]
      },
      take: 8,
      orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
    });

    for (const row of dbRows) {
      if (!row.yahoo_symbol || seenYahoo.has(row.yahoo_symbol)) continue;
      seenYahoo.add(row.yahoo_symbol);
      results.push({
        ticker: row.ticker,
        yahoo_symbol: row.yahoo_symbol,
        name: row.name || row.ticker,
        exchange: row.category || '',
        quote_type: row.category === 'crypto' ? 'CRYPTOCURRENCY' : 'EQUITY',
        currency: row.currency || 'USD',
        icon: row.icon || null
      });
    }
  } catch {
    // Ignore DB search error and continue with Yahoo Finance search
  }

  // 2. Yahoo Finance global search (if category is indo-stocks, query both raw & .JK)
  const searchTerm =
    category === 'indo-stocks' && !query.toUpperCase().endsWith('.JK')
      ? `${query}.JK`
      : query;

  const queriesToRun =
    category === 'indo-stocks' && searchTerm !== query
      ? [searchTerm, query]
      : [query];

  for (const term of queriesToRun) {
    for (const host of YAHOO_HOSTS) {
      try {
        const res = await axios.get(`${host}/v1/finance/search`, {
          params: { q: term, quotesCount: safeLimit, newsCount: 0 },
          headers: {
            'User-Agent': DEFAULT_USER_AGENT,
            Accept: 'application/json'
          },
          timeout: 6000
        });

        const quotes = Array.isArray(res.data?.quotes) ? res.data.quotes : [];
        for (const item of quotes) {
          const sym = item.symbol;
          if (!sym || seenYahoo.has(sym)) continue;
          if (!item.quoteType || item.quoteType === 'OPTION') continue;

          if (category === 'indo-stocks' && !sym.endsWith('.JK')) continue;
          if (
            category === 'us-stocks' &&
            (sym.includes('.') || !US_EXCHANGES.has(item.exchange || ''))
          ) {
            continue;
          }
          if (category === 'crypto' && item.quoteType !== 'CRYPTOCURRENCY') {
            continue;
          }

          seenYahoo.add(sym);
          const isJk = sym.endsWith('.JK');
          const cleanUsSym =
            !sym.includes('.') && !sym.includes('^') && !sym.includes('=') && !sym.includes('-')
              ? sym
              : null;

          results.push({
            ticker: sym,
            yahoo_symbol: sym,
            name: item.longname || item.shortname || sym,
            exchange: item.exchDisp || item.exchange || '',
            quote_type: item.quoteType || 'EQUITY',
            currency: isJk ? 'IDR' : 'USD',
            icon: cleanUsSym
              ? `https://assets.parqet.com/logos/symbol/${encodeURIComponent(cleanUsSym)}?format=png`
              : null
          });
          if (results.length >= safeLimit) break;
        }
        break;
      } catch {
        // try next host
      }
    }
    if (results.length >= safeLimit) break;
  }

  const trimmed = results.slice(0, safeLimit);
  setCached(cacheKey, trimmed);
  return trimmed;
};

/**
 * Fetch a live quote on demand for any Yahoo symbol
 */
export const fetchQuoteBySymbol = async ({
  symbol,
  ticker,
  name,
  icon,
  refresh
} = {}) => {
  const rawSym = String(symbol || '').trim();
  if (!rawSym) {
    const err = new Error('symbol query parameter is required');
    err.statusCode = 400;
    throw err;
  }

  const cacheKey = `quote:${rawSym}`;
  const cached = getCached(cacheKey, refresh);
  if (cached) return cached;

  const quoteData = await fetchYahooChartQuote(rawSym);
  const isJk = rawSym.toUpperCase().endsWith('.JK');
  const cleanUsSym =
    !rawSym.includes('.') && !rawSym.includes('^') && !rawSym.includes('=') && !rawSym.includes('-')
      ? rawSym.toUpperCase()
      : null;

  const normalized = {
    ticker: ticker || rawSym,
    yahoo_symbol: quoteData?.yahoo_symbol || rawSym,
    name: quoteData?.name || name || rawSym,
    icon:
      icon ||
      (cleanUsSym
        ? `https://assets.parqet.com/logos/symbol/${encodeURIComponent(cleanUsSym)}?format=png`
        : null),
    price: quoteData?.price ?? null,
    previous_close: quoteData?.previous_close ?? null,
    change: quoteData?.change ?? null,
    percent_change: quoteData?.percent_change ?? null,
    open: quoteData?.open ?? null,
    high: quoteData?.high ?? null,
    low: quoteData?.low ?? null,
    volume: quoteData?.volume ?? null,
    currency: quoteData?.currency || (isJk ? 'IDR' : 'USD'),
    updated_at: quoteData?.updated_at || new Date().toISOString()
  };

  if (normalized.price !== null) {
    setCached(cacheKey, normalized);
  }
  return normalized;
};
