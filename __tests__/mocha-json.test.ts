import * as fs from 'fs'
import * as path from 'path'

import {MochaJsonParser} from '../src/parsers/mocha-json/mocha-json-parser.js'
import {ParseOptions} from '../src/test-parser.js'
import {DEFAULT_OPTIONS, getReport} from '../src/report/get-report.js'
import {normalizeFilePath} from '../src/utils/path-utils.js'

import {fileURLToPath} from 'url'
import {dirname} from 'path'
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

describe('mocha-json tests', () => {
  it('produces empty test run result when there are no test cases', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'empty', 'mocha-json.json')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new MochaJsonParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result.tests).toBe(0)
    expect(result.result).toBe('success')
  })

  it.each([
    {
      title: 'renders changed values when Mocha requests a diff',
      showDiff: true,
      expected: 'expected-READY',
      render: true
    },
    {title: 'respects disabled diffs', showDiff: false, expected: 'expected-READY', render: false},
    {title: 'does not add a diff for equal values', showDiff: true, expected: 'observed-WAITING', render: false},
    {title: 'does not add a diff with a missing value', showDiff: true, expected: undefined, render: false}
  ])('$title', async ({showDiff, expected, render}) => {
    const message = 'expected delivery configuration to deeply equal the reference'
    const report = {
      stats: {duration: 1},
      passes: [],
      pending: [],
      failures: [
        {
          title: 'compares the shipping settings',
          fullTitle: 'Shipment compares the shipping settings',
          file: 'shipment.test.js',
          duration: 1,
          err: {
            message,
            stack: `AssertionError: ${message}\n    at Context.<anonymous> (shipment.test.js:12:9)`,
            actual: '{\n  "status": "observed-WAITING"\n}',
            expected: expected === undefined ? undefined : `{\n  "status": "${expected}"\n}`,
            showDiff
          }
        }
      ]
    }
    const parsed = await new MochaJsonParser({parseErrors: true, trackedFiles: []}).parse(
      'mocha-report.json',
      JSON.stringify(report)
    )
    const markdown = getReport([parsed])

    expect(parsed.failed).toBe(1)
    expect(markdown).toContain(message)
    expect(markdown.includes('observed-WAITING')).toBe(render)
    expect(markdown.includes('expected-READY')).toBe(render)
  })

  it('reports a failed root hook, which has no file', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'mocha-json-root-hook.json')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const parser = new MochaJsonParser({parseErrors: true, trackedFiles: []})
    const result = await parser.parse(filePath, fileContent)
    expect(result.result).toBe('failed')
    expect(result.failed).toBe(1)
    expect(result.suites[0].name).toBe(filePath)
    expect(result.suites[0].groups[0].tests[0].error?.message).toBe('global setup failed')
  })

  it('report from ./reports/mocha-json test results matches snapshot', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'mocha-json.json')
    const outputPath = path.join(__dirname, '__outputs__', 'mocha-json.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: ['test/main.test.js', 'test/second.test.js', 'lib/main.js']
    }

    const parser = new MochaJsonParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('renders Mocha deep equality failures with and without a diff', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'mocha-json-diff.json')
    const outputPath = path.join(__dirname, '__outputs__', 'mocha-json-diff.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const parser = new MochaJsonParser({parseErrors: true, trackedFiles: ['assertion-diff.test.js']})
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('report from mochajs/mocha test results matches snapshot', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'external', 'mocha', 'mocha-test-results.json')
    const trackedFilesPath = path.join(__dirname, 'fixtures', 'external', 'mocha', 'files.txt')
    const outputPath = path.join(__dirname, '__outputs__', 'mocha-test-results.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const trackedFiles = fs.readFileSync(trackedFilesPath, {encoding: 'utf8'}).split(/\n\r?/g)
    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles
    }

    const parser = new MochaJsonParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('report does not include a title by default', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'mocha-json.json')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new MochaJsonParser(opts)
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
    const fixturePath = path.join(__dirname, 'fixtures', 'mocha-json.json')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new MochaJsonParser(opts)
    const result = await parser.parse(filePath, fileContent)
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle
    })
    // Report should have the badge as the first line
    expect(report).toMatch(/^\[!\[Tests failed]/)
  })

  it('report includes a custom report title', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'mocha-json.json')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new MochaJsonParser(opts)
    const result = await parser.parse(filePath, fileContent)
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle: 'My Custom Title'
    })
    // Report should have the title as the first line
    expect(report).toMatch(/^# My Custom Title\n/)
  })
})
