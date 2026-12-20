import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

import {TestReporter} from '../src/main.js'
import {DEFAULT_OPTIONS, getBadge, getReport} from '../src/report/get-report.js'
import {TestCaseResult, TestGroupResult, TestRunResult, TestSuiteResult} from '../src/test-results.js'

const PASSING_XML = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites time="0.2">
  <testsuite name="PassingSuite" tests="2" failures="0" time="0.2">
    <testcase classname="PassingSuite" name="testOne" time="0.1"/>
    <testcase classname="PassingSuite" name="testTwo" time="0.1"/>
  </testsuite>
</testsuites>
`

describe('force-fail and force-fail-description (#652)', () => {
  describe('getBadge and getReport', () => {
    const passingResults = [
      new TestRunResult('passing.xml', [
        new TestSuiteResult('Suite', [new TestGroupResult('Group', [new TestCaseResult('passes', 'success', 10)])])
      ])
    ]

    it('renders critical badge and description at top when forceFail is true', () => {
      const badge = getBadge(1, 0, 0, {...DEFAULT_OPTIONS, forceFail: true})
      expect(badge).toContain('Tests failed')
      expect(badge).toContain('-critical)')

      const report = getReport(passingResults, {
        ...DEFAULT_OPTIONS,
        forceFail: true,
        forceFailDescription: 'Test suite failed to load (exit code 1)'
      })
      expect(report).toContain('❌ Test suite failed to load (exit code 1)')
      expect(report).toContain('-critical)')
      // auto-collapse should not hide a forced failure
      expect(report).not.toContain('<details><summary>Expand for details</summary>')
    })

    it('uses a default failure notice when forceFail is true and description is missing or whitespace', () => {
      const reportEmpty = getReport(passingResults, {...DEFAULT_OPTIONS, forceFail: true, forceFailDescription: ''})
      expect(reportEmpty).toContain('❌ Test run marked as failed (force-fail enabled)')

      const reportWs = getReport(passingResults, {...DEFAULT_OPTIONS, forceFail: true, forceFailDescription: '   \n '})
      expect(reportWs).toContain('❌ Test run marked as failed (force-fail enabled)')
    })

    it('preserves normal successful report when forceFail is false', () => {
      const report = getReport(passingResults, {
        ...DEFAULT_OPTIONS,
        forceFail: false,
        forceFailDescription: 'Should not appear'
      })
      expect(report).toContain('-success)')
      expect(report).not.toContain('Should not appear')
      expect(report).toContain('<details><summary>Expand for details</summary>')
    })

    it('renders forced failure on empty reports', () => {
      const emptyResults = [new TestRunResult('empty.xml', [])]
      const report = getReport(emptyResults, {
        ...DEFAULT_OPTIONS,
        forceFail: true,
        forceFailDescription: 'Runner crashed before producing tests'
      })
      expect(report).toContain('-critical)')
      expect(report).toContain('❌ Runner crashed before producing tests')
    })
  })

  describe('TestReporter integration', () => {
    let suiteDir: string
    let tempDir: string
    let summaryFile: string
    let outputFile: string
    const savedEnv: Record<string, string | undefined> = {}

    const envKeys = [
      'GITHUB_SHA',
      'GITHUB_RUN_ID',
      'GITHUB_REPOSITORY',
      'GITHUB_STEP_SUMMARY',
      'GITHUB_OUTPUT',
      'RUNNER_TEMP',
      'INPUT_NAME',
      'INPUT_PATH',
      'INPUT_REPORTER',
      'INPUT_LIST-SUITES',
      'INPUT_LIST-TESTS',
      'INPUT_LIST-FILES',
      'INPUT_MAX-ANNOTATIONS',
      'INPUT_FAIL-ON-ERROR',
      'INPUT_FAIL-ON-EMPTY',
      'INPUT_FORCE-FAIL',
      'INPUT_FORCE-FAIL-DESCRIPTION',
      'INPUT_ONLY-SUMMARY',
      'INPUT_USE-ACTIONS-SUMMARY',
      'INPUT_BADGE-TITLE',
      'INPUT_REPORT-TITLE',
      'INPUT_COLLAPSED',
      'INPUT_TOKEN',
      'INPUT_ARTIFACT',
      'INPUT_WORKING-DIRECTORY',
      'INPUT_PATH-REPLACE-BACKSLASHES'
    ]

    beforeAll(() => {
      suiteDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-652-summary-'))
      summaryFile = path.join(suiteDir, 'summary.md')
      fs.writeFileSync(summaryFile, '')
    })

    afterAll(() => {
      fs.rmSync(suiteDir, {recursive: true, force: true})
    })

    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-652-'))
      outputFile = path.join(tempDir, 'github-output.txt')
      fs.writeFileSync(summaryFile, '')
      fs.writeFileSync(outputFile, '')

      for (const key of envKeys) {
        savedEnv[key] = process.env[key]
      }
    })

    afterEach(() => {
      process.exitCode = undefined
      for (const key of envKeys) {
        if (savedEnv[key] === undefined) {
          delete process.env[key]
        } else {
          process.env[key] = savedEnv[key]
        }
      }
      fs.rmSync(tempDir, {recursive: true, force: true})
    })

    async function runAction(overrides: Record<string, string>): Promise<{
      errors: string[]
      exitCode: number | string | undefined
      outputs: string
      summary: string
    }> {
      const defaults: Record<string, string> = {
        name: 'Unit Tests',
        path: path.join(tempDir, '*.xml'),
        reporter: 'java-junit',
        'list-suites': 'all',
        'list-tests': 'all',
        'list-files': 'all',
        'max-annotations': '0',
        'fail-on-error': 'true',
        'fail-on-empty': 'true',
        'force-fail': 'false',
        'force-fail-description': '',
        'only-summary': 'false',
        'use-actions-summary': 'true',
        'badge-title': 'tests',
        'report-title': '',
        collapsed: 'auto',
        token: 'test-token',
        artifact: '',
        'working-directory': '',
        'path-replace-backslashes': 'false'
      }

      const inputs = {...defaults, ...overrides}
      for (const [k, v] of Object.entries(inputs)) {
        process.env[`INPUT_${k.toUpperCase()}`] = v
      }
      process.env.GITHUB_SHA = 'deadbeef'
      process.env.GITHUB_RUN_ID = '99'
      process.env.GITHUB_REPOSITORY = 'owner/repo'
      process.env.GITHUB_STEP_SUMMARY = summaryFile
      process.env.GITHUB_OUTPUT = outputFile
      process.env.RUNNER_TEMP = tempDir
      process.exitCode = undefined
      fs.writeFileSync(summaryFile, '')
      fs.writeFileSync(outputFile, '')

      const chunks: string[] = []
      const origWrite = process.stdout.write.bind(process.stdout)
      process.stdout.write = ((chunk: string | Uint8Array) => {
        chunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'))
        return true
      }) as typeof process.stdout.write

      try {
        await new TestReporter().run()
      } finally {
        process.stdout.write = origWrite
      }

      const errors = chunks
        .join('')
        .split(/\r?\n/)
        .filter(l => l.startsWith('::error::'))
      const exitCode = process.exitCode
      process.exitCode = undefined
      return {
        errors,
        exitCode,
        outputs: fs.readFileSync(outputFile, 'utf8'),
        summary: fs.readFileSync(summaryFile, 'utf8')
      }
    }

    it('forces failure conclusion and action failure when force-fail is true on passing tests', async () => {
      const xmlFile = path.join(tempDir, 'pass.xml')
      fs.writeFileSync(xmlFile, PASSING_XML)

      const res = await runAction({
        path: xmlFile,
        'force-fail': 'true',
        'force-fail-description': 'Jest exited with non-zero code due to syntax error',
        'fail-on-error': 'true'
      })

      expect(res.exitCode).toBe(1)
      expect(res.errors).toEqual(['::error::Jest exited with non-zero code due to syntax error'])
      expect(res.outputs).toContain('failure')
      expect(res.summary).toContain('❌ Jest exited with non-zero code due to syntax error')
      expect(res.summary).toContain('-critical)')
    })

    it('sets conclusion=failure without failing step when fail-on-error is false', async () => {
      const xmlFile = path.join(tempDir, 'pass.xml')
      fs.writeFileSync(xmlFile, PASSING_XML)

      const res = await runAction({
        path: xmlFile,
        'force-fail': 'true',
        'fail-on-error': 'false'
      })

      expect(res.exitCode).toBeUndefined()
      expect(res.errors).toEqual([])
      expect(res.outputs).toContain('failure')
      expect(res.summary).toContain('❌ Test run marked as failed (force-fail enabled)')
    })

    it('preserves fail-on-empty behavior when no files match and force-fail is true', async () => {
      const res = await runAction({
        path: path.join(tempDir, 'missing-*.xml'),
        'force-fail': 'true',
        'fail-on-error': 'false',
        'fail-on-empty': 'true'
      })

      expect(res.exitCode).toBe(1)
      expect(res.errors).toEqual(['::error::No test report files were found'])
      expect(res.outputs).toContain('failure')
    })

    it('succeeds normally on passing tests when force-fail is false', async () => {
      const xmlFile = path.join(tempDir, 'pass.xml')
      fs.writeFileSync(xmlFile, PASSING_XML)

      const res = await runAction({
        path: xmlFile,
        'force-fail': 'false',
        'fail-on-error': 'true'
      })

      expect(res.exitCode).toBeUndefined()
      expect(res.errors).toEqual([])
      expect(res.outputs).toContain('success')
      expect(res.summary).toContain('-success)')
    })
  })
})
