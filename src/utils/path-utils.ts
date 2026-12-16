export function normalizeDirPath(path: string, addTrailingSlash: boolean): string {
  if (!path) {
    return path
  }

  path = normalizeFilePath(path)
  if (addTrailingSlash && !path.endsWith('/')) {
    path += '/'
  }
  return path
}

export function normalizeFilePath(path: string): string {
  if (!path) {
    return path
  }

  return path.trim().replace(/\\/g, '/')
}

const WINDOWS_DRIVE_PATH_RE = /^[A-Za-z]:\\/

/**
 * Normalizes a glob pattern for `fast-glob` (which treats `\` as an escape character).
 * Trims surrounding whitespace and converts backslashes to forward slashes when
 * `replaceBackslashes` is enabled, when running on Windows, or when the pattern
 * starts with a Windows drive-letter prefix (e.g. `D:\...`).
 * Preserves POSIX backslash escapes on non-Windows platforms when `replaceBackslashes` is false.
 */
export function normalizeGlobPattern(
  pattern: string,
  replaceBackslashes: boolean,
  platform: NodeJS.Platform = process.platform
): string {
  const trimmed = pattern.trim()
  if (!trimmed) {
    return trimmed
  }

  if (replaceBackslashes || platform === 'win32' || WINDOWS_DRIVE_PATH_RE.test(trimmed)) {
    return trimmed.replace(/\\/g, '/')
  }

  return trimmed
}

export function getBasePath(path: string, trackedFiles: string[]): string | undefined {
  if (trackedFiles.includes(path)) {
    return ''
  }

  let max = ''
  for (const file of trackedFiles) {
    if (path.endsWith(file) && file.length > max.length) {
      max = file
    }
  }

  if (max === '') {
    return undefined
  }

  const base = path.substring(0, path.length - max.length)
  return base
}
