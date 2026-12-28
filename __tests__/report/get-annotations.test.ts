import * as fs from 'fs'
import {dirname, join} from 'path'
import {fileURLToPath} from 'url'
import {DartJsonParser} from '../../src/parsers/dart-json/dart-json-parser.js'
import {GolangJsonParser} from '../../src/parsers/golang-json/golang-json-parser.js'
import {getAnnotations} from '../../src/report/get-annotations.js'
import {TestCaseResult, TestGroupResult, TestRunResult, TestSuiteResult} from '../../src/test-results.js'

const fixtures = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures')

function createTestResult(path: string, failed: number): TestRunResult {
  const tests: TestCaseResult[] = []
  for (let i = 0; i < failed; i++) {
    tests.push(
      new TestCaseResult(`failed-test-${i}`, 'failed', 100, {
        details: 'Test failed',
        message: 'Assertion error'
      })
    )
  }

  const group = new TestGroupResult('test-group', tests)
  const suite = new TestSuiteResult('test-suite', [group])
  return new TestRunResult(path, [suite])
}

describe('getAnnotations', () => {
  it('returns no annotations when maxCount is 0', () => {
    const results = [createTestResult('failing-file.spec.ts', 3)]
    expect(getAnnotations(results, 0)).toEqual([])
  })

  it('returns all errors when there are fewer than maxCount', () => {
    const results = [createTestResult('failing-file.spec.ts', 3)]
    expect(getAnnotations(results, 50)).toHaveLength(3)
  })

  it('limits annotations to exactly maxCount', () => {
    const results = [createTestResult('failing-file.spec.ts', 60)]
    expect(getAnnotations(results, 50)).toHaveLength(50)
  })

  it('limits annotations to maxCount when errors equal maxCount + 1', () => {
    const results = [createTestResult('failing-file.spec.ts', 51)]
    expect(getAnnotations(results, 50)).toHaveLength(50)
  })

  it('does not annotate skipped tests that carry a skip reason', () => {
    const skipped = new TestCaseResult('skipped-test', 'skipped', 0, {details: 'skipping test'})
    const failed = new TestCaseResult('failed-test', 'failed', 0, {details: 'Test failed'})
    const suite = new TestSuiteResult('test-suite', [new TestGroupResult(null, [skipped, failed])])

    const annotations = getAnnotations([new TestRunResult('golang.json', [suite])], 1)

    expect(annotations.map(a => a.title)).toEqual(['test-suite ► failed-test'])
  })

  it('does not annotate the skipped tests of a Go report', async () => {
    const content = fs.readFileSync(join(fixtures, 'golang-json.json'), {encoding: 'utf8'})
    const parser = new GolangJsonParser({parseErrors: true, trackedFiles: ['calculator_test.go']})
    const result = await parser.parse('golang-json.json', content)
    const tests = result.suites.flatMap(s => s.groups).flatMap(g => g.tests)
    const failed = tests.filter(t => t.result === 'failed' && t.error)
    expect(tests.filter(t => t.result === 'skipped' && t.error)).not.toHaveLength(0)

    const annotations = getAnnotations([result], 50)

    expect(annotations).toHaveLength(failed.length)
    expect(annotations.map(a => a.raw_details).join()).not.toContain('skipping test')
  })

  it('annotates the error of a Dart test that did not finish', async () => {
    // The run ends after the error, so there is no testDone event
    const content = [
      {type: 'suite', suite: {id: 0, platform: 'vm', path: 'test/main_test.dart'}},
      {type: 'group', group: {id: 1, suiteID: 0, name: '', line: null, url: null}},
      {
        type: 'testStart',
        test: {id: 2, name: 'unfinished', suiteID: 0, groupIDs: [1], line: 5, url: 'file:///test/main_test.dart'}
      },
      {
        type: 'error',
        testID: 2,
        error: 'Connection closed',
        stackTrace: 'test/main_test.dart 6:7  main',
        isFailure: false
      }
    ]
      .map(event => JSON.stringify({...event, time: 0}))
      .join('\n')
    const parser = new DartJsonParser({parseErrors: true, trackedFiles: ['test/main_test.dart']}, 'dart')
    const result = await parser.parse('dart.json', content)
    expect(result.suites[0].groups[0].tests[0].result).toBeUndefined()

    expect(getAnnotations([result], 50)).toMatchObject([
      {path: 'test/main_test.dart', start_line: 6, title: 'test/main_test.dart ► unfinished'}
    ])
  })
})
