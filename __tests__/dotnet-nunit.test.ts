import * as fs from 'fs'
import * as path from 'path'

import {DotnetNunitParser} from '../src/parsers/dotnet-nunit/dotnet-nunit-parser.js'
import {ParseOptions} from '../src/test-parser.js'
import {DEFAULT_OPTIONS, getReport} from '../src/report/get-report.js'
import {normalizeFilePath} from '../src/utils/path-utils.js'

import {fileURLToPath} from 'url'
import {dirname} from 'path'
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

describe('dotnet-nunit tests', () => {
  it('report from ./reports/dotnet test results matches snapshot', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-nunit.xml')
    const outputPath = path.join(__dirname, '__outputs__', 'dotnet-nunit.md')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: ['DotnetTests.Unit/Calculator.cs', 'DotnetTests.NUnitV3Tests/CalculatorTests.cs']
    }

    const parser = new DotnetNunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    expect(result).toMatchSnapshot()

    const report = getReport([result])
    fs.mkdirSync(path.dirname(outputPath), {recursive: true})
    fs.writeFileSync(outputPath, report)
  })

  it('links failures to the first tracked file in the stack trace', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-nunit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const getSources = async (trackedFiles: string[]): Promise<Record<string, string>> => {
      const parser = new DotnetNunitParser({parseErrors: true, trackedFiles})
      const result = await parser.parse(filePath, fileContent)
      const failed = result.suites.flatMap(s => s.groups.flatMap(g => g.tests)).filter(t => t.error)
      return Object.fromEntries(failed.map(t => [t.name, t.error?.path ? `${t.error.path}:${t.error.line}` : 'none']))
    }

    expect(await getSources(['DotnetTests.Unit/Calculator.cs', 'DotnetTests.NUnitV3Tests/CalculatorTests.cs'])).toEqual(
      {
        Exception_In_TargetTest: 'DotnetTests.Unit/Calculator.cs:9',
        Exception_In_Test: 'DotnetTests.NUnitV3Tests/CalculatorTests.cs:39',
        Failing_Test: 'DotnetTests.NUnitV3Tests/CalculatorTests.cs:27',
        'Is_Even_Number(3)': 'DotnetTests.NUnitV3Tests/CalculatorTests.cs:61',
        Timeout_Test: 'none' // has no stack trace
      }
    )

    // Calculator.cs is not in the repository, so the next frame is used
    expect(await getSources(['DotnetTests.NUnitV3Tests/CalculatorTests.cs'])).toMatchObject({
      Exception_In_TargetTest: 'DotnetTests.NUnitV3Tests/CalculatorTests.cs:33'
    })
  })

  it('report does not include a title by default', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-nunit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DotnetNunitParser(opts)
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
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-nunit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DotnetNunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle
    })
    // Report should have the badge as the first line
    expect(report).toMatch(/^\[!\[Tests failed]/)
  })

  it('report includes a custom report title', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-nunit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: []
    }

    const parser = new DotnetNunitParser(opts)
    const result = await parser.parse(filePath, fileContent)
    const report = getReport([result], {
      ...DEFAULT_OPTIONS,
      reportTitle: 'My Custom Title'
    })
    // Report should have the title as the first line
    expect(report).toMatch(/^# My Custom Title\n/)
  })

  it('counts inconclusive tests from an NUnit run as skipped in the report', async () => {
    // Written by NUnitLite 3.14: one passed, one ignored and two inconclusive tests (Assert.Inconclusive, Assume.That)
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-nunit-inconclusive.xml')
    const content = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const parser = new DotnetNunitParser({parseErrors: true, trackedFiles: []})
    const result = await parser.parse('dotnet-nunit-inconclusive.xml', content)
    expect([result.passed, result.skipped, result.failed]).toEqual([1, 3, 0])

    const report = getReport([result])
    expect(report).toContain(
      '**4** tests were completed in **55ms** with **1** passed, **0** failed and **3** skipped.'
    )
    expect(report).toContain('⚪ Inconclusive_Test')
    expect(report).toContain('⚪ Failed_Assumption_Test')
  })

  it('reports inconclusive tests as skipped', async () => {
    const content = `<test-run duration="0.2">
      <test-suite type="Assembly" name="Tests.dll">
        <test-suite type="TestFixture" name="CalculatorTests">
          <test-case name="Passes" result="Passed" duration="0.1"/>
          <test-case name="NeedsNetwork" result="Inconclusive" duration="0.1">
            <reason><message><![CDATA[No network]]></message></reason>
          </test-case>
        </test-suite>
      </test-suite>
    </test-run>`

    const parser = new DotnetNunitParser({parseErrors: true, trackedFiles: []})
    const result = await parser.parse('results.xml', content)

    expect([result.passed, result.skipped, result.failed]).toEqual([1, 1, 0])
    expect(result.suites[0].groups[0].tests[1].result).toBe('skipped')
  })
})
