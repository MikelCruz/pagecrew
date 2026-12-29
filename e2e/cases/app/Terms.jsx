import { Fragment } from "react";

// Keyed fragments.
export default function Terms({ terms }) {
  return terms.map(([term, meaning]) => (
    <Fragment key={term}>
      <dt>{term}</dt>
      <dd>{meaning}</dd>
    </Fragment>
  ));
}
