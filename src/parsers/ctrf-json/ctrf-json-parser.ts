import stripBom from 'strip-bom'

import {ParseOptions, TestParser} from '../../test-parser.js'
import {getExceptionSource} from '../../utils/node-utils.js'
import {getBasePath, normalizeFilePath} from '../../utils/path-utils.js'
import {
  TestCaseError,
  TestCaseResult,
  TestExecutionResult,
  TestGroupResult,
  TestRunResult,
  TestSuiteResult
} from '../../test-results.js'
import {CtrfReport, CtrfTest} from './ctrf-json-types.js'

export class CtrfJsonParser implements TestParser {
  private assumedWorkDir: string | undefined

  constructor(readonly options: ParseOptions) {}

  async parse(filePath: string, content: string): Promise<TestRunResult> {
    const report = this.parseJson(filePath, content)
    this.validateReport(filePath, report)
    const result = this.getTestRunResult(filePath, report)
    result.sort(true)
    return Promise.resolve(result)
  }

  private parseJson(filePath: string, content: string): CtrfReport {
    try {
      return JSON.parse(stripBom(content)) as CtrfReport
    } catch (e) {
      throw new Error(`Invalid JSON at ${filePath}\n\n${e}`)
    }
  }

  private validateReport(filePath: string, report: unknown): asserts report is CtrfReport {
    if (!report || typeof report !== 'object' || Array.isArray(report)) {
      throw new Error(`Invalid CTRF report at ${filePath}: expected a JSON object`)
    }
    const candidate = report as Partial<CtrfReport>
    if (!candidate.results || typeof candidate.results !== 'object') {
      throw new Error(`Invalid CTRF report at ${filePath}: missing required 'results' object`)
    }
    if (!Array.isArray(candidate.results.tests)) {
      throw new Error(`Invalid CTRF report at ${filePath}: missing required 'results.tests' array`)
    }
  }

  private getTestRunResult(filePath: string, report: CtrfReport): TestRunResult {
    const suitesMap = new Map<string, TestSuiteResult>()
    const defaultSuiteName = report.results.tool?.name?.trim() || filePath

    for (let i = 0; i < report.results.tests.length; i++) {
      const test = report.results.tests[i]
      if (!test || typeof test !== 'object' || typeof test.name !== 'string' || typeof test.status !== 'string') {
        throw new Error(
          `Invalid CTRF report at ${filePath}: test at index ${i} is missing required 'name' or 'status' field`
        )
      }

      const {suiteName, groupName} = this.resolveSuiteAndGroup(test, defaultSuiteName)
      let suite = suitesMap.get(suiteName)
      if (suite === undefined) {
        suite = new TestSuiteResult(suiteName, [])
        suitesMap.set(suiteName, suite)
      }

      let group = suite.groups.find(g => g.name === groupName)
      if (group === undefined) {
        group = new TestGroupResult(groupName, [])
        suite.groups.push(group)
      }

      const result = this.mapStatus(test.status)
      const duration =
        typeof test.duration === 'number' && !isNaN(test.duration) && test.duration >= 0 ? test.duration : 0
      const error = this.getTestCaseError(test, result)
      group.tests.push(new TestCaseResult(test.name.trim(), result, duration, error))
    }

    const totalTime = this.getTotalTime(report)
    return new TestRunResult(filePath, Array.from(suitesMap.values()), totalTime)
  }

  private resolveSuiteAndGroup(
    test: CtrfTest,
    defaultSuiteName: string
  ): {suiteName: string; groupName: string | undefined} {
    const suiteParts = this.normalizeSuiteParts(test.suite)

    if (test.filePath && test.filePath.trim().length > 0) {
      const normalizedFile = normalizeFilePath(test.filePath.trim())
      const groupName = suiteParts.length > 0 ? suiteParts.join(' › ') : undefined
      return {suiteName: normalizedFile, groupName}
    }

    if (suiteParts.length > 1) {
      return {
        suiteName: suiteParts[0],
        groupName: suiteParts.slice(1).join(' › ')
      }
    }

    if (suiteParts.length === 1) {
      return {suiteName: suiteParts[0], groupName: undefined}
    }

    return {suiteName: defaultSuiteName, groupName: undefined}
  }

  private normalizeSuiteParts(suite: string | string[] | undefined): string[] {
    if (Array.isArray(suite)) {
      return suite.map(part => (typeof part === 'string' ? part.trim() : '')).filter(part => part.length > 0)
    }
    if (typeof suite === 'string' && suite.trim().length > 0) {
      return [suite.trim()]
    }
    return []
  }

  private mapStatus(status: string): TestExecutionResult {
    switch (status.toLowerCase()) {
      case 'passed':
        return 'success'
      case 'failed':
        return 'failed'
      case 'skipped':
      case 'pending':
      case 'other':
        return 'skipped'
      default:
        return 'failed'
    }
  }

  private getTestCaseError(test: CtrfTest, result: TestExecutionResult): TestCaseError | undefined {
    if (!this.options.parseErrors || result !== 'failed') {
      return undefined
    }

    const message = typeof test.message === 'string' && test.message.trim().length > 0 ? test.message.trim() : undefined
    const trace = typeof test.trace === 'string' && test.trace.trim().length > 0 ? test.trace.trim() : undefined

    if (!message && !trace && !test.filePath) {
      return undefined
    }

    let details = ''
    if (message && trace) {
      details = trace.includes(message) ? trace : `${message}\n${trace}`
    } else {
      details = trace ?? message ?? ''
    }

    let errorPath: string | undefined
    let line: number | undefined

    if (test.filePath) {
      const relativePath = this.toTrackedRelativePath(test.filePath)
      if (relativePath) {
        errorPath = relativePath
        if (typeof test.line === 'number' && Number.isInteger(test.line) && test.line > 0) {
          line = test.line
        }
      }
    }

    if (!errorPath && trace) {
      const src = getExceptionSource(trace, this.options.trackedFiles, file => this.getRelativePath(file))
      if (src) {
        errorPath = src.path
        line = src.line
      }
    }

    return {
      path: errorPath,
      line,
      message,
      details
    }
  }

  private getTotalTime(report: CtrfReport): number | undefined {
    const summary = report.results.summary
    if (
      summary &&
      typeof summary.start === 'number' &&
      typeof summary.stop === 'number' &&
      !isNaN(summary.start) &&
      !isNaN(summary.stop) &&
      summary.stop >= summary.start
    ) {
      return summary.stop - summary.start
    }
    return undefined
  }

  private toTrackedRelativePath(fileStr: string): string | undefined {
    const relative = this.getRelativePath(fileStr)
    return this.options.trackedFiles.includes(relative) ? relative : undefined
  }

  private getRelativePath(filePath: string): string {
    let normalized = normalizeFilePath(filePath)
    const workDir = this.getWorkDir(normalized)
    if (workDir !== undefined && normalized.startsWith(workDir)) {
      normalized = normalized.substring(workDir.length)
    }
    return normalized
  }

  private getWorkDir(filePath: string): string | undefined {
    return (
      this.options.workDir ??
      this.assumedWorkDir ??
      (this.assumedWorkDir = getBasePath(filePath, this.options.trackedFiles))
    )
  }
}
