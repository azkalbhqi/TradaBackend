import * as marketService from './market.service.js';

export const getModules = async (req, res, next) => {
  try {
    const modules = await marketService.getAvailableModules({
      refresh: req.query.refresh
    });
    res.status(200).json({
      success: true,
      data: modules
    });
  } catch (error) {
    next(error);
  }
};

export const getMarkets = async (req, res, next) => {
  try {
    const { module, modules, start, limit, convert, refresh } = req.query;
    const modulesQuery = modules || module;

    const data = await marketService.getMarketsOverview({
      modulesQuery,
      start,
      limit,
      convert,
      refresh
    });

    res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    next(error);
  }
};

export const getMarketModule = async (req, res, next) => {
  try {
    const { module } = req.params;
    const { start, limit, convert, refresh } = req.query;

    const data = await marketService.getMarketByModule(module, {
      start,
      limit,
      convert,
      refresh
    });

    if (!data) {
      const modules = await marketService.getAvailableModules();
      return res.status(400).json({
        success: false,
        message: `Invalid market module '${module}'`,
        available_modules: modules.map((m) => m.key)
      });
    }

    res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    next(error);
  }
};

export const getCryptoListings = async (req, res, next) => {
  try {
    const { start, limit, convert, refresh } = req.query;
    const data = await marketService.fetchCmcListings({
      start,
      limit,
      convert,
      refresh
    });

    res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    next(error);
  }
};

export const getCryptoFearAndGreed = async (req, res, next) => {
  try {
    const { refresh } = req.query;
    const data = await marketService.fetchCmcFearAndGreed({ refresh });

    res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    next(error);
  }
};

export const listSymbols = async (req, res, next) => {
  try {
    const data = await marketService.listMarketSymbols();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const createSymbol = async (req, res, next) => {
  try {
    const data = await marketService.createMarketSymbol(req.body);
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const updateSymbol = async (req, res, next) => {
  try {
    const data = await marketService.updateMarketSymbol(req.params.id, req.body);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const deleteSymbol = async (req, res, next) => {
  try {
    await marketService.deleteMarketSymbol(req.params.id);
    res.status(200).json({ success: true, message: 'Symbol deleted' });
  } catch (error) {
    next(error);
  }
};

export const searchMarket = async (req, res, next) => {
  try {
    const { q, category, limit } = req.query;
    const data = await marketService.searchMarketSymbols({ q, category, limit });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const getQuote = async (req, res, next) => {
  try {
    const { symbol, ticker, name, icon, refresh } = req.query;
    const data = await marketService.fetchQuoteBySymbol({
      symbol,
      ticker,
      name,
      icon,
      refresh
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};
