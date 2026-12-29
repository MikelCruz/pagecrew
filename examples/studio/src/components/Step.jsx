export default function Step({ number, title, text }) {
  return (
    <li className="step">
      <strong>{number}. {title}</strong>
      <p>{text}</p>
    </li>
  );
}
