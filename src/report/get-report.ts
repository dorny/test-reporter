import * as core from '@actions/core'
import {TestExecutionResult, TestRunResult, TestSuiteResult} from '../test-results.js'
import {Align, formatTime, Icon, link, table} from '../utils/markdown-utils.js'
import {DEFAULT_LOCALE} from '../utils/node-utils.js'
import {getFirstNonEmptyLine} from '../utils/parse-utils.js'
import {slug} from '../utils/slugger.js'

export const MAX_REPORT_LENGTH = 65535
export const MAX_ACTIONS_SUMMARY_LENGTH = 1048576

export interface ReportOptions {
  name: string
  listSuites: 'all' | 'failed' | 'none'
  listTests: 'all' | 'failed' | 'none'
  slugPrefix: string
  listFiles: 'all' | 'failed' | 'none'
  baseUrl: string
  onlySummary: boolean
  useActionsSummary: boolean
  badgeTitle: string
  reportTitle: string
  collapsed: 'auto' | 'always' | 'never'
}

export const DEFAULT_OPTIONS: ReportOptions = {
  name: '',
  listSuites: 'all',
  listTests: 'all',
  slugPrefix: '',
  listFiles: 'all',
  baseUrl: '',
  onlySummary: false,
  useActionsSummary: true,
  badgeTitle: 'tests',
  reportTitle: '',
  collapsed: 'auto'
}

export function getReport(
  results: TestRunResult[],
  options: ReportOptions = DEFAULT_OPTIONS,
  shortSummary = '',
  reservedBytes = 0
): string {
  applySort(results)

  const maxAllowedBytes = Math.max(0, getMaxReportLength(options) - Math.max(0, reservedBytes))

  const opts = {...options}
  let lines = renderReport(results, opts, shortSummary)
  let report = lines.join('\n')

  if (getByteLength(report) <= maxAllowedBytes) {
    return report
  }

  if (opts.listTests === 'all') {
    core.info("Test report summary is too big - setting 'listTests' to 'failed'")
    opts.listTests = 'failed'
    lines = renderReport(results, opts, shortSummary)
    report = lines.join('\n')
    if (getByteLength(report) <= maxAllowedBytes) {
      return report
    }
  }

  core.warning(`Test report summary exceeded limit of ${getMaxReportLength(options)} bytes and will be trimmed`)
  return trimReport(lines, options, reservedBytes)
}

function getMaxReportLength(options: ReportOptions = DEFAULT_OPTIONS): number {
  return options.useActionsSummary ? MAX_ACTIONS_SUMMARY_LENGTH : MAX_REPORT_LENGTH
}

export function trimReport(lines: string[], options: ReportOptions = DEFAULT_OPTIONS, reservedBytes = 0): string {
  const limit = getMaxReportLength(options)
  const maxAllowedBytes = Math.max(0, limit - Math.max(0, reservedBytes))
  const closingBlock = '```'
  const closingDetails = '</details>'
  const errorMsg = `**Report exceeded GitHub limit of ${limit} bytes and has been trimmed**`
  const errorMsgBytes = getByteLength(errorMsg)

  if (maxAllowedBytes < errorMsgBytes) {
    return ''
  }

  let reportLength = 0
  let codeBlock = false
  let detailsOpen = false
  let endLineIndex = 0
  for (endLineIndex = 0; endLineIndex < lines.length; endLineIndex++) {
    const line = lines[endLineIndex]
    const lineLength = getByteLength(line)
    const nextBodyBytes = endLineIndex === 0 ? lineLength : reportLength + 1 + lineLength

    const nextCodeBlock: boolean = line === closingBlock ? !codeBlock : codeBlock
    const nextDetailsOpen: boolean = line.startsWith('<details>') ? true : line === closingDetails ? false : detailsOpen

    let suffixBytes = 1 + errorMsgBytes
    if (nextCodeBlock) {
      suffixBytes += 1 + getByteLength(closingBlock)
    }
    if (nextDetailsOpen) {
      // Reserve space for `</details>` plus a blank line so following Markdown renders outside the HTML block
      suffixBytes += 2 + getByteLength(closingDetails)
    }

    if (nextBodyBytes + suffixBytes > maxAllowedBytes) {
      break
    }

    reportLength = nextBodyBytes
    codeBlock = nextCodeBlock
    detailsOpen = nextDetailsOpen
  }

  const reportLines = lines.slice(0, endLineIndex)
  if (codeBlock) {
    reportLines.push(closingBlock)
  }
  if (detailsOpen) {
    reportLines.push(closingDetails)
    reportLines.push('')
  }
  reportLines.push(errorMsg)
  return reportLines.join('\n')
}

function applySort(results: TestRunResult[]): void {
  results.sort((a, b) => a.path.localeCompare(b.path, DEFAULT_LOCALE))
  for (const res of results) {
    res.suites.sort((a, b) => a.name.localeCompare(b.name, DEFAULT_LOCALE))
  }
}

export function getByteLength(text: string): number {
  return Buffer.byteLength(text, 'utf8')
}

function renderReport(results: TestRunResult[], options: ReportOptions, shortSummary: string): string[] {
  const sections: string[] = []

  const reportTitle: string = options.reportTitle.trim()
  if (reportTitle) {
    sections.push(`# ${reportTitle}`)
  }

  if (shortSummary) {
    sections.push(`## ${shortSummary}`)
  }

  const badge = getReportBadge(results, options)
  sections.push(badge)

  const runs = getTestRunsReport(results, options)
  sections.push(...runs)

  return sections
}

function getReportBadge(results: TestRunResult[], options: ReportOptions): string {
  const passed = results.reduce((sum, tr) => sum + tr.passed, 0)
  const skipped = results.reduce((sum, tr) => sum + tr.skipped, 0)
  const failed = results.reduce((sum, tr) => sum + tr.failed, 0)
  return getBadge(passed, failed, skipped, options)
}

export function getBadge(passed: number, failed: number, skipped: number, options: ReportOptions): string {
  const text = []
  if (passed > 0) {
    text.push(`${passed} passed`)
  }
  if (failed > 0) {
    text.push(`${failed} failed`)
  }
  if (skipped > 0) {
    text.push(`${skipped} skipped`)
  }
  const message = text.length > 0 ? text.join(', ') : 'none'

  let color = 'success'
  if (failed > 0) {
    color = 'critical'
  } else if (passed === 0 && failed === 0) {
    color = 'yellow'
  }
  const hint = failed > 0 ? 'Tests failed' : 'Tests passed successfully'
  const encodedBadgeTitle = encodeImgShieldsURIComponent(options.badgeTitle)
  const encodedMessage = encodeImgShieldsURIComponent(message)
  const encodedColor = encodeImgShieldsURIComponent(color)
  const reportSlug = makeReportSlug(options)
  return `[![${hint}](https://img.shields.io/badge/${encodedBadgeTitle}-${encodedMessage}-${encodedColor})](${reportSlug.link})`
}

function getTestRunsReport(testRuns: TestRunResult[], options: ReportOptions): string[] {
  const sections: string[] = []
  const totalFailed = testRuns.reduce((sum, tr) => sum + tr.failed, 0)

  // Determine if report should be collapsed based on collapsed option
  const shouldCollapse = options.collapsed === 'always' || (options.collapsed === 'auto' && totalFailed === 0)

  if (shouldCollapse) {
    sections.push(`<details><summary>Expand for details</summary>`)
    sections.push(` `)
  }

  const reportSlug = makeReportSlug(options)
  sections.push(`# <a name="${reportSlug.id}"></a> Tests report`)

  // Filter test runs based on list-files option
  const filteredTestRuns =
    options.listFiles === 'failed'
      ? testRuns.filter(tr => tr.result === 'failed')
      : options.listFiles === 'none'
        ? []
        : testRuns

  const tableData = filteredTestRuns
    .map((tr, originalIndex) => ({tr, originalIndex}))
    .filter(({tr}) => tr.passed > 0 || tr.failed > 0 || tr.skipped > 0)
    .map(({tr, originalIndex}) => {
      const time = formatTime(tr.time)
      const name = tr.path
      const addr = options.baseUrl + makeRunSlug(originalIndex, options).link
      const nameLink = link(name, addr)
      const passed = tr.passed > 0 ? `${tr.passed} ${Icon.success}` : ''
      const failed = tr.failed > 0 ? `${tr.failed} ${Icon.fail}` : ''
      const skipped = tr.skipped > 0 ? `${tr.skipped} ${Icon.skip}` : ''
      return [nameLink, passed, failed, skipped, time]
    })

  if (tableData.length > 0) {
    const resultsTable = table(
      ['Report', 'Passed', 'Failed', 'Skipped', 'Time'],
      [Align.Left, Align.Right, Align.Right, Align.Right, Align.Right],
      ...tableData
    )
    sections.push(resultsTable)
  }

  if (options.onlySummary === false) {
    const suitesReports = filteredTestRuns.map((tr, i) => getSuitesReport(tr, i, options)).flat()
    sections.push(...suitesReports)
  }

  if (shouldCollapse) {
    sections.push(`</details>`)
  }
  return sections
}

function getSuitesReport(tr: TestRunResult, runIndex: number, options: ReportOptions): string[] {
  const sections: string[] = []
  const suites = options.listSuites === 'failed' ? tr.failedSuites : tr.suites

  if (options.listSuites !== 'none') {
    const trSlug = makeRunSlug(runIndex, options)
    const nameLink = `<a id="${trSlug.id}" href="${options.baseUrl + trSlug.link}">${tr.path}</a>`
    const icon = getResultIcon(tr.result)
    sections.push(`## ${icon}\xa0${nameLink}`)

    const time = formatTime(tr.time)
    const headingLine2 =
      tr.tests > 0
        ? `**${tr.tests}** tests were completed in **${time}** with **${tr.passed}** passed, **${tr.failed}** failed and **${tr.skipped}** skipped.`
        : 'No tests found'
    sections.push(headingLine2)

    if (suites.length > 0) {
      const suitesTable = table(
        ['Test suite', 'Passed', 'Failed', 'Skipped', 'Time'],
        [Align.Left, Align.Right, Align.Right, Align.Right, Align.Right],
        ...suites.map((s, suiteIndex) => {
          const tsTime = formatTime(s.time)
          const tsName = s.name
          const skipLink = options.listTests === 'none' || (options.listTests === 'failed' && s.result !== 'failed')
          const tsAddr = options.baseUrl + makeSuiteSlug(runIndex, suiteIndex, options).link
          const tsNameLink = skipLink ? tsName : link(tsName, tsAddr)
          const passed = s.passed > 0 ? `${s.passed} ${Icon.success}` : ''
          const failed = s.failed > 0 ? `${s.failed} ${Icon.fail}` : ''
          const skipped = s.skipped > 0 ? `${s.skipped} ${Icon.skip}` : ''
          return [tsNameLink, passed, failed, skipped, tsTime]
        })
      )
      sections.push(suitesTable)
    }
  }

  if (options.listTests !== 'none') {
    const tests = suites.map((ts, suiteIndex) => getTestsReport(ts, runIndex, suiteIndex, options)).flat()

    if (tests.length > 1) {
      sections.push(...tests)
    }
  }

  return sections
}

function getTestsReport(ts: TestSuiteResult, runIndex: number, suiteIndex: number, options: ReportOptions): string[] {
  if (options.listTests === 'failed' && ts.result !== 'failed') {
    return []
  }
  const groups = options.listTests === 'failed' ? ts.failedGroups : ts.groups
  if (groups.length === 0) {
    return []
  }

  const sections: string[] = []

  const tsName = ts.name
  const tsSlug = makeSuiteSlug(runIndex, suiteIndex, options)
  const tsNameLink = `<a id="${tsSlug.id}" href="${options.baseUrl + tsSlug.link}">${tsName}</a>`
  const icon = getResultIcon(ts.result)
  sections.push(`### ${icon}\xa0${tsNameLink}`)

  sections.push('```')
  for (const grp of groups) {
    if (grp.name) {
      sections.push(grp.name)
    }
    const space = grp.name ? '  ' : ''
    for (const tc of grp.tests) {
      if (options.listTests === 'failed' && tc.result !== 'failed') {
        continue
      }
      const result = getResultIcon(tc.result)
      sections.push(`${space}${result} ${tc.name}`)
      if (tc.error) {
        const lines = (tc.error.message ?? getFirstNonEmptyLine(tc.error.details)?.trim())
          ?.split(/\r?\n/g)
          .map(l => '\t' + l)
        if (lines) {
          sections.push(...lines)
        }
      }
    }
  }
  sections.push('```')

  return sections
}

function makeRunSlug(runIndex: number, options: ReportOptions): {id: string; link: string} {
  // use prefix to avoid slug conflicts after escaping the paths
  return makeNamedSlug(`r${runIndex}`, options)
}

function makeSuiteSlug(runIndex: number, suiteIndex: number, options: ReportOptions): {id: string; link: string} {
  // use prefix to avoid slug conflicts after escaping the paths
  return makeNamedSlug(`r${runIndex}s${suiteIndex}`, options)
}

function makeReportSlug(options: ReportOptions): {id: string; link: string} {
  return makeNamedSlug('test-report', options)
}

function makeNamedSlug(anchor: string, options: ReportOptions): {id: string; link: string} {
  const namePrefix = options.name ? `${options.name}-` : ''
  return slug(`${namePrefix}${anchor}`, options)
}

function getResultIcon(result: TestExecutionResult): string {
  switch (result) {
    case 'success':
      return Icon.success
    case 'skipped':
      return Icon.skip
    case 'failed':
      return Icon.fail
    default:
      return ''
  }
}

function encodeImgShieldsURIComponent(component: string): string {
  return encodeURIComponent(component).replace(/-/g, '--').replace(/_/g, '__')
}
