import * as fs from 'fs'
import * as path from 'path'

import {JavaJunitParser} from '../src/parsers/java-junit/java-junit-parser.js'
import {ParseOptions} from '../src/test-parser.js'
import {DEFAULT_OPTIONS, getReport} from '../src/report/get-report.js'
import {normalizeFilePath} from '../src/utils/path-utils.js'

import {fileURLToPath} from 'url'
import {dirname} from 'path'
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

describe('java-junit tests', () => {
  it('produces empty test run result when there are no test cases', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'empty', 'java-junit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JavaJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result.tests).toBe(0)
    expect(result.result).toBe('success')
  })

  it('produces empty test run result for zero-byte XML content', async () => {
    const parser = new JavaJunitParser({parseErrors: true, trackedFiles: []})
    const result = await parser.parse('empty.xml', '')
    expect(result.tests).toBe(0)
    expect(result.suites).toEqual([])
    expect(result.result).toBe('success')
  })

  it('produces empty test run result for whitespace-only XML content', async () => {
    const parser = new JavaJunitParser({parseErrors: true, trackedFiles: []})
    const result = await parser.parse('whitespace.xml', '   \n\t  \r\n ')
    expect(result.tests).toBe(0)
    expect(result.suites).toEqual([])
    expect(result.result).toBe('success')
  })

  it('produces empty test run result for self-closing root elements', async () => {
    const parser = new JavaJunitParser({parseErrors: true, trackedFiles: []})

    const emptyTestSuites = await parser.parse('empty-testsuites.xml', '<testsuites/>')
    expect(emptyTestSuites.tests).toBe(0)
    expect(emptyTestSuites.suites).toEqual([])
    expect(emptyTestSuites.result).toBe('success')

    const emptyTestSuite = await parser.parse('empty-testsuite.xml', '<testsuite/>')
    expect(emptyTestSuite.tests).toBe(0)
    expect(emptyTestSuite.suites).toEqual([])
    expect(emptyTestSuite.result).toBe('success')
  })

  it('throws an error for malformed XML content', async () => {
    const parser = new JavaJunitParser({parseErrors: true, trackedFiles: []})
    await expect(parser.parse('malformed.xml', '<testsuites><testsuite>')).rejects.toThrow(
      /Invalid XML at malformed\.xml/
    )
  })

  it('throws an error for XML with unexpected root element', async () => {
    const parser = new JavaJunitParser({parseErrors: true, trackedFiles: []})
    await expect(parser.parse('unexpected.xml', '<other><item/></other>')).rejects.toThrow(
      /Invalid XML at unexpected\.xml/
    )
  })

  it('report from bun:test with describe block (test cases inside nested testsuite elements)', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'java-junit-nested-testsuites.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JavaJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)

    expect(result.tests).toBe(3)
    expect(result.passed).toBe(2)
    expect(result.failed).toBe(1)

    const allTestNames = result.suites.flatMap(s => s.groups.flatMap(g => g.tests.map(t => t.name)))
    expect(allTestNames).toEqual(expect.arrayContaining(['top-level', 'passes', 'fails']))
  })

  it('names nested testsuite elements after their parents', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'java-junit-nested-testsuites.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const result = await new JavaJunitParser({parseErrors: true, trackedFiles: []}).parse(filePath, fileContent)
    expect(result.suites.map(s => s.name)).toEqual([
      'math.test.ts',
      'math.test.ts › add',
      'math.test.ts › add › negative'
    ])
  })

  it('parses karma-junit-reporter output', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'karma-junit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const result = await new JavaJunitParser({parseErrors: true, trackedFiles: []}).parse(filePath, fileContent)

    expect(result.tests).toBe(4)
    expect(result.passed).toBe(2)
    expect(result.failed).toBe(1)
    expect(result.skipped).toBe(1)
    expect(result.suites.map(s => s.name)).toEqual(['Chrome Headless 131.0.0.0 (Linux x86_64)'])
    expect(result.suites[0].groups.map(g => g.name)).toEqual(['AppComponent', 'CartService total'])

    const failed = result.suites[0].groups[1].tests[0]
    expect(failed.name).toBe('CartService total should include shipping')
    expect(failed.result).toBe('failed')
    expect(failed.error?.details).toContain('Expected 19.99 to be 24.99.')
  })

  it('report from apache/pulsar single suite test results matches snapshot', async () => {
    const fixturePath = path.join(
      __dirname,
      'fixtures',
      'external',
      'java',
      'TEST-org.apache.pulsar.AddMissingPatchVersionTest.xml'
    )
    const trackedFilesPath = path.join(__dirname, 'fixtures', 'external', 'java', 'files.txt')
    const outputPath = path.join(__dirname, '__outputs__', 'pulsar-test-results-no-merge.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const trackedFiles = fs.readFileSync(trackedFilesPath, {encoding: 'utf8'}).split(/\n\r?/g)
    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles
    }

    const parser = new JavaJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('report from apache/pulsar test results matches snapshot', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'external', 'java', 'pulsar-test-report.xml')
    const trackedFilesPath = path.join(__dirname, 'fixtures', 'external', 'java', 'files.txt')
    const outputPath = path.join(__dirname, '__outputs__', 'pulsar-test-results.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const trackedFiles = fs.readFileSync(trackedFilesPath, {encoding: 'utf8'}).split(/\n\r?/g)
    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles
    }

    const parser = new JavaJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('report from testmo/junitxml basic example matches snapshot', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'external', 'java', 'junit4-basic.xml')
    const outputPath = path.join(__dirname, '__outputs__', 'junit-basic.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JavaJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('report from testmo/junitxml complete example matches snapshot', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'external', 'java', 'junit4-complete.xml')
    const outputPath = path.join(__dirname, '__outputs__', 'junit-complete.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JavaJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('parses empty failures in test results', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'external', 'java', 'empty_failures.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const trackedFiles: string[] = []
    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles
    }

    const parser = new JavaJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)

    expect(result.result === 'failed')
    expect(result.failed === 1)
  })

  it('report does not include a title by default', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'junit-with-message.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JavaJunitParser(opts)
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
    const fixturePath = path.join(__dirname, 'fixtures', 'junit-with-message.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JavaJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle
    })
    // Report should have the badge as the first line
    expect(report).toMatch(/^\[!\[Tests failed]/)
  })

  it('report includes a custom report title', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'empty', 'java-junit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JavaJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle: 'My Custom Title'
    })
    // Report should have the title as the first line
    expect(report).toMatch(/^# My Custom Title\n/)
  })
})
