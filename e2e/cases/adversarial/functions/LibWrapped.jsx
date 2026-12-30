import { withLibrary } from "../lib/functions.js";

const Wrapped = ({ act }) => <p onClick={act}>Library HOC</p>;

export default withLibrary(Wrapped);
