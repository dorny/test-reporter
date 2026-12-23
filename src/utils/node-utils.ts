import {normalizeFilePath} from './path-utils.js'

export const DEFAULT_LOCALE = 'en-US'

export function getExceptionSource(
  stackTrace: unknown,
  trackedFiles: string[],
  getRelativePath: (str: string) => string
): {path: string; line: number} | undefined {
  if (typeof stackTrace !== 'string') {
    return undefined
  }

  const lines = stackTrace.split(/\r?\n/)
  const namedFrameRe = /\((.*):(\d+):\d+\)$/
  // Frames of anonymous functions have no parentheses, e.g. "at async /repo/test/a.test.js:5:11"
  const anonymousFrameRe = /^\s*at (?:async )?(.*):(\d+):\d+$/
  // Frames in ES modules use URLs, e.g. "file:///repo/a.js" or "file:///C:/repo/a.js"
  const fileUrlRe = /^file:\/\/(?:\/(?=[A-Za-z]:))?/

  for (const str of lines) {
    const match = str.match(namedFrameRe) ?? str.match(anonymousFrameRe)
    if (match !== null) {
      const [_, fileStr, lineStr] = match
      const filePath = normalizeFilePath(fileStr.replace(fileUrlRe, ''))
      if (filePath.startsWith('internal/') || filePath.includes('/node_modules/')) {
        continue
      }
      const path = getRelativePath(filePath)
      if (!path) {
        continue
      }
      if (trackedFiles.includes(path)) {
        const line = parseInt(lineStr)

        return {path, line}
      }
    }
  }
}
