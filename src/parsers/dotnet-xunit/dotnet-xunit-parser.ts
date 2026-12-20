import stripBom from 'strip-bom'
import {parseStringPromise} from 'xml2js'

import {ParseOptions, TestParser} from '../../test-parser.js'
import {getBasePath, normalizeFilePath} from '../../utils/path-utils.js'
import {
  TestCaseError,
  TestCaseResult,
  TestExecutionResult,
  TestGroupResult,
  TestRunResult,
  TestSuiteResult
} from '../../test-results.js'
import {
  XunitAssembly,
  XunitCollection,
  XunitError,
  XunitFailure,
  XunitTest,
  XunitV2Report
} from './dotnet-xunit-types.js'

function extractXmlText(nodes: (string | {_?: string})[] | undefined): string {
  if (!nodes || nodes.length === 0) {
    return ''
  }
  const first = nodes[0]
  if (typeof first === 'string') {
    return first
  }
  return first?._ ?? ''
}

function parseDurationMs(secondsStr: string | undefined): number | undefined {
  if (secondsStr === undefined) {
    return undefined
  }
  const seconds = parseFloat(secondsStr)
  return isNaN(seconds) ? undefined : seconds * 1000
}

export class DotnetXunitParser implements TestParser {
  private assumedWorkDir: string | undefined

  constructor(readonly options: ParseOptions) {}

  async parse(filePath: string, content: string): Promise<TestRunResult> {
    if (content.trim().length === 0) {
      return new TestRunResult(filePath, [])
    }

    const report = await this.getXunitReport(filePath, content)
    const assemblies = this.extractAssemblies(filePath, report)
    return this.getTestRunResult(filePath, assemblies)
  }

  private async getXunitReport(filePath: string, content: string): Promise<XunitV2Report> {
    try {
      return (await parseStringPromise(stripBom(content))) as XunitV2Report
    } catch (e) {
      throw new Error(`Invalid XML at ${filePath}\n\n${e}`)
    }
  }

  private extractAssemblies(filePath: string, report: XunitV2Report): XunitAssembly[] {
    if (!report || typeof report !== 'object') {
      return []
    }
    if (report.assemblies !== undefined) {
      if (!report.assemblies || typeof report.assemblies !== 'object') {
        return []
      }
      return report.assemblies.assembly ?? []
    }
    if (report.assembly !== undefined) {
      if (!report.assembly || typeof report.assembly !== 'object') {
        return []
      }
      return [report.assembly]
    }
    throw new Error(`Invalid XML at ${filePath}: expected <assemblies> or <assembly> root element`)
  }

  private getTestRunResult(filePath: string, assemblies: XunitAssembly[]): TestRunResult {
    const suites: TestSuiteResult[] = []
    let totalTimeMs = 0
    let hasAssemblyTime = false

    for (const assembly of assemblies) {
      if (!assembly || typeof assembly !== 'object') {
        continue
      }
      const assemblyTime = parseDurationMs(assembly.$?.time)
      if (assemblyTime !== undefined) {
        totalTimeMs += assemblyTime
        hasAssemblyTime = true
      }

      const assemblyName = assembly.$?.name ?? ''

      for (const collection of assembly.collection ?? []) {
        if (!collection || typeof collection !== 'object') {
          continue
        }
        suites.push(this.parseCollection(collection, assemblyName))
      }

      const assemblyErrors = this.extractAssemblyErrors(assembly)
      if (assemblyErrors.length > 0) {
        const errorSuiteName = assemblyName ? `${assemblyName} (errors)` : 'Assembly errors'
        suites.push(new TestSuiteResult(errorSuiteName, [new TestGroupResult(undefined, assemblyErrors)], 0))
      }
    }

    return new TestRunResult(filePath, suites, hasAssemblyTime ? totalTimeMs : undefined)
  }

  private parseCollection(collection: XunitCollection, assemblyName: string): TestSuiteResult {
    const suiteName = (collection.$?.name ?? assemblyName).trim()
    const time = parseDurationMs(collection.$?.time)
    const tests = collection.test ?? []

    const groups: {name: string | undefined; tests: XunitTest[]}[] = []
    for (const tc of tests) {
      const groupName = tc.$?.type || undefined
      let group = groups.find(g => g.name === groupName)
      if (group === undefined) {
        group = {name: groupName, tests: []}
        groups.push(group)
      }
      group.tests.push(tc)
    }

    const groupResults = groups.map(grp => {
      const testResults = grp.tests.map(tc => {
        const name = (tc.$?.name ?? tc.$?.method ?? '').trim()
        const result = this.getTestExecutionResult(tc)
        const tcTime = parseDurationMs(tc.$?.time) ?? 0
        const error = this.getTestCaseError(tc)
        return new TestCaseResult(name, result, tcTime, error)
      })
      return new TestGroupResult(grp.name, testResults)
    })

    return new TestSuiteResult(suiteName, groupResults, time)
  }

  private extractAssemblyErrors(assembly: XunitAssembly): TestCaseResult[] {
    if (!assembly.errors) {
      return []
    }

    const errorCases: TestCaseResult[] = []
    for (const container of assembly.errors) {
      if (typeof container === 'string' || !container?.error) {
        continue
      }
      for (const err of container.error) {
        errorCases.push(this.parseAssemblyError(err))
      }
    }
    return errorCases
  }

  private parseAssemblyError(err: XunitError): TestCaseResult {
    const name = err.$?.name ?? err.$?.type ?? 'Assembly error'
    const error = this.options.parseErrors && err.failure?.[0] ? this.parseFailure(err.failure[0]) : undefined
    return new TestCaseResult(name, 'failed', 0, error)
  }

  private getTestExecutionResult(test: XunitTest): TestExecutionResult {
    const raw = (test.$?.result ?? '').toLowerCase()
    if (test.failure && test.failure.length > 0) {
      return 'failed'
    }
    switch (raw) {
      case 'pass':
        return 'success'
      case 'skip':
      case 'notrun':
      case 'inconclusive':
        return 'skipped'
      case 'fail':
        return 'failed'
      default:
        return 'failed'
    }
  }

  private getTestCaseError(tc: XunitTest): TestCaseError | undefined {
    if (!this.options.parseErrors || !tc.failure || tc.failure.length === 0) {
      return undefined
    }
    return this.parseFailure(tc.failure[0], tc.$?.['source-file'], tc.$?.['source-line'])
  }

  private parseFailure(failure: XunitFailure, sourceFile?: string, sourceLine?: string): TestCaseError {
    const exceptionType = failure.$?.['exception-type']
    const rawMessage = extractXmlText(failure.message).trim()
    const stackTrace = extractXmlText(failure['stack-trace']).trim()

    let message = rawMessage
    if (exceptionType) {
      message = rawMessage ? `${exceptionType}: ${rawMessage}` : exceptionType
    }

    const detailsParts: string[] = []
    if (message) {
      detailsParts.push(message)
    }
    if (stackTrace) {
      detailsParts.push(stackTrace)
    }
    const details = detailsParts.join('\n')

    let filePath: string | undefined
    let line: number | undefined

    if (stackTrace) {
      const src = this.exceptionThrowSource(stackTrace)
      if (src) {
        filePath = src.path
        line = src.line
      }
    }

    if (!filePath && sourceFile) {
      const normalized = this.toTrackedRelativePath(sourceFile)
      if (normalized) {
        filePath = normalized
        if (sourceLine) {
          const parsedLine = parseInt(sourceLine, 10)
          if (!isNaN(parsedLine)) {
            line = parsedLine
          }
        }
      }
    }

    return {
      path: filePath,
      line,
      message: message || undefined,
      details
    }
  }

  private exceptionThrowSource(stackTrace: string): {path: string; line: number} | undefined {
    const lines = stackTrace.split(/\r?\n/)
    const re = / in (.+):line (\d+)$/

    for (const str of lines) {
      const match = str.match(re)
      if (match !== null) {
        const [, fileStr, lineStr] = match
        const relativePath = this.toTrackedRelativePath(fileStr)
        if (relativePath) {
          return {path: relativePath, line: parseInt(lineStr, 10)}
        }
      }
    }
    return undefined
  }

  private toTrackedRelativePath(fileStr: string): string | undefined {
    const normalized = normalizeFilePath(fileStr)
    if (this.options.trackedFiles.includes(normalized)) {
      return normalized
    }
    const workDir = this.getWorkDir(normalized)
    if (workDir && normalized.startsWith(workDir)) {
      const relative = normalized.substring(workDir.length)
      if (this.options.trackedFiles.includes(relative)) {
        return relative
      }
    }
    return undefined
  }

  private getWorkDir(filePath: string): string | undefined {
    return (
      this.options.workDir ??
      this.assumedWorkDir ??
      (this.assumedWorkDir = getBasePath(filePath, this.options.trackedFiles))
    )
  }
}
