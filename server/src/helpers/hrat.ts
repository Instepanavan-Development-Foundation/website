/**
 * Read-only HRAT API client (https://api.hrat.am/llms.txt).
 * HRAT_SECRET_KEY is a live secret key: it stays on the server and is never sent to the client.
 * REST amounts are minor units (100 = 1 AMD); everything returned from here is in whole AMD.
 */

const CACHE_TTL_MS = 60 * 1000;
const cache = new Map<string, { expires: number; value: any }>();

async function hratGet(path: string) {
  const key = process.env.HRAT_SECRET_KEY;
  if (!key) {
    throw new Error('HRAT_SECRET_KEY is not set');
  }

  const cached = cache.get(path);
  if (cached && cached.expires > Date.now()) {
    return cached.value;
  }

  const baseUrl = process.env.HRAT_API_URL || 'https://api.hrat.am';
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    throw new Error(`HRAT GET ${path.split('?')[0]} responded ${response.status}`);
  }

  const value = await response.json();
  cache.set(path, { expires: Date.now() + CACHE_TTL_MS, value });
  return value;
}

// Sums captured transactions of a product, optionally within [from, to)
async function sumTransactions(productId: string, range?: { from: string; to: string }) {
  let amount = 0;
  let count = 0;

  for (let page = 1; ; page++) {
    const params = new URLSearchParams({
      product: productId,
      status: 'captured',
      limit: '100',
      page: String(page),
    });
    if (range) {
      params.set('from', range.from);
      params.set('to', range.to);
    }

    const result = await hratGet(`/v1/transactions?${params}`);
    for (const transaction of result.data) {
      amount += transaction.amount / 100;
      count += 1;
    }
    if (!result.has_more) break;
  }

  return { amount, count };
}

/**
 * Funding of the HRAT fundraiser with this slug: all-time and current Yerevan month.
 * Returns null when the slug is unknown.
 */
export async function getHratFunding(slug: string) {
  let product: any;
  try {
    product = await hratGet(`/v1/products/${encodeURIComponent(slug)}`);
  } catch (error) {
    if (String(error.message).endsWith('responded 404')) return null;
    throw error;
  }

  // Month boundaries in Yerevan time (UTC+4, no DST), as Unix timestamps
  const yerevanOffsetMs = 4 * 60 * 60 * 1000;
  const yerevanNow = new Date(Date.now() + yerevanOffsetMs);
  const year = yerevanNow.getUTCFullYear();
  const month = yerevanNow.getUTCMonth();
  const toUnix = (utcMs: number) => String(Math.floor((utcMs - yerevanOffsetMs) / 1000));

  const [allTime, currentMonth] = await Promise.all([
    sumTransactions(product.id),
    sumTransactions(product.id, {
      from: toUnix(Date.UTC(year, month, 1)),
      to: toUnix(Date.UTC(year, month + 1, 1)),
    }),
  ]);

  return {
    isRecurring: product.kind === 'subscription',
    allTime,
    currentMonth,
  };
}
