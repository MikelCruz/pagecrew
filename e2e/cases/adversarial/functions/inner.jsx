function build(text) {
  return function Built({ act }) {
    return <p onClick={act}>{text}</p>;
  };
}

// Defined inside another function.
export const Inner = build("Inner");
