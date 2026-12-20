import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

import {TestReporter} from '../../src/main.js'
import {ExecOutputFn, listFiles} from '../../src/utils/git.js'

const SAMPLE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites time="0.1">
  <testsuite name="SampleSuite" tests="1" failures="0" time="0.1">
    <testcase classname="SampleSuite" name="passes" time="0.1"/>
  </testsuite>
</testsuites>
`

describe('git tracked files discovery (#574)', () => {
  async function captureStdout<T>(fn: () => Promise<T>): Promise<{result: T; lines: string[]; warnings: string[]}> {
    const chunks: string[] = []
    const origWrite = process.stdout.write.bind(process.stdout)
    process.stdout.write = ((chunk: string | Uint8Array) => {
      chunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'))
      return true
    }) as typeof process.stdout.write

    try {
      const result = await fn()
      const lines = chunks.join('').split(/\r?\n/)
      const warnings = lines.filter(l => l.startsWith('::warning::'))
      return {result, lines, warnings}
    } finally {
      process.stdout.write = origWrite
    }
  }

  it('returns parsed tracked files when git is available', async () => {
    const mockExec: ExecOutputFn = async () => ({
      exitCode: 0,
      stdout: 'src/main.ts\u0000README.md\u0000__tests__/a.test.ts\u0000',
      stderr: ''
    })

    const {result, warnings} = await captureStdout(() => listFiles(mockExec))

    expect(result).toEqual(['src/main.ts', 'README.md', '__tests__/a.test.ts'])
    expect(warnings).toEqual([])
  })

  it('returns empty list without warnings when git repository has no tracked files', async () => {
    const mockExec: ExecOutputFn = async () => ({
      exitCode: 0,
      stdout: '',
      stderr: ''
    })

    const {result, warnings} = await captureStdout(() => listFiles(mockExec))

    expect(result).toEqual([])
    expect(warnings).toEqual([])
  })

  it('emits a clear warning and returns empty list when git executable is missing', async () => {
    const mockExec: ExecOutputFn = async () => {
      throw new Error(
        'Unable to locate executable file: git. Please verify either the file path exists or the file can be found within a directory specified by the PATH environment variable.'
      )
    }

    const {result, warnings} = await captureStdout(() => listFiles(mockExec))

    expect(result).toEqual([])
    expect(warnings).toContainEqual(expect.stringContaining('Unable to locate git executable'))
  })

  it('emits a clear warning and returns empty list when git command fails', async () => {
    const mockExec: ExecOutputFn = async () => {
      throw new Error("The process '/usr/bin/git' failed with exit code 128")
    }

    const {result, warnings} = await captureStdout(() => listFiles(mockExec))

    expect(result).toEqual([])
    expect(warnings).toContainEqual(expect.stringContaining('Failed to list git tracked files'))
    expect(warnings).toContainEqual(expect.stringContaining('exit code 128'))
  })

  describe('TestReporter without git on PATH', () => {
    let suiteDir: string
    let tempDir: string
    let summaryFile: string
    let outputFile: string
    const savedEnv: Record<string, string | undefined> = {}

    const envKeys = [
      'PATH',
      'GITHUB_SHA',
      'GITHUB_RUN_ID',
      'GITHUB_REPOSITORY',
      'GITHUB_STEP_SUMMARY',
      'GITHUB_OUTPUT',
      'RUNNER_TEMP',
      'INPUT_NAME',
      'INPUT_PATH',
      'INPUT_REPORTER',
      'INPUT_LIST-SUITES',
      'INPUT_LIST-TESTS',
      'INPUT_LIST-FILES',
      'INPUT_MAX-ANNOTATIONS',
      'INPUT_FAIL-ON-ERROR',
      'INPUT_FAIL-ON-EMPTY',
      'INPUT_ONLY-SUMMARY',
      'INPUT_USE-ACTIONS-SUMMARY',
      'INPUT_BADGE-TITLE',
      'INPUT_REPORT-TITLE',
      'INPUT_COLLAPSED',
      'INPUT_TOKEN',
      'INPUT_ARTIFACT',
      'INPUT_WORKING-DIRECTORY',
      'INPUT_PATH-REPLACE-BACKSLASHES'
    ]

    beforeAll(() => {
      suiteDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-574-summary-'))
      summaryFile = path.join(suiteDir, 'summary.md')
      fs.writeFileSync(summaryFile, '')
    })

    afterAll(() => {
      fs.rmSync(suiteDir, {recursive: true, force: true})
    })

    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-574-'))
      outputFile = path.join(tempDir, 'github-output.txt')
      fs.writeFileSync(summaryFile, '')
      fs.writeFileSync(outputFile, '')
      for (const key of envKeys) {
        savedEnv[key] = process.env[key]
      }
    })

    afterEach(() => {
      process.exitCode = undefined
      for (const key of envKeys) {
        if (savedEnv[key] === undefined) {
          delete process.env[key]
        } else {
          process.env[key] = savedEnv[key]
        }
      }
      fs.rmSync(tempDir, {recursive: true, force: true})
    })

    it.each([
      ['max-annotations: 0', '0'],
      ['max-annotations: 10 with use-actions-summary: true', '10']
    ])('succeeds without git on PATH when %s', async (_, maxAnnotations) => {
      const xmlFile = path.join(tempDir, 'report.xml')
      fs.writeFileSync(xmlFile, SAMPLE_XML)

      // Simulate a container with no git binary available on PATH
      process.env.PATH = ''
      process.env.GITHUB_SHA = 'deadbeef'
      process.env.GITHUB_RUN_ID = '1'
      process.env.GITHUB_REPOSITORY = 'owner/repo'
      process.env.GITHUB_STEP_SUMMARY = summaryFile
      process.env.GITHUB_OUTPUT = outputFile
      process.env.RUNNER_TEMP = tempDir

      const inputs: Record<string, string> = {
        name: 'No Git Report',
        path: xmlFile,
        reporter: 'java-junit',
        'list-suites': 'all',
        'list-tests': 'all',
        'list-files': 'all',
        'max-annotations': maxAnnotations,
        'fail-on-error': 'true',
        'fail-on-empty': 'true',
        'only-summary': 'false',
        'use-actions-summary': 'true',
        'badge-title': 'tests',
        'report-title': '',
        collapsed: 'auto',
        token: 'test-token',
        artifact: '',
        'working-directory': '',
        'path-replace-backslashes': 'false'
      }
      for (const [k, v] of Object.entries(inputs)) {
        process.env[`INPUT_${k.toUpperCase()}`] = v
      }

      const {lines} = await captureStdout(() => new TestReporter().run())
      const errors = lines.filter(l => l.startsWith('::error::'))
      expect(errors).toEqual([])
      expect(process.exitCode).toBeUndefined()
      expect(fs.readFileSync(summaryFile, 'utf8')).toContain('1 passed')
    })
  })
})
