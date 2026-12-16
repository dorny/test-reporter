import * as fs from 'fs'
import * as path from 'path'

import {JestJunitParser} from '../src/parsers/jest-junit/jest-junit-parser.js'
import {ParseOptions} from '../src/test-parser.js'
import {DEFAULT_OPTIONS, getReport} from '../src/report/get-report.js'
import {normalizeFilePath} from '../src/utils/path-utils.js'

import {fileURLToPath} from 'url'
import {dirname} from 'path'
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

describe('jest-junit tests', () => {
  it('parses failures that contain only XML attributes', async () => {
    const parser = new JestJunitParser({
      parseErrors: true,
      trackedFiles: []
    })
    const result = await parser.parse(
      'jest-junit.xml',
      `<?xml version="1.0" encoding="UTF-8"?>
      <testsuites time="0.1">
        <testsuite name="attribute failures" tests="1" errors="0" failures="1" skipped="0" time="0.1">
          <testcase classname="example" name="fails" time="0.1">
            <failure message="Expected true to be false" type="AssertionError" />
          </testcase>
        </testsuite>
      </testsuites>`
    )

    expect(result.failed).toBe(1)
    expect(result.suites[0].groups[0].tests[0].error?.details).toBe('Expected true to be false')
  })

  it('produces empty test run result when there are no test cases in the testsuites element', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'empty', 'jest-junit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result.tests).toBe(0)
    expect(result.result).toBe('success')
  })

  it('produces empty test run result when there are no test cases in a nested testsuite element', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'empty', 'jest-junit-empty-testsuite.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result.tests).toBe(0)
    expect(result.result).toBe('success')
  })

  it('report from ./reports/jest test results matches snapshot', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'jest-junit.xml')
    const outputPath = path.join(__dirname, '__outputs__', 'jest-junit.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: ['__tests__/main.test.js', '__tests__/second.test.js', 'lib/main.js']
      //workDir: 'C:/Users/Michal/Workspace/dorny/test-check/reports/jest/'
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('report from facebook/jest test results matches snapshot', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'external', 'jest', 'jest-test-results.xml')
    const trackedFilesPath = path.join(__dirname, 'fixtures', 'external', 'jest', 'files.txt')
    const outputPath = path.join(__dirname, '__outputs__', 'jest-test-results.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const trackedFiles = fs.readFileSync(trackedFilesPath, {encoding: 'utf8'}).split(/\n\r?/g)
    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles
      //workDir: '/home/dorny/dorny/jest/'
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('report from #235 testing react components named <ComponentName />', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'external', 'jest', 'jest-react-component-test-results.xml')
    const trackedFilesPath = path.join(__dirname, 'fixtures', 'external', 'jest', 'files.txt')
    const outputPath = path.join(__dirname, '__outputs__', 'jest-react-component-test-results.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const trackedFiles = fs.readFileSync(trackedFilesPath, {encoding: 'utf8'}).split(/\n\r?/g)
    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles
      //workDir: '/home/dorny/dorny/jest/'
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('parsing ESLint report without timing information works - PR #134', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'jest-junit-eslint.xml')
    const outputPath = path.join(__dirname, '__outputs__', 'jest-junit-eslint.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: ['test.js']
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('parsing junit report with message succeeds', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'junit-with-message.xml')
    const outputPath = path.join(__dirname, '__outputs__', 'junit-with-message.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: ['test.js']
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('report does not include a title by default', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'jest-junit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JestJunitParser(opts)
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
    const fixturePath = path.join(__dirname, 'fixtures', 'jest-junit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle
    })
    // Report should have the badge as the first line
    expect(report).toMatch(/^\[!\[Tests failed]/)
  })

  it('report includes a custom report title', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'jest-junit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle: 'My Custom Title'
    })
    // Report should have the title as the first line
    expect(report).toMatch(/^# My Custom Title\n/)
  })

  it('report can be collapsed when configured', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'jest-junit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      collapsed: 'always'
    })
    // Report should include collapsible details
    expect(report).toContain('<details><summary>Expand for details</summary>')
    expect(report).toContain('</details>')
  })

  it('report is not collapsed when configured to never', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'jest-junit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      collapsed: 'never'
    })
    // Report should not include collapsible details
    expect(report).not.toContain('<details><summary>Expand for details</summary>')
    expect(report).not.toContain('</details>')
  })

  it('report auto-collapses when all tests pass', async () => {
    // Test with a fixture that has all passing tests (no failures)
    const fixturePath = path.join(__dirname, 'fixtures', 'jest-junit-eslint.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)

    // Verify this fixture has no failures
    expect(result.failed).toBe(0)

    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      collapsed: 'auto'
    })

    // Should collapse when all tests pass
    expect(report).toContain('<details><summary>Expand for details</summary>')
    expect(report).toContain('</details>')
  })

  it('report does not auto-collapse when tests fail', async () => {
    // Test with a fixture that has failing tests
    const fixturePath = path.join(__dirname, 'fixtures', 'jest-junit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)

    // Verify this fixture has failures
    expect(result.failed).toBeGreaterThan(0)

    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      collapsed: 'auto'
    })

    // Should not collapse when there are failures
    expect(report).not.toContain('<details><summary>Expand for details</summary>')
    expect(report).not.toContain('</details>')
  })

  it('report includes the short summary', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'jest-junit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    const shortSummary = '1 passed, 4 failed and 1 skipped'
    const report = getReport([result], DEFAULT_OPTIONS, shortSummary)
    // Report should have the title as the first line
    expect(report).toMatch(/^## 1 passed, 4 failed and 1 skipped\n/)
  })

  it('report includes a custom report title and short summary', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'jest-junit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    const shortSummary = '1 passed, 4 failed and 1 skipped'
    const report = getReport(
      [result],
      {
        ...DEFAULT_OPTIONS,
        reportTitle: 'My Custom Title'
      },
      shortSummary
    )
    // Report should have the title as the first line
    expect(report).toMatch(/^# My Custom Title\n## 1 passed, 4 failed and 1 skipped\n/)
  })

  it('jest testsuite errors example test results matches snapshot', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'test-errors', 'jest', 'jest-test-results.xml')
    const trackedFilesPath = path.join(__dirname, 'fixtures', 'test-errors', 'jest', 'files.txt')
    const outputPath = path.join(__dirname, '__outputs__', 'jest-test-errors-results.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const trackedFiles = fs.readFileSync(trackedFilesPath, {encoding: 'utf8'}).split(/\n\r?/g)
    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles
      //workDir: '/home/dorny/dorny/jest/'
    }

    const parser = new JestJunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  describe('Pester and defensive JUnit XML parsing (#661)', () => {
    it('parses the Pester JUnit XML fixture with BOM and attribute-only failure elements', async () => {
      const fixturePath = path.join(__dirname, 'fixtures', 'pester-junit.xml')
      const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
      const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

      const parser = new JestJunitParser({parseErrors: true, trackedFiles: []})
      const result = await parser.parse(filePath, fileContent)

      expect(result.tests).toBe(5)
      expect(result.passed).toBe(3)
      expect(result.failed).toBe(2)
      expect(result.skipped).toBe(0)
      expect(result.result).toBe('failed')

      const failedTests = result.suites[0].groups[0].failedTests
      expect(failedTests).toHaveLength(2)
      expect(failedTests[0].name).toBe('Disable-NfcAnswerToReset.Works positive.Disable NFC AnswerToReset')
      expect(failedTests[0].error?.details).toBe(
        'This test should run but it did not. Most likely a setup in some parent block failed.'
      )
      expect(failedTests[1].name).toBe('Disable-NfcAnswerToReset.Works positive.Pipeline')
    })

    it('handles missing optional attributes, missing classname, and missing test names', async () => {
      const parser = new JestJunitParser({parseErrors: true, trackedFiles: []})
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <testsuites>
        <testsuite>
          <testcase name="no-classname-pass"/>
          <testcase>
            <skipped/>
          </testcase>
          <testcase name="type-only-failure">
            <failure type="RuntimeException"/>
          </testcase>
          <testcase name="empty-failure">
            <failure/>
          </testcase>
        </testsuite>
      </testsuites>`

      const result = await parser.parse('minimal.xml', xml)

      expect(result.tests).toBe(4)
      expect(result.passed).toBe(1)
      expect(result.skipped).toBe(1)
      expect(result.failed).toBe(2)
      expect(result.suites[0].name).toBe('')
      expect(result.suites[0].groups[0].name).toBeUndefined()
      expect(result.suites[0].groups[0].tests[1].name).toBe('')
      expect(result.suites[0].groups[0].tests[2].error?.details).toBe('RuntimeException')
      expect(result.suites[0].groups[0].tests[3].error?.details).toBe('')
    })

    it('handles nested testsuite elements and single testsuite root element', async () => {
      const parser = new JestJunitParser({parseErrors: true, trackedFiles: []})
      const nestedXml = `<?xml version="1.0" encoding="UTF-8"?>
      <testsuites time="1.5">
        <testsuite name="Outer" time="1.5">
          <testsuite name="InnerA" time="0.5">
            <testcase classname="InnerA" name="passes" time="0.5"/>
          </testsuite>
          <testsuite name="InnerB" time="1.0">
            <testcase classname="InnerB" name="fails" time="0.7">
              <failure message="boom"/>
            </testcase>
            <testcase classname="InnerB" name="skips" time="0.3">
              <skipped message="not supported"/>
            </testcase>
          </testsuite>
        </testsuite>
      </testsuites>`

      const nested = await parser.parse('nested.xml', nestedXml)
      expect(nested.tests).toBe(3)
      expect(nested.passed).toBe(1)
      expect(nested.failed).toBe(1)
      expect(nested.skipped).toBe(1)
      expect(nested.suites.map(s => s.name)).toEqual(['Outer › InnerA', 'Outer › InnerB'])

      const singleRootXml = `<?xml version="1.0" encoding="UTF-8"?>
      <testsuite name="SingleRoot" time="0.25">
        <testcase classname="SingleRoot" name="works" time="0.25"/>
      </testsuite>`

      const single = await parser.parse('single.xml', singleRootXml)
      expect(single.tests).toBe(1)
      expect(single.passed).toBe(1)
      expect(single.suites[0].name).toBe('SingleRoot')
    })

    it('handles self-closing root and nested testsuite elements', async () => {
      const parser = new JestJunitParser({parseErrors: true, trackedFiles: []})

      const emptySingle = await parser.parse('empty-single.xml', '<testsuite/>')
      expect(emptySingle.tests).toBe(0)
      expect(emptySingle.suites).toEqual([])
      expect(emptySingle.result).toBe('success')

      const emptyNested = await parser.parse('empty-nested.xml', '<testsuites><testsuite/></testsuites>')
      expect(emptyNested.tests).toBe(0)
      expect(emptyNested.suites).toEqual([])
      expect(emptyNested.result).toBe('success')
    })

    it('rejects genuinely invalid XML', async () => {
      const parser = new JestJunitParser({parseErrors: true, trackedFiles: []})
      await expect(parser.parse('bad.xml', '<testsuites><broken>')).rejects.toThrow(/Invalid XML at bad\.xml/)
      await expect(parser.parse('wrong-root.xml', '<unexpected/>')).rejects.toThrow(/Invalid XML at wrong-root\.xml/)
    })
  })
})
