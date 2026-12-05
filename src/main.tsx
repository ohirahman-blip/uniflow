import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import {installKeyboardViewport} from './keyboard-viewport'
installKeyboardViewport()
import './styles.css'
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
