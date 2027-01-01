const CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/161.0.0.0';
/** What the computer is that plays, as one of these. A native window is always one of its system. */
export const HERE = { darwin: 'mac', win32: 'windows', linux: 'linux' }[
  process.platform
];
/** What the browser says about its computer. Shortcuts and the download depend on it, not on who runs the scene. */
export const SYSTEMS = {
  mac: {
    platform: 'MacIntel',
    userAgent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${CHROME} Safari/537.36`,
  },
  windows: {
    platform: 'Win32',
    userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36`,
  },
  linux: {
    platform: 'Linux x86_64',
    userAgent: `Mozilla/5.0 (X11; Linux x86_64) ${CHROME} Safari/537.36`,
  },
  ubuntu: {
    platform: 'Linux x86_64',
    userAgent: `Mozilla/5.0 (X11; Ubuntu; Linux x86_64) ${CHROME} Safari/537.36`,
  },
  iphone: {
    platform: 'iPhone',
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
  },
  // An iPad says that it's a Mac.
  ipad: {
    platform: 'MacIntel',
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
  },
  android: {
    platform: 'Linux armv81',
    userAgent: `Mozilla/5.0 (Linux; Android 16; K) ${CHROME} Mobile Safari/537.36`,
  },
};
