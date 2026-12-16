import * as core from '@actions/core'
import {getExecOutput} from '@actions/exec'

export type ExecOutputFn = typeof getExecOutput

export async function listFiles(execFn: ExecOutputFn = getExecOutput): Promise<string[]> {
  core.startGroup('Listing all files tracked by git')
  let output = ''
  try {
    output = (await execFn('git', ['ls-files', '-z'])).stdout
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes('Unable to locate executable file') || message.includes('ENOENT')) {
      core.warning(
        'Unable to locate git executable. Skipping tracked file discovery; file-level code annotations will not be linked to repository files.'
      )
    } else {
      core.warning(
        `Failed to list git tracked files (${message}). Skipping tracked file discovery; file-level code annotations will not be linked to repository files.`
      )
    }
    return []
  } finally {
    fixStdOutNullTermination()
    core.endGroup()
  }

  return output.split('\u0000').filter(s => s.length > 0)
}

function fixStdOutNullTermination(): void {
  // Previous command uses NULL as delimiters and output is printed to stdout.
  // We have to make sure next thing written to stdout will start on new line.
  // Otherwise things like ::set-output wouldn't work.
  core.info('')
}
