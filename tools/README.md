# Feed of every checkout picture

Serve the site (`python3 -m http.server 8765`), then run `mkdir -p tools/out && node tools/feed.js && python3 tools/feed-sheets.py tools/out` to make one sheet per pack count.
