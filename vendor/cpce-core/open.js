/**
 * Hand a URL to the operating system's default browser. Shared by the library
 * and LMS plugins so a CUA handoff opens the same browser entry point.
 */

import { spawn } from 'node:child_process'

/**
 * @param url - absolute http(s) URL.
 * @returns whether an opener process was started.
 */
export function openInBrowser(url) {
  if (!/^https?:\/\//iu.test(url)) return false
  try {
    let command
    let args
    if (process.platform === 'win32') {
      // explorer.exe accepts a URL directly, which avoids cmd quoting rules.
      command = 'explorer.exe'
      args = [url]
    } else if (process.platform === 'darwin') {
      command = 'open'
      args = [url]
    } else {
      command = 'xdg-open'
      args = [url]
    }
    const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true })
    child.on('error', () => {})
    child.unref()
    return true
  } catch {
    return false
  }
}
