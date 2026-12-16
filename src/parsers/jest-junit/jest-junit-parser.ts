import {ParseOptions, TestParser} from '../../test-parser.js'
import stripBom from 'strip-bom'
import {parseStringPromise} from 'xml2js'

import {JunitReport, SingleSuiteReport, TestCase, TestSuite} from './jest-junit-types.js'
import {getExceptionSource} from '../../utils/node-utils.js'
import {getBasePath, normalizeFilePath} from '../../utils/path-utils.js'

import {
  TestExecutionResult,
  TestRunResult,
  TestSuiteResult,
  TestGroupResult,
  TestCaseResult,
  TestCaseError
} from '../../test-results.js'

export class JestJunitParser implements TestParser {
  assumedWorkDir: string | undefined

  constructor(readonly options: ParseOptions) {}

  async parse(path: string, content: string): Promise<TestRunResult> {
    const reportOrSuite = await this.getJunitReport(path, content)
    const isReport = reportOrSuite != null && (reportOrSuite as JunitReport).testsuites !== undefined

    let ju: JunitReport
    if (isReport) {
      ju = reportOrSuite as JunitReport
    } else if (reportOrSuite != null && (reportOrSuite as SingleSuiteReport).testsuite !== undefined) {
      const suite = (reportOrSuite as SingleSuiteReport).testsuite
      if (!suite || typeof suite !== 'object') {
        return new TestRunResult(path, [])
      }
      ju = {
        testsuites: {
          $: suite.$?.time !== undefined ? {time: suite.$.time} : undefined,
          testsuite: [suite]
        }
      }
    } else {
      throw new Error(`Invalid XML at ${path}: expected <testsuites> or <testsuite> root element`)
    }

    return this.getTestRunResult(path, ju)
  }

  private async getJunitReport(path: string, content: string): Promise<JunitReport | SingleSuiteReport> {
    try {
      return (await parseStringPromise(stripBom(content))) as JunitReport | SingleSuiteReport
    } catch (e) {
      throw new Error(`Invalid XML at ${path}\n\n${e}`)
    }
  }

  private getTestRunResult(path: string, junit: JunitReport): TestRunResult {
    const suites: TestSuiteResult[] = []
    this.collectSuites(suites, junit.testsuites.testsuite ?? [])

    const rawTime = junit.testsuites.$?.time
    const parsedTime = rawTime !== undefined ? parseFloat(rawTime) * 1000 : undefined
    const time = parsedTime !== undefined && !isNaN(parsedTime) ? parsedTime : undefined
    return new TestRunResult(path, suites, time)
  }

  private collectSuites(results: TestSuiteResult[], testsuites: TestSuite[], parentName = ''): void {
    for (const ts of testsuites) {
      if (!ts || typeof ts !== 'object') {
        continue
      }
      const ownName = this.escapeCharacters((ts.$?.name ?? '').trim())
      const name = parentName && ownName ? `${parentName} › ${ownName}` : ownName || parentName
      const hasNestedSuites = Array.isArray(ts.testsuite) && ts.testsuite.length > 0
      const hasDirectTests = Array.isArray(ts.testcase) && ts.testcase.length > 0

      if (hasDirectTests || !hasNestedSuites) {
        const parsedTime = ts.$?.time !== undefined ? parseFloat(ts.$.time) * 1000 : NaN
        const time = isNaN(parsedTime) ? undefined : parsedTime
        results.push(new TestSuiteResult(name, this.getGroups(ts), time))
      }

      if (hasNestedSuites) {
        this.collectSuites(results, ts.testsuite!, name)
      }
    }
  }

  private getGroups(suite: TestSuite): TestGroupResult[] {
    if (!suite.testcase) {
      return []
    }

    const groups: {describe: string | undefined; tests: TestCase[]}[] = []
    for (const tc of suite.testcase) {
      const className = tc.$?.classname
      let grp = groups.find(g => g.describe === className)
      if (grp === undefined) {
        grp = {describe: className, tests: []}
        groups.push(grp)
      }
      grp.tests.push(tc)
    }

    return groups.map(grp => {
      const tests = grp.tests.map(tc => {
        const name = (tc.$?.name ?? '').trim()
        const result = this.getTestCaseResult(tc)
        const parsedTime = tc.$?.time !== undefined ? parseFloat(tc.$.time) * 1000 : 0
        const time = isNaN(parsedTime) ? 0 : parsedTime
        const error = this.getTestCaseError(tc)
        return new TestCaseResult(name, result, time, error)
      })
      return new TestGroupResult(grp.describe, tests)
    })
  }

  private getTestCaseResult(test: TestCase): TestExecutionResult {
    if (test.failure || test.error) return 'failed'
    if (test.skipped) return 'skipped'
    return 'success'
  }

  private getTestCaseError(tc: TestCase): TestCaseError | undefined {
    if (!this.options.parseErrors || !(tc.failure || tc.error)) {
      return undefined
    }

    const message = tc.failure ? tc.failure[0] : tc.error ? tc.error[0] : 'unknown failure'
    const details =
      typeof message === 'string' ? message : (message?._ ?? message?.$?.message ?? message?.$?.type ?? '')
    let path
    let line

    const src = getExceptionSource(details, this.options.trackedFiles, file => this.getRelativePath(file))
    if (src) {
      path = src.path
      line = src.line
    }

    return {
      path,
      line,
      details
    }
  }

  private getRelativePath(path: string): string {
    path = normalizeFilePath(path)
    const workDir = this.getWorkDir(path)
    if (workDir !== undefined && path.startsWith(workDir)) {
      path = path.substring(workDir.length)
    }
    return path
  }

  private getWorkDir(path: string): string | undefined {
    return (
      this.options.workDir ??
      this.assumedWorkDir ??
      (this.assumedWorkDir = getBasePath(path, this.options.trackedFiles))
    )
  }

  private escapeCharacters(s: string): string {
    return s.replace(/([<>])/g, '\\$1')
  }
}
