import { pageTitle } from "./pageTitle.jsx";

export default function Home() {
  return (
    <section>
      {pageTitle("Home")}
      <p>Welcome</p>
    </section>
  );
}
