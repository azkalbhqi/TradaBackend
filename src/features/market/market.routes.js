import express from 'express';
import * as marketController from './market.controller.js';
import { authenticate, requireRole } from '../../middlewares/auth.middleware.js';

const router = express.Router();

// GET /market — Ambil semua modul market sekaligus (atau filter pakai ?module=us-stocks,crypto)
router.get('/', marketController.getMarkets);

// GET /market/modules — Daftar modul market beserta ticker yang bisa dipilih user
router.get('/modules', marketController.getModules);

// GET /market/search?q=... — Global on-demand search (US stocks, IDX .JK, crypto, etc.)
router.get('/search', marketController.searchMarket);

// GET /market/quote?symbol=... — Live quote on-demand for any searched Yahoo symbol
router.get('/quote', marketController.getQuote);

// Symbol DB CRUD (admin & superadmin)
router.get('/symbols', authenticate, requireRole('admin', 'superadmin'), marketController.listSymbols);
router.post('/symbols', authenticate, requireRole('admin', 'superadmin'), marketController.createSymbol);
router.put('/symbols/:id', authenticate, requireRole('admin', 'superadmin'), marketController.updateSymbol);
router.delete('/symbols/:id', authenticate, requireRole('admin', 'superadmin'), marketController.deleteSymbol);

// GET /market/crypto/listings — Data market CoinMarketCap listings terbaru
router.get('/crypto/listings', marketController.getCryptoListings);

// GET /market/crypto/fear-and-greed — Data CoinMarketCap Fear & Greed Index terbaru
router.get('/crypto/fear-and-greed', marketController.getCryptoFearAndGreed);

// GET /market/:module — Ambil data per modul: index-commodity | us-stocks | indo-stocks | us-treasury | crypto
router.get('/:module', marketController.getMarketModule);

export default router;
