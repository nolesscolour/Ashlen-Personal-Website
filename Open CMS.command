#!/bin/bash
# Double-click to open the portfolio CMS. Keep this window open while you edit; close it when you're done.
cd "$(dirname "$0")" || exit 1
if [ ! -d node_modules/@tiptap ]; then
  echo "Installing packages (first run only)…"
  npm install || exit 1
fi
npm run cms
