import { useCallback, useState } from 'react'
import { runJob } from '../services/api'

// Runs a backend job and exposes its REAL stage / progress / message for <ProcessingStatus />.
export default function useJobRunner() {
  const [state, setState] = useState({ active: false, stage: null, progress: 0, message: '', error: null })

  const run = useCallback(async (path, body) => {
    setState({ active: true, stage: 'validating', progress: 0, message: 'Starting…', error: null })
    try {
      const job = await runJob(path, body, (j) =>
        setState({ active: true, stage: j.stage, progress: j.progress, message: j.message, error: null }))
      setState({ active: false, stage: 'done', progress: 1, message: job.message, error: null })
      return job
    } catch (e) {
      setState({ active: false, stage: null, progress: 0, message: '', error: e.message })
      throw e
    }
  }, [])

  const reset = useCallback(() =>
    setState({ active: false, stage: null, progress: 0, message: '', error: null }), [])

  return { ...state, run, reset }
}
