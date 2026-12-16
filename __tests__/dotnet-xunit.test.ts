import * as fs from 'fs'
import * as path from 'path'
import {dirname} from 'path'
import {fileURLToPath} from 'url'

import {DotnetXunitParser} from '../src/parsers/dotnet-xunit/dotnet-xunit-parser.js'
import {DEFAULT_OPTIONS, getReport} from '../src/report/get-report.js'
import {ParseOptions} from '../src/test-parser.js'
import {normalizeFilePath} from '../src/utils/path-utils.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

describe('dotnet-xunit tests', () => {
  it('parses xUnit v2 fixture with multiple collections, outcomes, durations, and stack traces', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'dotnet-xunit.xml')
    const filePath = normalizeFilePath(path.relative(__dirname, fixturePath))
    const fileContent = fs.readFileSync(fixturePath, {encoding: 'utf8'})

    const opts: ParseOptions = {
      parseErrors: true,
      trackedFiles: ['tests/MyApp.Tests/CalculatorTests.cs', 'tests/MyApp.Tests/OrderServiceTests.cs']
    }

    const parser = new DotnetXunitParser(opts)
    const result = await parser.parse(filePath, fileContent)

    expect(result.tests).toBe(6)
    expect(result.passed).toBe(3)
    expect(result.failed).toBe(2)
    expect(result.skipped).toBe(1)
    expect(result.result).toBe('failed')
    expect(result.time).toBeCloseTo(542, 5)
    expect(result.suites).toHaveLength(2)

    const calcSuite = result.suites[0]
    expect(calcSuite.name).toBe('Test collection for MyApp.Tests.CalculatorTests')
    expect(calcSuite.groups).toHaveLength(1)
    expect(calcSuite.groups[0].name).toBe('MyApp.Tests.CalculatorTests')
    expect(calcSuite.passed).toBe(2)
    expect(calcSuite.failed).toBe(1)
    expect(calcSuite.skipped).toBe(1)

    const failedCalc = calcSuite.groups[0].failedTests[0]
    expect(failedCalc.name).toBe('MyApp.Tests.CalculatorTests.Divide_ByZero_Throws')
    expect(failedCalc.time).toBeCloseTo(123, 5)
    expect(failedCalc.error?.path).toBe('tests/MyApp.Tests/CalculatorTests.cs')
    expect(failedCalc.error?.line).toBe(42)
    expect(failedCalc.error?.message).toContain('Xunit.Sdk.EqualException')
    expect(failedCalc.error?.details).toContain('Expected: 5')

    const orderSuite = result.suites[1]
    expect(orderSuite.name).toBe('Test collection for MyApp.Tests.OrderServiceTests')
    const failedOrder = orderSuite.groups[0].failedTests[0]
    expect(failedOrder.error?.path).toBe('tests/MyApp.Tests/OrderServiceTests.cs')
    expect(failedOrder.error?.line).toBe(88)
    expect(failedOrder.error?.message).toContain('System.InvalidOperationException: Order 999 was not found.')

    const report = getReport([result], DEFAULT_OPTIONS)
    expect(report).toContain('Test collection for MyApp.Tests.CalculatorTests')
    expect(report).toContain('Test collection for MyApp.Tests.OrderServiceTests')
  })

  it('reports assembly-level errors outside individual tests as failed', async () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
    <assemblies>
      <assembly name="Fixture.Tests.dll" total="1" passed="1" failed="0" skipped="0" time="0.1" errors="1">
        <errors>
          <error type="collection-cleanup" name="Collection cleanup failure">
            <failure exception-type="System.TimeoutException">
              <message>Container failed to stop</message>
              <stack-trace>   at Fixture.Tests.DbFixture.Dispose() in /repo/DbFixture.cs:line 19</stack-trace>
            </failure>
          </error>
        </errors>
        <collection name="DbCollection" time="0.1">
          <test name="DbTest" type="Fixture.Tests.DbTests" method="DbTest" time="0.1" result="Pass" />
        </collection>
      </assembly>
    </assemblies>`

    const parser = new DotnetXunitParser({parseErrors: true, trackedFiles: ['DbFixture.cs']})
    const result = await parser.parse('errors.xml', xml)

    expect(result.tests).toBe(2)
    expect(result.passed).toBe(1)
    expect(result.failed).toBe(1)
    expect(result.result).toBe('failed')

    const errorSuite = result.suites.find(s => s.name === 'Fixture.Tests.dll (errors)')
    expect(errorSuite).toBeDefined()
    expect(errorSuite?.groups[0].tests[0].name).toBe('Collection cleanup failure')
    expect(errorSuite?.groups[0].tests[0].error?.path).toBe('DbFixture.cs')
    expect(errorSuite?.groups[0].tests[0].error?.line).toBe(19)
  })

  it('handles missing optional fields and single <assembly> root element', async () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
    <assembly name="Minimal.dll">
      <collection>
        <test method="PassWithoutName" result="Pass" />
        <test name="NotRunTest" result="NotRun" />
        <test name="MinimalFail" result="Fail">
          <failure>
            <message>Simple failure</message>
          </failure>
        </test>
      </collection>
    </assembly>`

    const parser = new DotnetXunitParser({parseErrors: true, trackedFiles: []})
    const result = await parser.parse('minimal.xml', xml)

    expect(result.tests).toBe(3)
    expect(result.passed).toBe(1)
    expect(result.skipped).toBe(1)
    expect(result.failed).toBe(1)
    expect(result.suites[0].name).toBe('Minimal.dll')
    expect(result.suites[0].groups[0].tests[0].name).toBe('PassWithoutName')
    expect(result.suites[0].groups[0].tests[2].error?.details).toBe('Simple failure')
  })

  it('handles empty reports gracefully', async () => {
    const parser = new DotnetXunitParser({parseErrors: true, trackedFiles: []})

    const emptyStr = await parser.parse('empty.xml', '')
    expect(emptyStr.tests).toBe(0)
    expect(emptyStr.result).toBe('success')

    const emptyAssemblies = await parser.parse('empty-assemblies.xml', '<assemblies/>')
    expect(emptyAssemblies.tests).toBe(0)
    expect(emptyAssemblies.result).toBe('success')

    const zeroTests = await parser.parse(
      'zero.xml',
      '<assemblies><assembly name="Empty.dll" total="0" passed="0" failed="0" skipped="0" time="0"/></assemblies>'
    )
    expect(zeroTests.tests).toBe(0)
    expect(zeroTests.result).toBe('success')
  })

  it('handles multiple assemblies, inconclusive outcomes, and self-closing assembly/collection elements', async () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
    <assemblies>
      <assembly name="First.Tests.dll" time="0.200">
        <collection name="FirstCollection" time="0.200">
          <test name="First.Pass" type="First.Tests" method="Pass" time="0.150" result="Pass" />
          <test name="First.Inconclusive" type="First.Tests" method="Inconclusive" time="0.050" result="Inconclusive" />
        </collection>
      </assembly>
      <assembly name="Second.Tests.dll" time="0.300">
        <collection name="SecondCollection" time="0.300">
          <test name="Second.Fail" type="Second.Tests" method="Fail" time="0.300" result="Fail">
            <failure exception-type="System.Exception"><message>Boom</message></failure>
          </test>
        </collection>
        <collection/>
      </assembly>
      <assembly/>
    </assemblies>`

    const parser = new DotnetXunitParser({parseErrors: true, trackedFiles: []})
    const result = await parser.parse('multi.xml', xml)

    expect(result.tests).toBe(3)
    expect(result.passed).toBe(1)
    expect(result.skipped).toBe(1)
    expect(result.failed).toBe(1)
    expect(result.time).toBeCloseTo(500, 5)
    expect(result.suites.map(s => s.name)).toEqual(['FirstCollection', 'SecondCollection'])
  })

  it('throws on invalid XML or non-xUnit root elements', async () => {
    const parser = new DotnetXunitParser({parseErrors: true, trackedFiles: []})

    await expect(parser.parse('broken.xml', '<assemblies><assembly>')).rejects.toThrow(/Invalid XML at broken\.xml/)
    await expect(parser.parse('junit.xml', '<testsuites><testsuite name="s"/></testsuites>')).rejects.toThrow(
      /Invalid XML at junit\.xml/
    )
  })

  it('handles large xUnit v2 reports efficiently', async () => {
    const testElements = Array.from(
      {length: 1000},
      (_, i) =>
        `<test name="Perf.Test${i}" type="Perf.Suite${i % 10}" method="Test${i}" time="0.001" result="${
          i % 50 === 0 ? 'Fail' : i % 25 === 0 ? 'Skip' : 'Pass'
        }">${i % 50 === 0 ? '<failure exception-type="Xunit.Sdk.TrueException"><message>Failed</message></failure>' : ''}</test>`
    ).join('\n')

    const xml = `<?xml version="1.0" encoding="utf-8"?>
    <assemblies>
      <assembly name="Large.Tests.dll" total="1000" time="1.0">
        <collection name="LargeCollection" time="1.0">${testElements}</collection>
      </assembly>
    </assemblies>`

    const parser = new DotnetXunitParser({parseErrors: true, trackedFiles: []})
    const result = await parser.parse('large.xml', xml)

    expect(result.tests).toBe(1000)
    expect(result.failed).toBe(20)
    expect(result.skipped).toBe(20)
    expect(result.passed).toBe(960)
    expect(result.suites[0].groups).toHaveLength(10)
  })
})
