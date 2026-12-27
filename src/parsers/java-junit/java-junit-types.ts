export interface JunitReport {
  testsuites: TestSuites
}

export interface SingleSuiteReport {
  testsuite: TestSuite
}

export interface TestSuites {
  $: {
    time: string
  }
  testsuite?: TestSuite[]
}

export interface TestSuite {
  $: {
    name: string
    tests: string
    errors: string
    failures: string
    skipped: string
    time: string
    timestamp?: Date
  }
  testsuite?: TestSuite[]
  testcase?: TestCase[]
}

export interface TestCase {
  $: {
    classname: string
    file?: string
    name: string
    time: string
  }
  failure?: string | Failure[]
  error?: string | Failure[]
  skipped?: string[]
  aborted?: unknown[]
}

export interface Failure {
  _: string
  $: {
    type?: string
    message: string
  }
}
