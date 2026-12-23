import * as fs from 'fs'
import * as path from 'path'
import glob from 'fast-glob'
import {FileContent, InputProvider, ReportInput} from './input-provider.js'
import {listFiles} from '../utils/git.js'
import {decodeReportBytes} from '../utils/text-decoder.js'

export class LocalFileProvider implements InputProvider {
  constructor(
    readonly name: string,
    readonly pattern: string[]
  ) {}

  async load(): Promise<ReportInput> {
    const result: FileContent[] = []
    const seen = new Set<string>()
    for (const pat of this.pattern) {
      const paths = await glob(pat, {dot: true})
      for (const file of paths) {
        // A file can match more than one pattern, but its tests must be counted once
        const key = path.resolve(file)
        if (seen.has(key)) {
          continue
        }
        seen.add(key)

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
