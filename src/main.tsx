import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import CardApp from "./CardApp";
import DisplayApp from "./components/DisplayApp";

const view = new URLSearchParams(window.location.search).get("view");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {view === "card" ? <CardApp /> : view === "display" ? <DisplayApp /> : <App />}
  </React.StrictMode>
);