import {FileContent} from '../input-providers/input-provider.js'

/**
 * Splits report files into those with content and those that are empty.
 * A file counts as empty when it is zero bytes long or contains only whitespace,
 * which happens when a test runner crashes before it writes any results.
 */
export function partitionEmptyReports(files: FileContent[]): {nonEmpty: FileContent[]; empty: string[]} {
  const nonEmpty: FileContent[] = []
  const empty: string[] = []
  for (const f of files) {
    if (f.content.trim().length === 0) {
      empty.push(f.file)
    } else {
      nonEmpty.push(f)
    }
  }
  return {nonEmpty, empty}
}
