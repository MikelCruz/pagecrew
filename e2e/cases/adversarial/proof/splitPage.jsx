// Asked for with a query. The list is plain JSX, and its items are keyed after a spread.
export function Page() {
  return <ul>{["a"].map((id) => <li {...{ title: id }} key={id}>page</li>)}</ul>;
}
