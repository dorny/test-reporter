export type CtrfTestStatus = 'passed' | 'failed' | 'skipped' | 'pending' | 'other'

export interface CtrfReport {
  reportFormat?: string
  specVersion?: string
  reportId?: string
  timestamp?: string
  generatedBy?: string
  results: CtrfResults
}

export interface CtrfResults {
  tool?: CtrfTool
  summary?: CtrfSummary
  tests: CtrfTest[]
  environment?: CtrfEnvironment
}

export interface CtrfTool {
  name?: string
  version?: string
}

export interface CtrfSummary {
  tests?: number
  passed?: number
  failed?: number
  pending?: number
  skipped?: number
  other?: number
  start?: number
  stop?: number
}

export interface CtrfTest {
  name: string
  status: CtrfTestStatus | string
  duration: number
  start?: number
  stop?: number
  suite?: string | string[]
  message?: string
  trace?: string
  rawStatus?: string
  type?: string
  filePath?: string
  line?: number
  retries?: number
  flaky?: boolean
  stdout?: string[]
  stderr?: string[]
  tags?: string[]
}

export interface CtrfEnvironment {
  reportName?: string
  appName?: string
  appVersion?: string
  buildName?: string
  buildNumber?: string
  buildUrl?: string
  repositoryName?: string
  repositoryUrl?: string
  commit?: string
  branchName?: string
  osPlatform?: string
  osRelease?: string
  osVersion?: string
  testEnvironment?: string
}
