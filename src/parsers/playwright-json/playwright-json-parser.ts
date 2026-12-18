import {posix} from 'node:path'
import {stripVTControlCharacters} from 'node:util'
import {ParseOptions, TestParser} from '../../test-parser.js'
import {TestCaseError, TestCaseResult, TestGroupResult, TestRunResult, TestSuiteResult} from '../../test-results.js'
import {normalizeFilePath} from '../../utils/path-utils.js'
import {PlaywrightReport, PlaywrightSuite, PlaywrightError} from './playwright-json-types.js'

export class PlaywrightJsonParser implements TestParser {
  constructor(readonly options: ParseOptions) {}

  async parse(path: string, content: string): Promise<TestRunResult> {
    let report: PlaywrightReport
    try {
      report = JSON.parse(content)
    } catch (e) {
      throw new Error(`Invalid JSON at ${path}\n\n${e}`)
    }
    if (!Array.isArray(report?.suites) || !report.config?.rootDir || !Array.isArray(report.errors) || !report.stats) {
      throw new Error(`Invalid Playwright JSON report at ${path}`)
    }
    const suites = report.suites.map(file => {
      const suite = new TestSuiteResult(file.file, [])
      this.addTests(report, file, suite, [])
      return suite
    })
    if (report.errors.length) {
      const errors = report.errors.map(
        (error, i) => new TestCaseResult(`Run error ${i + 1}`, 'failed', 0, this.getError(report, error))
      )
      suites.push(new TestSuiteResult(path, [new TestGroupResult(null, errors)]))
    }
    const result = new TestRunResult(path, suites, report.stats.duration)
    result.sort(true)
    return result
  }

  private addTests(report: PlaywrightReport, suite: PlaywrightSuite, target: TestSuiteResult, titles: string[]): void {
    if (suite.specs.length) {
      const group = new TestGroupResult(titles.join(' › ') || null, [])
      target.groups.push(group)
      for (const spec of suite.specs) {
        for (const test of spec.tests) {
          const project = test.projectName ? `[${test.projectName}] ` : ''
          const flaky = test.status === 'flaky'
          const name = project + spec.title + (flaky ? ' (flaky)' : '')
          const time = test.results.reduce((sum, r) => sum + r.duration, 0)
          const failed = test.status === 'unexpected' || (flaky && report.config.failOnFlakyTests)
          const result = failed ? 'failed' : test.status === 'skipped' ? 'skipped' : 'success'
          let error: TestCaseError | undefined
          if (failed && this.options.parseErrors) {
            const last = test.results.at(-1)
            const attempt = flaky ? test.results.find(r => r.error || r.errors?.length) : last
            const failure = attempt?.error ??
              attempt?.errors?.[0] ?? {message: `Expected ${test.expectedStatus}, received ${last?.status}`}
            error = this.getError(report, failure, spec)
          }
          group.tests.push(new TestCaseResult(name, result, time, error))
        }
      }
    }
    for (const child of suite.suites ?? []) {
      this.addTests(report, child, target, [...titles, child.title])
    }
  }

  private getError(
    report: PlaywrightReport,
    error: PlaywrightError,
    spec?: {file: string; line: number}
  ): TestCaseError | undefined {
    if (!this.options.parseErrors) return undefined
    const message = stripVTControlCharacters(error.message ?? error.value ?? 'Test failed')
    const details = stripVTControlCharacters(error.stack ?? message)
    const location = error.location ?? spec
    if (!location) return {message, details}
    const file = normalizeFilePath(location.file)
    const full =
      posix.isAbsolute(file) || /^[A-Za-z]:\//.test(file)
        ? file
        : posix.join(normalizeFilePath(report.config.rootDir), file)
    const matches = this.options.trackedFiles.filter(f => full === f || full.endsWith('/' + f))
    const path = matches.sort((a, b) => b.length - a.length)[0]
    return {message, details, path, line: location.line}
  }
}
