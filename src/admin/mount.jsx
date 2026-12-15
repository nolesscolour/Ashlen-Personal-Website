import Admin from "./Admin";
import { PreviewPage } from "./Preview";
import "./admin.css";

// /admin          -> the editor
// /admin/preview  -> the page inside the preview iframe
export function mount(root) {
  const isPreview = window.location.pathname.startsWith("/admin/preview");
  document.title = isPreview ? "Preview" : "CMS · Ashlen Singh";
  if (!isPreview) document.documentElement.classList.add("cms-admin");
  root.render(isPreview ? <PreviewPage /> : <Admin />);
}
