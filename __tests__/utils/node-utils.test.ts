import {getExceptionSource} from '../../src/utils/node-utils.js'

describe('getExceptionSource', () => {
  const trackedFiles = ['test/a.test.js']
  const getRelativePath = (file: string): string => file.replace(/^(C:)?\/repo\//, '')

  it.each([
    ['a named function', 'at Context.<anonymous> (/repo/test/a.test.js:5:11)'],
    ['an anonymous function', 'at /repo/test/a.test.js:5:11'],
    ['an anonymous async function', 'at async /repo/test/a.test.js:5:11'],
    ['an ES module', 'at Context.<anonymous> (file:///repo/test/a.test.js:5:11)'],
    ['an anonymous function in an ES module', 'at file:///repo/test/a.test.js:5:11'],
    ['an ES module on Windows', 'at file:///C:/repo/test/a.test.js:5:11']
  ])('finds the source in a frame of %s', (_, frame) => {
    const stack = `Error: failed\n    at node:internal/process/task_queues:95:5\n    ${frame}`
    expect(getExceptionSource(stack, trackedFiles, getRelativePath)).toEqual({path: 'test/a.test.js', line: 5})
  })

  it('skips frames in untracked files', () => {
    const stack = 'Error: failed\n    at /repo/node_modules/lib/index.js:1:2\n    at /repo/test/a.test.js:7:3'
    expect(getExceptionSource(stack, trackedFiles, getRelativePath)).toEqual({path: 'test/a.test.js', line: 7})
  })

  it('returns undefined when no frame is in a tracked file', () => {
    expect(getExceptionSource('Error: at 10:20:30', trackedFiles, getRelativePath)).toBeUndefined()
  })
})
