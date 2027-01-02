// What the tests need on Linux to open a window: the compiler and the driver of the app's own build. Writes it into $GITHUB_ENV.
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeDriver } from '../../apps/native/build/driver.ts';
import { linuxCompiler } from '../../apps/native/build/linux.ts';
const to = join(process.env.RUNNER_TEMP, 'drawing');
writeDriver(to, 'linux-x64');
const folder = join(to, 'vulkan');
const driver = join(folder, 'vk_swiftshader_icd.json');
appendFileSync(process.env.GITHUB_ENV, `BLOOD_CC=${linuxCompiler('linux-x64')}\nVK_DRIVER_FILES=${driver}\nVK_ICD_FILENAMES=${driver}\nLD_LIBRARY_PATH=${folder}\n`);
