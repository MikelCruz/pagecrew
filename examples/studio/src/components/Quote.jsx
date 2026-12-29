export default function Quote({ text, author }) {
  return (
    <figure className="quote">
      <blockquote>{text}</blockquote>
      <figcaption>{author}</figcaption>
    </figure>
  );
}
