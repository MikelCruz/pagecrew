import { useState } from "react";

export default function Newsletter() {
  const [sent, setSent] = useState(false);

  // Sample form: nothing is sent anywhere.
  function handleSubmit(event) {
    event.preventDefault();
    setSent(true);
  }

  if (sent) return <p className="newsletter">Thanks, see you at the wheel.</p>;

  return (
    <form className="newsletter" onSubmit={handleSubmit}>
      <label htmlFor="email">Studio news</label>
      <input id="email" type="email" placeholder="you@example.com" required />
      <button type="submit" className="button button-solid">Subscribe</button>
    </form>
  );
}
