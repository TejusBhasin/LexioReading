import { createClient } from '@base44/sdk';
import { appParams } from '@/lib/app-params';

const { appId, token, functionsVersion, appBaseUrl } = appParams;

//Create a client with authentication required
// Requests stay on the app's own origin: the custom domain proxies the platform
// API directly, and keeping it same-origin means the session cookies the platform
// sets for this domain are sent with every call.
export const base44 = createClient({
  appId,
  token,
  functionsVersion,
  serverUrl: '',
  requiresAuth: false,
  appBaseUrl
});

// ── Offline list cache ────────────────────────────────────────────────────────
// Every entity read (list / filter / get) stores its last successful result
// locally. When the network is unavailable (e.g. iPhone in airplane mode),
// reads fall back to that cached copy, so all lists still render. Writes
// always go to the network and fail normally while offline. The cache is
// cleared on logout so one user's data never leaks to another on a device.
const CACHE_PREFIX = 'lexio_offline_';
const MAX_ENTRY_BYTES = 400000;
const READ_METHODS = new Set(['list', 'filter', 'get']);

export function clearOfflineCache() {
  try {
    Object.keys(localStorage)
      .filter(k => k.startsWith(CACHE_PREFIX))
      .forEach(k => localStorage.removeItem(k));
  } catch (e) {}
}

// Seed the offline cache with a full list of records for one entity
// (from the user's server-side snapshot). Serves as fallback data for
// any read of that entity while offline.
export function seedOfflineData(entityName, records) {
  writeCache(`seed:${entityName}`, records);
}

function readCache(key) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function writeCache(key, value) {
  try {
    const raw = JSON.stringify(value);
    if (raw.length > MAX_ENTRY_BYTES) return;
    localStorage.setItem(CACHE_PREFIX + key, raw);
  } catch (e) {
    // Quota exceeded: drop older cached lists, then retry once.
    try {
      clearOfflineCache();
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value));
    } catch (e2) {}
  }
}

// A read only falls back to local data when the request never reached the
// server (no connection). A rejected request must surface its error instead:
// serving stale data there is what made every book page show every review.
function isOfflineError(err) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const status = err?.status ?? err?.response?.status;
  return !status; // network failure: no HTTP status at all
}

// Keep only seeded records that match a read's query, so a filtered read
// never falls back to the entity's whole record set.
function matchesQuery(record, query) {
  if (!query || typeof query !== 'object') return true;
  return Object.entries(query).every(([field, expected]) => {
    if (expected && typeof expected === 'object') return true; // operators: can't evaluate locally
    const actual = record[field];
    if (Array.isArray(actual)) return actual.includes(expected);
    return actual === expected;
  });
}

function seededFallback(name, prop, args) {
  const all = readCache(`seed:${name}`);
  if (!Array.isArray(all)) return null;
  if (prop === 'get') return all.find(r => r.id === args[0]) ?? null;
  const query = args[0];
  const rows = typeof query === 'object' && !Array.isArray(query)
    ? all.filter(r => matchesQuery(r, query))
    : all;
  if (prop === 'filter') {
    const limit = typeof args[1] === 'number' ? args[1] : args[2];
    return typeof limit === 'number' ? rows.slice(0, limit) : rows;
  }
  const limit = typeof args[1] === 'number' ? args[1] : args[0]?.limit;
  return typeof limit === 'number' ? rows.slice(0, limit) : rows;
}

function wrapEntity(entity, name) {
  return new Proxy(entity, {
    get(target, prop) {
      if (typeof prop === 'symbol') return Reflect.get(target, prop, target);
      const value = Reflect.get(target, prop, target);
      if (READ_METHODS.has(prop) && typeof value === 'function') {
        return async (...args) => {
          const key = `${name}:${prop}:${JSON.stringify(args)}`;
          try {
            const result = await value.apply(target, args);
            writeCache(key, result);
            return result;
          } catch (err) {
            if (!isOfflineError(err)) throw err;
            const cached = readCache(key);
            if (cached !== null) return cached;
            const seeded = seededFallback(name, prop, args);
            if (seeded !== null) return seeded;
            throw err;
          }
        };
      }
      return value;
    }
  });
}

base44.entities = new Proxy(base44.entities, {
  get(target, prop) {
    if (typeof prop === 'symbol') return Reflect.get(target, prop, target);
    const value = Reflect.get(target, prop, target);
    if (value && typeof value === 'object') return wrapEntity(value, String(prop));
    return value;
  }
});

// Clear cached list data whenever the user logs out.
if (base44.auth && typeof base44.auth.logout === 'function') {
  const realLogout = base44.auth.logout.bind(base44.auth);
  base44.auth.logout = (...args) => {
    clearOfflineCache();
    return realLogout(...args);
  };
}