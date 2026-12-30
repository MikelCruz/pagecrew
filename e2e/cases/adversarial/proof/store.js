/** Smallest store that keeps a function. */
let value;
export const store = {
  subscribe: () => () => {},
  get: () => value,
  set: (next) => {
    value = next;
  },
};
