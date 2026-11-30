import axios from 'axios';
import { sharedCache } from '../../utils/cache.js';

const NEWS_BASE_URL = process.env.NEWS_BASE_URL || 'https://api.freenewsapi.io/v1';
const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes

export const getFinanceNews = async ({
  language = 'en',
  country = 'us',
  topic = 'finance',
  cursor,
  offset,
  in_title,
  order_by,
  refresh
} = {}) => {
  const apiKey = process.env.API_KEY_NEWS;
  if (!apiKey) {
    const err = new Error('API_KEY_NEWS is not configured in environment variables');
    err.statusCode = 500;
    throw err;
  }

  const params = {
    language,
    country,
    topic
  };

  if (in_title) params.in_title = in_title;
  if (order_by) params.order_by = order_by;

  // FreeNewsApi does not allow cursor and offset simultaneously
  if (cursor) {
    params.cursor = cursor;
  } else if (offset !== undefined && offset !== '') {
    params.offset = offset;
  }

  const cacheKey = `news:${JSON.stringify(params)}`;
  const forceRefresh = refresh === 'true' || refresh === true;

  try {
    return await sharedCache.getOrSet(
      cacheKey,
      async () => {
        const response = await axios.get(`${NEWS_BASE_URL}/news`, {
          params,
          headers: {
            'x-api-key': apiKey,
            'Accept': 'application/json'
          },
          timeout: 10000
        });

        return {
          articles: response.data?.data || [],
          meta: response.data?.meta || {}
        };
      },
      { ttlMs: CACHE_TTL_MS, forceRefresh }
    );
  } catch (error) {
    const upstreamMsg =
      error.response?.data?.message ||
      error.response?.data?.error ||
      error.message ||
      'Failed to fetch news from FreeNewsApi';
    const err = new Error(upstreamMsg);
    err.statusCode = error.response?.status || 502;
    throw err;
  }
};

export const getNewsDetail = async (uuid, { refresh } = {}) => {
  const apiKey = process.env.API_KEY_NEWS;
  if (!apiKey) {
    const err = new Error('API_KEY_NEWS is not configured in environment variables');
    err.statusCode = 500;
    throw err;
  }

  const cacheKey = `news:detail:${uuid}`;
  const forceRefresh = refresh === 'true' || refresh === true;

  try {
    return await sharedCache.getOrSet(
      cacheKey,
      async () => {
        const response = await axios.get(`${NEWS_BASE_URL}/details`, {
          params: { uuid },
          headers: {
            'x-api-key': apiKey,
            'Accept': 'application/json'
          },
          timeout: 10000
        });

        return response.data?.data || null;
      },
      { ttlMs: CACHE_TTL_MS, forceRefresh }
    );
  } catch (error) {
    if (error.response?.status === 404) return null;
    const upstreamMsg =
      error.response?.data?.message ||
      error.response?.data?.error ||
      error.message ||
      'Failed to fetch news details';
    const err = new Error(upstreamMsg);
    err.statusCode = error.response?.status || 502;
    throw err;
  }
};
