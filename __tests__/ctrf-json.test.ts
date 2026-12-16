import * as fs from 'fs'
import * as path from 'path'
import {dirname} from 'path'
import {fileURLToPath} from 'url'

import {CtrfJsonParser} from '../src/parsers/ctrf-json/ctrf-json-parser.js'
import {DEFAULT_OPTIONS, getReport} from '../src/report/get-report.js'
import {ParseOptions} from '../src/test-parser.js'
import {normalizeFilePath} from '../src/utils/path-utils.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

describe('ctrf-json tests', () => {
  it('parses a valid CTRF report with mixed outcomes, suites, durations, and failure details', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'ctrf-json.json')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: ['tests/auth.spec.ts', 'tests/dashboard.spec.ts']
    }

    const parser = new CtrfJsonParser(opts)
    const result = await parser.parse(filePath, fileContent)

    expect(result.tests).toBe(5)
    expect(result.passed).toBe(2)
    expect(result.failed).toBe(1)
    expect(result.skipped).toBe(2) // 1 skipped + 1 pending
    expect(result.result).toBe('failed')
    expect(result.time).toBe(1500)
    expect(result.suites.map(s => s.name)).toEqual(['tests/auth.spec.ts', 'tests/dashboard.spec.ts'])

    const authSuite = result.suites[0]
    expect(authSuite.groups.map(g => g.name)).toEqual([
      'Authentication › Login',
      'Authentication › SSO',
      'Authentication › Tokens'
    ])

    const failedTest = authSuite.groups[0].failedTests[0]
    expect(failedTest.name).toBe('should reject expired token')
    expect(failedTest.time).toBe(310)
    expect(failedTest.error?.path).toBe('tests/auth.spec.ts')
    expect(failedTest.error?.line).toBe(28)
    expect(failedTest.error?.message).toBe('Expected status 401, received 200')
    expect(failedTest.error?.details).toContain('at Object.<anonymous>')

    const report = getReport([result], DEFAULT_OPTIONS)
    expect(report).toContain('tests/auth.spec.ts')
    expect(report).toContain('tests/dashboard.spec.ts')
  })

  it('handles all-passed reports', async () => {
    const json = JSON.stringify({
      results: {
        tool: {name: 'vitest'},
        summary: {tests: 2, passed: 2, failed: 0, pending: 0, skipped: 0, other: 0, start: 1000, stop: 1250},
        tests: [
          {name: 'adds numbers', status: 'passed', duration: 100, suite: ['Math', 'Addition']},
          {name: 'subtracts numbers', status: 'passed', duration: 150, suite: ['Math', 'Subtraction']}
        ]
      }
    })

    const result = await new CtrfJsonParser({parseErrors: true, trackedFiles: []}).parse('ctrf.json', json)

    expect(result.tests).toBe(2)
    expect(result.passed).toBe(2)
    expect(result.failed).toBe(0)
    expect(result.skipped).toBe(0)
    expect(result.result).toBe('success')
    expect(result.time).toBe(250)
    expect(result.suites[0].name).toBe('Math')
    expect(result.suites[0].groups.map(g => g.name)).toEqual(['Addition', 'Subtraction'])
  })

  it('handles skipped, pending, and other statuses', async () => {
    const json = JSON.stringify({
      results: {
        tests: [
          {name: 'skipped test', status: 'skipped', duration: 0},
          {name: 'pending test', status: 'pending', duration: 0},
          {name: 'other test', status: 'other', duration: 0}
        ]
      }
    })

    const result = await new CtrfJsonParser({parseErrors: true, trackedFiles: []}).parse('statuses.json', json)

    expect(result.tests).toBe(3)
    expect(result.skipped).toBe(3)
    expect(result.failed).toBe(0)
    expect(result.result).toBe('success')
    expect(result.suites[0].name).toBe('statuses.json')
  })

  it('handles empty test arrays', async () => {
    const json = JSON.stringify({
      results: {
        tool: {name: 'jest'},
        summary: {tests: 0, passed: 0, failed: 0, pending: 0, skipped: 0, other: 0, start: 1000, stop: 1000},
        tests: []
      }
    })

    const result = await new CtrfJsonParser({parseErrors: true, trackedFiles: []}).parse('empty.json', json)

    expect(result.tests).toBe(0)
    expect(result.suites).toEqual([])
    expect(result.result).toBe('success')
    expect(result.time).toBe(0)
  })

  it('is resilient to missing optional fields and unknown future schema fields', async () => {
    const json = JSON.stringify({
      reportFormat: 'CTRF',
      specVersion: '1.0.0-future',
      extraTopLevel: {custom: true},
      results: {
        tests: [
          {
            name: 'minimal pass',
            status: 'passed',
            duration: 12,
            futureField: 'ignored'
          },
          {
            name: 'minimal fail without message or trace',
            status: 'failed',
            duration: 34
          }
        ]
      }
    })

    const result = await new CtrfJsonParser({parseErrors: true, trackedFiles: []}).parse('minimal.json', json)

    expect(result.tests).toBe(2)
    expect(result.passed).toBe(1)
    expect(result.failed).toBe(1)
    expect(result.time).toBe(46)
    expect(result.result).toBe('failed')
  })

  it('throws on invalid JSON', async () => {
    const parser = new CtrfJsonParser({parseErrors: true, trackedFiles: []})
    await expect(parser.parse('invalid.json', '{not valid json')).rejects.toThrow(/Invalid JSON at invalid\.json/)
  })

  it('throws on missing required fields', async () => {
    const parser = new CtrfJsonParser({parseErrors: true, trackedFiles: []})

    await expect(parser.parse('array.json', '[]')).rejects.toThrow(/expected a JSON object/)
    await expect(parser.parse('no-results.json', '{}')).rejects.toThrow(/missing required 'results' object/)
    await expect(parser.parse('no-tests.json', '{"results": {}}')).rejects.toThrow(
      /missing required 'results\.tests' array/
    )
    await expect(parser.parse('bad-test.json', '{"results": {"tests": [{"duration": 10}]}}')).rejects.toThrow(
      /missing required 'name' or 'status' field/
    )
  })

  it('extracts annotation location from stack trace when filePath is omitted and respects parseErrors=false', async () => {
    const json = JSON.stringify({
      results: {
        tests: [
          {
            name: 'trace fallback failure',
            status: 'failed',
            duration: 25,
            suite: ['Core', 'Parser'],
            message: 'Assertion failed',
            trace: 'Error: Assertion failed\n    at Object.<anonymous> (/repo/src/parser.ts:42:9)'
          }
        ]
      }
    })

    const withErrors = await new CtrfJsonParser({parseErrors: true, trackedFiles: ['src/parser.ts']}).parse(
      'trace.json',
      json
    )
    const failed = withErrors.suites[0].groups[0].tests[0]
    expect(failed.error?.path).toBe('src/parser.ts')
    expect(failed.error?.line).toBe(42)

    const withoutErrors = await new CtrfJsonParser({parseErrors: false, trackedFiles: ['src/parser.ts']}).parse(
      'trace.json',
      json
    )
    expect(withoutErrors.suites[0].groups[0].tests[0].error).toBeUndefined()
  })

  it('handles large CTRF reports efficiently', async () => {
    const tests = Array.from({length: 1000}, (_, i) => ({
      name: `test case ${i}`,
      status: i % 50 === 0 ? 'failed' : i % 25 === 0 ? 'skipped' : 'passed',
      duration: 5,
      suite: [`Suite ${i % 10}`, `Group ${i % 5}`],
      ...(i % 50 === 0 ? {message: `Failure #${i}`} : {})
    }))

    const json = JSON.stringify({
      results: {
        tool: {name: 'jest'},
        summary: {tests: 1000, passed: 960, failed: 20, skipped: 20, pending: 0, other: 0, start: 0, stop: 5000},
        tests
      }
    })

    const result = await new CtrfJsonParser({parseErrors: true, trackedFiles: []}).parse('large.json', json)

    expect(result.tests).toBe(1000)
    expect(result.passed).toBe(960)
    expect(result.failed).toBe(20)
    expect(result.skipped).toBe(20)
    expect(result.time).toBe(5000)
    expect(result.suites).toHaveLength(10)
  })
})
