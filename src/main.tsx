import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import CardApp from "./app/CardApp";

const windowView = new URLSearchParams(window.location.search).get("view");
const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Missing root element");
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    {windowView === "card" ? <CardApp /> : <App />}
  </React.StrictMode>
);
