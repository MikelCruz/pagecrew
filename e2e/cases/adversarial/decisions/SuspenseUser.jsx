import { Suspense } from "react";

export default function SuspenseUser({ children }) {
  return <Suspense fallback={<p>Loading</p>}>{children}</Suspense>;
}
