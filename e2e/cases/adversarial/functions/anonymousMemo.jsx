import { memo } from "react";

export default memo(({ act }) => <p onClick={act}>Anonymous memo</p>);
