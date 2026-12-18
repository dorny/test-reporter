import {readFileSync} from 'node:fs'
import {PlaywrightJsonParser} from '../src/parsers/playwright-json/playwright-json-parser.js'
import {getAnnotations} from '../src/report/get-annotations.js'
import {getReport} from '../src/report/get-report.js'

const fixture = readFileSync(new URL('./fixtures/playwright-json.json', import.meta.url), 'utf8')
const options = {parseErrors: true, trackedFiles: ['cart.spec.ts', 'tests/cart.spec.ts']}
const parser = new PlaywrightJsonParser(options)
const path = 'report.json'

describe('playwright-json', () => {
  it('counts each project once and labels flaky tests in the report', async () => {
    const result = await parser.parse(path, fixture)
    expect(result).toMatchObject({tests: 2, passed: 1, failed: 1, time: 1020})
    const group = result.suites[0].groups[0]
    expect(group.name).toBe('cart')
    expect(group.tests[0]).toMatchObject({name: '[chromium] checkout (flaky)', time: 30, result: 'success'})
    expect(getReport([result])).toContain('flaky')
    const annotations = getAnnotations([result], 10)
    expect(annotations).toHaveLength(1)
    expect(annotations[0]).toMatchObject({path: 'tests/cart.spec.ts', start_line: 7, raw_details: 'Timeout'})
  })
  it('uses the failing attempt and spec location when failOnFlakyTests is set', async () => {
    const report = JSON.parse(fixture)
    report.config.failOnFlakyTests = true
    report.config.rootDir = 'C:\\repo\\tests'
    const result = await parser.parse(path, JSON.stringify(report))
    expect(result.failed).toBe(2)
    expect(result.suites[0].groups[0].tests[0].error).toMatchObject({
      message: 'offline',
      path: 'tests/cart.spec.ts',
      line: 4
    })
  })
  it('uses the final outcome for expected failures, unexpected passes and skips', async () => {
    const report = JSON.parse(fixture)
    const file = report.suites[0]
    file.specs = file.suites[0].specs
    delete file.suites
    file.specs[0].tests = [
      {status: 'expected', expectedStatus: 'failed', results: [{status: 'failed', duration: 5}]},
      {status: 'unexpected', expectedStatus: 'failed', results: [{status: 'passed', duration: 5}]},
      {status: 'skipped', expectedStatus: 'skipped', results: []}
    ]
    const result = await parser.parse(path, JSON.stringify(report))
    expect(result).toMatchObject({passed: 1, failed: 1, skipped: 1})
    expect(result.suites[0].groups[0].tests.find(t => t.result === 'failed')?.error?.message).toBe(
      'Expected failed, received passed'
    )
  })
  it('reports setup errors even if no suites ran and respects parseErrors', async () => {
    const report = JSON.parse(fixture)
    report.suites = []
    report.errors = [{message: 'setup failed'}]
    const result = await new PlaywrightJsonParser({...options, parseErrors: false}).parse(path, JSON.stringify(report))
    expect(result.failed).toBe(1)
    expect(getAnnotations([result], 10)).toEqual([])
  })
  it.each(['{', '{}'])('identifies the invalid report file for %s', async content => {
    await expect(parser.parse(path, content)).rejects.toThrow(path)
  })
})
