import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import './styles/index.css'
import { useEditorStore } from './store/editorStore'

// dev-only handle for debugging / automated checks
if (import.meta.env.DEV) (window as unknown as { __editor: typeof useEditorStore }).__editor = useEditorStore

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
