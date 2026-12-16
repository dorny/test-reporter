import {execFileSync} from 'node:child_process'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

import {LocalFileProvider} from '../src/input-providers/local-file-provider.js'
import {DotnetTrxParser} from '../src/parsers/dotnet-trx/dotnet-trx-parser.js'
import {getAnnotations} from '../src/report/get-annotations.js'
import {getRepositoryRoot} from '../src/utils/git.js'
import {normalizeDirPath} from '../src/utils/path-utils.js'

function buildTrx(stackTraceFile: string, line: number): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<TestRun id="1" name="monorepo" xmlns="http://microsoft.com/schemas/VisualStudio/TeamTest/2010">
  <Times start="2026-12-16T10:00:00.0000000+00:00" finish="2026-12-16T10:00:01.0000000+00:00" />
  <Results>
    <UnitTestResult testId="t1" testName="Process_InvalidInput_Fails" duration="00:00:00.1000000" outcome="Failed">
      <Output>
        <ErrorInfo>
          <Message>Assert.Equal() Failure</Message>
          <StackTrace>   at My.UnitTests.Processors.ConfigurationProcessorTests.Process_InvalidInput_Fails() in ${stackTraceFile}:line ${line}</StackTrace>
        </ErrorInfo>
      </Output>
    </UnitTestResult>
  </Results>
  <TestDefinitions>
    <UnitTest name="Process_InvalidInput_Fails" id="t1">
      <TestMethod className="My.UnitTests.Processors.ConfigurationProcessorTests" name="Process_InvalidInput_Fails" />
    </UnitTest>
  </TestDefinitions>
</TestRun>`
}

describe('working-directory annotation paths (#555)', () => {
  let repoDir: string
  let originalCwd: string

  beforeEach(() => {
    originalCwd = process.cwd()
    repoDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tr-555-repo-')))
    execFileSync('git', ['init'], {cwd: repoDir, stdio: 'ignore'})
    execFileSync('git', ['config', 'user.email', 'test@example.com'], {cwd: repoDir, stdio: 'ignore'})
    execFileSync('git', ['config', 'user.name', 'Test User'], {cwd: repoDir, stdio: 'ignore'})
  })

  afterEach(() => {
    process.chdir(originalCwd)
    fs.rmSync(repoDir, {recursive: true, force: true})
  })

  it('produces repository-root-relative annotation paths when chdir into a monorepo working-directory', async () => {
    const relTestFile = 'src/Applications/Configurations/My.UnitTests/Processors/ConfigurationProcessorTests.cs'
    const absTestFile = path.join(repoDir, relTestFile)
    const workSubDir = path.join(repoDir, 'src/Applications/Configurations')
    const trxPath = path.join(workSubDir, 'TestResults', 'results.trx')

    fs.mkdirSync(path.dirname(absTestFile), {recursive: true})
    fs.mkdirSync(path.dirname(trxPath), {recursive: true})
    fs.writeFileSync(absTestFile, '// test source\n')
    fs.writeFileSync(trxPath, buildTrx(absTestFile, 42))

    execFileSync('git', ['add', relTestFile], {cwd: repoDir, stdio: 'ignore'})

    // Simulate TestReporter changing into working-directory: src/Applications/Configurations
    process.chdir(workSubDir)

    const repoRoot = await getRepositoryRoot()
    expect(repoRoot).toBeDefined()
    expect(fs.realpathSync(repoRoot!)).toBe(repoDir)

    const provider = new LocalFileProvider('Report', ['**/*.trx'], repoRoot)
    const trackedFiles = await provider.listTrackedFiles()
    expect(trackedFiles).toContain(relTestFile)

    const loaded = await provider.load()
    const files = loaded['Report']
    expect(files).toHaveLength(1)

    const workDir = normalizeDirPath(repoRoot!, true)
    const parser = new DotnetTrxParser({parseErrors: true, workDir, trackedFiles})
    const result = await parser.parse(files[0].file, files[0].content)
    const annotations = getAnnotations([result], 10)

    expect(annotations).toHaveLength(1)
    expect(annotations[0].path).toBe(relTestFile)
    expect(annotations[0].start_line).toBe(42)
  })

  it('handles paths containing spaces inside nested working directories', async () => {
    const relTestFile = 'src/My App/Unit Tests/Configuration Processor Tests.cs'
    const absTestFile = path.join(repoDir, relTestFile)
    const workSubDir = path.join(repoDir, 'src/My App')

    fs.mkdirSync(path.dirname(absTestFile), {recursive: true})
    fs.writeFileSync(absTestFile, '// test source\n')
    execFileSync('git', ['add', relTestFile], {cwd: repoDir, stdio: 'ignore'})

    process.chdir(workSubDir)
    const repoRoot = await getRepositoryRoot()
    const provider = new LocalFileProvider('Report', ['**/*.trx'], repoRoot)
    const trackedFiles = await provider.listTrackedFiles()
    expect(trackedFiles).toContain(relTestFile)

    const parser = new DotnetTrxParser({
      parseErrors: true,
      workDir: normalizeDirPath(repoRoot!, true),
      trackedFiles
    })
    const result = await parser.parse('TestResults/out.trx', buildTrx(absTestFile, 17))
    const annotations = getAnnotations([result], 10)

    expect(annotations).toHaveLength(1)
    expect(annotations[0].path).toBe(relTestFile)
    expect(annotations[0].start_line).toBe(17)
  })

  it('resolves Windows-style stack trace paths against repository-root workDir', async () => {
    const relTestFile = 'src/Applications/Configurations/My.UnitTests/Processors/ConfigurationProcessorTests.cs'
    const windowsStackPath =
      'D:\\a\\monorepo\\monorepo\\src\\Applications\\Configurations\\My.UnitTests\\Processors\\ConfigurationProcessorTests.cs'

    const parser = new DotnetTrxParser({
      parseErrors: true,
      workDir: normalizeDirPath('D:\\a\\monorepo\\monorepo', true),
      trackedFiles: [relTestFile]
    })
    const result = await parser.parse('TestResults/win.trx', buildTrx(windowsStackPath, 91))
    const annotations = getAnnotations([result], 10)

    expect(annotations).toHaveLength(1)
    expect(annotations[0].path).toBe(relTestFile)
    expect(annotations[0].start_line).toBe(91)
  })

  it('preserves existing behavior when working-directory is omitted (running from repo root)', async () => {
    const relTestFile = 'tests/UnitTests/SampleTests.cs'
    const absTestFile = path.join(repoDir, relTestFile)

    fs.mkdirSync(path.dirname(absTestFile), {recursive: true})
    fs.writeFileSync(absTestFile, '// root test\n')
    execFileSync('git', ['add', relTestFile], {cwd: repoDir, stdio: 'ignore'})

    process.chdir(repoDir)
    const repoRoot = await getRepositoryRoot()
    const provider = new LocalFileProvider('Report', ['**/*.trx'], repoRoot)
    const trackedFiles = await provider.listTrackedFiles()
    expect(trackedFiles).toContain(relTestFile)

    const parser = new DotnetTrxParser({
      parseErrors: true,
      workDir: normalizeDirPath(repoRoot!, true),
      trackedFiles
    })
    const result = await parser.parse('TestResults/root.trx', buildTrx(absTestFile, 8))
    const annotations = getAnnotations([result], 10)

    expect(annotations).toHaveLength(1)
    expect(annotations[0].path).toBe(relTestFile)
    expect(annotations[0].start_line).toBe(8)
  })

  it('links annotations to shared files outside working-directory in the same repository', async () => {
    const sharedFile = 'src/Shared/ValidationHelper.cs'
    const absSharedFile = path.join(repoDir, sharedFile)
    const workSubDir = path.join(repoDir, 'src/Applications/Configurations')

    fs.mkdirSync(path.dirname(absSharedFile), {recursive: true})
    fs.mkdirSync(workSubDir, {recursive: true})
    fs.writeFileSync(absSharedFile, '// shared helper\n')
    execFileSync('git', ['add', sharedFile], {cwd: repoDir, stdio: 'ignore'})

    process.chdir(workSubDir)
    const repoRoot = await getRepositoryRoot()
    const provider = new LocalFileProvider('Report', ['**/*.trx'], repoRoot)
    const trackedFiles = await provider.listTrackedFiles()
    expect(trackedFiles).toContain(sharedFile)

    const parser = new DotnetTrxParser({
      parseErrors: true,
      workDir: normalizeDirPath(repoRoot!, true),
      trackedFiles
    })
    const result = await parser.parse('TestResults/shared.trx', buildTrx(absSharedFile, 55))
    const annotations = getAnnotations([result], 10)

    expect(annotations).toHaveLength(1)
    expect(annotations[0].path).toBe(sharedFile)
    expect(annotations[0].start_line).toBe(55)
  })
})
