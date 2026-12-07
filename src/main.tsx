import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import './styles/index.css'
import { useEditorStore } from './store/editorStore'
import { useLibraryStore } from './store/libraryStore'
import { db } from './services/db'

// Dev-only handles used by the automated tests (never shipped in production builds).
if (import.meta.env.DEV) {
  Object.assign(window, { __editor: useEditorStore, __library: useLibraryStore, __db: db })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
