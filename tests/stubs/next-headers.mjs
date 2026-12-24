// next/headers for tests: a cookie jar and request headers the test sets (tests/helpers.ts → setCookies / setHeaders).
const g = globalThis;
g.__cookieJar ??= new Map();
g.__requestHeaders ??= new Headers();

const jar = {
  get: (name) => (g.__cookieJar.has(name) ? { name, value: g.__cookieJar.get(name) } : undefined),
  getAll: () => [...g.__cookieJar].map(([name, value]) => ({ name, value })),
  has: (name) => g.__cookieJar.has(name),
  set: (name, value) => {
    if (typeof name === 'object') g.__cookieJar.set(name.name, name.value);
    else g.__cookieJar.set(name, value);
  },
  delete: (name) => g.__cookieJar.delete(typeof name === 'object' ? name.name : name),
};

export async function cookies() {
  return jar;
}
export async function headers() {
  return g.__requestHeaders;
}
export async function draftMode() {
  return { isEnabled: false, enable() {}, disable() {} };
}
