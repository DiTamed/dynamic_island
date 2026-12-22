import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import CardApp from "./CardApp";

const isCard = new URLSearchParams(window.location.search).get("view") === "card";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>{isCard ? <CardApp /> : <App />}</React.StrictMode>
);