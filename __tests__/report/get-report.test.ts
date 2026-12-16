import {DEFAULT_OPTIONS, getBadge, getReport, ReportOptions} from '../../src/report/get-report.js'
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

  describe('table-summary and details-summary parameters (#670)', () => {
    function createMultiSuiteRun(): TestRunResult[] {
      const passingSuite = new TestSuiteResult('passing-suite', [
        new TestGroupResult('pass-group', [
          new TestCaseResult('pass-1', 'success', 10),
          new TestCaseResult('skip-1', 'skipped', 0)
        ])
      ])
      const failingSuite = new TestSuiteResult('failing-suite', [
        new TestGroupResult('mixed-group', [
          new TestCaseResult('pass-2', 'success', 15),
          new TestCaseResult('fail-1', 'failed', 20, {message: 'Boom', details: 'Error: Boom'}),
          new TestCaseResult('skip-2', 'skipped', 0)
        ])
      ])

      return [
        new TestRunResult('all-pass.xml', [passingSuite]),
        new TestRunResult('mixed-results.xml', [passingSuite, failingSuite])
      ]
    }

    it('table-summary="failed" filters report and suite tables to failed entries without altering badge counts', () => {
      const runs = createMultiSuiteRun()
      const report = getReport(runs, {
        ...DEFAULT_OPTIONS,
        tableSummary: 'failed',
        detailsSummary: 'all'
      })

      // Badge still reflects total counts across all runs (3 passed, 1 failed, 3 skipped)
      expect(report).toContain('3%20passed%2C%201%20failed%2C%203%20skipped-critical')
      // Top-level table only lists the failed file
      expect(report).toContain('|Report|Passed|Failed|Skipped|Time|')
      expect(report).toContain('|[mixed-results.xml]')
      expect(report).not.toContain('|[all-pass.xml]')
      // Suite table only lists the failed suite and links to its matching detail anchor (r1s0 vs r1s1)
      expect(report).toContain('|[failing-suite](#user-content-r1s0)|')
      expect(report).toContain('<a id="user-content-r1s0" href="#user-content-r1s0">failing-suite</a>')
      expect(report).not.toContain('|[passing-suite]')
    })

    it('keeps suite table anchor links aligned with detail headings when passing suites sort before failing suites', () => {
      const alphaPassing = new TestSuiteResult('alpha-passing', [
        new TestGroupResult('g', [new TestCaseResult('ok', 'success', 5)])
      ])
      const zetaFailing = new TestSuiteResult('zeta-failing', [
        new TestGroupResult('g', [new TestCaseResult('bad', 'failed', 5, {message: 'err', details: 'err'})])
      ])
      const runs = [new TestRunResult('run.xml', [alphaPassing, zetaFailing])]

      const report = getReport(runs, {
        ...DEFAULT_OPTIONS,
        tableSummary: 'failed',
        detailsSummary: 'all'
      })

      // alpha-passing is r0s0, zeta-failing is r0s1 — suite table link MUST point to r0s1
      expect(report).toContain('|[zeta-failing](#user-content-r0s1)|')
      expect(report).toContain('<a id="user-content-r0s1" href="#user-content-r0s1">zeta-failing</a>')
    })

    it('table-summary="none" omits both report and suite tables while keeping details when details-summary="failed"', () => {
      const runs = createMultiSuiteRun()
      const report = getReport(runs, {
        ...DEFAULT_OPTIONS,
        tableSummary: 'none',
        detailsSummary: 'failed'
      })

      expect(report).not.toContain('|Report|Passed|Failed|Skipped|Time|')
      expect(report).not.toContain('|Test suite|Passed|Failed|Skipped|Time|')
      expect(report).toContain('failing-suite')
      expect(report).toContain('fail-1')
      expect(report).not.toContain('pass-1')
      expect(report).not.toContain('pass-2')
      expect(report).not.toContain('skip-1')
      expect(report).toContain('3%20passed%2C%201%20failed%2C%203%20skipped-critical')
    })

    it('details-summary="none" omits detailed suite/test sections while keeping summary table', () => {
      const runs = createMultiSuiteRun()
      const report = getReport(runs, {
        ...DEFAULT_OPTIONS,
        tableSummary: 'failed',
        detailsSummary: 'none'
      })

      expect(report).toContain('|Report|Passed|Failed|Skipped|Time|')
      expect(report).toContain('mixed-results.xml')
      expect(report).not.toContain('all-pass.xml')
      expect(report).not.toContain('|Test suite|Passed|Failed|Skipped|Time|')
      expect(report).not.toContain('fail-1')
    })

    it('table-summary="all" and details-summary="failed" shows full table with failed-only details', () => {
      const runs = createMultiSuiteRun()
      const report = getReport(runs, {
        ...DEFAULT_OPTIONS,
        tableSummary: 'all',
        detailsSummary: 'failed'
      })

      expect(report).toContain('|[all-pass.xml]')
      expect(report).toContain('|[mixed-results.xml]')
      expect(report).toContain('fail-1')
      expect(report).not.toContain('pass-2')
    })

    it('handles empty reports cleanly with table-summary and details-summary', () => {
      const emptyRuns = [new TestRunResult('empty.xml', [])]
      const report = getReport(emptyRuns, {
        ...DEFAULT_OPTIONS,
        tableSummary: 'failed',
        detailsSummary: 'failed'
      })

      expect(report).toContain('none-yellow')
      expect(report).not.toContain('|Report|Passed|Failed|Skipped|Time|')
    })

    it('keeps large multi-file reports concise when table-summary="failed" and details-summary="failed"', () => {
      const runs: TestRunResult[] = []
      for (let i = 0; i < 1000; i++) {
        runs.push(createTestResult(`passing-file-${i}.xml`, 5, 0, 0))
      }
      runs.push(createTestResult('one-failing-file.xml', 4, 1, 0))

      const report = getReport(runs, {
        ...DEFAULT_OPTIONS,
        tableSummary: 'failed',
        detailsSummary: 'failed'
      })

      expect(report).toContain('5004%20passed%2C%201%20failed-critical')
      expect(report).toContain('one-failing-file.xml')
      expect(report).not.toContain('passing-file-0.xml')
      expect(report).not.toContain('has been trimmed**')
    })
  })
})
