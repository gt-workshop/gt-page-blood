# GT Page for computers

This makes the app that people install: a program written in Blood, without a browser inside, and the files beside it. The program is [app.native](../../packages/app/native), which shows the same screens as [the website](../web/README.md). Here is what turns it into an app for a Mac, a wizard for Windows, and an AppImage and a Debian package for Linux. All of them look and are called like those of [the original](../desktop/README.md), so that one app can take the place of the other.

These commands work in the repository's root, after `pnpm install --frozen-lockfile` and with [Blood](https://blood-lang.org) installed:

```sh
pnpm dev:desktop          # builds the app as it is now and opens it. --safe and others go on to the app
pnpm build:desktop        # only builds it: apps/native/dist/GT Page.app on a Mac
pnpm package:desktop      # its installers for this computer, in apps/native/dist/downloads
pnpm smoke:desktop        # builds the app, starts it unseen and tries what it does, a whole update included
pnpm check app            # lint, types and the tests of everything in this folder
```

They build the packages as they are in this checkout. With `ALONE=app.native` in front, only this package counts as it is now, and the others as they were committed.

## Secrets and builds

An app that is packaged without a signature keeps its secrets in the keychain under **GT Page Local**, one from `pnpm dev:desktop` under **GT Page Dev**, and a release under **GT Page**. So nobody who works on the app is asked about the secrets of the one they use. All three share the same documents. macOS knows an unsigned app by the hash of its program, and asks again about its own secrets after each change of that.

## Installers

| For         | Command                                     | Files in `dist/downloads`                                    |
| ----------- | ------------------------------------------- | ------------------------------------------------------------ |
| This Mac    | `pnpm package:desktop`                      | `GT-Page-macOS.dmg`                                          |
| Windows x64 | `pnpm package:desktop --target=windows`     | `GT-Page-Windows.exe`                                        |
| Linux x64   | `pnpm package:desktop --target=linux-x64`   | `GT-Page-Linux-x64.AppImage` and `GT-Page-Linux-x64.deb`     |
| Linux ARM64 | `pnpm package:desktop --target=linux-arm64` | `GT-Page-Linux-arm64.AppImage` and `GT-Page-Linux-arm64.deb` |

Blood builds programs for both kinds of Macs on a Mac. For Windows and Linux it needs the libraries of these systems, so build the program there. `--program=PATH` packs one that is there already, on any computer.

The app needs macOS 14.4, and Intel processors with AVX2.

## Sign a release for the Mac

The Mac that builds it needs the **Developer ID Application** certificate with its private key. Keep the team, the name `GT Page` and the identifier `com.generaltranslation.page` from one release to the next: installed apps only accept a new version with the same ones.

1. `security find-identity -v -p codesigning` shows the full name of the certificate.
2. `xcrun notarytool store-credentials "gt-page"` asks once for the login at Apple and keeps it in the keychain.
3. Run this with your own certificate:

   ```sh
   GT_PAGE_MAC_SIGN_IDENTITY='Developer ID Application: Your Company (ABCDE12345)' \
   GT_PAGE_MAC_NOTARY_PROFILE='gt-page' \
   pnpm package:mac:release
   ```

It builds one app for both kinds of Macs, signs it, has it notarized and checks it as another Mac will, and does the same with the disk image. `dist/release` then has `GT-Page-macOS.dmg`, `GT-Page-macOS-universal.zip` and `latest-mac.yml`. Nothing in there changes when one of the steps fails. An identity or a login that is missing ends it at once.

## Publish an update

An installed app looks for a new version 15 seconds after its start and every four hours, and when somebody chooses **Check for Updates**. It reads a list at `https://gt.page/updates/`, and only accepts the file names below, with the size and the SHA-512 in the list. On a Mac the new app has to be signed by the same team, and on Windows by the publisher that `GT_PAGE_WINDOWS_PUBLISHER` named when the installed one was packaged.

1. Raise `version` in [package.json](package.json). It has to be higher than that of the Electron app too.
2. Build everything, and upload the files of a row together to one folder or one GitHub release. The list comes last.

   | For         | Installer                                                 | For those who have the app                      |
   | ----------- | --------------------------------------------------------- | ----------------------------------------------- |
   | macOS       | `GT-Page-macOS.dmg`                                       | `GT-Page-macOS-universal.zip`, `latest-mac.yml` |
   | Windows     | `GT-Page-Windows.exe`                                     | `latest.yml`                                    |
   | Linux x64   | `GT-Page-Linux-x64.AppImage`, `GT-Page-Linux-x64.deb`     | `latest-linux.yml`                              |
   | Linux ARM64 | `GT-Page-Linux-arm64.AppImage`, `GT-Page-Linux-arm64.deb` | `latest-linux-arm64.yml`                        |

3. Set the website's `GT_PAGE_*_DOWNLOAD_URL` to the installers. It finds the other files beside them.
4. Look for updates in the version before, let it restart, and see that documents and accounts are still there.

Nothing here publishes anything by itself.

## Files

- [build.ts](build.ts), [dev.ts](dev.ts) and [package.ts](package.ts) are the commands, and [build](build) has a file for each thing that they make.
- [build/resources.ts](build/resources.ts) says which files the program finds beside itself: fonts, pictures, stylesheets, the grammars for colors in code, the pages of a sign-in, and the licenses of all whose work is in there.
- [build/mac-app.ts](build/mac-app.ts) is what a Mac is told about the app, and [build/about.ts](build/about.ts) what the app is told about itself.
- [test](test) has the tests of these. [test/smoke](test/smoke) starts the packaged app, which then listens at a door of its own for what it has to do: see [automation.blood](../../packages/app/native/automation.blood). It uses a folder of its own, shows nothing and never comes to the front.
