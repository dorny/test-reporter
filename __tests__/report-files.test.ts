import {partitionEmptyReports} from '../src/utils/report-files.js'
import {JavaJunitParser} from '../src/parsers/java-junit/java-junit-parser.js'

describe('partitionEmptyReports', () => {
  it('treats zero-byte files as empty', () => {
    const result = partitionEmptyReports([{file: 'test-results.xml', content: ''}])
    expect(result.empty).toEqual(['test-results.xml'])
    expect(result.nonEmpty).toEqual([])
  })

  it('treats whitespace-only files as empty', () => {
    const result = partitionEmptyReports([{file: 'ws.xml', content: ' \n\t\r\n '}])
    expect(result.empty).toEqual(['ws.xml'])
    expect(result.nonEmpty).toEqual([])
  })

  it('keeps files with content and preserves their order', () => {
    const a = {file: 'a.xml', content: '<testsuites/>'}
    const c = {file: 'c.xml', content: '\n<testsuite name="x"/>\n'}
    const result = partitionEmptyReports([a, {file: 'b.xml', content: ''}, c])
    expect(result.nonEmpty).toEqual([a, c])
    expect(result.empty).toEqual(['b.xml'])
  })

  it('returns empty lists for no files', () => {
    expect(partitionEmptyReports([])).toEqual({nonEmpty: [], empty: []})
  })

  // Regression test for https://github.com/dorny/test-reporter/issues/620:
  // the parser crashed with "Cannot read properties of null (reading 'testsuites')"
  // on an empty file, so the empty file must never reach it.
  it('filters out the empty file that crashes the java-junit parser', async () => {
    const parser = new JavaJunitParser({parseErrors: false, trackedFiles: []})
    await expect(parser.parse('test-results.xml', '')).rejects.toThrow(TypeError)

    const {nonEmpty} = partitionEmptyReports([{file: 'test-results.xml', content: ''}])
    const results = await Promise.all(nonEmpty.map(f => parser.parse(f.file, f.content)))
    expect(results).toEqual([])
  })
})
