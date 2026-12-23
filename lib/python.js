/**
 * Running the bundled Python: the same interpreter renders pages and can read a
 * PDF's text layer when the pure-JS extractor cannot decode the fonts.
 * @module cpce-library/python
 */

import { spawn } from 'node:child_process'
import { access } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** Python interpreters to try, most specific first. */
function pythonCandidates(settings) {
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  const candidates = []
  if (settings.pythonPath) candidates.push(settings.pythonPath)
  candidates.push(join(home, 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', 'python.exe'))
  candidates.push('python')
  return candidates
}

/** First interpreter that exists (bare names are always tried). */
export async function findPython(settings) {
  for (const candidate of pythonCandidates(settings)) {
    if (candidate === 'python') return candidate
    try {
      await access(candidate)
      return candidate
    } catch {
      continue
    }
  }
  return 'python'
}

/**
 * Run one of the bundle's Python scripts and return its stdout.
 *
 * @param settings - resolved configuration.
 * @param script - absolute script path.
 * @param args - script arguments.
 * @param signal - cancellation signal.
 * @returns `{ out, err }`.
 */
export async function runPython(settings, script, args, signal) {
  const python = await findPython(settings)
  return await new Promise((resolve, reject) => {
    const child = spawn(python, [script, ...args], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    let err = ''
    child.stdout.on('data', (chunk) => {
      out += String(chunk)
    })
    child.stderr.on('data', (chunk) => {
      err += String(chunk)
    })
    child.on('error', (error) => reject(new Error(`cannot run ${python}: ${error.message}`)))
    child.on('close', (code) => {
      if (code === 0) resolve({ out, err })
      else reject(new Error(`python exited ${code}: ${(err || out).slice(0, 400)}`))
    })
    if (signal !== undefined) {
      signal.addEventListener('abort', () => {
        child.kill()
        reject(new Error('cancelled'))
      })
    }
  })
}
