import { Component, createContext, forwardRef, memo, useContext } from "react";

// Paint elements of their own, and only call what they get in an event.
export const Plain = ({ act }) => <p onClick={act}>Plain</p>;
export const Says = ({ t }) => <p>{t("hi")}</p>;
export const Badge = ({ icon: Icon }) => (
  <p>
    <Icon />
  </p>
);
export const Memoed = memo(({ act }) => <p onClick={act}>Memo</p>);
export const Compared = memo(
  function Compared({ act }) {
    return <p onClick={act}>Compared</p>;
  },
  () => false,
);
export const WithRef = forwardRef(({ act }, ref) => (
  <p ref={ref} onClick={act}>
    Ref
  </p>
));
export class Klass extends Component {
  render() {
    return <p onClick={this.props.act}>Class</p>;
  }
}
export const UsesApi = ({ api }) => <p onClick={() => api.go()}>Api</p>;
export const Keyed = ({ act }) => ["a", "b"].map((id) => <p {...{ title: id }} key={id} onClick={act} />);
export const ReadsEnv = ({ act }) => (
  <p onClick={act}>{process.env.NODE_ENV === "test" ? "" : import.meta.env.MODE === "test" ? "" : "Env"}</p>
);
export const LoadsLater = ({ act }) => <p onClick={() => import("./third.jsx").then(act)}>Later</p>;

// Show what a function returns.
export const Calls = ({ render }) => render("called");
export const CallsNext = ({ render }) => (
  <>
    <h2>Own</h2>
    {render("next")}
  </>
);
export const CallsOnRender = ({ onRenderRow }) => ["a", "b"].map(onRenderRow);
export const CallsOnRenderNext = ({ onRenderRow }) => (
  <>
    <h2>Own</h2>
    {onRenderRow("next")}
  </>
);
export const CallsApi = ({ api }) => api.render("api");

export const Pass = ({ children }) => children;
export const Render = createContext(null);
export const CallsContext = () => useContext(Render).render("context");
