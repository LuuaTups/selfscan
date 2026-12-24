// next/og for tests: ImageResponse keeps the element tree it was given (globalThis.__lastOg) instead of rendering a PNG, so a
// test can read every piece of text that would be drawn into the image.
const g = globalThis;
export class ImageResponse extends Response {
  constructor(element, options = {}) {
    super('png', { status: 200, headers: { 'content-type': 'image/png' } });
    g.__lastOg = element;
    this.element = element;
    this.options = options;
  }
}
