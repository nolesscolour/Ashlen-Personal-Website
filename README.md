# Ashlen — personal site

React (Vite) + React Router. Pure white, DM Sans, bottom-left floater, masonry gallery with lightbox.

## Run it
```
npm install
npm run dev
```
Open the URL it prints (usually http://localhost:5173).

## Build for hosting
```
npm run build
```
Outputs to `dist/`. Deploy that folder to Vercel or Cloudflare Pages.
On Vercel: import the repo, framework preset "Vite", done.
NOTE: for client-side routing to work on refresh, add a rewrite so all paths
serve index.html. On Vercel create `vercel.json`:
{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }

## CMS (case studies)
Run `npm run dev`, then open http://localhost:5173/admin

- Edits `src/content/projects.json`. Save with the button or Cmd+S, then commit as usual.
- Drag blocks by the dotted handle, or use the arrows. "Move…" puts a block into or out of a section.
- Text blocks have a toolbar: bold, italic, link, bullet and numbered lists.
- Images: PNG or WebP only. Uploads go to `public/work/<slug>/`, with lowercase-hyphen names,
  and never overwrite an existing file. Size shows amber over 500 KB, red over 1 MB.
- The issues button flags em dashes, missing alt text and duplicate anchors.
- Project order in the left column is the order on Home (first 4) and Work.
- Code: `src/admin/` (editor UI), `cms/vite-plugin-cms.js` (local save, upload, publish) and `api/cms.js` (online).

### Online CMS (ashlendesign.vercel.app/admin)
Same editor, behind two passwords. Save keeps a draft in that browser; Publish makes one commit on `dev`
with the changed content and new images (max 4 MB each). Visitors never download the editor.

One-time setup:
1. GitHub > Settings > Developer settings > Fine-grained tokens > Generate new token.
   Repository access: only `Ashlen-Personal-Website`. Permissions: Contents, Read and write. Copy the token.
2. Vercel > this project > Settings > Environment Variables, for Production and Preview:
   `GITHUB_TOKEN` (the token), `CMS_PASSWORD_1`, `CMS_PASSWORD_2`, `CMS_SECRET` (any long random string).
3. Redeploy. /admin needs the CMS code on `main` to exist on the live domain.

Optional: `GITHUB_REPO` (default nolesscolour/Ashlen-Personal-Website), `CMS_BRANCH` (default dev).
When the token expires, make a new one and replace `GITHUB_TOKEN`.

## Where to put your content (no component edits needed)
- Projects:  edit through the CMS above (stored in src/content/projects.json)
- Gallery:   src/data/gallery.js     (designs[], photos[], craft[] — point src at /gallery/*.webp)
- Writing:   src/data/posts.js        (each entry = one post)

## Where to put images
Drop .webp files in `public/`. Reference them as "/filename.webp".
Suggested: public/gallery/ for gallery images.
For each gallery image set w and h to the file's real pixel size so the
masonry reserves space and nothing jumps while loading.

## Footer 3D asset
In src/components/Footer.jsx, replace the placeholder slot with:
<img src="/ashlen-3d.webp" alt="Ashlen" />
(drop the file in public/)

## Tokens (colours, fonts, spacing)
All in src/styles/tokens.css. Change --green there to retune the accent.
