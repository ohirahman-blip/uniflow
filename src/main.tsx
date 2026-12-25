import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import OAuthConsent from './OAuthConsent'
import {installAppViewport} from './app-viewport'
import {installKeyboardViewport} from './keyboard-viewport'
installAppViewport()
installKeyboardViewport()
import './styles.css'
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode>{new URLSearchParams(window.location.search).has('oauth_request') ? <OAuthConsent /> : <App />}</React.StrictMode>)
