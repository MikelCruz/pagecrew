// Compiled to createElement, next to the component that calls it.
export const keyedRow = (text) => <p {...{ title: text }} key={text} />;

export const CallsKeyed = ({ render }) => render("keyed");
