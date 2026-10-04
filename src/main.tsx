import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'
import { connectExtensionAppearance } from './appearance/connect'

connectExtensionAppearance(document)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
