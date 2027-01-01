/** What we use of packages that don't say their own types. */
declare module 'subset-font' {
  type Options = { targetFormat: 'truetype'; keepFeatures: string[] };
  const subset: (
    font: Buffer,
    text: string,
    options: Options
  ) => Promise<Buffer>;
  export default subset;
}

declare module 'fontverter' {
  export const convert: (
    font: Buffer,
    format: 'truetype' | 'woff2'
  ) => Promise<Buffer>;
}
