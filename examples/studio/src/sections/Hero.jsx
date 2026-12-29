import vase from "../assets/vase.svg";

export default function Hero() {
  return (
    <div className="hero" id="top">
      <div>
        <h1>Slow pottery for everyday tables</h1>
        <p>Fern &amp; Clay is a small ceramic studio making stoneware by hand.</p>
        <a className="button button-solid" href="#shop">Browse the shop</a>
      </div>
      <img src={vase} alt="" width="320" height="320" />
    </div>
  );
}
