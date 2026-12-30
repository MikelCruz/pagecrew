import { withLog } from "./hoc.jsx";

const Wrapped = ({ act }) => <p onClick={act}>Logged</p>;

export default withLog(Wrapped);
