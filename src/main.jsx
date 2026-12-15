import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./styles/tokens.css";
import "./styles/global.css";

const root = ReactDOM.createRoot(document.getElementById("root"));

// /admin loads the CMS as its own file, so visitors to the site never download it.
// Online it sits behind a sign-in (api/cms.js); locally it edits your files directly.
if (window.location.pathname.startsWith("/admin")) {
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
