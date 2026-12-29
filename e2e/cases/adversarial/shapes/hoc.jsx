export const withLabel = (Inner) =>
  function Labelled(props) {
    return <Inner {...props} label="From the HOC" />;
  };
