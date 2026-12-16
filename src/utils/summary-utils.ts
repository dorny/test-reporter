import * as core from '@actions/core'
import {statSync} from 'node:fs'
import {EOL} from 'node:os'

/**
 * Number of bytes appended by `appendSummary()` after the report content
 * (`addRaw(report, true)` adds one EOL and `addEOL()` adds a second EOL).
 */
export const SUMMARY_TRAILING_BYTES = Buffer.byteLength(EOL + EOL, 'utf8')

/**
 * Returns the current byte size of the `GITHUB_STEP_SUMMARY` file, or 0 if unset/missing.
 */
export function getExistingSummaryByteLength(): number {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY
  if (!summaryPath) {
    return 0
  }
  try {
    return statSync(summaryPath).size
  } catch {
    return 0
  }
}

/**
 * Appends a report to the job summary, followed by a blank line.
 * With an `artifact` pattern, every matching artifact gets its own report in the same summary (#675).
 * The blank line closes the report's last block (a code block, or the `<details>` of a passed run),
 * so the next report's heading renders as a heading.
 */
export async function appendSummary(report: string): Promise<void> {
  await core.summary.addRaw(report, true).addEOL().write()
}
