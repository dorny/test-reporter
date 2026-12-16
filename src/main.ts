import * as core from '@actions/core'
import * as github from '@actions/github'
import {GitHub} from '@actions/github/lib/utils'
import {retry} from '@octokit/plugin-retry'
import {randomBytes} from 'node:crypto'
import {writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

import {ArtifactProvider} from './input-providers/artifact-provider.js'
import {LocalFileProvider} from './input-providers/local-file-provider.js'
import {FileContent} from './input-providers/input-provider.js'
import {ParseOptions, TestParser} from './test-parser.js'
import {TestRunResult} from './test-results.js'
import {getAnnotations} from './report/get-annotations.js'
import {getReport} from './report/get-report.js'

import {DartJsonParser} from './parsers/dart-json/dart-json-parser.js'
import {DotnetNunitParser} from './parsers/dotnet-nunit/dotnet-nunit-parser.js'
import {DotnetTrxParser} from './parsers/dotnet-trx/dotnet-trx-parser.js'
import {GolangJsonParser} from './parsers/golang-json/golang-json-parser.js'
import {JavaJunitParser} from './parsers/java-junit/java-junit-parser.js'
import {JestJunitParser} from './parsers/jest-junit/jest-junit-parser.js'
import {MochaJsonParser} from './parsers/mocha-json/mocha-json-parser.js'
import {PhpunitJunitParser} from './parsers/phpunit-junit/phpunit-junit-parser.js'
import {PythonXunitParser} from './parsers/python-xunit/python-xunit-parser.js'
import {RspecJsonParser} from './parsers/rspec-json/rspec-json-parser.js'
import {SwiftXunitParser} from './parsers/swift-xunit/swift-xunit-parser.js'
import {NetteTesterJunitParser} from './parsers/tester-junit/tester-junit-parser.js'
import {normalizeDirPath, normalizeFilePath} from './utils/path-utils.js'
import {getCheckRunContext} from './utils/github-utils.js'
import {retryOnNotFound} from './utils/retry-utils.js'
import {appendSummary} from './utils/summary-utils.js'
import {UnrealJsonParser} from './parsers/unreal-engine/unreal-json-parser.js'

async function main(): Promise<void> {
  try {
    const testReporter = new TestReporter()
    await testReporter.run()
  } catch (error) {
    if (error instanceof Error) core.setFailed(error)
    else core.setFailed(JSON.stringify(error))
  }
}

class TestReporter {
  readonly artifact = core.getInput('artifact', {required: false})
  readonly name = core.getInput('name', {required: true})
  readonly path = core.getInput('path', {required: true})
  readonly pathReplaceBackslashes = core.getInput('path-replace-backslashes', {required: false}) === 'true'
  readonly reporter = core.getInput('reporter', {required: true})
  readonly listSuites = core.getInput('list-suites', {required: true}) as 'all' | 'failed' | 'none'
  readonly listTests = core.getInput('list-tests', {required: true}) as 'all' | 'failed' | 'none'
  readonly listFiles = core.getInput('list-files', {required: true}) as 'all' | 'failed' | 'none'
  readonly tableSummaryInput = core.getInput('table-summary', {required: false})
  readonly detailsSummaryInput = core.getInput('details-summary', {required: false})
  readonly tableSummary = (this.tableSummaryInput || undefined) as 'all' | 'failed' | 'none' | undefined
  readonly detailsSummary = (this.detailsSummaryInput || undefined) as 'all' | 'failed' | 'none' | undefined
  readonly maxAnnotations = parseInt(core.getInput('max-annotations', {required: true}))
  readonly failOnError = core.getInput('fail-on-error', {required: true}) === 'true'
  readonly failOnEmpty = core.getInput('fail-on-empty', {required: true}) === 'true'
  readonly workDirInput = core.getInput('working-directory', {required: false})
  readonly onlySummary = core.getInput('only-summary', {required: false}) === 'true'
  readonly useActionsSummary = core.getInput('use-actions-summary', {required: false}) === 'true'
  readonly slugPrefix = `tr-${randomBytes(4).toString('hex')}-`
  readonly badgeTitle = core.getInput('badge-title', {required: false})
  readonly reportTitle = core.getInput('report-title', {required: false})
  readonly collapsed = core.getInput('collapsed', {required: false}) as 'auto' | 'always' | 'never'
  readonly token = core.getInput('token', {required: true})
  readonly octokit: InstanceType<typeof GitHub>
  readonly context = getCheckRunContext()

  constructor() {
    // Retry 5xx and 429 responses with the plugin defaults (#246).
    this.octokit = github.getOctokit(this.token, {}, retry)

    if (this.listSuites !== 'all' && this.listSuites !== 'failed' && this.listSuites !== 'none') {
      core.setFailed(`Input parameter 'list-suites' has invalid value`)
      return
    }

    if (this.listTests !== 'all' && this.listTests !== 'failed' && this.listTests !== 'none') {
      core.setFailed(`Input parameter 'list-tests' has invalid value`)
      return
    }

    if (this.listFiles !== 'all' && this.listFiles !== 'failed' && this.listFiles !== 'none') {
      core.setFailed(`Input parameter 'list-files' has invalid value`)
      return
    }

    if (
      this.tableSummary !== undefined &&
      this.tableSummary !== 'all' &&
      this.tableSummary !== 'failed' &&
      this.tableSummary !== 'none'
    ) {
      core.setFailed(`Input parameter 'table-summary' has invalid value`)
      return
    }

    if (
      this.detailsSummary !== undefined &&
      this.detailsSummary !== 'all' &&
      this.detailsSummary !== 'failed' &&
      this.detailsSummary !== 'none'
    ) {
      core.setFailed(`Input parameter 'details-summary' has invalid value`)
      return
    }

    if (this.collapsed !== 'auto' && this.collapsed !== 'always' && this.collapsed !== 'never') {
      core.setFailed(`Input parameter 'collapsed' has invalid value`)
      return
    }

    if (isNaN(this.maxAnnotations) || this.maxAnnotations < 0 || this.maxAnnotations > 50) {
      core.setFailed(`Input parameter 'max-annotations' has invalid value`)
      return
    }
  }

  async run(): Promise<void> {
    if (this.workDirInput) {
      core.info(`Changing directory to '${this.workDirInput}'`)
      process.chdir(this.workDirInput)
    }

    core.info(`Check runs will be created with SHA=${this.context.sha}`)

    // Split path pattern by ',' and optionally convert all backslashes to forward slashes
    // fast-glob (micromatch) always interprets backslashes as escape characters instead of directory separators
    const pathsList = this.path.split(',')
    const pattern = this.pathReplaceBackslashes ? pathsList.map(normalizeFilePath) : pathsList

    const inputProvider = this.artifact
      ? new ArtifactProvider(
          this.octokit,
          this.artifact,
          this.name,
          pattern,
          this.context.sha,
          this.context.runId,
          this.token
        )
      : new LocalFileProvider(this.name, pattern)

    const parseErrors = this.maxAnnotations > 0
    const trackedFiles = parseErrors ? await inputProvider.listTrackedFiles() : []
    const workDir = this.artifact ? undefined : normalizeDirPath(process.cwd(), true)

    if (parseErrors) core.info(`Found ${trackedFiles.length} files tracked by GitHub`)

    const options: ParseOptions = {
      workDir,
      trackedFiles,
      parseErrors
    }

    core.info(`Using test report parser '${this.reporter}'`)
    const parser = this.getParser(this.reporter, options)

    const results: TestRunResult[] = []
    const input = await inputProvider.load()
    for (const [reportName, files] of Object.entries(input)) {
      try {
        core.startGroup(`Creating test report ${reportName}`)
        const tr = await this.createReport(parser, reportName, files)
        results.push(...tr)
      } finally {
        core.endGroup()
      }
    }

    const isFailed = results.some(tr => tr.result === 'failed')
    const conclusion = isFailed ? 'failure' : 'success'
    const passed = results.reduce((sum, tr) => sum + tr.passed, 0)
    const failed = results.reduce((sum, tr) => sum + tr.failed, 0)
    const skipped = results.reduce((sum, tr) => sum + tr.skipped, 0)
    const time = results.reduce((sum, tr) => sum + tr.time, 0)

    core.setOutput('conclusion', conclusion)
    core.setOutput('passed', passed)
    core.setOutput('failed', failed)
    core.setOutput('skipped', skipped)
    core.setOutput('time', time)
    core.setOutput('slug_prefix', this.slugPrefix)

    if (this.failOnError && isFailed) {
      core.setFailed(`Failed test were found and 'fail-on-error' option is set to ${this.failOnError}`)
      return
    }

    if (results.length === 0 && this.failOnEmpty) {
      core.setFailed(`No test report files were found`)
      return
    }
  }

  async createReport(parser: TestParser, name: string, files: FileContent[]): Promise<TestRunResult[]> {
    if (files.length === 0) {
      core.warning(`No file matches path ${this.path}`)
      return []
    }

    core.info(`Processing test results for check run ${name}`)
    const results: TestRunResult[] = []
    for (const {file, content} of files) {
      try {
        const tr = await parser.parse(file, content)
        results.push(tr)
      } catch (error) {
        core.error(`Processing test results from ${file} failed`)
        throw error
      }
    }

    const {
      listSuites,
      listTests,
      slugPrefix,
      listFiles,
      onlySummary,
      useActionsSummary,
      badgeTitle,
      reportTitle,
      collapsed,
      tableSummary,
      detailsSummary
    } = this

    const passed = results.reduce((sum, tr) => sum + tr.passed, 0)
    const failed = results.reduce((sum, tr) => sum + tr.failed, 0)
    const skipped = results.reduce((sum, tr) => sum + tr.skipped, 0)
    const shortSummary = `${passed} passed, ${failed} failed and ${skipped} skipped `

    let baseUrl = ''
    if (this.useActionsSummary) {
      const summary = getReport(
        results,
        {
          name,
          listSuites,
          listTests,
          slugPrefix,
          listFiles,
          baseUrl,
          onlySummary,
          useActionsSummary,
          badgeTitle,
          reportTitle,
          collapsed,
          tableSummary,
          detailsSummary
        },
        shortSummary
      )

      core.info('Summary content:')
      core.info(summary)
      this.writeSummaryFile(summary)
      await appendSummary(summary)
    } else {
      core.info(`Creating check run ${name}`)
      const createResp = await this.octokit.rest.checks.create({
        head_sha: this.context.sha,
        name,
        status: 'in_progress',
        output: {
          title: name,
          summary: ''
        },
        ...github.context.repo
      })

      core.info(`Created check run ${createResp.data.id}`)
      core.info('Creating report summary')
      baseUrl = createResp.data.html_url as string
      const summary = getReport(results, {
        name,
        listSuites,
        listTests,
        slugPrefix,
        listFiles,
        baseUrl,
        onlySummary,
        useActionsSummary,
        badgeTitle,
        reportTitle,
        collapsed,
        tableSummary,
        detailsSummary
      })

      core.info('Creating annotations')
      const annotations = getAnnotations(results, this.maxAnnotations)
      this.writeSummaryFile(summary)

      const isFailed = this.failOnError && results.some(tr => tr.result === 'failed')
      const conclusion = isFailed ? 'failure' : 'success'

      core.info(`Updating check run conclusion (${conclusion}) and output`)
      // The check run was just created, so a 404 here means GitHub has not caught up yet (#866).
      const resp = await retryOnNotFound(async () =>
        this.octokit.rest.checks.update({
          check_run_id: createResp.data.id,
          conclusion,
          status: 'completed',
          output: {
            title: shortSummary,
            summary,
            annotations
          },
          ...github.context.repo
        })
      )
      core.info(`Check run create response: ${resp.status}`)
      core.info(`Check run URL: ${resp.data.url}`)
      core.info(`Check run HTML: ${resp.data.html_url}`)
      core.setOutput('url', resp.data.url)
      core.setOutput('url_html', resp.data.html_url)
    }

    return results
  }

  writeSummaryFile(summary: string): void {
    const dir = process.env.RUNNER_TEMP || tmpdir()
    const file = join(dir, `test-reporter-summary-${randomBytes(8).toString('hex')}.md`)
    writeFileSync(file, summary)
    core.info(`Summary written to ${file}`)
    core.setOutput('summary_file', file)
  }

  getParser(reporter: string, options: ParseOptions): TestParser {
    switch (reporter) {
      case 'dart-json':
        return new DartJsonParser(options, 'dart')
      case 'dotnet-nunit':
        return new DotnetNunitParser(options)
      case 'dotnet-trx':
        return new DotnetTrxParser(options)
      case 'golang-json':
        return new GolangJsonParser(options)
      case 'flutter-json':
        return new DartJsonParser(options, 'flutter')
      case 'java-junit':
        return new JavaJunitParser(options)
      case 'jest-junit':
        return new JestJunitParser(options)
      case 'mocha-json':
        return new MochaJsonParser(options)
      case 'phpunit-junit':
        return new PhpunitJunitParser(options)
      case 'python-xunit':
        return new PythonXunitParser(options)
      case 'rspec-json':
        return new RspecJsonParser(options)
      case 'swift-xunit':
        return new SwiftXunitParser(options)
      case 'tester-junit':
        return new NetteTesterJunitParser(options)
      case 'unreal-json':
        return new UnrealJsonParser(options)
      default:
        throw new Error(`Input variable 'reporter' is set to invalid value '${reporter}'`)
    }
  }
}

main()
