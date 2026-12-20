import {
  DEFAULT_OPTIONS,
  getBadge,
  getByteLength,
  getReport,
  MAX_ACTIONS_SUMMARY_LENGTH,
  MAX_REPORT_LENGTH,
  ReportOptions,
  trimReport
} from '../../src/report/get-report.js'
import {TestCaseResult, TestGroupResult, TestRunResult, TestSuiteResult} from '../../src/test-results.js'

describe('getBadge', () => {
  describe('URI encoding with special characters', () => {
    it('generates correct URI with simple badge title', () => {
      const options: ReportOptions = {
        ...DEFAULT_OPTIONS,
        badgeTitle: 'tests'
      }
      const badge = getBadge(5, 0, 1, options)
      expect(badge).toBe(
        '[![Tests passed successfully](https://img.shields.io/badge/tests-5%20passed%2C%201%20skipped-success)](#user-content-test-report)'
      )
    })

    it('handles badge title with single hyphen', () => {
      const options: ReportOptions = {
        ...DEFAULT_OPTIONS,
        badgeTitle: 'unit-tests'
      }
      const badge = getBadge(3, 0, 0, options)
      // The hyphen in the badge title should be encoded as --
      expect(badge).toBe(
        '[![Tests passed successfully](https://img.shields.io/badge/unit--tests-3%20passed-success)](#user-content-test-report)'
      )
    })

    it('handles badge title with multiple hyphens', () => {
      const options: ReportOptions = {
        ...DEFAULT_OPTIONS,
        badgeTitle: 'integration-api-tests'
      }
      const badge = getBadge(10, 0, 0, options)
      // All hyphens in the title should be encoded as --
      expect(badge).toBe(
        '[![Tests passed successfully](https://img.shields.io/badge/integration--api--tests-10%20passed-success)](#user-content-test-report)'
      )
    })

    it('handles badge title with multiple underscores', () => {
      const options: ReportOptions = {
        ...DEFAULT_OPTIONS,
        badgeTitle: 'my_integration_test'
      }
      const badge = getBadge(10, 0, 0, options)
      // All underscores in the title should be encoded as __
      expect(badge).toBe(
        '[![Tests passed successfully](https://img.shields.io/badge/my__integration__test-10%20passed-success)](#user-content-test-report)'
      )
    })

    it('handles badge title with version format containing hyphen', () => {
      const options: ReportOptions = {
        ...DEFAULT_OPTIONS,
        badgeTitle: 'MariaDb 12.0-ubi database tests'
      }
      const badge = getBadge(1, 0, 0, options)
      // The hyphen in "12.0-ubi" should be encoded as --
      expect(badge).toBe(
        '[![Tests passed successfully](https://img.shields.io/badge/MariaDb%2012.0--ubi%20database%20tests-1%20passed-success)](#user-content-test-report)'
      )
    })

    it('handles badge title with dots and hyphens', () => {
      const options: ReportOptions = {
        ...DEFAULT_OPTIONS,
        badgeTitle: 'v1.2.3-beta-test'
      }
      const badge = getBadge(4, 1, 0, options)
      expect(badge).toBe(
        '[![Tests failed](https://img.shields.io/badge/v1.2.3--beta--test-4%20passed%2C%201%20failed-critical)](#user-content-test-report)'
      )
    })

    it('preserves structural hyphens between label and message', () => {
      const options: ReportOptions = {
        ...DEFAULT_OPTIONS,
        badgeTitle: 'test-suite'
      }
      const badge = getBadge(2, 3, 1, options)
      // The URI should have literal hyphens separating title-message-color
      expect(badge).toBe(
        '[![Tests failed](https://img.shields.io/badge/test--suite-2%20passed%2C%203%20failed%2C%201%20skipped-critical)](#user-content-test-report)'
      )
    })
  })

  describe('generates test outcome as color name for imgshields', () => {
    it('uses success color when all tests pass', () => {
      const options: ReportOptions = {...DEFAULT_OPTIONS}
      const badge = getBadge(5, 0, 0, options)
      expect(badge).toContain('-success)')
    })

    it('uses critical color when tests fail', () => {
      const options: ReportOptions = {...DEFAULT_OPTIONS}
      const badge = getBadge(5, 2, 0, options)
      expect(badge).toContain('-critical)')
    })

    it('uses yellow color when no tests found', () => {
      const options: ReportOptions = {...DEFAULT_OPTIONS}
      const badge = getBadge(0, 0, 0, options)
      expect(badge).toContain('-yellow)')
    })
  })

  describe('badge message composition', () => {
    it('includes only passed count when no failures or skips', () => {
      const options: ReportOptions = {...DEFAULT_OPTIONS}
      const badge = getBadge(5, 0, 0, options)
      expect(badge).toBe(
        '[![Tests passed successfully](https://img.shields.io/badge/tests-5%20passed-success)](#user-content-test-report)'
      )
    })

    it('includes passed and failed counts', () => {
      const options: ReportOptions = {...DEFAULT_OPTIONS}
      const badge = getBadge(5, 2, 0, options)
      expect(badge).toBe(
        '[![Tests failed](https://img.shields.io/badge/tests-5%20passed%2C%202%20failed-critical)](#user-content-test-report)'
      )
    })

    it('includes passed, failed and skipped counts', () => {
      const options: ReportOptions = {...DEFAULT_OPTIONS}
      const badge = getBadge(5, 2, 1, options)
      expect(badge).toBe(
        '[![Tests failed](https://img.shields.io/badge/tests-5%20passed%2C%202%20failed%2C%201%20skipped-critical)](#user-content-test-report)'
      )
    })

    it('uses "none" message when no tests', () => {
      const options: ReportOptions = {...DEFAULT_OPTIONS}
      const badge = getBadge(0, 0, 0, options)
      expect(badge).toBe(
        '[![Tests passed successfully](https://img.shields.io/badge/tests-none-yellow)](#user-content-test-report)'
      )
    })
  })
})

describe('getReport', () => {
  // Helper function to create test results
  function createTestResult(path: string, passed: number, failed: number, skipped: number): TestRunResult {
    const tests: TestCaseResult[] = []
    for (let i = 0; i < passed; i++) {
      tests.push(new TestCaseResult(`passed-test-${i}`, 'success', 100))
    }
    for (let i = 0; i < failed; i++) {
      tests.push(
        new TestCaseResult(`failed-test-${i}`, 'failed', 100, {
          details: 'Test failed',
          message: 'Assertion error'
        })
      )
    }
    for (let i = 0; i < skipped; i++) {
      tests.push(new TestCaseResult(`skipped-test-${i}`, 'skipped', 0))
    }

    const group = new TestGroupResult('test-group', tests)
    const suite = new TestSuiteResult('test-suite', [group])
    return new TestRunResult(path, [suite])
  }

  describe('anchor names', () => {
    it('uses the report name to keep anchors unique within an action run', () => {
      const results = [createTestResult('result.xml', 1, 0, 0)]
      const commonOptions: ReportOptions = {
        ...DEFAULT_OPTIONS,
        slugPrefix: 'tr-run-',
        collapsed: 'never'
      }

      const unitReport = getReport(results, {...commonOptions, name: 'Unit tests'})
      const integrationReport = getReport(results, {...commonOptions, name: 'Integration tests'})

      expect(unitReport).toContain(
        '](#user-content-tr-run-unittests-test-report)\n# <a name="user-content-tr-run-unittests-test-report"></a> Tests report'
      )
      expect(unitReport).toContain('href="#user-content-tr-run-unittests-r0"')
      expect(unitReport).toContain('href="#user-content-tr-run-unittests-r0s0"')

      expect(integrationReport).toContain(
        '](#user-content-tr-run-integrationtests-test-report)\n# <a name="user-content-tr-run-integrationtests-test-report"></a> Tests report'
      )
      expect(integrationReport).not.toContain('user-content-tr-run-unittests-')
    })
  })

  describe('list-tests parameter', () => {
    const groups = [
      new TestGroupResult('passing-group', [new TestCaseResult('passing-test', 'success', 100)]),
      new TestGroupResult('skipped-group', [new TestCaseResult('skipped-test', 'skipped', 0)]),
      new TestGroupResult('empty-group', []),
      new TestGroupResult('mixed-group', [
        new TestCaseResult('mixed-passing-test', 'success', 100),
        new TestCaseResult('mixed-skipped-test', 'skipped', 0),
        new TestCaseResult('mixed-failing-test', 'failed', 100, {
          message: 'Assertion error',
          details: 'Test failed'
        })
      ]),
      new TestGroupResult('', [new TestCaseResult('ungrouped-failing-test', 'failed', 100)])
    ]
    const results = [new TestRunResult('result.xml', [new TestSuiteResult('test-suite', groups)])]

    it('omits groups without failures when list-tests is "failed"', () => {
      const report = getReport(results, {...DEFAULT_OPTIONS, listTests: 'failed'})

      expect(report).not.toContain('passing-group')
      expect(report).not.toContain('skipped-group')
      expect(report).not.toContain('empty-group')
      expect(report).not.toContain('passing-test')
      expect(report).not.toContain('skipped-test')
      expect(report).toContain('mixed-group')
      expect(report).toContain('mixed-failing-test')
      expect(report).toContain('ungrouped-failing-test')
      expect(report).toContain('Assertion error')
      expect(report).toContain('**2** passed, **2** failed and **2** skipped.')
    })

    it('retains all groups and tests when list-tests is "all"', () => {
      const report = getReport(results, {...DEFAULT_OPTIONS, listTests: 'all'})

      expect(report).toContain('passing-group')
      expect(report).toContain('skipped-group')
      expect(report).toContain('empty-group')
      expect(report).toContain('mixed-group')
      expect(report).toContain('passing-test')
      expect(report).toContain('skipped-test')
      expect(report).toContain('mixed-passing-test')
      expect(report).toContain('mixed-skipped-test')
      expect(report).toContain('mixed-failing-test')
      expect(report).toContain('ungrouped-failing-test')
    })

    it('omits all groups and tests when list-tests is "none"', () => {
      const report = getReport(results, {...DEFAULT_OPTIONS, listTests: 'none'})

      expect(report).not.toContain('mixed-group')
      expect(report).not.toContain('mixed-failing-test')
      expect(report).not.toContain('ungrouped-failing-test')
    })
  })

  describe('list-files parameter', () => {
    const results = [
      createTestResult('passing-file.spec.ts', 5, 0, 0),
      createTestResult('failing-file.spec.ts', 3, 2, 1),
      createTestResult('passing-with-skipped-file.spec.ts', 8, 0, 2)
    ]

    it('shows all files when list-files is "all"', () => {
      const report = getReport(results, {
        ...DEFAULT_OPTIONS,
        listFiles: 'all',
        listSuites: 'none',
        listTests: 'none'
      })

      expect(report).toContain('|Report|Passed|Failed|Skipped|Time|')
      expect(report).toContain('passing-file.spec.ts')
      expect(report).toContain('failing-file.spec.ts')
      expect(report).toContain('passing-with-skipped-file.spec.ts')
    })

    it('shows only failed files when list-files is "failed"', () => {
      const report = getReport(results, {
        ...DEFAULT_OPTIONS,
        listFiles: 'failed',
        listSuites: 'none',
        listTests: 'none'
      })

      expect(report).toContain('|Report|Passed|Failed|Skipped|Time|')
      expect(report).not.toContain('passing-file.spec.ts')
      expect(report).toContain('failing-file.spec.ts')
      expect(report).not.toContain('passing-with-skipped-file.spec.ts')
    })

    it('shows no file details when list-files is "none"', () => {
      const report = getReport(results, {
        ...DEFAULT_OPTIONS,
        listFiles: 'none',
        listSuites: 'none',
        listTests: 'none'
      })

      expect(report).toContain('![')
      expect(report).not.toContain('|Report|Passed|Failed|Skipped|Time|')
      expect(report).not.toContain('passing-file.spec.ts')
      expect(report).not.toContain('failing-file.spec.ts')
      expect(report).not.toContain('passing-with-skipped-file.spec.ts')
    })

    it('does not show an empty summary table when list-files is "none" and only-summary is enabled', () => {
      const report = getReport(results, {
        ...DEFAULT_OPTIONS,
        listFiles: 'none',
        listSuites: 'all',
        onlySummary: true,
        listTests: 'none'
      })

      expect(report).toContain('![')
      expect(report).not.toContain('|Report|Passed|Failed|Skipped|Time|')
      expect(report).not.toContain('passing-file.spec.ts')
      expect(report).not.toContain('failing-file.spec.ts')
      expect(report).not.toContain('passing-with-skipped-file.spec.ts')
    })

    it('works correctly with list-suites and list-tests when list-files is "failed"', () => {
      const report = getReport(results, {
        ...DEFAULT_OPTIONS,
        listFiles: 'failed',
        listSuites: 'all',
        listTests: 'all'
      })

      expect(report).toContain('|Report|Passed|Failed|Skipped|Time|')
      expect(report).not.toContain('passing-file.spec.ts')
      expect(report).toContain('failing-file.spec.ts')
      expect(report).not.toContain('passing-with-skipped-file.spec.ts')
      // Should show suite details for the failed file
      expect(report).toContain('test-suite')
    })

    it('filters correctly when all files pass and list-files is "failed"', () => {
      const allPassingResults = [
        createTestResult('passing-file-1.spec.ts', 5, 0, 0),
        createTestResult('passing-file-2.spec.ts', 8, 0, 2)
      ]

      const report = getReport(allPassingResults, {
        ...DEFAULT_OPTIONS,
        listFiles: 'failed',
        listSuites: 'all',
        listTests: 'none'
      })

      expect(report).not.toContain('passing-file-1.spec.ts')
      expect(report).not.toContain('passing-file-2.spec.ts')
      expect(report).toContain('![')
      expect(report).not.toContain('|Report|Passed|Failed|Skipped|Time|')
    })

    it('filters correctly when all files fail and list-files is "failed"', () => {
      const allFailingResults = [
        createTestResult('failing-file-1.spec.ts', 0, 5, 0),
        createTestResult('failing-file-2.spec.ts', 1, 2, 1)
      ]

      const report = getReport(allFailingResults, {
        ...DEFAULT_OPTIONS,
        listFiles: 'failed',
        listSuites: 'all',
        listTests: 'none'
      })

      expect(report).toContain('failing-file-1.spec.ts')
      expect(report).toContain('failing-file-2.spec.ts')
    })
  })

  describe('size limits and trimming (#654)', () => {
    it('does not trim small reports', () => {
      const results = [createTestResult('small.spec.ts', 3, 1, 0)]
      const report = getReport(results, DEFAULT_OPTIONS, '3 passed, 1 failed and 0 skipped ')
      expect(report).not.toContain('has been trimmed**')
      expect(getByteLength(report)).toBeLessThan(MAX_ACTIONS_SUMMARY_LENGTH)
    })

    it('keeps reports just below and at the size limit within budget', () => {
      const options: ReportOptions = {...DEFAULT_OPTIONS, useActionsSummary: false}
      const exactLine = 'a'.repeat(MAX_REPORT_LENGTH)
      // At exact limit without reserved bytes: fits without trimming
      expect(getByteLength(exactLine)).toBe(MAX_REPORT_LENGTH)

      // With reservedBytes > 0, trimming enforces the remaining budget strictly
      const lines = Array.from({length: 1000}, () => 'x'.repeat(100))
      const trimmed = trimReport(lines, options, 500)
      expect(trimmed).toContain('has been trimmed**')
      expect(getByteLength(trimmed)).toBeLessThanOrEqual(MAX_REPORT_LENGTH - 500)
    })

    it('trims reports exceeding check-run and actions-summary limits including shortSummary and reservedBytes', () => {
      const testCases: TestCaseResult[] = []
      const longName = 'failing-test-case-with-descriptive-name-'.repeat(4)
      for (let i = 0; i < 6000; i++) {
        testCases.push(
          new TestCaseResult(`${longName}-${i}`, 'failed', 10, {
            message: 'Expected true to be false',
            details: 'AssertionError: Expected true to be false'
          })
        )
      }
      const results = [
        new TestRunResult('huge-report.trx', [
          new TestSuiteResult('Suite A', [new TestGroupResult('Group 1', testCases.slice(0, 3000))]),
          new TestSuiteResult('Suite B', [new TestGroupResult('Group 2', testCases.slice(3000))])
        ])
      ]
      const shortSummary = '0 passed, 6000 failed and 0 skipped '

      // Check run limit (65535 bytes)
      const checkRunReport = getReport(results, {...DEFAULT_OPTIONS, useActionsSummary: false}, shortSummary)
      expect(checkRunReport).toContain('has been trimmed**')
      expect(checkRunReport).toContain(`## ${shortSummary}`)
      expect(getByteLength(checkRunReport)).toBeLessThanOrEqual(MAX_REPORT_LENGTH)

      // Actions summary limit (1048576 bytes) with reserved bytes for existing summary + trailing EOL
      const reservedBytes = 200000
      const actionsReport = getReport(
        results,
        {...DEFAULT_OPTIONS, useActionsSummary: true},
        shortSummary,
        reservedBytes
      )
      expect(actionsReport).toContain('has been trimmed**')
      expect(actionsReport).toContain(`## ${shortSummary}`)
      expect(getByteLength(actionsReport)).toBeLessThanOrEqual(MAX_ACTIONS_SUMMARY_LENGTH - reservedBytes)
    })

    it('accurately counts multibyte UTF-8 characters when trimming', () => {
      // Each emoji is 4 bytes in UTF-8, each CJK char is 3 bytes
      const multibyteLine = '❌ テスト失敗🔥'.repeat(10)
      const lines = Array.from({length: 500}, () => multibyteLine)
      const options: ReportOptions = {...DEFAULT_OPTIONS, useActionsSummary: false}

      const trimmed = trimReport(lines, options, 100)
      expect(trimmed).toContain('has been trimmed**')
      expect(getByteLength(trimmed)).toBeLessThanOrEqual(MAX_REPORT_LENGTH - 100)
    })

    it('closes open code blocks and details tags when trimming so markdown remains valid', () => {
      const options: ReportOptions = {
        ...DEFAULT_OPTIONS,
        useActionsSummary: false,
        collapsed: 'always'
      }
      const testCases = Array.from(
        {length: 1200},
        (_, i) => new TestCaseResult(`failing-test-with-a-very-long-name-${i}-${'x'.repeat(60)}`, 'failed', 10)
      )
      const results = [
        new TestRunResult('collapsed.xml', [new TestSuiteResult('Suite', [new TestGroupResult('Group', testCases)])])
      ]

      const report = getReport(results, options, '0 passed, 1200 failed and 0 skipped ')
      expect(report).toContain('has been trimmed**')
      expect(getByteLength(report)).toBeLessThanOrEqual(MAX_REPORT_LENGTH)

      // Code fences must be balanced (even number of ```)
      const fenceCount = report.split('\n').filter(line => line === '```').length
      expect(fenceCount % 2).toBe(0)

      // Open <details> must be closed with </details> followed by a blank line before the bold trim notice
      expect(report).toContain('<details><summary>Expand for details</summary>')
      expect(report).toContain('</details>\n\n**Report exceeded GitHub limit')
    })

    it('never splits a Markdown table mid-row when trimming', () => {
      const tableBlock = ['|Col1|Col2|', '|:--|:--|', '|row1|val1|', '|row2|val2|'].join('\n')
      const lines = ['# Header', tableBlock, 'x'.repeat(MAX_REPORT_LENGTH)]
      const options: ReportOptions = {...DEFAULT_OPTIONS, useActionsSummary: false}

      const trimmed = trimReport(lines, options)
      expect(trimmed).toContain('|row1|val1|\n|row2|val2|')
      expect(getByteLength(trimmed)).toBeLessThanOrEqual(MAX_REPORT_LENGTH)
    })

    it('returns empty string when reservedBytes leaves no room for even the trim notice', () => {
      const lines = ['line 1', 'line 2']
      const options: ReportOptions = {...DEFAULT_OPTIONS, useActionsSummary: false}
      const trimmed = trimReport(lines, options, MAX_REPORT_LENGTH - 10)
      expect(trimmed).toBe('')
    })
  })
})
