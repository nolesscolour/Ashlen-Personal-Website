import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/global.css";
import site from "./content/site.json";
import { applyType } from "./lib/typography";
import { installClickSounds } from "./lib/sound";

// typography chosen in the CMS (Site → Typography); empty means the defaults in src/lib/typography.js
applyType(site?.type);

const root = ReactDOM.createRoot(document.getElementById("root"));

// /admin loads the CMS as its own file, so visitors to the site never download it.
// Online it sits behind a sign-in (api/cms.js); locally it edits your files directly.
if (window.location.pathname.startsWith("/admin")) {
  import("./admin/mount.jsx").then((m) => m.mount(root));
} else {
  // inside the CMS's Typography view: hover and click pick text (its own small file, never loaded otherwise)
  if (window.self !== window.top && new URLSearchParams(window.location.search).has("cms-type")) {
    import("./lib/typeEditMode.js").then((m) => m.start());
  }
  installClickSounds();
  // the public site turns text selection off (email stays selectable); the CMS keeps it
  document.documentElement.classList.add("site");
  root.render(
    <React.StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </React.StrictMode>
  );
}
