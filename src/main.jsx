import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./styles/tokens.css";
import "./styles/global.css";

const root = ReactDOM.createRoot(document.getElementById("root"));

// The CMS only exists in `npm run dev`. In production this branch is removed at build time.
if (import.meta.env.DEV && window.location.pathname.startsWith("/admin")) {
  import("./admin/mount.jsx").then((m) => m.mount(root));
} else {
  root.render(
    <React.StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </React.StrictMode>
  );
}
