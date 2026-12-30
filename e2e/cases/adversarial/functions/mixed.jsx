export const cell = (text) => <b>{text}</b>;

export function Card({ act }) {
  return <p onClick={act}>{cell("Card")}</p>;
}
