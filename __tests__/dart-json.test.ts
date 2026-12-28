import * as fs from 'fs'
import * as path from 'path'

import {DartJsonParser} from '../src/parsers/dart-json/dart-json-parser.js'
import {ParseOptions} from '../src/test-parser.js'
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

  it('reports a test that never finished as failed', async () => {
    const events = [
      {suite: {id: 0, platform: 'vm', path: 'test/hang_test.dart'}, type: 'suite', time: 0},
      {group: {id: 1, suiteID: 0, parentID: null, name: '', line: null, url: null}, type: 'group', time: 1},
      {test: {id: 2, name: 'passes', suiteID: 0, groupIDs: [1], line: 4, url: 'x'}, type: 'testStart', time: 2},
      {testID: 2, result: 'success', skipped: false, hidden: false, type: 'testDone', time: 5},
      {test: {id: 3, name: 'hangs', suiteID: 0, groupIDs: [1], line: 8, url: 'x'}, type: 'testStart', time: 6},
      {testID: 3, messageType: 'print', message: 'waiting', type: 'print', time: 7}
    ]
    const content = events.map(e => JSON.stringify(e)).join('\n')

    const parser = new DartJsonParser({parseErrors: true, trackedFiles: ['test/hang_test.dart']}, 'dart')
    const result = await parser.parse('results.json', content)

    expect(result.result).toBe('failed')
    expect([result.passed, result.failed]).toEqual([1, 1])
    const [, hangs] = result.suites[0].groups[0].tests
    expect(hangs.name).toBe('hangs')
    expect(hangs.error).toEqual({
      path: 'test/hang_test.dart',
      line: 8,
      message: 'Test did not complete\nwaiting',
      details: 'waiting'
    })

    const report = getReport([result])
    expect(report).toContain('Test did not complete\n\twaiting')
  })

  it('reports a test that never finished and printed nothing', async () => {
    const events = [
      {suite: {id: 0, platform: 'vm', path: 'test/hang_test.dart'}, type: 'suite', time: 0},
      {group: {id: 1, suiteID: 0, parentID: null, name: '', line: null, url: null}, type: 'group', time: 1},
      {test: {id: 2, name: 'hangs', suiteID: 0, groupIDs: [1], line: 4, url: 'x'}, type: 'testStart', time: 2}
    ]
    const content = events.map(e => JSON.stringify(e)).join('\n')

    const parser = new DartJsonParser({parseErrors: true, trackedFiles: []}, 'dart')
    const result = await parser.parse('results.json', content)

    expect(result.suites[0].groups[0].tests[0].error?.message).toBe('Test did not complete')
  })
})
