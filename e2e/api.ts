import type { APIRequestContext } from '@playwright/test';

const H = { 'X-Requested-With': 'billing-app' };

/** Small API helper sharing the browser's login cookie. */
export function apiClient(request: APIRequestContext) {
  const call = async (method: 'get' | 'post' | 'put' | 'delete', url: string, data?: unknown) => {
    const r = await request[method](url, { headers: H, data });
    if (!r.ok()) throw new Error(`${method.toUpperCase()} ${url} → ${r.status()} ${await r.text()}`);
    const type = r.headers()['content-type'] ?? '';
    return type.includes('json') ? r.json() : r.body();
  };
  return {
    get: (url: string) => call('get', url),
    post: (url: string, data: unknown = {}) => call('post', url, data),
    put: (url: string, data: unknown = {}) => call('put', url, data),
    del: (url: string) => call('delete', url),
  };
}

export async function lookupClient(api: ReturnType<typeof apiClient>, name: string): Promise<string> {
  const list = (await api.get('/api/clients/lookup')) as Array<{ id: string; displayName: string }>;
  const c = list.find((x) => x.displayName === name);
  if (!c) throw new Error(`client ${name} not found`);
  return c.id;
}

export async function bankFor(api: ReturnType<typeof apiClient>, currency: string): Promise<string> {
  const banks = (await api.get('/api/bank-accounts')) as Array<{ id: string; currency: string }>;
  return banks.find((b) => b.currency === currency)?.id ?? banks[0]!.id;
}
