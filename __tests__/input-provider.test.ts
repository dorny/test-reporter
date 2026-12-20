import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import {fileURLToPath} from 'url'

import {LocalFileProvider} from '../src/input-providers/local-file-provider.js'
import {normalizeGlobPattern} from '../src/utils/path-utils.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

describe('normalizeGlobPattern (#532)', () => {
  it('converts Windows backslashes automatically on win32', () => {
    expect(normalizeGlobPattern('D:\\a\\web\\web\\TestResults\\*.trx', false, 'win32')).toBe(
      'D:/a/web/web/TestResults/*.trx'
    )
    expect(normalizeGlobPattern('**\\*.trx', false, 'win32')).toBe('**/*.trx')
    expect(normalizeGlobPattern('.\\**\\*.trx', false, 'win32')).toBe('./**/*.trx')
  })

  it('converts Windows drive-letter paths even on non-Windows platforms', () => {
    expect(normalizeGlobPattern('D:\\a\\web\\web\\TestResults\\*.trx', false, 'linux')).toBe(
      'D:/a/web/web/TestResults/*.trx'
    )
    expect(normalizeGlobPattern('c:\\Temp\\SampleTestResults\\*.trx', false, 'darwin')).toBe(
      'c:/Temp/SampleTestResults/*.trx'
    )
  })

  it('preserves POSIX backslash escapes on Unix when replaceBackslashes is false', () => {
    expect(normalizeGlobPattern('reports/test\\[1\\].trx', false, 'linux')).toBe('reports/test\\[1\\].trx')
  })

  it('converts backslashes on Unix when replaceBackslashes is true and trims whitespace', () => {
    expect(normalizeGlobPattern('  TestResults\\*.trx  ', true, 'linux')).toBe('TestResults/*.trx')
    expect(normalizeGlobPattern('  **/*.trx  ', false, 'linux')).toBe('**/*.trx')
  })
})

describe('LocalFileProvider', () => {
  it('decodes a BOM-bearing report before returning file content', async () => {
    const fixturePath = path.join(__dirname, 'fixtures', 'unreal-engine', 'unreal-test-report.json')
    const provider = new LocalFileProvider('reports', [fixturePath])

    const reports = await provider.load()
    const content = reports.reports[0].content

    expect(content.charCodeAt(0)).not.toBe(0xfeff)
    expect(JSON.parse(content).tests).toBeInstanceOf(Array)
  })

  describe('file discovery for Windows and POSIX patterns (#532)', () => {
    let tempDir: string
    let originalCwd: string

    beforeEach(() => {
      originalCwd = process.cwd()
      tempDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tr-532-')))
    })

    afterEach(() => {
      process.chdir(originalCwd)
      fs.rmSync(tempDir, {recursive: true, force: true})
    })

    it('discovers nested .trx files with relative, dot-relative, and backslash patterns', async () => {
      const trx1 = path.join(tempDir, 'TestResults', 'Website.trx')
      const trx2 = path.join(tempDir, 'sub', 'TestResults', 'Api.trx')
      fs.mkdirSync(path.dirname(trx1), {recursive: true})
      fs.mkdirSync(path.dirname(trx2), {recursive: true})
      fs.writeFileSync(trx1, '<TestRun/>')
      fs.writeFileSync(trx2, '<TestRun/>')

      process.chdir(tempDir)

      const recursive = await new LocalFileProvider('r', ['**/*.trx']).load()
      expect(recursive.r).toHaveLength(2)

      const dotRelative = await new LocalFileProvider('r', ['./**/*.trx']).load()
      expect(dotRelative.r).toHaveLength(2)

      const backslashPattern = await new LocalFileProvider('r', ['TestResults\\*.trx'], true).load()
      expect(backslashPattern.r).toHaveLength(1)
      expect(backslashPattern.r[0].file).toContain('Website.trx')

      const backslashRecursive = await new LocalFileProvider('r', ['**\\*.trx'], true).load()
      expect(backslashRecursive.r).toHaveLength(2)
    })

    it('discovers files by absolute path including directories with glob metacharacters', async () => {
      const specialDir = path.join(tempDir, 'build (x86)', 'run [1]', 'TestResults')
      const trxPath = path.join(specialDir, 'Website.trx')
      fs.mkdirSync(specialDir, {recursive: true})
      fs.writeFileSync(trxPath, '<TestRun/>')

      const loaded = await new LocalFileProvider('r', [trxPath]).load()
      expect(loaded.r).toHaveLength(1)
      expect(loaded.r[0].content).toBe('<TestRun/>')

      process.chdir(tempDir)
      const backslashLiteral = await new LocalFileProvider(
        'r',
        ['build (x86)\\run [1]\\TestResults\\Website.trx'],
        true
      ).load()
      expect(backslashLiteral.r).toHaveLength(1)
    })

    it('discovers .trx files inside directories with spaces', async () => {
      const spacedDir = path.join(tempDir, 'My Test Results', 'Run 01')
      const trxPath = path.join(spacedDir, 'Website Report.trx')
      fs.mkdirSync(spacedDir, {recursive: true})
      fs.writeFileSync(trxPath, '<TestRun/>')

      process.chdir(tempDir)
      const loaded = await new LocalFileProvider('r', ['My Test Results/**/*.trx']).load()
      expect(loaded.r).toHaveLength(1)
      expect(loaded.r[0].file).toContain('Website Report.trx')
    })

    it('trims whitespace around patterns and deduplicates overlapping matches', async () => {
      const trx = path.join(tempDir, 'TestResults', 'Website.trx')
      fs.mkdirSync(path.dirname(trx), {recursive: true})
      fs.writeFileSync(trx, '<TestRun/>')

      process.chdir(tempDir)

      const loaded = await new LocalFileProvider('r', ['  TestResults/*.trx  ', ' **/*.trx ']).load()
      expect(loaded.r).toHaveLength(1)
    })
  })
})
