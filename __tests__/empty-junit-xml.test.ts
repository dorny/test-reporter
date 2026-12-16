import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

import {TestReporter} from '../src/main.js'
import {JestJunitParser} from '../src/parsers/jest-junit/jest-junit-parser.js'
import {PhpunitJunitParser} from '../src/parsers/phpunit-junit/phpunit-junit-parser.js'
import {NetteTesterJunitParser} from '../src/parsers/tester-junit/tester-junit-parser.js'

const VALID_PASSING_XML = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites time="0.5">
  <testsuite name="MathTest" tests="1" failures="0" time="0.5">
    <testcase classname="MathTest" name="addsNumbers" time="0.5"/>
  </testsuite>
</testsuites>
`

const VALID_FAILING_XML = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites time="0.2">
  <testsuite name="MathTest" tests="1" failures="1" time="0.2">
    <testcase classname="MathTest" name="dividesByZero" time="0.2">
      <failure message="Division by zero">AssertionError: Division by zero</failure>
    </testcase>
  </testsuite>
</testsuites>
`

const VALID_ZERO_TESTS_XML = `<?xml version="1.0" encoding="UTF-8"?>
<testsuite name="EmptySuite" tests="0" failures="0" time="0.0">
</testsuite>
`

describe('empty and malformed JUnit XML handling (#620)', () => {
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
    suiteDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-620-summary-'))
    summaryFile = path.join(suiteDir, 'summary.md')
    fs.writeFileSync(summaryFile, '')
  })

  afterAll(() => {
    fs.rmSync(suiteDir, {recursive: true, force: true})
  })

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-620-'))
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

  function configureInputs(overrides: Record<string, string>): void {
    const defaults: Record<string, string> = {
      name: 'Test Report',
      path: path.join(tempDir, '*.xml'),
      reporter: 'java-junit',
      'list-suites': 'all',
      'list-tests': 'all',
      'list-files': 'all',
      'max-annotations': '0',
      'fail-on-error': 'false',
      'fail-on-empty': 'false',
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
    process.env.GITHUB_RUN_ID = '42'
    process.env.GITHUB_REPOSITORY = 'owner/repo'
    process.env.GITHUB_STEP_SUMMARY = summaryFile
    process.env.GITHUB_OUTPUT = outputFile
    process.env.RUNNER_TEMP = tempDir
  }

  async function runReporter(overrides: Record<string, string>): Promise<{
    lines: string[]
    errors: string[]
    warnings: string[]
    exitCode: number | string | undefined
    outputs: string
  }> {
    fs.writeFileSync(outputFile, '')
    fs.writeFileSync(summaryFile, '')
    process.exitCode = undefined
    configureInputs(overrides)

    const chunks: string[] = []
    const origWrite = process.stdout.write.bind(process.stdout)
    process.stdout.write = ((chunk: string | Uint8Array) => {
      chunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'))
      return true
    }) as typeof process.stdout.write

    try {
      const reporter = new TestReporter()
      await reporter.run()
    } finally {
      process.stdout.write = origWrite
    }

    const lines = chunks.join('').split(/\r?\n/)
    const errors = lines.filter(l => l.startsWith('::error::'))
    const warnings = lines.filter(l => l.startsWith('::warning::'))
    const exitCode = process.exitCode
    process.exitCode = undefined
    const outputs = fs.readFileSync(outputFile, 'utf8')
    return {lines, errors, warnings, exitCode, outputs}
  }

  it('does not crash on zero-byte XML when fail-on-empty is false', async () => {
    const emptyFile = path.join(tempDir, 'empty.xml')
    fs.writeFileSync(emptyFile, '')

    const res = await runReporter({path: emptyFile, 'fail-on-empty': 'false', 'fail-on-error': 'false'})

    expect(res.warnings).toContainEqual(expect.stringContaining('Skipping empty test report file'))
    expect(res.errors).toEqual([])
    expect(res.exitCode).toBeUndefined()
  })

  it('fails on zero-byte XML when fail-on-empty is true', async () => {
    const emptyFile = path.join(tempDir, 'empty.xml')
    fs.writeFileSync(emptyFile, '')

    const res = await runReporter({path: emptyFile, 'fail-on-empty': 'true', 'fail-on-error': 'false'})

    expect(res.warnings).toContainEqual(expect.stringContaining('Skipping empty test report file'))
    expect(res.errors).toEqual(['::error::No test report files were found'])
    expect(res.exitCode).toBe(1)
  })

  it('handles whitespace-only XML respecting fail-on-empty', async () => {
    const wsFile = path.join(tempDir, 'whitespace.xml')
    fs.writeFileSync(wsFile, '  \n\t\r\n  ')

    const resFalse = await runReporter({path: wsFile, 'fail-on-empty': 'false', 'fail-on-error': 'false'})
    expect(resFalse.errors).toEqual([])
    expect(resFalse.exitCode).toBeUndefined()

    const resTrue = await runReporter({path: wsFile, 'fail-on-empty': 'true', 'fail-on-error': 'false'})
    expect(resTrue.errors).toEqual(['::error::No test report files were found'])
    expect(resTrue.exitCode).toBe(1)
  })

  it('handles valid XML with zero tests without failing', async () => {
    const zeroFile = path.join(tempDir, 'zero.xml')
    fs.writeFileSync(zeroFile, VALID_ZERO_TESTS_XML)

    const res = await runReporter({path: zeroFile, 'fail-on-empty': 'true', 'fail-on-error': 'true'})

    expect(res.errors).toEqual([])
    expect(res.exitCode).toBeUndefined()
    expect(res.outputs).toContain('conclusion<<')
    expect(res.outputs).toContain('success')
  })

  it('throws on malformed XML even when fail-on-error and fail-on-empty are false', async () => {
    const badFile = path.join(tempDir, 'malformed.xml')
    fs.writeFileSync(badFile, '<testsuites><testsuite>')

    configureInputs({path: badFile, 'fail-on-empty': 'false', 'fail-on-error': 'false'})
    const origWrite = process.stdout.write.bind(process.stdout)
    process.stdout.write = (() => true) as typeof process.stdout.write
    try {
      const reporter = new TestReporter()
      await expect(reporter.run()).rejects.toThrow(/Invalid XML/)
    } finally {
      process.stdout.write = origWrite
    }
  })

  it('throws when a malformed XML file is mixed with a valid XML file', async () => {
    fs.writeFileSync(path.join(tempDir, 'a-valid.xml'), VALID_PASSING_XML)
    fs.writeFileSync(path.join(tempDir, 'b-malformed.xml'), '<testsuites><unclosed>')

    configureInputs({
      path: path.join(tempDir, '*.xml'),
      'fail-on-empty': 'false',
      'fail-on-error': 'false'
    })
    const origWrite = process.stdout.write.bind(process.stdout)
    process.stdout.write = (() => true) as typeof process.stdout.write
    try {
      const reporter = new TestReporter()
      await expect(reporter.run()).rejects.toThrow(/Invalid XML/)
    } finally {
      process.stdout.write = origWrite
    }
  })

  it('handles missing XML files respecting fail-on-empty', async () => {
    const missingPattern = path.join(tempDir, 'does-not-exist-*.xml')

    const resFalse = await runReporter({path: missingPattern, 'fail-on-empty': 'false'})
    expect(resFalse.errors).toEqual([])
    expect(resFalse.exitCode).toBeUndefined()

    const resTrue = await runReporter({path: missingPattern, 'fail-on-empty': 'true'})
    expect(resTrue.errors).toEqual(['::error::No test report files were found'])
    expect(resTrue.exitCode).toBe(1)
  })

  it('processes valid files when mixed with empty files and respects fail-on-error', async () => {
    fs.writeFileSync(path.join(tempDir, 'a-empty.xml'), '')
    fs.writeFileSync(path.join(tempDir, 'b-pass.xml'), VALID_PASSING_XML)
    fs.writeFileSync(path.join(tempDir, 'c-fail.xml'), VALID_FAILING_XML)

    const resFalse = await runReporter({
      path: path.join(tempDir, '*.xml'),
      'fail-on-empty': 'true',
      'fail-on-error': 'false'
    })
    expect(resFalse.errors).toEqual([])
    expect(resFalse.exitCode).toBeUndefined()
    expect(resFalse.outputs).toContain('passed<<')
    expect(resFalse.outputs).toContain('failed<<')
    expect(resFalse.outputs).toContain('failure')

    const resTrue = await runReporter({
      path: path.join(tempDir, '*.xml'),
      'fail-on-empty': 'true',
      'fail-on-error': 'true'
    })
    expect(resTrue.errors).toContainEqual(expect.stringContaining('Failed test were found'))
    expect(resTrue.exitCode).toBe(1)
  })

  it('other JUnit XML parsers handle empty and malformed XML consistently', async () => {
    const opts = {parseErrors: true, trackedFiles: []}
    const parsers = [new JestJunitParser(opts), new PhpunitJunitParser(opts), new NetteTesterJunitParser(opts)]

    for (const parser of parsers) {
      const emptyRes = await parser.parse('empty.xml', '')
      expect(emptyRes.tests).toBe(0)
      expect(emptyRes.result).toBe('success')

      const wsRes = await parser.parse('ws.xml', '  \n\t ')
      expect(wsRes.tests).toBe(0)
      expect(wsRes.result).toBe('success')

      await expect(parser.parse('bad.xml', '<testsuites><unclosed>')).rejects.toThrow(/Invalid XML at bad\.xml/)
      await expect(parser.parse('other.xml', '<other/>')).rejects.toThrow(/Invalid XML at other\.xml/)
    }
  })
})
