// What the landing page draws outside its ruled column, on windows wide
// enough to have margins: the canvas's dot grid, fading away from the column
// (`MarginGrid`, behind the page), and every band's rule run on past its
// diamond joint (`MarginRules`). Decorative and static; `.landing-margin*` in
// landing.css places and fades both.

/**
 * A band's rule, carried on into both margins and fading out. Goes straight
 * inside the band (a `.landing-joints` row), which it is placed against. `at`
 * is where the band's rule is: its bottom edge, or the top for the footer.
 */
export function MarginRules({ at = "bottom" }: { at?: "top" | "bottom" }) {
  const edge = at === "top" ? " landing-margin-rule-top" : "";
  return (
    <>
      <span aria-hidden className={`landing-margin-rule landing-margin-rule-left${edge}`} />
      <span aria-hidden className={`landing-margin-rule landing-margin-rule-right${edge}`} />
    </>
  );
}

/**
 * The canvas's dot grid in both margins, the page's whole height, fading away
 * from the column. Part of the page's backdrop.
 */
export function MarginGrid() {
  return (
    <>
      <div aria-hidden className="landing-margin-grid landing-margin-grid-left" />
      <div aria-hidden className="landing-margin-grid landing-margin-grid-right" />
    </>
  );
}
