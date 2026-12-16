export interface XunitV2Report {
  assemblies?: XunitAssemblies
  assembly?: XunitAssembly
}

export interface XunitAssemblies {
  $?: {
    timestamp?: string
    'schema-version'?: string
  }
  assembly?: XunitAssembly[]
}

export interface XunitAssembly {
  $?: {
    name?: string
    environment?: string
    'test-framework'?: string
    'run-date'?: string
    'run-time'?: string
    'config-file'?: string
    total?: string
    passed?: string
    failed?: string
    skipped?: string
    time?: string
    errors?: string
  }
  errors?: (string | XunitErrorsContainer)[]
  collection?: XunitCollection[]
}

export interface XunitErrorsContainer {
  error?: XunitError[]
}

export interface XunitError {
  $?: {
    type?: string
    name?: string
  }
  failure?: XunitFailure[]
}

export interface XunitCollection {
  $?: {
    total?: string
    passed?: string
    failed?: string
    skipped?: string
    name?: string
    time?: string
  }
  test?: XunitTest[]
}

export interface XunitTest {
  $?: {
    name?: string
    type?: string
    method?: string
    time?: string
    result?: string
    'source-file'?: string
    'source-line'?: string
  }
  failure?: XunitFailure[]
  reason?: (string | {message?: string[]; _?: string})[]
  output?: (string | {_?: string})[]
}

export interface XunitFailure {
  $?: {
    'exception-type'?: string
  }
  message?: (string | {_?: string})[]
  'stack-trace'?: (string | {_?: string})[]
}
