# Blog website (Quarto)

Preview on your Mac:   cd ~/Desktop/Blog/site && quarto preview
Build the site:        quarto render        (writes _site/)

Each post lives in posts/NN-name/ as index.qmd with its figures/ and refs.bib.
posts/01-pde-modes-spheroid/index.qmd is a copy of draft/handoff_v2.qmd with:
  - figure paths ../figures/ -> figures/, bibliography -> refs.bib
  - listing fields added to the header (description, categories, image, date)
  - PDF settings removed (the site is HTML only; render_drafts.sh still makes PDFs)
When the draft changes, copy the body over again (or ask Claude to sync it).

Before going live: set the GitHub and LinkedIn links in _quarto.yml, write about.qmd,
add site-url (your domain) and turn on the RSS feed (listing: feed: true in index.qmd).
