import { Component } from 'react'

/** A crash in one screen shows a way out instead of a blank page. */
export default class ErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    console.error('[CitySync] screen failed to render:', error)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="cp-crash" role="alert">
        <h1>Something broke on this screen.</h1>
        <p>Your settings are safe. Reloading usually fixes it.</p>
        <button type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
        <a href="/">Back to the start page</a>
      </div>
    )
  }
}
