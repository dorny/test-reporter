import * as fs from 'fs'
import * as path from 'path'
import glob from 'fast-glob'
import {FileContent, InputProvider, ReportInput} from './input-provider.js'
import {listFiles} from '../utils/git.js'
import {normalizeGlobPattern} from '../utils/path-utils.js'
import {decodeReportBytes} from '../utils/text-decoder.js'

export class LocalFileProvider implements InputProvider {
  constructor(
    readonly name: string,
    readonly pattern: string[],
    readonly replaceBackslashes = false
  ) {}

  async load(): Promise<ReportInput> {
    const result: FileContent[] = []
    const seen = new Set<string>()

    for (const rawPat of this.pattern) {
      const trimmed = rawPat.trim()
      if (!trimmed) {
        continue
      }

      const globPat = normalizeGlobPattern(trimmed, this.replaceBackslashes)
      let paths = await glob(globPat, {dot: true})

      // Fall back to direct file lookup when an exact path contains glob metacharacters (e.g. parentheses or brackets)
      if (paths.length === 0) {
        const candidates = globPat !== trimmed ? [trimmed, globPat] : [trimmed]
        for (const candidate of candidates) {
          try {
            if (fs.statSync(candidate).isFile()) {
              paths = [candidate]
              break
            }
          } catch {
            // Not a literal existing file; try next candidate
          }
        }
      }

      for (const file of paths) {
        const resolved = path.resolve(file)
        if (seen.has(resolved)) {
          continue
        }
        seen.add(resolved)
        const bytes = await fs.promises.readFile(file)
        const content = decodeReportBytes(file, bytes)
        result.push({file, content})
      }
    }

    return {[this.name]: result}
  }

  async listTrackedFiles(): Promise<string[]> {
    return listFiles()
  }
}
