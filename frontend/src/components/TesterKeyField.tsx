import { useEffect, useState } from 'react'

const STORAGE_KEY = 'sekf_tester_llm_api_key'

/** Browser-only tester key. Never written to disk or git by the app. */
export function loadTesterKey(): string {
  try {
    return sessionStorage.getItem(STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function TesterKeyField() {
  const [key, setKey] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    setKey(loadTesterKey())
  }, [])

  function persist(value: string) {
    setKey(value)
    try {
      if (value.trim()) sessionStorage.setItem(STORAGE_KEY, value.trim())
      else sessionStorage.removeItem(STORAGE_KEY)
      setSaved(true)
      window.setTimeout(() => setSaved(false), 1200)
    } catch {
      /* private mode */
    }
  }

  function copyEnvLine() {
    const line = `SEKF_LLM_API_KEY=${key.trim() || 'YOUR_KEY_HERE'}`
    void navigator.clipboard.writeText(line)
  }

  return (
    <label className="tester-key" title="Stored in this browser tab only. Not committed.">
      <span className="tester-key-label">Your API key</span>
      <input
        type="password"
        autoComplete="off"
        spellCheck={false}
        placeholder="Paste Groq / OpenRouter key (local only)"
        value={key}
        onChange={(e) => persist(e.target.value)}
      />
      <button type="button" className="ghost" onClick={copyEnvLine}>
        Copy .env line
      </button>
      {saved ? <span className="tester-key-saved">saved in tab</span> : null}
    </label>
  )
}
