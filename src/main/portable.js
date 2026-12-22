import { app, dialog } from 'electron'
import { accessSync, constants as fsConstants, existsSync, mkdirSync } from 'fs'
import path from 'path'

/**
 * Returns the folder that the user sees the application in.
 * The AppImage and Windows portable formats run from a temporary folder,
 * so `process.execPath` cannot be used for those.
 */
function getAppFolder() {
  const { APPIMAGE, PORTABLE_EXECUTABLE_DIR } = process.env

  if (process.platform === 'linux' && APPIMAGE) {
    return path.dirname(APPIMAGE)
  }

  if (process.platform === 'win32' && PORTABLE_EXECUTABLE_DIR) {
    return PORTABLE_EXECUTABLE_DIR
  }

  if (process.platform === 'darwin') {
    // FreeTube.app/Contents/MacOS/FreeTube -> the folder containing FreeTube.app
    return path.resolve(path.dirname(process.execPath), '../../..')
  }

  return path.dirname(process.execPath)
}

const appFolder = getAppFolder()

export const isPortable = existsSync(path.join(appFolder, 'portable.txt'))

// This has to happen while this module is being loaded,
// as the datastores read the userData path as soon as they are imported
if (isPortable) {
  const dataFolder = path.join(appFolder, 'data')

  try {
    mkdirSync(dataFolder, { recursive: true })
    accessSync(dataFolder, fsConstants.W_OK)

    app.setPath('userData', dataFolder)
    app.setPath('sessionData', dataFolder)
  } catch (error) {
    // Never fall back to the default location, as that would write data outside of the portable folder
    dialog.showErrorBox('FreeTube', `Portable mode is enabled but the data folder is not writable:\n${dataFolder}\n\n${error.message}`)
    process.exit(1)
  }
}
