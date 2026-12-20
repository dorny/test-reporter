// Subset of Playwright's JSONReport used by the parser.
export interface PlaywrightReport {
  config: {rootDir: string; failOnFlakyTests?: boolean}
  suites: PlaywrightSuite[]
  errors: PlaywrightError[]
  stats: {duration: number}
}

export interface PlaywrightSuite {
  title: string
  file: string
  specs: {title: string; file: string; line: number; tests: PlaywrightTest[]}[]
  suites?: PlaywrightSuite[]
}

interface PlaywrightTest {
  projectName: string
  expectedStatus: string
  status: 'expected' | 'unexpected' | 'skipped' | 'flaky'
  results: {duration: number; status: string; error?: PlaywrightError; errors: PlaywrightError[]}[]
}

export interface PlaywrightError {
  message?: string
  value?: string
  stack?: string
  location?: {file: string; line: number}
}
