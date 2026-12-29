import Repeat from "./Repeat.jsx";

export const repeated = <Repeat items={["a", "b"]}>{(item) => <b key={item}>{item}</b>}</Repeat>;
