# GT Page for computers

This makes the app that people install: a program written in Blood, without a browser inside, and the files beside it. The program is [app.native](../../packages/app/native), which shows the same screens as [the website](../web/README.md). Here is what turns it into an app for a Mac, a wizard for Windows, and an AppImage and a Debian package for Linux. All of them look and are called like those of [the original](../desktop/README.md), so that one app can take the place of the other.

These commands work in the repository's root, once Blood and the packages are [installed](../../README.md#run-gtpage-locally):

```sh
pnpm dev                  # builds the app as it is now and opens it. --safe and others go on to the app
pnpm start                # opens the one that was built last
pnpm build:desktop        # only builds it: apps/native/dist/GT Page.app on a Mac
pnpm package:desktop      # its installers for this computer, in apps/native/dist/downloads
pnpm smoke:desktop        # builds the app, starts it unseen and tries what it does, a whole update included
pnpm check app            # lint, types and the tests of everything in this folder
```

They build the packages as they are in this checkout. With `ALONE=app.native` in front, only this package counts as it is now, and the others as they were committed.

People sign in to GitHub with [GT Page's own GitHub App](../page/GITHUB.md#browser-sign-in-for-app-owners). `GT_PAGE_GITHUB_CLIENT_ID` takes another one by its public client ID, from the environment or from `apps/page/.env.local`.

## Secrets and builds

An app that is packaged without a signature keeps its secrets in the keychain under **GT Page Local**, one from `pnpm dev` under **GT Page Dev**, and a release under **GT Page**. So nobody who works on the app is asked about the secrets of the one they use. Each of the three also has a folder of that name for its documents and settings, so none of them touches what another one keeps. macOS knows an unsigned app by the hash of its program, and asks again about its own secrets after each change of that. What it has given once stays in memory until the app ends, so it asks at most once for each connected account.

## When a mistake ends the app

Blood then says which line of the code it was, and nobody reads that after a click. So the app keeps it in `errors.txt`, below a line about each start with the versions of the app and the system: in `~/Library/Application Support/GT Page` on a Mac, in `%APPDATA%\GT Page` on Windows, and in `~/.config/GT Page` on Linux, unless the desktop puts it into its journal, which `journalctl --user` shows. Ask for it when somebody says that the window was suddenly gone. Nothing of a document is in there, and it stays on the computer.

A mistake in the first ten seconds could come from the document that was open last, and end every start. The next start opens a blank one then and says where the others are. An empty file, `starting` in the same folder, tells it: everything but a mistake takes that away again, see [starts.blood](../../packages/app/native/starts.blood).

## Installers

| For                | Command                                       | Files in `dist/downloads`                                    |
| ------------------ | --------------------------------------------- | ------------------------------------------------------------ |
| This computer      | `pnpm package:desktop`                        | those of its row                                             |
| Both kinds of Macs | `pnpm package:desktop --target=mac-universal` | `GT-Page-macOS.dmg`                                          |
| Windows x64        | `pnpm package:desktop --target=windows`       | `GT-Page-Windows.exe`                                        |
| Linux x64          | `pnpm package:desktop --target=linux-x64`     | `GT-Page-Linux-x64.AppImage` and `GT-Page-Linux-x64.deb`     |
| Linux ARM64        | `pnpm package:desktop --target=linux-arm64`   | `GT-Page-Linux-arm64.AppImage` and `GT-Page-Linux-arm64.deb` |

A Mac builds the programs for both kinds of Macs and of Linux. For Linux it needs `brew install llvm lld`, and the first build downloads the libraries of Debian 11, which are the same on every computer: see [build/linux.ts](build/linux.ts).

The program for Windows has to be built on Windows, and the files beside it on one of the others, because our compiler to JavaScript makes some of them. `pnpm build:desktop --resources=FOLDER` writes those files, and `pnpm package:desktop --resources=FOLDER` takes them. `--program=PATH` packs a program that is there already, on any computer.

The app needs macOS 14.4, Windows 10 from version 1809 on, or a Linux with glibc 2.30, such as Ubuntu 20.04, Debian 11 and Red Hat 9. It runs on every processor that these systems run on, and draws with Metal, Direct3D 12 and Vulkan. A Linux without a driver for Vulkan gets one that comes along and draws with the processor: see [build/driver.ts](build/driver.ts). Videos play with what the system has for them. On Linux that is GStreamer, and where it isn't there, or has no part for a video, a link takes its place. Pictures in AVIF need a decoder of the system as well. Every Mac has one, and so has the desktop of Ubuntu 24.04. Other Linuxes get it with `libheif` and its part for AV1, and Windows with the extensions for HEIF and AV1 from its Store, if they aren't there already. Without it, the document says that such a picture can't be shown.

[A workflow](../../.github/workflows/app.yml) does all of this on GitHub's computers. It makes the installers on each system, installs them, tries the installed app and removes it again. For a change it does so on the newest systems, and every night on the oldest ones as well. `gh workflow run app.yml --ref BRANCH` starts it for a branch, and the run keeps its installers for a week. Nobody has signed them, so they are only for trying out.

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

## From the Electron app to this one

People who have the Electron app get this one as an update, and nothing changes in how they do that. It reads the same lists, looks for the same file names, and finds an app with the same name and identifier:

- **On a Mac** it downloads the ZIP and hands it to Squirrel. That only accepts an app with the same identifier, signed by the same team, puts it in the place of the old one, and starts a program of its own out of the new app to open it. Ours has a script at that place, see `followElectron` in [build/mac-app.ts](build/mac-app.ts).
- **On Windows** it checks the publisher if it was packaged with one, and runs our wizard without showing it. That removes the old app, installs ours in the same folder, with the same shortcuts, and starts it.
- **An AppImage** is replaced by ours under its old name and started. The entry in the menu of applications still leads to it.
- **A Debian package** is installed over the old one, after the system has asked for the password, because both have the same name.

The Electron app runs on older systems than ours. The lists say how old a system can be, and on one before that the Electron app stays as it is and hears of nothing.

The documents and settings of the Electron app are taken over at the first start and stay where they are. Connected accounts are encrypted with a key of Electron's, which ours can't ask for without a question that would frighten people, so they connect again.

## Files

- [build.ts](build.ts), [dev.ts](dev.ts) and [package.ts](package.ts) are the commands, and [build](build) has a file for each thing that they make.
- [build/resources.ts](build/resources.ts) says which files the program finds beside itself: fonts, pictures, stylesheets, the grammars for colors in code, the pages of a sign-in, and the licenses of all whose work is in there.
- [build/mac-app.ts](build/mac-app.ts) is what a Mac is told about the app, [build/windows.ts](build/windows.ts) what Windows is told, and [build/about.ts](build/about.ts) what the app is told about itself.
- [test](test) has the tests of these. [test/smoke](test/smoke) starts the packaged app, which then listens at a door of its own for what it has to do: see [automation.blood](../../packages/app/native/automation.blood). It uses a folder of its own, shows nothing and never comes to the front. `pnpm --filter gt-page-native smoke:built` does that with the app that was built last. [test/installers.ts](test/installers.ts) installs what was packaged and does it with that, and [test/installed](test/installed) lets an installed app on Windows and Linux bring itself up to date. They would replace the app of somebody who uses it, so they only run where `CI` is set.
