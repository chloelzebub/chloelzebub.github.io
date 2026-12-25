# Math at the bench: site source

Quarto source for https://chloelzebub.github.io, a blog by Chloe George in which each post takes one
modeling method to one biological question.

    quarto preview        # local preview
    quarto render         # build into _site/

Each post lives in `posts/NN-name/` as `index.qmd` with its `figures/` and `refs.bib`. Figures are made
ahead of time by the code in [blog-code](https://github.com/chloelzebub/blog-code); rendering the site
computes nothing. Interactive **Modeling notes** modules live in `notes/` (also mirrored in
`blog-code/notes/`). The built site is on the `gh-pages` branch.

## License

Text and figures: CC BY 4.0 (see LICENSE). Code: MIT, in blog-code.
