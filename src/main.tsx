import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { suppressNativeContextMenu } from "./lib/contextMenu";

suppressNativeContextMenu(document);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* The last resort: a crash in the app itself still shows a message and a way back. */}
    <ErrorBoundary scope="app">
      <App />
    </ErrorBoundary>
  </StrictMode>
);
