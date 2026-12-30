// Neither passes these functions nor receives them.
export const row = (text) => <p key={text}>{text}</p>;
export const useRow = () => (text) => <p key={text}>{text}</p>;

const constant = <p>Constant</p>;
export const showConstant = () => constant;

export class Api {
  render = (text) => <p>{text}</p>;
  go() {}
}

export const Star = () => <svg width="9" height="9" />;
