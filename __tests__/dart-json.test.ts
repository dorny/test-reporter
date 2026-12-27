import * as fs from 'fs'
import * as path from 'path'

import {DartJsonParser} from '../src/parsers/dart-json/dart-json-parser.js'
import {ParseOptions} from '../src/test-parser.js'
import {TestRunResult} from '../src/test-results.js'
import {DEFAULT_OPTIONS, getReport} from '../src/report/get-report.js'
import {normalizeFilePath} from '../src/utils/path-utils.js'

import {fileURLToPath} from 'url'
import {dirname} from 'path'
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

describe('dart-json tests', () => {
  it('produces empty test run result when there are no test cases', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'empty', 'dart-json.json')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DartJsonParser(opts, 'dart')
    const result = await parser.parse(filePath, fileContent)
    expect(result.tests).toBe(0)
    expect(result.result).toBe('success')
  })

  it('reports a test file that fails to load as a failed test', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'flutter-json-load-error.json')
    const outputPath = path.join(__dirname, '__outputs__', 'flutter-json-load-error.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const parser = new DartJsonParser({parseErrors: true, trackedFiles: []}, 'flutter')
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchObject({result: 'failed', tests: 1, passed: 0, failed: 1})
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it.each([
    ['error', true],
    ['success', false]
  ])('omits a loading test with result %s and hidden %s', async (result, hidden) => {
    const fixturePath = path.join(__dirname, 'fixtures', 'flutter-json-load-error.json')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs
      .readFileSync(fixturePath, {encoding: 'utf8'})
      .replace(
        '"result":"error","skipped":false,"hidden":false',
        `"result":"${result}","skipped":false,"hidden":${hidden}`
      )

    const parser = new DartJsonParser({parseErrors: true, trackedFiles: []}, 'flutter')
    const run = await parser.parse(filePath, fileContent)
    expect(run).toMatchObject({result: 'success', tests: 0, failed: 0})
  })

  it('matches report snapshot', async () => {
    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: ['lib/main.dart', 'test/main_test.dart', 'test/second_test.dart']
      //workDir: 'C:/Users/Michal/Workspace/dorny/test-check/reports/dart/'
    }

    const fixturePath = path.join(__dirname, 'fixtures', 'dart-json.json')
    const outputPath = path.join(__dirname, '__outputs__', 'dart-json.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const parser = new DartJsonParser(opts, 'dart')
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('report from rrousselGit/provider test results matches snapshot', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'external', 'flutter', 'provider-test-results.json')
    const trackedFilesPath = path.join(__dirname, 'fixtures', 'external', 'flutter', 'files.txt')
    const outputPath = path.join(__dirname, '__outputs__', 'provider-test-results.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const trackedFiles = fs.readFileSync(trackedFilesPath, {encoding: 'utf8'}).split(/\n\r?/g)
    const opts: ParseOptions = {
      trackedFiles,
      parseErrors: true
      //workDir: '/__w/provider/provider/'
    }

    const parser = new DartJsonParser(opts, 'flutter')
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  describe('concatenated output of several runs', () => {
    const readFixture = (...segments: string[]): string =>
      fs.readFileSync(path.join(__dirname, 'fixtures', ...segments), {encoding: 'utf8'})
    const parse = async (content: string): Promise<TestRunResult> =>
      new DartJsonParser({parseErrors: true, trackedFiles: []}, 'flutter').parse('combined.json', content)

    // Every run numbers its suites, groups and tests from 0, so the ids in these files overlap
    const loadError = readFixture('flutter-json-load-error.json')
    const dart = readFixture('dart-json.json')
    const provider = readFixture('external', 'flutter', 'provider-test-results.json')

    it.each([
      ['different runs', [loadError, dart, provider]],
      ['different runs in reverse order', [provider, dart, loadError]],
      ['the same run twice', [dart, dart]]
    ])('reports all tests of %s', async (_, contents) => {
      const runs = await Promise.all(contents.map(parse))
      const combined = await parse(contents.join('\n'))

      expect(combined.suites).toEqual(runs.flatMap(run => run.suites))
      expect(combined.tests).toBe(runs.reduce((sum, run) => sum + run.tests, 0))
      expect(combined.time).toBe(runs.reduce((sum, run) => sum + run.time, 0))
    })

    it('reports a failed run followed by a successful run as failed', async () => {
      const successful = provider.replace(/"result":"(failure|error)"/g, '"result":"success"')
      expect(await parse(successful)).toMatchObject({result: 'success', tests: 269, failed: 0})

      const combined = await parse([loadError, successful].join('\n'))
      expect(combined).toMatchObject({result: 'failed', tests: 270, passed: 269, failed: 1})
    })

    it('infers the root of each run', async () => {
      const run = (root: string, suite: string): string =>
        [
          {type: 'start', time: 0},
          {type: 'suite', suite: {id: 0, path: `${root}/${suite}`}, time: 0},
          {type: 'group', group: {id: 1, suiteID: 0, name: ''}, time: 0},
          {type: 'testStart', test: {id: 2, name: 'fails', suiteID: 0, groupIDs: [1]}, time: 0},
          {type: 'error', testID: 2, error: 'failed', stackTrace: `${root}/${suite} 7:5  main`, time: 1},
          {type: 'testDone', testID: 2, result: 'failure', hidden: false, skipped: false, time: 1},
          {type: 'done', success: false, time: 1}
        ]
          .map(evt => JSON.stringify(evt))
          .join('\n')
      const trackedFiles = ['test/a_test.dart', 'test/b_test.dart']
      const content = [run('/home/one/repo', trackedFiles[0]), run('/builds/two', trackedFiles[1])].join('\n')

      const result = await new DartJsonParser({parseErrors: true, trackedFiles}, 'dart').parse('combined.json', content)

      expect(result.suites.map(suite => suite.name)).toEqual(trackedFiles)
      const errors = result.suites.map(suite => suite.groups[0].tests[0].error)
      expect(errors).toMatchObject(trackedFiles.map(file => ({path: file, line: 7})))
      expect(getReport([result])).not.toMatch(/\/home\/one|\/builds\/two/)
    })
  })

  it('report does not include a title by default', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dart-json.json')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DartJsonParser(opts, 'dart')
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
    const fixturePath = path.join(__dirname, 'fixtures', 'dart-json.json')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DartJsonParser(opts, 'dart')
    const result = await parser.parse(filePath, fileContent)
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle
    })
    // Report should have the badge as the first line
    expect(report).toMatch(/^\[!\[Tests failed]/)
  })

  it('report includes a custom report title', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dart-json.json')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DartJsonParser(opts, 'dart')
    const result = await parser.parse(filePath, fileContent)
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle: 'My Custom Title'
    })
    // Report should have the title as the first line
    expect(report).toMatch(/^# My Custom Title\n/)
  })
})
