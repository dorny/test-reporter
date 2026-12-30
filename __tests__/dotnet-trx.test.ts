import * as fs from 'fs'
import * as path from 'path'

import {DotnetTrxParser} from '../src/parsers/dotnet-trx/dotnet-trx-parser.js'
import {ParseOptions} from '../src/test-parser.js'
import {DEFAULT_OPTIONS, getReport, ReportOptions} from '../src/report/get-report.js'
import {normalizeFilePath} from '../src/utils/path-utils.js'

import {fileURLToPath} from 'url'
import {dirname} from 'path'
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

describe('dotnet-trx tests', () => {
  it('produces empty test run result when there are no test cases', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'empty', 'dotnet-trx.trx')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DotnetTrxParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result.tests).toBe(0)
    expect(result.result).toBe('success')
  })

  it('produces empty test run result when TestDefinitions is empty', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'empty', 'dotnet-trx-empty-test-definitions.trx')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DotnetTrxParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result.tests).toBe(0)
    expect(result.result).toBe('success')
  })

  it('reports a test with an outcome the parser does not know as failed', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-trx-unknown-outcome.trx')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DotnetTrxParser(opts)
    const result = await parser.parse(filePath, fileContent)

    // Passed, Timeout and Inconclusive: only Timeout has no mapping of its own
    expect(result.tests).toBe(3)
    expect(result.passed).toBe(1)
    expect(result.failed).toBe(1)
    expect(result.skipped).toBe(1)
    expect(result.result).toBe('failed')

    // The failure keeps the message VSTest wrote for it
    const timedOut = result.suites[0].groups[0].tests.find(t => t.name === 'Timed_Out_Test')
    expect(timedOut?.result).toBe('failed')
    expect(timedOut?.error?.details).toContain('exceeded execution timeout period')
  })

  it('keeps the message of a failed test that has no stack trace', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-trx-no-stack-trace.trx')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DotnetTrxParser(opts)
    const result = await parser.parse(filePath, fileContent)

    expect(result.failed).toBe(1)
    const message = "Test 'Slow_Test' timed out after 1000ms"
    expect(result.suites[0].groups[0].tests[0].error).toMatchObject({message, details: message})
    expect(getReport([result])).toContain(message)
  })

  it('reports a run that failed without any failing test', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-trx-run-aborted.trx')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DotnetTrxParser(opts)
    const result = await parser.parse(filePath, fileContent)

    // The test host crashed: every test that reported passed, but the run did not
    expect(result.result).toBe('failed')
    const runSuite = result.suites.find(s => s.name === 'Test run')
    expect(runSuite?.result).toBe('failed')
    expect(runSuite?.groups[0].tests[0].error?.details).toContain('Test host process crashed')

    // The run outcome decides, not the RunInfo. A completed run is not a
    // failure just because a RunInfo carries an error line; some loggers echo
    // test failures there.
    const completed = fileContent.replace('<ResultSummary outcome="Failed">', '<ResultSummary outcome="Completed">')
    const completedResult = await parser.parse(filePath, completed)
    expect(completedResult.result).toBe('success')
  })

  it('reports a run with only run-level warnings as successful', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-trx-run-warning.trx')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DotnetTrxParser(opts)
    const result = await parser.parse(filePath, fileContent)

    // Legacy MSTest writes ResultSummary outcome="Warning" when every test
    // passed and the run only logged a warning, such as for code coverage
    expect(result.result).toBe('success')
    expect(result.suites.some(s => s.name === 'Test run')).toBe(false)
  })

  it('does not add a run failure when tests already report the failure', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-trx.trx')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DotnetTrxParser(opts)
    const result = await parser.parse(filePath, fileContent)

    // ResultSummary outcome is Failed, but the failing tests are in the report
    expect(result.result).toBe('failed')
    expect(result.suites.some(s => s.name === 'Test run')).toBe(false)
  })

  it.each([['dotnet-trx'], ['dotnet-xunitv3']])('matches %s report snapshot', async reportName => {
    const fixturePath = path.join(__dirname, 'fixtures', `${reportName}.trx`)
    const outputPath = path.join(__dirname, '__outputs__', `${reportName}.md`)
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: [
        'DotnetTests.Unit/Calculator.cs',
        'DotnetTests.XUnitTests/CalculatorTests.cs',
        'DotnetTests.XUnitV3Tests/FixtureTests.cs'
      ]
      //workDir: 'C:/Users/Michal/Workspace/dorny/test-check/reports/dotnet/'
    }

    const parser = new DotnetTrxParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('matches report snapshot (only failed tests)', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-trx.trx')
    const outputPath = path.join(__dirname, '__outputs__', 'dotnet-trx-only-failed.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: ['DotnetTests.Unit/Calculator.cs', 'DotnetTests.XUnitTests/CalculatorTests.cs']
      //workDir: 'C:/Users/Michal/Workspace/dorny/test-check/reports/dotnet/'
    }

    const parser = new DotnetTrxParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const reportOptions: ReportOptions = {
      ...DEFAULT_OPTIONS,
      listSuites: 'all',
      listTests: 'failed'
    }
    const report = getReport([result], reportOptions)
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('report from FluentValidation test results matches snapshot', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'external', 'FluentValidation.Tests.trx')
    const outputPath = path.join(__dirname, '__outputs__', 'fluent-validation-test-results.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      trackedFiles: [],
      parseErrors: true
    }

    const parser = new DotnetTrxParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('report from SilentNotes test results matches snapshot', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'external', 'SilentNotes.trx')
    const outputPath = path.join(__dirname, '__outputs__', 'silent-notes-test-results.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      trackedFiles: [],
      parseErrors: true
    }

    const parser = new DotnetTrxParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('report does not include a title by default', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-trx.trx')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DotnetTrxParser(opts)
    const result = await parser.parse(filePath, fileContent)
    const report = getReport([result])
    // Report should have the badge as the first line
    expect(report).toMatch(/^\[!\[Tests failed]/)
  })

  it.each([
    ['empty string', ''],
    ['space', ' '],
    ['tab', '\t'],
    ['newline', '\n']
  ])('report does not include a title when configured value is %s', async (_, reportTitle) => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-trx.trx')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DotnetTrxParser(opts)
    const result = await parser.parse(filePath, fileContent)
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle
    })
    // Report should have the badge as the first line
    expect(report).toMatch(/^\[!\[Tests failed]/)
  })

  it('report includes a custom report title', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-trx.trx')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DotnetTrxParser(opts)
    const result = await parser.parse(filePath, fileContent)
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle: 'My Custom Title'
    })
    // Report should have the title as the first line
    expect(report).toMatch(/^# My Custom Title\n/)
  })
})
