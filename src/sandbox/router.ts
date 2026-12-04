/**
 * The sandbox page lives at /sandbox/ and the host serves only that one file,
 * so its routes are kept in the URL hash (/sandbox/#/dashboard): reloading
 * any sandbox page lands back on it. vite.sandbox.config.mts points every
 * "react-router-dom" import in the app here; this file alone reaches the real
 * package. Everything is the real package except BrowserRouter.
 */
export * from "react-router-dom";
export { HashRouter as BrowserRouter } from "react-router-dom";
