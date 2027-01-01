// The installers of the app. Neither version has any on this machine, so their pages open the guide to one only after
// they are told on the way that the server has them all, as it does at gt.page.
const ALL = [
  'macos',
  'windows',
  'linux-x64',
  'linux-arm64',
  'linux-x64-deb',
  'linux-arm64-deb',
];

/**
 * The original has the list in its page, and the new version in its program,
 * right before the address of the picture in the guide. What the fields are
 * called there is up to the compiler.
 */
const withAll = (text) =>
  text
    .replace(/(?<=\bavailable:(?:\$R\[\d+\]=)?)\[\]/, JSON.stringify(ALL))
    .replaceAll(
      /\[\](?=,\s*\w+:\s*[`'"][^`'"]*\/celsus\b[^`'"]*\.png)/g,
      JSON.stringify(ALL)
    );

export async function addInstallers(context, origin) {
  const isIt = ({ origin: from, pathname }) =>
    from === origin && /^\/$|\.js$/.test(pathname);
  await context.route(isIt, async (route) => {
    const response = await route.fetch();
    const body = withAll(await response.text());
    await route.fulfill({ response, body });
  });
}
